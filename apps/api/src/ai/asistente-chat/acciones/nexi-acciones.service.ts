import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ChatService } from '../../../chat/chat.service.js';
import type { ActorLiga } from '../../../chat/ligas/ligas.service.js';
import { checkUrlAccess } from '../../../common/rbac/url-matrix.js';
import { LEGACY_TO_V2, ROLES, type RoleKey } from '../../../common/rbac/roles.v2.js';
import { DocumentosService } from '../../../documentos/documentos.service.js';
import { generarDocumentoPdf } from '../../../documentos/documento-pdf.js';
import { ClaudeService } from '../../claude/claude.service.js';
import { normalizarTexto } from '../texto.js';
import type { DestinoPdf, PedidoDocumento } from './pedido-documento.js';
import {
  cifrasDe,
  cuerpoDeResumen,
  entradaParaIA,
  huellaDe,
  nombreArchivo,
  esHecha,
  parrafoPorReglas,
  SIN_LOGROS,
  type ActividadResumen,
  type Logros,
} from './resumen-trabajo.js';
import { tipoPorClave } from '../../../activities/tipos-actividad.js';

type Actor = ActorLiga & { nombre?: string | null; roleKey?: string | null };

/** Dónde se pidió: `canalId` es el grupo donde lo arrobaron (null en su chat privado con Nexi). */
export type Origen = { modo: 'privado' | 'grupo' | null; canalId: number | null };

export type ResultadoAccion = {
  texto: string;
  /** El PDF, para que la web y las apps lo pinten como archivo. */
  archivo: { url: string; nombre: string } | null;
  sugerencias: string[];
  /** Usó la IA para el párrafo del resumen. */
  conIA: boolean;
};

type UltimoPdf = { url: string; nombre: string; titulo: string; cuerpo: string; proyectoId: number | null; documentoId: number | null; at: number };

const MAX_ACTIVIDADES = 400;
const VIGENCIA_ULTIMO_MS = 2 * 3600 * 1000;

export const PROMPT_RESUMEN = `Eres Nexi, del equipo de NEXARA (CCTV, control de acceso, redes e infraestructura TI en México). Escribe el párrafo de apertura de un informe de trabajo como lo contaría alguien del equipo a dirección: 2 a 3 frases en español de México, en primera persona del plural («instalamos», «cerramos», «nos falta»), cálido pero profesional, sin saludos, sin markdown, sin folios. Empieza con el arranque que te dan y con lo más tangible (equipos instalados, metros tendidos, trabajos cerrados); luego lo que sigue o lo atrasado. Usa solo cifras que estén en la entrada; no inventes nada. Responde en JSON.`;

const ESQUEMA_RESUMEN = {
  type: 'object',
  additionalProperties: false,
  required: ['parrafo'],
  properties: { parrafo: { type: 'string' } },
};

/**
 * Las acciones de Nexi (19-12-2026): informe PDF de lo trabajado en un tema y a dónde va. Todo con los permisos de quien
 * lo pide: solo entran las actividades que su perfil le deja abrir, solo publica donde esa persona puede escribir y solo
 * guarda en Documentos si su rol tiene Documentos. La IA (Haiku, ~600 tokens) solo escribe el párrafo de apertura; sin
 * IA el párrafo sale por reglas y el informe se hace igual.
 */
@Injectable()
export class NexiAccionesService {
  private readonly logger = new Logger('NexiAcciones');
  private readonly ultimos = new Map<string, UltimoPdf>();
  private readonly parrafos = new Map<string, { texto: string; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly documentos: DocumentosService,
    private readonly claude: ClaudeService,
  ) {}

  // ─────────────────────────── permisos ───────────────────────────

  private rolV2(user: Actor): RoleKey | null {
    const validas = Object.values(ROLES) as string[];
    if (user.roleKey && validas.includes(user.roleKey)) return user.roleKey as RoleKey;
    if (user.orgRoleKey && LEGACY_TO_V2[user.orgRoleKey]) return LEGACY_TO_V2[user.orgRoleKey];
    return null;
  }

