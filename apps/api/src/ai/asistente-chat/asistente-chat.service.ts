import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { soloSuAsistencia } from '../../common/rbac/solo-lo-suyo.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { isNonEmployeeEmail } from '../../common/platform-accounts.js';
import { workDateColumn, workDateKey } from '../../common/time/workday.js';
import { OPEN_ACTIVITY_WHERE } from '../../activities/activity-status.js';
import { isChainTopAuthority } from '../../activities/activity-superiors.js';
import { ChatService } from '../../chat/chat.service.js';
import { LigasService, type ActorLiga } from '../../chat/ligas/ligas.service.js';
import { rutaDeLiga } from '../../chat/ligas/ligas.js';
import { ClaudeService } from '../claude/claude.service.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import { AsistenteActividadesService } from '../asistente/asistente-actividades.service.js';
import { TEMAS_AYUDA } from './ayuda-core.js';
import { puedeAsignarConIa } from '../asistente/quien-asigna.js';
import {
  ayudaSegunPerfil,
  bienvenidaDe,
  paraEmpezar,
  perfilDeUso,
  perfilParaIA,
  sugerenciasDe,
  textoDeAyuda,
  type PerfilDeUso,
} from './perfil-de-uso.js';
import { detectarIntencion, type CuandoPendientes, type Intencion } from './intenciones.js';
import {
  LARGO_PREGUNTA,
  UMBRAL_PREGUNTA_LARGA,
  limpiarSalida,
  limpiarSalidaV2,
  peticionAsistenteChat,
  peticionAsistenteV2,
  type BaseRespuesta,
  type ModoAsistente,
  type SalidaAsistenteChat,
  type SalidaAsistenteV2,
} from './asistente-chat-ia.js';
import { preguntaLimpia } from './texto.js';
import { ROLES } from '../../common/rbac/roles.v2.js';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { AsistenteMemoriaService } from './asistente-memoria.service.js';
import { AsistenteConocimientoService } from './asistente-conocimiento.service.js';
import { audienciasDe, type Audiencia } from './conocimiento.js';
import { TURNOS_DE_MEMORIA, transcripcion, type Turno } from './conversacion.js';
import { destinoEnGrupo, foliosComoLigas } from './destino-respuesta.js';
import { SoporteService } from './soporte/soporte.service.js';
import { CONTROLES_PROTEGIDOS } from './soporte/controles-protegidos.js';
import { NexiAccionesService } from './acciones/nexi-acciones.service.js';

export type PropuestaChat = {
  resumen: string;
  titulo: string;
  responsable: string | null;
  cuando: string | null;
  faltantes: string[];
  avisos: string[];
  /** Cuerpo listo para `POST /activities` (la web lo manda solo si la persona confirma). */
  payload: Record<string, unknown>;
};

export type RespuestaAsistenteChat = {
  intencion: Intencion['tipo'];
  /** `codigo`: lo contestaron las reglas y la base, sin IA. `ia`: lo contestó Claude. */
  fuente: 'codigo' | 'ia';
  /** Markdown del chat: ligas `[…](/erp/…)` que la web pinta como tarjetas. */
  texto: string;
  /** Preguntas que se pueden mandar con un toque. */
  sugerencias: string[];
  /** «Asígnale a…»: propuestas que la persona confirma antes de crear nada. */
  accion: { tipo: 'crear-actividades'; propuestas: PropuestaChat[] } | null;
  // ── Desde el 16-12-2026 (chat privado y grupos). Solo vienen cuando se pide con `modo`; una app anterior no los recibe.
  /** Id de la respuesta en la conversación privada (`null` si no se guardó). */
  id?: number | null;
  /** En un grupo: la respuesta se publicó en el canal (viene en `mensaje`). */
  publicado?: boolean;
  /** Solo la ve quien preguntó. */
  privado?: boolean;
  /** Por qué no se publicó en el grupo, para pintarlo junto a la respuesta. */
  aviso?: string | null;
  /** El mensaje publicado en el grupo, igual que llega por el socket. */
  mensaje?: unknown;
  /** A quién preguntarle cuando el asistente no tiene el dato (abre un mensaje directo). */
  contacto?: { id: number; nombre: string; motivo: 'jefe' | 'rh' } | null;
  /** De dónde salió una respuesta de la IA: la plataforma, los textos de la empresa, el oficio o sus datos. */
  base?: BaseRespuesta | null;
  /** Un archivo que hizo Nexi (el PDF de un informe). Desde el 19-12-2026; las apps anteriores ven la liga en `texto`. */
  archivo?: { url: string; nombre: string } | null;
};

/** Con qué se contesta: `modo` nulo es una app anterior (respuesta privada, sin guardar, IA de la versión 1). */
type Contexto = { modo: ModoAsistente | null; previos: Turno[]; canalId?: number | null };
const SIN_MODO: Contexto = { modo: null, previos: [] };

/** Dónde puede estar encendido el asistente (Parámetros › Asistente › «Dónde contesta»). */
export type LugarAsistente = 'privado' | 'grupos' | 'publico';

/** Preguntas largas al modelo grande, por persona y día. Pasado el tope contesta el modelo chico. */
const TOPE_LARGAS_POR_PERSONA = 5;

const AVISO_SISTEMA = 'Solo tú ves este aviso.';

const FUERA_DE_TEMA =
  'Solo te ayudo con NEXARA: actividades, asistencia, cotizaciones, clientes, proyectos, viáticos, reuniones y el chat. Pregúntame algo de eso.';

/** Por persona y día: las preguntas abiertas que van a la IA (lo demás no tiene tope). Lo ajusta Parámetros. */
const TOPE_IA_POR_PERSONA = 20;

const SIN_CUPO =
  'Por hoy se acabaron las preguntas abiertas. Las comunes siguen funcionando: tus pendientes, quién está en jornada, tu asistencia, un folio o «¿cómo hago…?».';
const SIN_DATO = 'No tengo ese dato; pregúntale a tu jefe o a Recursos Humanos.';

type Actor = ActorLiga & { nombre?: string | null; email?: string | null; roleKey?: string | null };

