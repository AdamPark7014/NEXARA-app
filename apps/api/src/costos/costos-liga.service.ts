import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { esExterna } from '../common/platform-accounts.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { whereCotizacionesVisibles, type Actor } from '../common/visibilidad/visibilidad.js';
import { ClaudeService } from '../ai/claude/claude.service.js';
import { PERIODOS, diasDe, rangoDe, relojPorActividad, type Periodo } from './calculos/bandeja.js';
import { CostosTarifasService } from './costos-tarifas.service.js';
import { redondear } from './calculos/numeros.js';
import {
  TIPOS_LIGA,
  candidatosParaIa,
  limpiarLiga,
  peticionLiga,
  sugerirPorReglas,
  type ActividadSuelta,
  type Candidato,
  type RespuestaLiga,
  type Sugerencia,
  type TipoLiga,
} from './calculos/sugerir-liga.js';

export { PERIODOS, type Periodo };

/** Cuántas actividades se le mandan a la IA por vez. Cada una cuesta unos centavos de centavo. */
const LOTE_IA = 25;
/** La bandeja enseña lo más antiguo; el resto se ve conforme se liga lo de arriba. */
const TOPE_FILAS = 200;

/** Quien mira la bandeja: qué cotizaciones se le pueden ofrecer y si ve dinero. */
export type QuienLiga = Partial<Actor> & { email?: string | null; veDinero?: boolean };

/**
 * ¿Se le ofrecen cotizaciones a esta persona? Quien coordina las abre todas menos la gestora externa (Adam, 18-12-2026:
 * «Quitar solo Cotizaciones»): tampoco lee aquí sus nombres. A los demás, `whereCotizacionesVisibles` les deja las suyas.
 */
export function veCotizacionesAlLigar(quien: QuienLiga | null | undefined): boolean {
  if (!quien || quien.isSuperAdmin) return true;
  return !esExterna({ email: quien.email, roleKey: quien.roleKey });
}

export type PersonaDeFila = { id: number; nombre: string; avatarUrl: string | null };

export type FilaPorLigar = {
  activityId: number;
  folio: string;
  titulo: string;
  coreKind: string | null;
  cliente: string | null;
  horas: number;
  personas: number;
  dias: number;
  /** Quién la trabajó, de quien más horas puso a quien menos. */
  gente: PersonaDeFila[];
  inicio: string;
  fin: string;
  dia: string;
  ultimoDia: string;
  sugerencia: Sugerencia | null;
  /** Solo para quien ve costos: la llave no viaja a los demás. */
  costo?: number;
};

export type FilaLigada = Omit<FilaPorLigar, 'sugerencia'> & {
  liga: { tipo: TipoLiga; id: number | null; nombre: string; por: string | null; cuando: string | null };
};

const SELECCION_ACTIVIDAD = {
  id: true,
  anNumber: true,
  titulo: true,
  coreKind: true,
  tipoClave: true,
  projectId: true,
  clientId: true,
  clienteFinalId: true,
  cotizacionId: true,
  branchName: true,
  branchCity: true,
  client: { select: { name: true } },
  clienteFinal: { select: { nombre: true } },
} as const;

type ActividadLeida = {
  id: number;
  anNumber: string;
  titulo: string;
  coreKind: string | null;
  tipoClave?: string | null;
  projectId: number | null;
  clientId: number | null;
  clienteFinalId?: number | null;
  cotizacionId: number | null;
  branchName?: string | null;
  branchCity?: string | null;
  client?: { name: string } | null;
  clienteFinal?: { nombre: string } | null;
};

function comoSuelta(a: Omit<ActividadLeida, 'id' | 'anNumber'>): ActividadSuelta {
  const cliente = a.client?.name ?? a.clienteFinal?.nombre ?? null;
  return {
    titulo: a.titulo,
    coreKind: a.coreKind,
    clientId: a.clientId,
    cliente,
    tieneCliente: Boolean(a.clientId || a.clienteFinalId),
    tipoClave: a.tipoClave ?? null,
    lugar: [cliente, a.branchName, a.branchCity].filter(Boolean).join(' · ') || null,
  };
}