  /** La regla de URL de su rol, igual que el guardia de la pantalla. Sin rol v2 decide el guardia del módulo. */
  puedeUrl(user: Actor, url: string, metodo: 'GET' | 'POST' = 'GET'): boolean {
    if (user.isSuperAdmin) return true;
    const rol = this.rolV2(user);
    return rol ? checkUrlAccess(rol, url, metodo).allowed : true;
  }

  // ─────────────────────────── informe ───────────────────────────

  /** «Haz un PDF de lo trabajado en IPADE y compártelo aquí». */
  async informe(user: Actor, tenantId: number, pedido: PedidoDocumento, origen: Origen, ia: { permitir: () => boolean }): Promise<ResultadoAccion> {
    if (!this.puedeUrl(user, '/api/activities')) {
      return sinArchivo('Tu perfil no tiene Actividades, así que no tengo de dónde armar ese informe.');
    }
    const filas = await this.actividadesDe(user, tenantId, pedido);
    if (!filas.length) {
      return sinArchivo(
        `No encontré actividades de «${pedido.tema}» en ${pedido.periodo.texto} que tu perfil pueda ver. Prueba con el nombre como aparece en el proyecto o el cliente, o pide otro periodo («de este año», «de todo el historial»).`,
      );
    }
    const tema = nombreBonito(pedido.tema, filas);
    const destinos = destinosEfectivos(pedido.destinos, origen);
    const logros = await this.logrosDe(tenantId, filas.filter(esHecha).map((a) => a.id));
    const { parrafo, conIA } = await this.parrafo(tenantId, tema, pedido.periodo.texto, filas, logros, ia);
    const cuerpo = cuerpoDeResumen({ tema, periodo: pedido.periodo.texto, filas, parrafo, logros, pedidoPor: user.nombre || 'quien lo pidió' });
    const titulo = `Resumen de trabajo · ${tema}`.slice(0, 200);
    const proyectoId = proyectoUnico(filas);
    // En el chat, lo esencial (la frase de reglas: corta y sin IA) y luego a dónde quedó.
    const lineas = [`Listo, aquí va el informe de ${tema}. ${parrafoPorReglas(tema, pedido.periodo.texto, cifrasDe(filas), logros)}`];

    const resultado = await this.entregar(user, tenantId, { titulo, cuerpo, proyectoId, tema }, destinos, origen);
    lineas.push(...resultado.lineas);
    return {
      texto: lineas.join('\n'),
      archivo: resultado.archivo,
      sugerencias: sugerenciasTras(destinos, origen),
      conIA,
    };
  }

  /** «Compártelo en #obras», «déjalo en mis documentos»: sobre el último PDF que Nexi le hizo (2 h). */
  async compartirUltimo(user: Actor, tenantId: number, destinos: DestinoPdf[], origen: Origen): Promise<ResultadoAccion | null> {
    const u = this.ultimos.get(`${tenantId}:${user.id}`);
    if (!u || Date.now() - u.at > VIGENCIA_ULTIMO_MS) return null;
    const ds = destinosEfectivos(destinos, origen).filter((d) => d.tipo !== 'privado');
    const r = await this.entregar(user, tenantId, { titulo: u.titulo, cuerpo: u.cuerpo, proyectoId: u.proyectoId, tema: '' }, ds, origen, u);
    return { texto: r.lineas.join('\n') || 'Listo.', archivo: r.archivo, sugerencias: [], conIA: false };
  }