/**
 * Asistente NEXARA del chat interno. Tres formas de preguntarle (`modo`):
 *   - `privado`: su chat fijado. La conversación se guarda y solo la ve esa persona (ni su jefe por supervisión).
 *   - `grupo`: lo arroban en un canal. Se publica lo que todos pueden ver; lo que sale de los datos de quien
 *     pregunta, las acciones y los avisos van solo a esa persona.
 *   - sin modo (apps anteriores): responde solo a quien pregunta y nada se publica ni se guarda.
 * Las reglas contestan primero con la base y los permisos de quien pregunta; la IA es solo para lo demás.
 */
@Injectable()
export class AsistenteChatService {
  private readonly logger = new Logger('AsistenteChat');
  private readonly usoIA = new Map<string, number>();
  private readonly conteo = new Map<string, { codigo: number; ia: number; porIntencion: Record<string, number> }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly ligas: LigasService,
    private readonly claude: ClaudeService,
    private readonly asistenteActividades: AsistenteActividadesService,
    private readonly memoria: AsistenteMemoriaService,
    private readonly conocimiento: AsistenteConocimientoService,
    private readonly parametros: ParametrosService,
    private readonly soporte: SoporteService,
    private readonly acciones: NexiAccionesService,
  ) {}

  /** Cuántas respondió el código y cuántas la IA hoy (para medir que la IA sea la excepción). */
  async estado(user: Actor, companyId?: number | null) {
    const dia = workDateKey(new Date());
    const tenantId = companyId != null && companyId > 0 ? companyId : null;
    const lugares = tenantId ? await this.lugares(tenantId) : new Set<LugarAsistente>(['grupos']);
    const perfil = tenantId ? await this.perfilDeUsoDe(user, tenantId) : null;
    const tope = tenantId ? await this.topePersona(tenantId) : TOPE_IA_POR_PERSONA;
    const usadas = tenantId ? (this.usoIA.get(`${tenantId}:${user.id}:${dia}`) ?? 0) : 0;
    const hoy = [...this.conteo.entries()].filter(([k]) => k.endsWith(`:${dia}`)).map(([, v]) => v);
    const total = hoy.reduce(
      (acc, v) => {
        acc.codigo += v.codigo;
        acc.ia += v.ia;
        for (const [k, n] of Object.entries(v.porIntencion)) acc.porIntencion[k] = (acc.porIntencion[k] ?? 0) + n;
        return acc;
      },
      { codigo: 0, ia: 0, porIntencion: {} as Record<string, number> },
    );
    return {
      disponible: true,
      ia: this.claude.disponible(),
      /** El chat privado «Asistente NEXARA» (fijado arriba del chat). */
      privado: lugares.has('privado'),
      /** `@Asistente` en cualquier grupo, con respuesta a la vista del grupo. */
      grupos: lugares.has('grupos'),
      /** Preguntas abiertas (las que van a la IA) que le quedan hoy a esta persona. */
      tope,
      restantes: Math.max(0, tope - usadas),
      /** Preguntas de un toque al abrirlo, según lo que hace quien entra (18-12-2026; las apps anteriores no lo leen). */
      paraEmpezar: paraEmpezar(perfil),
      bienvenida: bienvenidaDe(perfil),
      ...(isChainTopAuthority(user) ? { hoy: total } : {}),
    };
  }

  /** Dónde está encendido (Parámetros). Una clave desconocida no enciende nada. */
  async lugares(tenantId: number): Promise<Set<LugarAsistente>> {
    const crudo = await this.parametros.texto('asistente.donde', tenantId);
    const validos: LugarAsistente[] = ['privado', 'grupos', 'publico'];
    return new Set(
      String(crudo ?? '')
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .filter((x): x is LugarAsistente => (validos as string[]).includes(x)),
    );
  }

  private async topePersona(tenantId: number): Promise<number> {
    const n = Math.trunc(Number(await this.parametros.numero('asistente.tope_persona_dia', tenantId)));
    return Number.isFinite(n) && n > 0 ? n : TOPE_IA_POR_PERSONA;
  }

  private async exigirEncendido(tenantId: number, lugar: LugarAsistente) {
    if ((await this.lugares(tenantId)).has(lugar)) return;
    throw new BadRequestException(
      lugar === 'privado'
        ? 'El chat privado del asistente está apagado. Lo enciende dirección en Parámetros.'
        : 'El asistente está apagado en los grupos. Lo enciende dirección en Parámetros.',
    );
  }

  async responder(
    user: Actor,
    companyId: number | null | undefined,
    body: { texto?: unknown; channelId?: unknown; modo?: unknown },
  ): Promise<RespuestaAsistenteChat> {
    const tenantId = requireCompanyId(companyId);
    const modo: ModoAsistente | null = body?.modo === 'privado' || body?.modo === 'grupo' ? body.modo : null;
    const pregunta = preguntaLimpia(String(body?.texto ?? '')).slice(0, modo ? LARGO_PREGUNTA[modo] : 600);
    let respuesta: RespuestaAsistenteChat;
    if (modo === 'privado') {
      await this.exigirEncendido(tenantId, 'privado');
      respuesta = await this.enPrivado(pregunta, user, tenantId);
    } else {
      // Con mención en un canal: el de la versión nueva publica (`grupo`); una app anterior, sin `modo`, recibe la
      // respuesta en privado como siempre. Las dos piden lo mismo: el canal es de su empresa y la persona es miembro.
      await this.exigirEncendido(tenantId, 'grupos');
      const canal = await this.asegurarCanal(Number(body?.channelId), user.id, tenantId);
      respuesta =
        modo === 'grupo'
          ? await this.enGrupo(pregunta, user, tenantId, canal.id)
          : await this.contestar(detectarIntencion(pregunta), pregunta, user, tenantId, SIN_MODO);
    }
    this.contar(tenantId, respuesta);
    return respuesta;
  }

  /** El canal es de su empresa, está vivo y la persona es miembro (no basta verlo por supervisión). */
  private async asegurarCanal(channelId: number, userId: number, tenantId: number) {
    if (!Number.isInteger(channelId) || channelId <= 0) {
      throw new BadRequestException('Falta el canal donde se mencionó al asistente.');
    }
    const canal = await this.prisma.chatChannel.findFirst({
      where: { id: channelId, companyId: tenantId, isArchived: false },
      select: { id: true, members: { where: { userId }, select: { userId: true }, take: 1 } },
    });
    if (!canal) throw new BadRequestException('Ese canal no existe o está archivado.');
    if (!canal.members.length) throw new BadRequestException('El asistente te contesta en los canales donde eres miembro.');
    return canal;
  }

  // ─────────────────────────── chat privado y grupos ───────────────────────────

  /** El chat privado «Asistente NEXARA»: pregunta y respuesta quedan guardadas, solo para esa persona. */
  private async enPrivado(pregunta: string, user: Actor, tenantId: number): Promise<RespuestaAsistenteChat> {
    if (!pregunta) throw new BadRequestException('Escribe tu pregunta.');
    const intencion = detectarIntencion(pregunta);
    // La conversación solo se lee cuando hace falta: las reglas contestan sin contexto.
    const previos = intencion.tipo === 'ia' ? await this.memoria.recientes(tenantId, user.id, TURNOS_DE_MEMORIA) : [];
    const respuesta = await this.contestar(intencion, pregunta, user, tenantId, { modo: 'privado', previos });
    const guardado = await this.memoria.guardarIntercambio(tenantId, user.id, {
      pregunta,
      respuesta: respuesta.texto,
      fuente: respuesta.fuente,
      intencion: respuesta.intencion,
      canalId: null,
    });
    return { ...respuesta, id: guardado.respuestaId, privado: true, publicado: false, aviso: null };
  }

  /**
   * `@Asistente` en un grupo. Se publica lo que todos pueden ver (uso de la plataforma, textos para todo el personal,
   * folios como liga sin datos). Lo que sale de los datos de quien pregunta y las acciones van solo a esa persona y
   * quedan en su chat privado. Un aviso (fuera de tema, IA caída, tope) no ensucia el grupo ni se guarda.
   */
  private async enGrupo(pregunta: string, user: Actor, tenantId: number, canalId: number): Promise<RespuestaAsistenteChat> {
    const intencion = detectarIntencion(pregunta);
    const respuesta =
      intencion.tipo === 'folios'
        ? await this.foliosEnGrupo(user, tenantId, intencion.folios)
        : await this.contestar(intencion, pregunta, user, tenantId, { modo: 'grupo', previos: [], canalId });
    const esAviso =
      respuesta.intencion === 'fuera-de-tema' ||
      (respuesta.intencion === 'ia' && (respuesta.fuente === 'codigo' || respuesta.texto === FUERA_DE_TEMA));
    if (esAviso) return { ...respuesta, id: null, publicado: false, privado: true, aviso: AVISO_SISTEMA, contacto: null };
    // El destino sale de lo que se contestó: el seguimiento de un reporte llega como pregunta abierta y es privado.
    const destino = destinoEnGrupo(respuesta.intencion);
    if (!destino.publicar) {
      const guardado = await this.memoria.guardarIntercambio(tenantId, user.id, {
        pregunta,
        respuesta: respuesta.texto,
        fuente: respuesta.fuente,
        intencion: respuesta.intencion,
        canalId,
      });
      return { ...respuesta, id: guardado.respuestaId, publicado: false, privado: true, aviso: destino.aviso };
    }
    const mensaje = await this.chat.publicarComoAsistente(canalId, user.id, respuesta.texto, tenantId);
    return { ...respuesta, id: null, publicado: true, privado: false, aviso: null, contacto: null, sugerencias: [], mensaje };
  }

  /** En un grupo el folio va como liga sola: la tarjeta la arma el cliente de cada quien con sus permisos. */
  private async foliosEnGrupo(user: Actor, tenantId: number, folios: string[]): Promise<RespuestaAsistenteChat> {
    const refs = folios.map((f) => `folio:${f}`);
    const tarjetas = await this.ligas.resolver(user, tenantId, refs);
    // Solo los que quien pregunta sí alcanza: un folio ajeno no se confirma delante del grupo.
    const ligas = refs.flatMap((ref, i) => {
      const t = tarjetas[ref];
      return t && t.acceso && t.href ? [{ folio: t.folio ?? folios[i], href: t.href }] : [];
    });
    return { intencion: 'folios', fuente: 'codigo', texto: foliosComoLigas(ligas), sugerencias: [], accion: null };
  }

  private contar(tenantId: number, r: RespuestaAsistenteChat) {
    const clave = `${tenantId}:${workDateKey(new Date())}`;
    const c = this.conteo.get(clave) ?? { codigo: 0, ia: 0, porIntencion: {} };
    c[r.fuente] += 1;
    c.porIntencion[r.intencion] = (c.porIntencion[r.intencion] ?? 0) + 1;
    this.conteo.set(clave, c);
    for (const k of this.conteo.keys()) if (!k.endsWith(`:${workDateKey(new Date())}`)) this.conteo.delete(k);
  }

  private async contestar(
    intencion: Intencion,
    pregunta: string,
    user: Actor,
    tenantId: number,
    ctx: Contexto = SIN_MODO,
  ): Promise<RespuestaAsistenteChat> {
    // Lo que su puesto hace y no hace: decide las respuestas de «cómo se hace», las sugerencias y lo que sabe la IA.
    const perfil = await this.perfilDeUsoDe(user, tenantId);
    const de = (texto: string, sugerencias = sugerenciasDe(perfil)): RespuestaAsistenteChat => ({
      intencion: intencion.tipo,
      fuente: 'codigo',
      texto,
      sugerencias,
      accion: null,
    });
    // «Sí la registré, a las 8:50»: si la persona tiene un reporte abierto de hace minutos, esto lo continúa.
    if (intencion.tipo === 'ia' || intencion.tipo === 'mi-asistencia') {
      // Si esa búsqueda falla, la pregunta de siempre se contesta igual.
      const sigue = await this.soporte.seguimiento(user, tenantId, pregunta).catch((e) => this.sinSoporte('seguimiento', e));
      if (sigue) return { intencion: 'reporte-falla', fuente: 'codigo', texto: sigue.texto, sugerencias: [], accion: null };
    }
    switch (intencion.tipo) {
      case 'saludo':
        return de(`¡Hola${user.nombre ? `, ${user.nombre.split(' ')[0]}` : ''}! ¿En qué te ayudo con NEXARA?`);
      case 'gracias':
        return de('¡Con gusto! Aquí sigo si necesitas algo más.', []);
      case 'capacidades':
        return de(
          [
            ctx.modo === 'grupo'
              ? 'Te ayudo con NEXARA. En un grupo contesto a la vista de todos lo que es de todos; lo tuyo te lo contesto solo a ti:'
              : 'Te ayudo con NEXARA aquí mismo (solo tú ves mis respuestas):',
            ...(perfil?.sinActividades ? [] : ['• Tus pendientes de hoy, de mañana o los vencidos.']),
            ...(perfil && !perfil.conEquipo
              ? []
              : [perfil ? '• Quién está en jornada o quién no ha checado.' : '• Quién está en jornada o quién no ha checado (si tienes equipo).']),
            ...(perfil?.sinChecador ? [] : ['• Tu asistencia de hoy.']),
            '• El estado de una actividad o cotización: escribe su folio (AN-0351, NEX-…).',
            '• Cómo hacer algo o dónde está: «¿cómo pido viáticos?», «¿dónde veo mis retardos?».',
            '• Si algo te falló («registré mi entrada y no se ve»), lo reviso contra los registros, te digo qué pasó y lo dejo anotado en soporte.',
            '• Informes en PDF de lo trabajado en un cliente, proyecto o sitio, y los comparto donde me digas: «haz un PDF de lo trabajado en IPADE este mes y compártelo aquí» (o «en privado», «en #obras», «a Raúl», «déjalo en mis documentos»).',
            '• Sugerencias para mejorar la plataforma: las anoto para quien la administra.',
            ...(ctx.modo ? ['• Dudas del trabajo: reglas de la empresa que estén escritas aquí y dudas técnicas de CCTV, accesos y redes.'] : []),
            ...(isChainTopAuthority(user) ? ['• Asignar trabajo: «asígnale a Raúl revisar las cámaras mañana a las 10» (te pido confirmación).'] : []),
          ].join('\n'),
        );
      case 'fuera-de-tema':
        return de(FUERA_DE_TEMA);
      case 'ayuda':
        return de(textoDeAyuda(ayudaSegunPerfil(intencion.temaId, perfil)), []);
      case 'pendientes':
        return de(await this.pendientes(user, tenantId, intencion.cuando, perfil));
      case 'jornada':
        return de(await this.jornada(user, tenantId, intencion.ver), ['Mis pendientes de hoy', '¿Quién no ha checado?']);
      case 'mi-asistencia':
        return de(await this.miAsistencia(user, tenantId), ['Mis pendientes de hoy']);
      case 'folios':
        return de(await this.folios(user, tenantId, intencion.folios), []);
      case 'asignar':
        return this.asignar(pregunta, user, tenantId, perfil);
      case 'reporte-falla':
        // Sin poder leer los registros no hay veredicto: se dice tal cual, nunca «no hay nada tuyo».
        return de(
          (await this.soporte.reporte(user, tenantId, pregunta, intencion.reporte).catch((e) => this.sinSoporte('reporte', e)))?.texto ??
            'No pude revisar tus registros en este momento. Escríbemelo de nuevo en unos minutos; si urge, avísale a tu jefe para que no te afecte.',
          [],
        );
      case 'sugerencia': {
        const control = CONTROLES_PROTEGIDOS.find((c) => c.id === intencion.control) ?? null;
        return de(
          (await this.soporte.sugerencia(user, tenantId, pregunta, control).catch((e) => this.sinSoporte('sugerencia', e)))?.texto ??
            'No pude guardar tu sugerencia en este momento. Escríbemela de nuevo en unos minutos.',
          [],
        );
      }
      case 'documento':
      case 'compartir':
        return this.accionDocumento(intencion, user, tenantId, ctx);
      case 'ejemplo-cotizacion':
        return de(await this.ejemploCotizacion(user, tenantId), []);
      case 'ia':
      default:
        return ctx.modo
          ? this.conIAv2(pregunta, user, tenantId, ctx.modo, ctx.previos, perfil)
          : this.conIA(pregunta, user, tenantId, perfil);
    }
  }

  // ─────────────────────────── acciones de Nexi ───────────────────────────

  /** «Haz un PDF de lo trabajado en IPADE y compártelo aquí» / «compártelo en #obras» (sobre el último PDF). */
  private async accionDocumento(
    intencion: Extract<Intencion, { tipo: 'documento' | 'compartir' }>,
    user: Actor,
    tenantId: number,
    ctx: Contexto,
  ): Promise<RespuestaAsistenteChat> {
    const origen = { modo: ctx.modo, canalId: ctx.modo === 'grupo' ? (ctx.canalId ?? null) : null };
    const dia = workDateKey(new Date());
    const tope = await this.topePersona(tenantId);
    const r =
      intencion.tipo === 'documento'
        ? await this.acciones.informe(user, tenantId, intencion.pedido, origen, { permitir: () => this.registrarUsoIA(user, tenantId, dia, tope) })
        : await this.acciones.compartirUltimo(user, tenantId, intencion.destinos, origen);
    if (!r) {
      return {
        intencion: intencion.tipo,
        fuente: 'codigo',
        texto: 'No tengo un PDF reciente tuyo que compartir. Pídemelo así: «haz un PDF de lo trabajado en IPADE y compártelo aquí».',
        sugerencias: [],
        accion: null,
      };
    }
    return { intencion: intencion.tipo, fuente: r.conIA ? 'ia' : 'codigo', texto: r.texto, sugerencias: r.sugerencias, accion: null, archivo: r.archivo };
  }

  /** La cotización más reciente que su perfil puede abrir, como ejemplo (ahí está su PDF). */
  private async ejemploCotizacion(user: Actor, tenantId: number): Promise<string> {
    const ultimas = await this.prisma.cotizacion.findMany({
      where: { companyId: tenantId, deletedAt: null },
      orderBy: { issueDate: 'desc' },
      select: { id: true },
      take: 8,
    });
    const refs = ultimas.map((c) => rutaDeLiga.cotizacion(c.id));
    const tarjetas = refs.length ? await this.ligas.resolver(user, tenantId, refs) : {};
    const ref = refs.find((r) => tarjetas[r]?.acceso);
    if (!ref) return 'No tienes cotizaciones que puedas abrir. Si tu puesto cotiza, crea una en Cotizaciones › «Nueva» y su PDF sale con «Ver PDF».';
    const t = tarjetas[ref]!;
    return `Esta es la más reciente que puedes abrir; su PDF está en «Ver PDF» dentro de la cotización:\n[${t.folio ?? 'Cotización'} · ${t.titulo}](${t.href ?? ref})`;
  }

  /** Soporte no pudo leer o guardar: queda en el log del servidor y quien llama decide qué contestar. */
  private sinSoporte(paso: string, e: unknown): null {
    this.logger.warn(`soporte (${paso}) falló: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    return null;
  }

  // ─────────────────────────── consultas (sin IA) ───────────────────────────

  private async pendientes(user: Actor, tenantId: number, cuando: CuandoPendientes, perfil: PerfilDeUso | null): Promise<string> {
    const filas = await this.prisma.activityAssignee.findMany({
      where: { userId: user.id, retiradoAt: null, companyId: tenantId, activity: { ...OPEN_ACTIVITY_WHERE, companyId: tenantId } },
      select: {
        activity: {
          select: { id: true, anNumber: true, titulo: true, estatus: true, fechaMaxima: true, fechaEntregaEsperada: true },
        },
      },
      take: 200,
    });
    const ahora = new Date();
    const hoy = workDateKey(ahora);
    const manana = workDateKey(new Date(ahora.getTime() + 24 * 3600 * 1000));
    const unicas = [...new Map(filas.map((f) => [f.activity.id, f.activity])).values()];
    const conLimite = unicas.map((a) => {
      const limite = a.fechaMaxima ?? a.fechaEntregaEsperada ?? null;
      return { ...a, limite, dia: limite ? workDateKey(limite) : null };
    });
    const enRevision = (e: string) => /valid|revis/i.test(e);
    const elegidas = conLimite
      .filter((a) => {
        if (cuando === 'hoy') return a.dia === hoy;
        if (cuando === 'manana') return a.dia === manana;
        if (cuando === 'vencidas') return Boolean(a.limite && a.limite < ahora && !enRevision(a.estatus));
        return true;
      })
      .sort((a, b) => (a.limite?.getTime() ?? Infinity) - (b.limite?.getTime() ?? Infinity));

    const que = { hoy: 'para hoy', manana: 'para mañana', vencidas: 'vencidas', todas: 'abiertas' }[cuando];
    if (!elegidas.length) {
      if (perfil?.sinActividades) {
        return perfil.conEquipo
          ? 'No llevas actividades propias: lo tuyo es lo que espera tu revisión y el día de tu equipo.\n[Abrir Por revisar](/erp/pizarra?vista=revision)\n[Abrir Hoy del equipo](/erp/pizarra?vista=equipo)'
          : 'No llevas actividades propias, así que no tienes pendientes en Actividades.';
      }
      const extra = isChainTopAuthority(user)
        ? '\nTu bandeja como CEO es lo que espera revisión: [Por revisar](/erp/pizarra?vista=revision)'
        : '\n[Abrir Mías](/erp/pizarra?vista=mias)';
      return `No tienes actividades ${que} a tu nombre.${extra}`;
    }
    const hora = (d: Date) =>
      d.toLocaleString('es-MX', {
        timeZone: 'America/Mexico_City',
        ...(workDateKey(d) === hoy ? {} : { day: 'numeric', month: 'short' }),
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    const lineas = elegidas.slice(0, 8).map((a) => {
      const limite = a.limite ? ` — ${a.limite < ahora && !enRevision(a.estatus) ? 'venció' : 'límite'} ${hora(a.limite)}` : '';
      return `• [${a.anNumber} · ${a.titulo}](${rutaDeLiga.actividad(a.id)}) · ${a.estatus}${limite}`;
    });
    const resto = elegidas.length > 8 ? `\n…y ${elegidas.length - 8} más.` : '';
    return `Tienes ${elegidas.length} ${elegidas.length === 1 ? 'actividad' : 'actividades'} ${que}:\n${lineas.join('\n')}${resto}\n[Abrir Mías](/erp/pizarra?vista=mias)`;
  }

  private async jornada(user: Actor, tenantId: number, ver: 'en-jornada' | 'sin-entrada'): Promise<string> {
    const alcance = await this.chat.resolveChatScope(user.id, tenantId);
    const todo = Boolean(user.isSuperAdmin) || alcance.isOmniscient;
    if (soloSuAsistencia(user) || (!todo && !alcance.reportIds.length)) {
      return 'Quién está en jornada lo ven el CEO y los jefes con equipo. Tu propia jornada: escribe «mi asistencia».';
    }
    const hoy = workDateColumn(new Date());
    const personas = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId: tenantId } },
        ...(todo ? {} : { id: { in: alcance.reportIds } }),
      },
      select: { id: true, nombre: true, email: true },
      orderBy: { nombre: 'asc' },
    });
    const equipo = personas.filter((p) => p.id !== user.id && !isNonEmployeeEmail(p.email) && !isChainTopAuthority(p));
    const checadas = await this.prisma.attendance.findMany({
      where: { companyId: tenantId, workDate: hoy, userId: { in: equipo.map((p) => p.id) } },
      select: { userId: true, type: true, timestamp: true },
    });
    const entrada = new Map<number, Date>();
    const salio = new Set<number>();
    for (const c of checadas) {
      if (c.type === 'entrada') entrada.set(c.userId, c.timestamp);
      if (c.type === 'salida') salio.add(c.userId);
    }
    const hora = (d: Date) =>
      d.toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false });
    const enJornada = equipo.filter((p) => entrada.has(p.id) && !salio.has(p.id));
    const sinEntrada = equipo.filter((p) => !entrada.has(p.id));
    const resumen = `${enJornada.length} en jornada · ${equipo.filter((p) => salio.has(p.id)).length} ya salieron · ${sinEntrada.length} sin checar.`;
    const lista =
      ver === 'en-jornada'
        ? enJornada.slice(0, 15).map((p) => `• ${p.nombre} — entró ${hora(entrada.get(p.id)!)}`)
        : sinEntrada.slice(0, 15).map((p) => `• ${p.nombre}`);
    const total = ver === 'en-jornada' ? enJornada.length : sinEntrada.length;
    const titulo = ver === 'en-jornada' ? 'En jornada ahora' : 'Sin checar entrada hoy';
    const resto = total > 15 ? `\n…y ${total - 15} más.` : '';
    return `${resumen}\n${total ? `${titulo}:\n${lista.join('\n')}${resto}` : `${titulo}: nadie.`}\n[Abrir Asistencias](/erp/asistencias)`;
  }

  private async miAsistencia(user: Actor, tenantId: number): Promise<string> {
    const hoy = workDateKey(new Date());
    const ref = rutaDeLiga.asistencia(user.id, hoy);
    const tarjetas = await this.ligas.resolver(user, tenantId, [ref]);
    const t = tarjetas[ref];
    if (!t || !t.acceso) return `No encontré tu asistencia de hoy.\n[Abrir Asistencias](/erp/asistencias)`;
    const detalle = t.detalle.length ? ` ${t.detalle.join(' · ')}.` : '';
    return `Hoy: ${t.estado}.${detalle}\n[Asistencia · ${t.titulo} · ${t.folio}](${ref})`;
  }

  private async folios(user: Actor, tenantId: number, folios: string[]): Promise<string> {
    const refs = folios.map((f) => `folio:${f}`);
    const tarjetas = await this.ligas.resolver(user, tenantId, refs);
    const lineas = refs.map((ref, i) => {
      const t = tarjetas[ref];
      if (!t) return `• ${folios[i]}: no lo encontré.`;
      if (!t.acceso) return `• ${folios[i]}: ${t.motivo === 'Sin acceso' ? 'no tienes acceso a ese registro' : 'no lo encontré'}.`;
      const detalle = t.detalle.length ? ` · ${t.detalle.join(' · ')}` : '';
      const monto = t.monto
        ? ` · ${new Intl.NumberFormat('es-MX', { style: 'currency', currency: t.monto.moneda || 'MXN' }).format(t.monto.total)}`
        : '';
      return `• [${t.folio ?? folios[i]} · ${t.titulo}](${t.href}) — ${t.estado ?? 'sin estado'}${detalle}${monto}`;
    });
    return lineas.join('\n');
  }

  // ─────────────────────────── acciones ───────────────────────────

  /** «Asígnale a…»: reusa el asistente de actividades (el del CEO) y no crea nada sin confirmar. */
  private async asignar(pregunta: string, user: Actor, tenantId: number, perfil: PerfilDeUso | null): Promise<RespuestaAsistenteChat> {
    const base = { intencion: 'asignar' as const, sugerencias: [] as string[] };
    if (!isChainTopAuthority(user)) {
      // Lo que sí puede hacer según su puesto: asignar en Actividades, darse trabajo a sí mismo o ninguno de los dos.
      return {
        ...base,
        fuente: 'codigo',
        texto: `Asignar desde este chat es solo del CEO. ${textoDeAyuda(ayudaSegunPerfil('asignar', perfil))}`,
        accion: null,
      };
    }
    if (!this.claude.disponible()) {
      return { ...base, fuente: 'codigo', texto: 'La IA no está disponible ahora: usa «Asignar» en Mi equipo.', accion: null };
    }
    let r: Awaited<ReturnType<AsistenteActividadesService['interpretar']>>;
    try {
      r = await this.asistenteActividades.interpretar(pregunta, user, tenantId, { privado: true });
    } catch (e) {
      // Un 503 de IA (llave caída, corte, presupuesto, tope) ya trae su frase en español: se contesta en el chat en
      // lugar de dejar que el error llegue al cliente. Cualquier otro error es un fallo de verdad y se relanza.
      if (!(e instanceof ServiceUnavailableException)) throw e;
      this.logger.warn(`[chat-asistente] asignar sin respuesta de la IA: ${e.message}`);
      return { ...base, fuente: 'codigo', texto: e.message, accion: null };
    }
    const fecha = (iso: unknown) =>
      typeof iso === 'string' && iso
        ? new Date(iso).toLocaleString('es-MX', {
            timeZone: 'America/Mexico_City',
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })
        : null;
    const propuestas: PropuestaChat[] = r.propuestas.map((p) => ({
      resumen: p.resumen,
      titulo: p.titulo,
      responsable: p.responsable?.nombre ?? p.textoResponsable ?? null,
      cuando: fecha(p.payload?.fechaInicio) ?? fecha(p.fechaInicio),
      faltantes: p.faltantes ?? [],
      avisos: p.avisos ?? [],
      payload: p.payload,
    }));
    const texto = propuestas.length
      ? `Te propongo ${propuestas.length === 1 ? 'esta actividad' : `estas ${propuestas.length} actividades`}. Revisa y confirma; nada se crea sin tu OK.`
      : (r.aclaracion ?? 'No encontré qué asignar: dime qué hay que hacer y quién.');
    return { ...base, fuente: 'ia', texto, accion: propuestas.length ? { tipo: 'crear-actividades', propuestas } : null };
  }

  // ─────────────────────────── IA (lo que el código no resolvió) ───────────────────────────

  /** Cuenta una pregunta abierta contra el cupo de la persona y el de la empresa (día de México). `false` = ya no hay. */
  private registrarUsoIA(
    user: Actor,
    tenantId: number,
    dia: string = workDateKey(new Date()),
    topePersona: number = TOPE_IA_POR_PERSONA,
  ): boolean {
    const persona = `${tenantId}:${user.id}:${dia}`;
    const empresa = `${tenantId}:*:${dia}`;
    const topeEmpresa = Math.max(1, Number(process.env.CHAT_ASISTENTE_TOPE_DIARIO) || 150);
    const usadasPersona = this.usoIA.get(persona) ?? 0;
    const usadasEmpresa = this.usoIA.get(empresa) ?? 0;
    if (usadasPersona >= topePersona || usadasEmpresa >= topeEmpresa) return false;
    for (const k of this.usoIA.keys()) if (!k.endsWith(`:${dia}`)) this.usoIA.delete(k);
    this.usoIA.set(persona, usadasPersona + 1);
    this.usoIA.set(empresa, usadasEmpresa + 1);
    return true;
  }

  /**
   * Devuelve el cupo de una pregunta que la IA no llegó a cobrar (clave caída, corte de la compuerta, presupuesto…): la
   * de la persona y la de la empresa, sin pasar de cero. `dia` es el mismo con el que se contó; si ese día ya se limpió
   * no hay nada que restar y no se crea nada.
   */
  private liberarUsoIA(user: Actor, tenantId: number, dia: string = workDateKey(new Date())): void {
    for (const clave of [`${tenantId}:${user.id}:${dia}`, `${tenantId}:*:${dia}`]) {
      const usadas = this.usoIA.get(clave);
      if (usadas !== undefined) this.usoIA.set(clave, Math.max(0, usadas - 1));
    }
  }

  private async conIA(pregunta: string, user: Actor, tenantId: number, perfil: PerfilDeUso | null): Promise<RespuestaAsistenteChat> {
    const base = { intencion: 'ia' as const, sugerencias: sugerenciasDe(perfil), accion: null };
    if (!this.claude.disponible()) {
      return { ...base, fuente: 'codigo', texto: 'Esa no la sé contestar sin la IA, y ahora no está disponible. Prueba con «¿qué puedes hacer?».' };
    }
    // El mismo día para contar y para devolver, aunque la llamada cruce la medianoche de México.
    const dia = workDateKey(new Date());
    if (!this.registrarUsoIA(user, tenantId, dia, await this.topePersona(tenantId))) {
      return { ...base, fuente: 'codigo', texto: SIN_CUPO };
    }
    let salida: SalidaAsistenteChat;
    try {
      const peticion = peticionAsistenteChat(pregunta, user.roleKey ?? null, perfilParaIA(perfil));
      const { datos } = await this.claude.json<SalidaAsistenteChat>({
        ...peticion,
        proceso: 'chat-asistente',
        companyId: tenantId,
        modelo: process.env.CHAT_ASISTENTE_MODELO || peticion.modelo,
      });
      salida = limpiarSalida(datos);
    } catch (e) {
      // Si la IA no llegó a cobrar (llave caída, corte de la compuerta…), la pregunta no gasta el cupo de la persona.
      // Solo se usa la clase de la excepción: el servicio de Claude no necesita métodos nuevos para esto.
      if (e instanceof IaNoDisponibleException && e.sinCosto) this.liberarUsoIA(user, tenantId, dia);
      const motivo = e instanceof ServiceUnavailableException ? e.message : 'La IA no respondió: intenta de nuevo.';
      this.logger.warn(`[chat-asistente] sin respuesta de la IA: ${motivo}`);
      return { ...base, fuente: 'codigo', texto: motivo };
    }
    if (salida.fueraDeTema) return { ...base, fuente: 'ia', intencion: 'ia', texto: FUERA_DE_TEMA };
    return {
      ...base,
      fuente: 'ia',
      texto: conTema(salida, perfil, 'No tengo esa información; pregúntale a tu jefe o a administración.'),
      sugerencias: [],
    };
  }

  // ─────────────────────────── IA del chat privado y de los grupos ───────────────────────────

  /** Las preguntas largas van al modelo grande hasta un tope por persona y día; pasado el tope contesta el chico. */
  private registrarLarga(user: Actor, tenantId: number, dia: string): boolean {
    const clave = `largas:${tenantId}:${user.id}:${dia}`;
    const usadas = this.usoIA.get(clave) ?? 0;
    if (usadas >= TOPE_LARGAS_POR_PERSONA) return false;
    this.usoIA.set(clave, usadas + 1);
    return true;
  }

  /**
   * Lo que su puesto hace en la plataforma (`perfil-de-uso.ts`), con las mismas reglas que las pantallas. Si la base no
   * contesta, `null`: el asistente da la respuesta general, como antes, en lugar de fallar.
   */
  private async perfilDeUsoDe(user: Actor, tenantId: number): Promise<PerfilDeUso | null> {
    try {
      const [alcance, asignaAOtros] = await Promise.all([
        this.chat.resolveChatScope(user.id, tenantId),
        puedeAsignarConIa(this.prisma, user),
      ]);
      return perfilDeUso(user, { alcance, asignaAOtros });
    } catch (e) {
      this.logger.warn(`perfil de uso sin leer; contesta lo general: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      return null;
    }
  }

  /**
   * Lo que el asistente sabe de quien pregunta: su puesto, su área, su jefe directo y su antigüedad. Es lo mismo que
   * la persona ve en su perfil; nada de terceros. De aquí salen también las audiencias de los textos de la empresa.
   */
  private async perfilDe(user: Actor, tenantId: number) {
    const [fila, alcance] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: user.id, companyMemberships: { some: { companyId: tenantId } } },
        select: {
          nombre: true,
          puesto: true,
          fechaIngreso: true,
          department: { select: { nombre: true } },
          manager: {
            select: {
              id: true,
              nombre: true,
              isActive: true,
              companyMemberships: { where: { companyId: tenantId }, select: { companyId: true }, take: 1 },
            },
          },
        },
      }),
      this.chat.resolveChatScope(user.id, tenantId),
    ]);
    const rol = String(user.roleKey ?? '');
    const esDireccion =
      Boolean(user.isSuperAdmin) || isChainTopAuthority(user) || ([ROLES.CEO, ROLES.DIR_ADMIN, ROLES.SUPER_ADMIN] as string[]).includes(rol);
    const jefe =
      fila?.manager && fila.manager.isActive && fila.manager.companyMemberships.length
        ? { id: fila.manager.id, nombre: fila.manager.nombre }
        : null;
    const renglones = [
      `- Nombre: ${(fila?.nombre ?? user.nombre ?? '').split(' ')[0] || 'sin dato'}`,
      ...(fila?.puesto ? [`- Puesto: ${fila.puesto}`] : []),
      ...(fila?.department?.nombre ? [`- Área: ${fila.department.nombre}`] : []),
      ...(jefe ? [`- Jefe directo: ${jefe.nombre}`] : []),
      ...(fila?.fechaIngreso ? [`- Fecha de ingreso: ${fechaLarga(fila.fechaIngreso)} (${antiguedad(fila.fechaIngreso)})`] : []),
    ];
    return {
      audiencias: audienciasDe({ esDireccion, esRh: rol === ROLES.RH, tieneEquipo: alcance.reportIds.length > 0 }),
      ficha: renglones.join('\n'),
      jefe,
    };
  }

  /** A quién mandarle la duda: su jefe directo, o la persona de Recursos Humanos de su empresa. */
  private async contactoDe(
    derivar: SalidaAsistenteV2['derivar'],
    jefe: { id: number; nombre: string } | null,
    user: Actor,
    tenantId: number,
  ): Promise<RespuestaAsistenteChat['contacto']> {
    if (derivar === 'jefe') return jefe ? { ...jefe, motivo: 'jefe' } : null;
    if (derivar !== 'rh') return null;
    const rh = await this.prisma.user.findFirst({
      where: { roleKey: ROLES.RH, isActive: true, id: { not: user.id }, companyMemberships: { some: { companyId: tenantId } } },
      orderBy: { id: 'asc' },
      select: { id: true, nombre: true },
    });
    return rh ? { id: rh.id, nombre: rh.nombre, motivo: 'rh' } : null;
  }

  private async conIAv2(
    pregunta: string,
    user: Actor,
    tenantId: number,
    modo: ModoAsistente,
    previos: Turno[],
    perfilDeUsoActual: PerfilDeUso | null,
  ): Promise<RespuestaAsistenteChat> {
    const base = { intencion: 'ia' as const, sugerencias: [] as string[], accion: null, contacto: null, base: null };
    if (!this.claude.disponible()) {
      return { ...base, fuente: 'codigo', texto: 'Esa no la sé contestar sin la IA, y ahora no está disponible. Prueba con «¿qué puedes hacer?».' };
    }
    const dia = workDateKey(new Date());
    if (!this.registrarUsoIA(user, tenantId, dia, await this.topePersona(tenantId))) {
      return { ...base, fuente: 'codigo', texto: SIN_CUPO };
    }
    const privado = modo === 'privado';
    // En un grupo la respuesta la lee todo el grupo: solo los textos para todos, sin datos ni conversación de nadie.
    const perfil = privado ? await this.perfilDe(user, tenantId) : null;
    const audiencias: Audiencia[] = perfil ? perfil.audiencias : ['TODOS'];
    const entrada = {
      pregunta,
      rol: user.roleKey ?? null,
      modo,
      perfil: perfilParaIA(perfilDeUsoActual),
      ficha: perfil?.ficha ?? null,
      conversacion: privado ? transcripcion(previos) : null,
      conocimiento: await this.conocimiento.paraIA(tenantId, 'PERSONAL', audiencias),
    };
    const larga = privado && pregunta.length >= UMBRAL_PREGUNTA_LARGA && this.registrarLarga(user, tenantId, dia);
    const pedir = async (conModeloGrande: boolean) => {
      const peticion = peticionAsistenteV2({ ...entrada, largo: conModeloGrande });
      const { datos } = await this.claude.json<SalidaAsistenteV2>({
        ...peticion,
        proceso: privado ? 'chat-asistente-privado' : 'chat-asistente-grupo',
        companyId: tenantId,
        registro: { dicho: pregunta, userId: Number(user.id) || null },
        modelo:
          (conModeloGrande ? process.env.CHAT_ASISTENTE_MODELO_LARGO : process.env.CHAT_ASISTENTE_MODELO) || peticion.modelo,
        // Después de un intento fallido con el modelo grande ya se esperó: el chico va con un solo intento.
        ...(larga && !conModeloGrande ? { reintentos: 0 } : {}),
      });
      return limpiarSalidaV2(datos, modo);
    };
    let salida: SalidaAsistenteV2;
    try {
      try {
        salida = await pedir(larga);
      } catch (e) {
        if (!larga) throw e;
        this.logger.warn(`[chat-asistente] el modelo grande no respondió; contesta el chico: ${e instanceof Error ? e.message : e}`);
        salida = await pedir(false);
      }
    } catch (e) {
      if (e instanceof IaNoDisponibleException && e.sinCosto) this.liberarUsoIA(user, tenantId, dia);
      const motivo = e instanceof ServiceUnavailableException ? e.message : 'La IA no respondió: intenta de nuevo.';
      this.logger.warn(`[chat-asistente] sin respuesta de la IA (${modo}): ${motivo}`);
      return { ...base, fuente: 'codigo', texto: motivo };
    }
    if (salida.fueraDeTema) return { ...base, fuente: 'ia', texto: FUERA_DE_TEMA, sugerencias: sugerenciasDe(perfilDeUsoActual) };
    return {
      ...base,
      fuente: 'ia',
      texto: conTema(salida, perfilDeUsoActual, SIN_DATO),
      base: salida.base,
      contacto: perfil ? await this.contactoDe(salida.derivar, perfil.jefe, user, tenantId) : null,
    };
  }
}