@Injectable()
export class CostosLigaService {
  private readonly logger = new Logger('CostosLiga');

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeService,
    @Optional() private readonly tarifas?: CostosTarifasService,
  ) {}

  /**
   * Proyectos vigentes y cotizaciones a los que se puede ligar. La cotización con proyecto no se ofrece: va su
   * proyecto. Sin `quien` son todos (para sugerir); con él, solo las cotizaciones que esa persona puede ver.
   */
  async candidatos(companyId: number | null, quien?: QuienLiga | null): Promise<Candidato[]> {
    const tenantId = requireCompanyId(companyId);
    const [proyectos, cotizaciones] = await Promise.all([
      this.prisma.operationalProject.findMany({
        where: { companyId: tenantId, status: { not: 'CANCELLED' }, deletedAt: null, archivadoAt: null },
        select: { id: true, title: true, clientId: true, cotizacionId: true, client: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      !veCotizacionesAlLigar(quien) ? Promise.resolve([]) : this.prisma.cotizacion.findMany({
        where: {
          companyId: tenantId, status: { notIn: ['REJECTED', 'EXPIRED'] }, deletedAt: null,
          ...(quien ? { AND: [whereCotizacionesVisibles(quien as Actor)] } : {}),
        },
        select: {
          id: true,
          quoteNumber: true,
          status: true,
          projectName: true,
          clientCompany: true,
          clientName: true,
          salesClient: { select: { serviceClientId: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
    ]);
    const conProyecto = new Set(proyectos.map((p) => p.cotizacionId).filter(Boolean));
    return [
      ...proyectos.map((p) => ({
        tipo: 'PROYECTO' as const,
        id: p.id,
        nombre: p.title,
        clientId: p.clientId,
        cliente: p.client?.name ?? null,
      })),
      ...cotizaciones
        .filter((c) => !conProyecto.has(c.id))
        .map((c) => ({
          tipo: 'COTIZACION' as const,
          id: c.id,
          nombre: [c.quoteNumber, c.projectName].filter(Boolean).join(' · '),
          clientId: c.salesClient?.serviceClientId ?? null,
          cliente: c.clientCompany || c.clientName || null,
          estado: String(c.status ?? '') || null,
        })),
    ];
  }

  /** Las actividades con horas en el periodo, su reloj ya sumado y quién las trabajó. */
  private async leerPeriodo(tenantId: number, periodo: Periodo, ahora: Date, veDinero: boolean) {
    const rango = rangoDe(periodo, ahora);
    const sesiones = await this.prisma.activityWorkSession.findMany({
      where: {
        companyId: tenantId,
        endedAt: { not: null },
        activity: { deletedAt: null },
        ...(rango.desde ? { startedAt: { gte: rango.desde, ...(rango.hasta ? { lte: rango.hasta } : {}) } } : {}),
      },
      select: { id: true, activityId: true, userId: true, startedAt: true, endedAt: true, endReason: true },
    });
    const tarifa = veDinero && this.tarifas ? await this.tarifas.motor(tenantId) : null;
    const reloj = relojPorActividad(sesiones, tarifa);
    const ids = [...reloj.keys()];
    const [actividades, ligas] = await Promise.all([
      this.prisma.activity.findMany({ where: { companyId: tenantId, id: { in: ids } }, select: SELECCION_ACTIVIDAD }) as Promise<ActividadLeida[]>,
      this.prisma.costoActividadLiga.findMany({ where: { companyId: tenantId, activityId: { in: ids } } }),
    ]);
    return { rango, reloj, actividades, ligaDe: new Map(ligas.map((l) => [l.activityId, l])) };
  }

  /** Foto y nombre de quienes salen en las filas que sí se mandan. */
  private async gente(ids: readonly number[]): Promise<Map<number, PersonaDeFila>> {
    if (!ids.length) return new Map();
    const filas = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, nombre: true, avatarUrl: true },
    });
    return new Map(filas.map((u) => [u.id, { id: u.id, nombre: u.nombre, avatarUrl: u.avatarUrl ?? null }]));
  }

  /** La bandeja: actividades con horas en el periodo que no se sabe a quién cargarle. La más antigua primero. */
  async porLigar(companyId: number | null, periodo: Periodo = 'semana', ahora = new Date(), quien?: QuienLiga | null) {
    const tenantId = requireCompanyId(companyId);
    const veDinero = Boolean(quien?.veDinero);
    const [{ rango, reloj, actividades, ligaDe }, todos] = await Promise.all([
      this.leerPeriodo(tenantId, periodo, ahora, veDinero),
      this.candidatos(tenantId),
    ]);
    const candidatos = quien ? await this.candidatos(tenantId, quien) : todos;
    const seOfrece = new Set(candidatos.map((c) => `${c.tipo}:${c.id}`));

    let horasLigadas = 0;
    let horasTotal = 0;
    let costoPorLigar = 0;
    let horasSinTarifa = 0;
    let ligadasAMano = 0;
    const sueltas: Array<{ a: ActividadLeida; sugerencia: Sugerencia | null }> = [];
    for (const a of actividades) {
      const datos = reloj.get(a.id)!;
      horasTotal += datos.horas;
      const liga = ligaDe.get(a.id);
      if (liga?.tipo) ligadasAMano += 1;
      if (a.projectId || a.cotizacionId || liga?.tipo) {
        horasLigadas += datos.horas;
        continue;
      }
      costoPorLigar += datos.costo ?? 0;
      horasSinTarifa += datos.horasSinTarifa;
      let sugerencia = sugerirPorReglas(comoSuelta(a), todos);
      if (!sugerencia && liga?.sugerenciaTipo) {
        // La de la IA se guardó: sigue valiendo si su candidato existe.
        const sigue =
          liga.sugerenciaTipo === 'INTERNA' ||
          todos.some((c) => c.tipo === liga.sugerenciaTipo && c.id === liga.sugerenciaId);
        if (sigue) {
          sugerencia = {
            tipo: liga.sugerenciaTipo as TipoLiga,
            id: liga.sugerenciaId,
            nombre: liga.sugerenciaNombre ?? 'Trabajo interno',
            motivo: liga.sugerenciaMotivo ?? 'Lo sugiere la IA',
            fuente: 'IA',
          };
        }
      }
      // Lo que no se le ofrece a esta persona (la cotización de otro) tampoco se le sugiere por su nombre.
      if (sugerencia && sugerencia.tipo !== 'INTERNA' && !seOfrece.has(`${sugerencia.tipo}:${sugerencia.id}`)) sugerencia = null;
      sueltas.push({ a, sugerencia });
    }
    sueltas.sort((x, y) => reloj.get(x.a.id)!.inicio.getTime() - reloj.get(y.a.id)!.inicio.getTime() || x.a.id - y.a.id);
    const visibles = sueltas.slice(0, TOPE_FILAS);
    const gente = await this.gente(visibles.flatMap(({ a }) => reloj.get(a.id)!.personas));

    return {
      periodo,
      mes: rango.mes,
      resumen: {
        horasTotal: redondear(horasTotal, 1),
        horasLigadas: redondear(horasLigadas, 1),
        horasPorLigar: redondear(horasTotal - horasLigadas, 1),
        actividades: sueltas.length,
        pctLigado: horasTotal > 0 ? redondear((horasLigadas / horasTotal) * 100, 1) : null,
        conSugerencia: sueltas.filter((f) => f.sugerencia).length,
        ligadasAMano,
        ...(veDinero ? { costoPorLigar: redondear(costoPorLigar), horasSinTarifa: redondear(horasSinTarifa, 1) } : {}),
      },
      iaDisponible: this.claude.disponible(),
      filas: visibles.map(({ a, sugerencia }): FilaPorLigar => ({ ...this.fila(a, reloj.get(a.id)!, gente, veDinero), sugerencia })),
      candidatos,
    };
  }

  private fila(
    a: ActividadLeida,
    datos: ReturnType<typeof relojPorActividad> extends Map<number, infer R> ? R : never,
    gente: Map<number, PersonaDeFila>,
    veDinero: boolean,
  ): Omit<FilaPorLigar, 'sugerencia'> {
    return {
      activityId: a.id,
      folio: a.anNumber,
      titulo: a.titulo,
      coreKind: a.coreKind,
      cliente: comoSuelta(a).lugar ?? null,
      horas: redondear(datos.horas, 1),
      personas: datos.personas.length,
      dias: datos.dias,
      gente: datos.personas.map((id) => gente.get(id)).filter((p): p is PersonaDeFila => Boolean(p)),
      inicio: datos.inicio.toISOString(),
      fin: datos.fin.toISOString(),
      ...diasDe(datos),
      ...(veDinero ? { costo: datos.costo ?? 0 } : {}),
    };
  }

  /**
   * Lo que ya se ligó a mano en el periodo, lo último primero: es donde se corrige una liga equivocada días después,
   * cuando el «Deshacer» del momento ya no está. Una liga a una cotización que esta persona no ve sale sin su nombre.
   */
  async ligadas(companyId: number | null, periodo: Periodo, ahora = new Date(), quien?: QuienLiga | null) {
    const tenantId = requireCompanyId(companyId);
    const veDinero = Boolean(quien?.veDinero);
    const { rango, reloj, actividades, ligaDe } = await this.leerPeriodo(tenantId, periodo, ahora, veDinero);
    const conLiga = actividades
      .map((a) => ({ a, liga: ligaDe.get(a.id)! }))
      .filter(({ liga }) => liga?.tipo)
      .sort((x, y) => (y.liga.decididoAt?.getTime() ?? 0) - (x.liga.decididoAt?.getTime() ?? 0) || y.a.id - x.a.id);
    const visibles = conLiga.slice(0, TOPE_FILAS);
    const deProyecto = visibles.map(({ liga }) => liga.proyectoId).filter((id): id is number => Boolean(id));
    const deCotizacion = visibles.map(({ liga }) => liga.cotizacionId).filter((id): id is number => Boolean(id));
    const [proyectos, cotizaciones, gente] = await Promise.all([
      deProyecto.length
        ? this.prisma.operationalProject.findMany({ where: { companyId: tenantId, id: { in: deProyecto } }, select: { id: true, title: true } })
        : Promise.resolve([] as Array<{ id: number; title: string }>),
      deCotizacion.length && veCotizacionesAlLigar(quien)
        ? this.prisma.cotizacion.findMany({
            where: { companyId: tenantId, id: { in: deCotizacion }, ...(quien ? { AND: [whereCotizacionesVisibles(quien as Actor)] } : {}) },
            select: { id: true, quoteNumber: true, projectName: true },
          })
        : Promise.resolve([] as Array<{ id: number; quoteNumber: string; projectName: string | null }>),
      this.gente(visibles.flatMap(({ a, liga }) => [...reloj.get(a.id)!.personas, ...(liga.decididoPorId ? [liga.decididoPorId] : [])])),
    ]);
    const nombreDe = (tipo: string, proyectoId: number | null, cotizacionId: number | null): string => {
      if (tipo === 'INTERNA') return 'Trabajo interno';
      if (tipo === 'PROYECTO') return proyectos.find((p) => p.id === proyectoId)?.title ?? 'Un proyecto que ya no existe';
      const c = cotizaciones.find((x) => x.id === cotizacionId);
      return c ? [c.quoteNumber, c.projectName].filter(Boolean).join(' · ') : 'Una cotización';
    };
    return {
      periodo,
      mes: rango.mes,
      total: conLiga.length,
      filas: visibles.map(({ a, liga }): FilaLigada => ({
        ...this.fila(a, reloj.get(a.id)!, gente, veDinero),
        liga: {
          tipo: liga.tipo as TipoLiga,
          id: liga.proyectoId ?? liga.cotizacionId ?? null,
          nombre: nombreDe(liga.tipo!, liga.proyectoId, liga.cotizacionId),
          por: (liga.decididoPorId && gente.get(liga.decididoPorId)?.nombre) || null,
          cuando: liga.decididoAt?.toISOString() ?? null,
        },
      })),
    };
  }

  /**
   * La pregunta de una sola vez sobre una actividad recién creada: solo reglas, sin gastar en IA. Si ya
   * tiene a qué cargarse no hay nada que preguntar.
   */
  async sugerenciaDe(companyId: number | null, activityId: number) {
    const tenantId = requireCompanyId(companyId);
    const a = await this.prisma.activity.findFirst({
      where: { id: activityId, companyId: tenantId },
      select: SELECCION_ACTIVIDAD,
    });
    if (!a) throw new NotFoundException('Actividad no encontrada');
    const liga = await this.prisma.costoActividadLiga.findFirst({
      where: { companyId: tenantId, activityId, tipo: { not: null } },
      select: { id: true },
    });
    if (a.projectId || a.cotizacionId || liga) return { pendiente: false, sugerencia: null, proyectos: [] };

    const candidatos = await this.candidatos(tenantId);
    const sugerencia = sugerirPorReglas(comoSuelta(a as ActividadLeida), candidatos);
    const proyectos = candidatos.filter((c) => c.tipo === 'PROYECTO').map((c) => ({ id: c.id, nombre: c.nombre }));
    return { pendiente: true, sugerencia: sugerencia?.tipo === 'PROYECTO' ? sugerencia : null, proyectos };
  }

  /**
   * La decisión de una persona. No toca la actividad: el avance del proyecto no se mueve. Si otra persona ya la ligó a
   * otra parte mientras tanto no se le encima: se avisa. Cambiarla a propósito («Ya ligadas») manda `cambiar`.
   */
  async decidir(
    companyId: number | null,
    activityId: number,
    dto: { tipo: string; id?: number | null; cambiar?: boolean },
    actorId?: number | null,
    quien?: QuienLiga | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (!(TIPOS_LIGA as readonly string[]).includes(dto.tipo)) throw new BadRequestException('Tipo de liga inválido');
    const actividad = await this.prisma.activity.findFirst({ where: { id: activityId, companyId: tenantId, deletedAt: null }, select: { id: true } });
    if (!actividad) throw new NotFoundException('Actividad no encontrada');

    let proyectoId: number | null = null;
    let cotizacionId: number | null = null;
    if (dto.tipo === 'PROYECTO') {
      const p = await this.prisma.operationalProject.findFirst({ where: { id: Number(dto.id), companyId: tenantId, deletedAt: null }, select: { id: true } });
      if (!p) throw new BadRequestException('Proyecto no encontrado');
      proyectoId = p.id;
    } else if (dto.tipo === 'COTIZACION') {
      const c = veCotizacionesAlLigar(quien)
        ? await this.prisma.cotizacion.findFirst({
            where: { id: Number(dto.id), companyId: tenantId, deletedAt: null, ...(quien ? { AND: [whereCotizacionesVisibles(quien as Actor)] } : {}) },
            select: { id: true },
          })
        : null;
      if (!c) throw new BadRequestException('Cotización no encontrada');
      cotizacionId = c.id;
    }
    const previa = await this.prisma.costoActividadLiga.findFirst({ where: { companyId: tenantId, activityId, tipo: { not: null } } });
    if (previa) {
      const igual = previa.tipo === dto.tipo && (previa.proyectoId ?? null) === proyectoId && (previa.cotizacionId ?? null) === cotizacionId;
      // Doble toque: ya quedó, y conserva quién y cuándo.
      if (igual) return { ok: true };
      if (!dto.cambiar && previa.decididoPorId !== (actorId ?? null)) {
        const quienFue = previa.decididoPorId
          ? (await this.prisma.user.findUnique({ where: { id: previa.decididoPorId }, select: { nombre: true } }))?.nombre
          : null;
        throw new ConflictException(`${quienFue ?? 'Otra persona'} ya la ligó. Actualiza la lista para ver a dónde y cámbiala en «Ya ligadas».`);
      }
    }
    const datos = { tipo: dto.tipo, proyectoId, cotizacionId, decididoPorId: actorId ?? null, decididoAt: new Date() };
    await this.prisma.costoActividadLiga.upsert({
      where: { companyId_activityId: { companyId: tenantId, activityId } },
      create: { companyId: tenantId, activityId, ...datos },
      update: datos,
    });
    return { ok: true };
  }

  /** Deshacer: la actividad regresa a la bandeja. */
  async deshacer(companyId: number | null, activityId: number) {
    const tenantId = requireCompanyId(companyId);
    await this.prisma.costoActividadLiga.updateMany({
      where: { companyId: tenantId, activityId },
      data: { tipo: null, proyectoId: null, cotizacionId: null, decididoPorId: null, decididoAt: null },
    });
    return { ok: true };
  }

  /**
   * Le pregunta a la IA por lo que las reglas no resolvieron, en el orden de la bandeja: lo más antiguo primero.
   * Se guarda lo que responda, así no se paga dos veces. Si la IA falla, la bandeja sigue igual.
   */
  async sugerirConIa(companyId: number | null, periodo: Periodo = 'todo') {
    const tenantId = requireCompanyId(companyId);
    if (!this.claude.disponible()) return { consultadas: 0, sugeridas: 0, quedan: 0, fallo: false, iaDisponible: false };

    const bandeja = await this.porLigar(tenantId, periodo);
    const yaPreguntadas = new Set(
      (
        await this.prisma.costoActividadLiga.findMany({
          where: { companyId: tenantId, sugerenciaMotivo: { not: null } },
          select: { activityId: true },
        })
      ).map((l) => l.activityId),
    );
    const sinPreguntar = bandeja.filas.filter((f) => !f.sugerencia && !yaPreguntadas.has(f.activityId));
    const pendientes = sinPreguntar.slice(0, LOTE_IA);

    let sugeridas = 0;
    let consultadas = 0;
    let fallo = false;
    for (const f of pendientes) {
      const actividad: ActividadSuelta = { titulo: f.titulo, coreKind: f.coreKind, lugar: f.cliente };
      const lista = candidatosParaIa(actividad, bandeja.candidatos);
      try {
        const { datos } = await this.claude.json<RespuestaLiga>({
          ...peticionLiga(actividad, lista),
          proceso: 'costos-liga',
          companyId: tenantId,
        });
        consultadas += 1;
        const s = limpiarLiga(datos, lista);
        // Sin sugerencia también se guarda el intento: no se vuelve a preguntar por lo mismo.
        const fila = {
          sugerenciaTipo: s?.tipo ?? null,
          sugerenciaId: s?.id ?? null,
          sugerenciaNombre: s?.nombre.slice(0, 200) ?? null,
          sugerenciaMotivo: (s?.motivo ?? 'La IA no pudo decidir').slice(0, 160),
        };
        await this.prisma.costoActividadLiga.upsert({
          where: { companyId_activityId: { companyId: tenantId, activityId: f.activityId } },
          create: { companyId: tenantId, activityId: f.activityId, ...fila },
          update: fila,
        });
        if (s) sugeridas += 1;
      } catch (error) {
        this.logger.warn(`Sin sugerencia: ${(error as Error).message}`);
        fallo = true;
        break;
      }
    }
    // `fallo` y `quedan` distinguen «ya no hay qué preguntar» de «la IA no contestó» y de «falta otra vuelta».
    return { consultadas, sugeridas, quedan: sinPreguntar.length - consultadas, fallo, iaDisponible: true };
  }
}