  private async entregar(
    user: Actor,
    tenantId: number,
    doc: { titulo: string; cuerpo: string; proyectoId: number | null; tema: string },
    destinos: DestinoPdf[],
    origen: Origen,
    previo?: UltimoPdf,
  ): Promise<{ lineas: string[]; archivo: { url: string; nombre: string } | null }> {
    const lineas: string[] = [];
    // 1) Documentos primero: así el PDF lleva el folio del documento.
    let folio = previo ? null : `NEXI-${diaCompacto()}`;
    let documentoId = previo?.documentoId ?? null;
    if (destinos.some((d) => d.tipo === 'mis-documentos')) {
      if (documentoId) {
        lineas.push(`• Ya estaba en Documentos: [abrir](/erp/documentos/${documentoId})`);
      } else if (!this.puedeUrl(user, '/api/documentos', 'POST')) {
        lineas.push('• No lo guardé en Documentos: tu perfil no tiene ese módulo. Te dejo el PDF aquí.');
      } else {
        try {
          const creado = await this.documentos.crear({ id: user.id, isSuperAdmin: user.isSuperAdmin }, tenantId, {
            tipo: 'INFORME',
            titulo: doc.titulo,
            cuerpo: doc.cuerpo,
            destino: doc.proyectoId ? 'PROYECTO' : 'INTERNO',
            proyectoId: doc.proyectoId,
          });
          documentoId = creado.id;
          folio = creado.folio;
          lineas.push(`• Quedó en Documentos › Míos como borrador ${creado.folio}: [abrir](/erp/documentos/${creado.id})`);
        } catch (e) {
          this.logger.warn(`no se guardó en Documentos: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
          lineas.push('• No pude guardarlo en Documentos; te dejo el PDF aquí.');
        }
      }
    }
    // 2) El PDF (o el que ya estaba hecho).
    let archivo = previo ? { url: previo.url, nombre: previo.nombre } : null;
    if (!archivo) {
      const pdf = await generarDocumentoPdf({
        folio: folio ?? `NEXI-${diaCompacto()}`,
        tipo: 'INFORME',
        titulo: doc.titulo,
        destinatario: null,
        atencion: null,
        cuerpo: doc.cuerpo,
        fecha: new Date(),
        borrador: false,
        elaboro: { nombre: user.nombre || 'NEXARA', puesto: 'Preparado con Nexi' },
        referencia: doc.tema || null,
      });
      const nombre = nombreArchivo(doc.tema || 'Nexi');
      const guardado = await this.chat.saveAttachment({ originalname: nombre, mimetype: 'application/pdf', size: pdf.length, buffer: pdf });
      archivo = { url: guardado.url, nombre };
    }
    this.ultimos.set(`${tenantId}:${user.id}`, {
      ...archivo,
      titulo: doc.titulo,
      cuerpo: doc.cuerpo,
      proyectoId: doc.proyectoId,
      documentoId,
      at: previo?.at ?? Date.now(),
    });
    for (const [k, v] of this.ultimos) if (Date.now() - v.at > VIGENCIA_ULTIMO_MS) this.ultimos.delete(k);

    // 3) A dónde se comparte. Cada destino con los permisos de quien lo pide.
    const texto = `${doc.titulo} (lo pidió ${user.nombre || 'un compañero'}).`;
    for (const d of destinos) {
      try {
        if (d.tipo === 'aqui' && origen.canalId) {
          await this.chat.publicarComoAsistente(origen.canalId, user.id, texto, tenantId, null, archivo);
          lineas.push('• Lo compartí en este chat.');
        } else if (d.tipo === 'canal') {
          const canal = await this.canalPorNombre(user.id, tenantId, d.nombre);
          if ('error' in canal) lineas.push(`• ${canal.error}`);
          else {
            await this.chat.publicarComoAsistente(canal.id, user.id, texto, tenantId, null, archivo);
            lineas.push(`• Lo compartí en #${canal.nombre}.`);
          }
        } else if (d.tipo === 'persona') {
          const persona = await this.personaPorNombre(user.id, tenantId, d.nombre);
          if ('error' in persona) lineas.push(`• ${persona.error}`);
          else {
            const dm = await this.chat.openDirect(user.id, persona.id, tenantId);
            await this.chat.publicarComoAsistente(dm.id, user.id, texto, tenantId, null, archivo);
            lineas.push(`• Se lo mandé en privado a ${persona.nombre}.`);
          }
        }
      } catch (e) {
        this.logger.warn(`no se compartió (${d.tipo}): ${String((e as Error)?.message ?? e).slice(0, 200)}`);
        lineas.push('• No pude compartirlo ahí: revisa que puedas escribir en ese chat.');
      }
    }
    lineas.push(`[${archivo.nombre}](${archivo.url})`);
    return { lineas, archivo };
  }