/**
 * La respuesta de la IA con la liga del tema que sugirió, la que le sirve a quien pregunta (al CEO, «Por revisar» en vez
 * de «Mías»). Sin texto de la IA, la respuesta del tema según su perfil; sin tema, `sinDato`.
 */
function conTema(salida: { tema: string | null; respuesta: string }, perfil: PerfilDeUso | null, sinDato: string): string {
  const tema = salida.tema ? TEMAS_AYUDA.find((t) => t.id === salida.tema) : null;
  if (!tema) return salida.respuesta || sinDato;
  const ayuda = ayudaSegunPerfil(tema.id, perfil);
  return textoDeAyuda({ texto: salida.respuesta || ayuda.texto, enlaces: ayuda.enlaces });
}

function fechaLarga(d: Date): string {
  return d.toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' });
}

/** «2 años 9 meses», «5 meses», «menos de un mes». */
function antiguedad(desde: Date, hoy: Date = new Date()): string {
  const meses = Math.max(0, (hoy.getFullYear() - desde.getFullYear()) * 12 + hoy.getMonth() - desde.getMonth() - (hoy.getDate() < desde.getDate() ? 1 : 0));
  const anios = Math.floor(meses / 12);
  const resto = meses % 12;
  const partes = [
    ...(anios ? [`${anios} ${anios === 1 ? 'año' : 'años'}`] : []),
    ...(resto ? [`${resto} ${resto === 1 ? 'mes' : 'meses'}`] : []),
  ];
  return partes.length ? partes.join(' ') : 'menos de un mes';
}