  // ─────────────────────────── datos ───────────────────────────

  /** Actividades del tema en el periodo, solo las que su perfil puede abrir (misma regla que las tarjetas del chat). */
  async actividadesDe(user: Actor, tenantId: number, pedido: PedidoDocumento): Promise<Array<ActividadResumen & { id: number; projectId: number | null }>> {
    const t = pedido.tema;
    const contiene = { contains: t, mode: 'insensitive' as const };
    const alcance = user.isSuperAdmin ? { isOmniscient: true, reportIds: [] } : await this.chat.resolveChatScope(user.id, tenantId);
    const enAlcance = [user.id, ...alcance.reportIds];
    const { desde, hasta } = pedido.periodo;
    const filas = await this.prisma.activity.findMany({
      where: {
        companyId: tenantId,
        deletedAt: null,
        AND: [
          {
            OR: [
              { titulo: contiene },
              { branchName: contiene },
              { project: { title: contiene } },
              { client: { name: contiene } },
              { clienteFinal: { nombre: contiene } },
            ],
          },
          ...(desde
            ? [{ OR: [{ fechaAsignacion: { gte: desde, lte: hasta } }, { fechaFinalizacion: { gte: desde, lte: hasta } }] }]
            : []),
          ...(alcance.isOmniscient
            ? []
            : [
                {
                  OR: [
                    { responsableId: { in: enAlcance } },
                    { creadoPorId: { in: enAlcance } },
                    { assignees: { some: { userId: user.id, retiradoAt: null } } },
                  ],
                },
              ]),
        ],
      },
      select: {
        id: true,
        anNumber: true,
        tipoClave: true,
        titulo: true,
        estatus: true,
        fechaAsignacion: true,
        fechaFinalizacion: true,
        fechaMaxima: true,
        fechaEntregaEsperada: true,
        branchName: true,
        projectId: true,
        responsable: { select: { nombre: true } },
        project: { select: { title: true } },
      },
      orderBy: { fechaAsignacion: 'desc' },
      take: MAX_ACTIVIDADES,
    });
    return filas.map((a) => ({
      id: a.id,
      anNumber: a.anNumber,
      tipo: tipoPorClave(a.tipoClave)?.nombre ?? null,
      titulo: a.titulo,
      estatus: a.estatus,
      responsable: a.responsable?.nombre ?? null,
      fechaAsignacion: a.fechaAsignacion,
      fechaFinalizacion: a.fechaFinalizacion,
      limite: a.fechaMaxima ?? a.fechaEntregaEsperada ?? null,
      proyecto: a.project?.title ?? null,
      sitio: a.branchName ?? null,
      projectId: a.projectId,
    }));
  }

  /**
   * Lo que quedó en sitio en las actividades hechas: equipos capturados (con metros en cableado) y material que salió
   * del almacén para ellas. Dos consultas, sin IA.
   */
  async logrosDe(tenantId: number, ids: number[]): Promise<Logros> {
    if (!ids.length) return SIN_LOGROS;
    const [equipos, salidas, pasos, sueltas] = await Promise.all([
      this.prisma.actividadEquipo.findMany({
        where: { companyId: tenantId, activityId: { in: ids } },
        select: { familia: true, nombre: true, cantidad: true, valores: true },
      }),
      this.prisma.stockMovement.findMany({
        where: { companyId: tenantId, activityId: { in: ids }, type: 'DISPATCH' },
        select: { productId: true, quantity: true, product: { select: { name: true, unitName: true } } },
        take: 2000,
      }),
      this.prisma.activityEvidence.findMany({
        where: { activityId: { in: ids } },
        select: { entryPhotoUrl: true, evidencePhotos: true },
      }),
      this.prisma.evidence.count({ where: { companyId: tenantId, actividadId: { in: ids } } }),
    ]);
    const fotos = sueltas + pasos.reduce((s, p) => s + (p.entryPhotoUrl ? 1 : 0) + (p.evidencePhotos?.length ?? 0), 0);
    const materiales = new Map<number, { nombre: string; cantidad: number; unidad: string | null }>();
    for (const m of salidas) {
      const prev = materiales.get(m.productId);
      const cantidad = Number(m.quantity) || 0;
      if (prev) prev.cantidad += cantidad;
      else materiales.set(m.productId, { nombre: m.product?.name ?? 'material', cantidad, unidad: m.product?.unitName ?? null });
    }
    return {
      equipos: equipos.map((e) => ({ familia: e.familia, nombre: e.nombre, cantidad: e.cantidad, metros: metrosDe(e.valores) })),
      materiales: [...materiales.values()],
      fotos,
    };
  }

  /** El párrafo de apertura: memoria de 6 h, IA si hay cupo y si no, reglas. */
  private async parrafo(
    tenantId: number,
    tema: string,
    periodo: string,
    filas: ActividadResumen[],
    logros: Logros,
    ia: { permitir: () => boolean },
  ): Promise<{ parrafo: string; conIA: boolean }> {
    const porReglas = parrafoPorReglas(tema, periodo, cifrasDe(filas), logros);
    if (filas.length < 3 || !this.claude.disponible()) return { parrafo: porReglas, conIA: false };
    const huella = `${tenantId}:${huellaDe(tema, periodo, filas, logros)}`;
    const memo = this.parrafos.get(huella);
    if (memo && Date.now() - memo.at < 6 * 3600 * 1000) return { parrafo: memo.texto, conIA: true };
    if (!ia.permitir()) return { parrafo: porReglas, conIA: false };
    try {
      const { datos } = await this.claude.json<{ parrafo: string }>({
        proceso: 'nexi-informe',
        companyId: tenantId,
        sistema: [PROMPT_RESUMEN],
        usuario: entradaParaIA(tema, periodo, filas, new Date(), logros),
        esquema: ESQUEMA_RESUMEN,
        modelo: process.env.NEXI_MODELO_INFORME || 'claude-haiku-5-5',
        esfuerzo: 'low',
        pensar: false,
        maxTokens: 300,
        timeoutMs: 10_000,
        reintentos: 1,
      });
      const texto = String(datos?.parrafo ?? '')
        .replace(/[*_`#>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 700);
      if (texto.length < 40) return { parrafo: porReglas, conIA: false };
      this.parrafos.set(huella, { texto, at: Date.now() });
      if (this.parrafos.size > 500) this.parrafos.delete(this.parrafos.keys().next().value as string);
      return { parrafo: texto, conIA: true };
    } catch (e) {
      this.logger.warn(`párrafo con IA no salió: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
      return { parrafo: porReglas, conIA: false };
    }
  }

  /** Un canal suyo (es miembro), no directo, por nombre. Exacto primero; si hay varios, pide el nombre completo. */
  private async canalPorNombre(userId: number, tenantId: number, nombre: string): Promise<{ id: number; nombre: string } | { error: string }> {
    const canales = await this.prisma.chatChannel.findMany({
      where: { companyId: tenantId, isArchived: false, kind: { not: 'DIRECT' }, members: { some: { userId } } },
      select: { id: true, name: true, slug: true },
      take: 300,
    });
    const buscado = normalizarTexto(nombre);
    const exacto = canales.filter((c) => normalizarTexto(c.name) === buscado || normalizarTexto(c.slug ?? '') === buscado);
    const parecidos = exacto.length ? exacto : canales.filter((c) => normalizarTexto(c.name).includes(buscado));
    if (parecidos.length === 1) return { id: parecidos[0]!.id, nombre: parecidos[0]!.name };
    if (!parecidos.length) return { error: `No encontré un chat «${nombre}» donde estés: no lo compartí ahí.` };
    return { error: `Hay varios chats que se parecen a «${nombre}» (${parecidos.slice(0, 4).map((c) => `#${c.name}`).join(', ')}): dime cuál.` };
  }

  /** Una persona activa de la empresa por nombre (todas las palabras). Si hay varias, pide el nombre completo. */
  private async personaPorNombre(userId: number, tenantId: number, nombre: string): Promise<{ id: number; nombre: string } | { error: string }> {
    const gente = await this.prisma.user.findMany({
      where: { isActive: true, id: { not: userId }, companyMemberships: { some: { companyId: tenantId } } },
      select: { id: true, nombre: true },
      take: 1000,
    });
    const palabras = normalizarTexto(nombre).split(' ').filter((p) => p.length > 1);
    const hallados = gente.filter((g) => {
      const n = normalizarTexto(g.nombre);
      return palabras.every((p) => n.split(' ').some((x) => x.startsWith(p)));
    });
    if (hallados.length === 1) return { id: hallados[0]!.id, nombre: hallados[0]!.nombre ?? nombre };
    if (!hallados.length) return { error: `No encontré a «${nombre}» en la empresa: no se lo mandé.` };
    return { error: `Hay ${hallados.length} personas que se llaman «${nombre}» (${hallados.slice(0, 3).map((h) => h.nombre).join(', ')}): dime el nombre completo.` };
  }
}

// ─────────────────────────── reglas pequeñas ───────────────────────────

function sinArchivo(texto: string): ResultadoAccion {
  return { texto, archivo: null, sugerencias: [], conIA: false };
}

/** Sin destino: en su chat privado se queda ahí; en un grupo también va solo a quien lo pidió (nunca se publica solo). */
export function destinosEfectivos(destinos: DestinoPdf[], origen: Origen): DestinoPdf[] {
  return destinos
    .map((d) => (d.tipo === 'aqui' && !origen.canalId ? ({ tipo: 'privado' } as const) : d))
    .filter((d, i, xs) => xs.findIndex((x) => JSON.stringify(x) === JSON.stringify(d)) === i);
}

function sugerenciasTras(destinos: DestinoPdf[], origen: Origen): string[] {
  const s: string[] = [];
  if (origen.canalId && !destinos.some((d) => d.tipo === 'aqui')) s.push('Compártelo aquí');
  if (!destinos.some((d) => d.tipo === 'mis-documentos')) s.push('Guárdalo en mis documentos');
  return s;
}

/** El tema como lo escribieron en el sistema («IPADE Santa Fe»): el proyecto o sitio más repetido que lo contiene. */
export function nombreBonito(tema: string, filas: ActividadResumen[]): string {
  const buscado = normalizarTexto(tema);
  const cuenta = new Map<string, number>();
  for (const a of filas) {
    for (const x of [a.proyecto, a.sitio]) if (x && normalizarTexto(x).includes(buscado)) cuenta.set(x, (cuenta.get(x) ?? 0) + 1);
  }
  const mejor = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (mejor && mejor.length <= 60) return mejor;
  return tema.length <= 6 ? tema.toUpperCase() : tema.replace(/\b\p{L}/gu, (l) => l.toUpperCase());
}

/** Si todas las actividades son de un mismo proyecto, el documento se liga a él. */
function proyectoUnico(filas: Array<{ projectId: number | null }>): number | null {
  const ids = new Set(filas.map((f) => f.projectId));
  return ids.size === 1 ? ([...ids][0] ?? null) : null;
}

function diaCompacto(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(d).replace(/-/g, '');
}

/** Metros de un renglón de cableado: la suma de `metros` que el técnico llenó por unidad. */
export function metrosDe(valores: unknown): number {
  if (!Array.isArray(valores)) return 0;
  let total = 0;
  for (const v of valores) {
    const m = v && typeof v === 'object' ? Number((v as Record<string, unknown>).metros) : NaN;
    if (Number.isFinite(m) && m > 0) total += m;
  }
  return total;
}
