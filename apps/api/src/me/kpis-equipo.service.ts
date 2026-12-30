import { BadRequestException, Injectable, NotFoundException, Optional} from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere } from '../common/tenant/tenant-scope.js';
import { resolveAccessScheduleKey } from '../integra/access-schedule-defaults.js';
import { workDateColumn, workDateKey, workDayEnd, workDayStart, parseWorkDate } from '../common/time/workday.js';
import { esMultiDia, periodoDeActividad } from '../activities/actividad-periodo.js';
import { esDireccion, tiposVisibles } from './equipo-alcance.js';
import { estatusCerrado, estatusNoCumplida, estimadoParaKpi, minutosPlanDeHoras, tiemposReales } from './pizarra-kpi.js';
import { minutosTrabajados } from '../activities/sessions/sesiones-trabajo.js';
import { TeamBoardService } from './team-board.service.js';
import { enNominaSinMedirse, noSeMide } from '../common/platform-accounts.js';
import { cerrarSesionesVencidas, leerSesiones } from '../activities/sessions/activity-sessions.service.js';
import { limiteDeEntrega } from '../activities/semaforo-actividad.js';
import { claveDeTipo, claveDeTipoNuevo, mediana, MUESTRAS_MINIMAS } from '../ai/complejidad/tiempos-tipicos.js';
import { leerFestivos } from '../festivos/festivos-datos.js';
import { comoLeToca } from '../festivos/festivos-reglas.js';
import { claveCitado, horarioCitado, leerCitados } from '../attendance/horario/citados.js';
import {
  calculaKpisPersona,
  calificacionCalibrada,
  conReferencia,
  diasDelRango,
  sumaDias,
  equipoCoordinadoDe,
  estandarDeRespaldo,
  familiaDePuesto,
  mediasDeRevisores,
  referenciasDelEquipo,
  revisionesEnPlazo,
  topeDeTiempo,
  horarioDePersona,
  horarioDePlantilla,
  semaforoKpi,
  sumaEquipo,
  supuestosKpi,
  type ActividadDelDia,
  type ActividadKpi,
  type AprobacionExtra,
  type CalificacionRevision,
  type ChecadaKpi,
  type ComidaKpi,
  type DiaKpi,
  type EntregaDelRango,
  type EntregaKpi,
  type EntradaKpiPersona,
  type EstadoExtra,
  type FestivoKpi,
  type HorarioKpi,
  type SemaforoKpi,
  type TotalesKpi,
  type TramoIso,
  conAjustesDesempeno,
  type AjustesDesempeno,
} from './kpis-equipo.js';

/** Rango máximo: un trimestre. Más que eso es un reporte, no un tablero. */
export const KPI_MAX_DIAS = 93;
const DIA_MS = 24 * 3_600_000;
/**
 * Cuánto antes del rango se buscan actividades asignadas para medir sus entregas. Una obra
 * larga puede entregarse meses después de asignarse; más atrás que esto no se califica.
 */
const ENTREGAS_ANTES_DIAS = 120;

type Viewer = { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean };

export type KpiPersona = { id: number; nombre: string; email: string; avatarUrl: string | null; puesto: string | null };

export type KpiHorario = {
  clave: string | null;
  etiqueta: string;
  entrada: string | null;
  salida: string | null;
  graciaMin: number;
  jornadaOrdinariaMin: number | null;
  /** Días laborables (0 = domingo … 6 = sábado). */
  dias: readonly number[];
  /** Alguien le escribió un horario propio; si no, es el de su plantilla. */
  personalizado: boolean;
};

export type KpiPersonaFila = {
  persona: KpiPersona;
  horario: KpiHorario;
  totales: TotalesKpi;
  semaforo: SemaforoKpi;
  motivos: string[];
  /** Solo si se pidieron (`conDias`): el día por día, sin los tramos de la línea de tiempo. */
  dias?: DiaKpi[];
  /** Los días laborables (y los que trabajó aunque no lo fueran), compactos, para la tabla de actividad por día. */
  actividadPorDia?: ActividadDelDiaFila[];
  /** Los días con tiempo extra que quien mira puede decidir. Vacío: nada pendiente o no le toca. */
  extraPorDecidir?: ExtraPorDecidir[];
};

/** Un día de tiempo extra que espera decisión; las horas de entrada y salida ayudan a decidir. */
export type ExtraPorDecidir = { fecha: string; minutos: number; entrada: string | null; salida: string | null };

/** Un día de una persona en la tabla «Actividad por día». */
export type ActividadDelDiaFila = {
  fecha: string;
  /** trabajado · sin_trabajo (checó y no hizo nada) · sin_checar · justificado · pendiente (hoy, aún no termina). */
  estado: 'trabajado' | 'sin_trabajo' | 'sin_checar' | 'justificado' | 'pendiente';
  actividades: number;
  entregas: number;
};

/** Del día por día completo a la fila compacta de la tabla. */
export function actividadPorDiaDe(dias: DiaKpi[]): ActividadDelDiaFila[] {
  return dias
    .filter((d) => d.laborable || (d.actividadesDelDia ?? 0) > 0)
    .map((d) => ({
      fecha: d.fecha,
      estado: d.faltaJustificada
        ? 'justificado'
        : d.trabajado
          ? 'trabajado'
          : d.sinTrabajo
            ? 'sin_trabajo'
            : d.noTrabajado
              ? 'sin_checar'
              : 'pendiente',
      actividades: d.actividadesDelDia ?? 0,
      entregas: d.entregasDelDia ?? 0,
    }));
}

export type KpisEquipoResponse = {
  scope: 'company' | 'subtree';
  desde: string;
  hasta: string;
  generadoAt: string;
  supuestos: string[];
  equipo: { totales: TotalesKpi; semaforo: SemaforoKpi; motivos: string[] };
  personas: KpiPersonaFila[];
  /** Entregas por día contra las que se mide el ritmo de cada quien (percentil 75 del equipo). */
  ritmoReferencia: number | null;
};

/**
 * Un día del equipo para la «Línea del día» de la Pizarra: por persona, su jornada, su comida y
 * los tramos en que corrió el reloj de cada actividad (los mismos del detalle por persona).
 */
export type LineaDelDiaPersona = {
  persona: KpiPersona;
  horario: KpiHorario;
  /** null = ese día no hay nada que dibujar (no laborable y sin trabajo). */
  dia: Pick<
    DiaKpi,
    | 'entrada'
    | 'salida'
    | 'abierta'
    | 'retardo'
    | 'minutosTarde'
    | 'sinChecada'
    | 'faltaJustificada'
    | 'minutosLaborados'
    | 'minutosOcupados'
    | 'entregasDelDia'
  > & {
    jornada: TramoIso[];
    comida: TramoIso[];
    actividades: ActividadDelDia[];
  } | null;
};

export type LineaDelDiaResponse = {
  fecha: string;
  scope: 'company' | 'subtree';
  generadoAt: string;
  personas: LineaDelDiaPersona[];
};

export type KpisPersonaResponse = KpiPersonaFila & {
  desde: string;
  hasta: string;
  generadoAt: string;
  supuestos: string[];
  dias: DiaKpi[];
  justificaciones: Array<{ fecha: string; motivo: string }>;
  /** Sus entregas del rango (a tiempo, tarde, sin entregar), lo más reciente arriba. */
  entregas: EntregaDelRango[];
  /** El ritmo del equipo con que se le midió. */
  ritmoReferencia: number | null;
};

const ETIQUETA_HORARIO: Record<string, string> = {
  office_hours: 'Oficina · 10:00 a 18:00',
  contractor: 'Contratista · 10:00 a 18:00',
  always_on: 'Sin horario fijo (24/7)',
  visitor: 'Visitante',
  disabled: 'Inactivo',
  none: 'Sin horario',
};

type DatosPersona = {
  horario: HorarioKpi;
  fechaIngreso: Date | null;
  checadas: ChecadaKpi[];
  comidas: ComidaKpi[];
  actividades: ActividadKpi[];
  justificadas: Array<{ fecha: string; motivo: string }>;
  /** Festivos entre semana del rango y cómo le tocan. */
  festivos: Record<string, FestivoKpi>;
  aprobacionesExtra: AprobacionExtra[];
  /** Horario puesto a mano o con permiso por horas, por día. */
  citados?: NonNullable<EntradaKpiPersona['citados']>;
  entregas: EntregaKpi[];
  /** Sus calificaciones del rango, calibradas por revisor (Calidad v2). */
  calificacion: { n: number; pct: number | null };
};

/** Lo propio de una persona en un rango (`getMios`). */
export type MisKpisDelRango =
  | { seMide: false }
  | {
      seMide: true;
      horario: HorarioKpi;
      totales: TotalesKpi;
      dias: DiaKpi[];
      festivos: Record<string, FestivoKpi>;
      justificadas: string[];
      fechaIngreso: Date | null;
    };

type Calculada = { u: ScopedPersona; d: DatosPersona; dias: DiaKpi[]; totales: TotalesKpi };
type ScopedPersona = KpiPersona & { managerId?: number | null };

/**
 * KPI del equipo (dashboard del dueño): retardos, uniforme, horas laboradas contra productivas,
 * inactividad y tiempo extra. Lee lo que ya existe (checador, comidas, fotos de evidencia) y deja
 * todas las cuentas a `kpis-equipo.ts`, que es puro.
 *
 * El alcance es el de la pizarra: dirección ve a toda la empresa, cada jefe su organigrama hacia
 * abajo (más el flujo de despacho) y quien no tiene gente a cargo solo se ve a sí mismo.
 */
@Injectable()
export class KpisEquipoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teamBoard: TeamBoardService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** `desde`/`hasta` en `AAAA-MM-DD` (por omisión, hoy), con el tope de días. */
  resolveDias(desde?: string | null, hasta?: string | null, now = new Date()): { desde: string; hasta: string } {
    const r = this.teamBoard.resolveRange(desde, hasta, now);
    const d = workDateKey(r.desde);
    const h = workDateKey(r.hasta);
    if (diasDelRango(d, h).length > KPI_MAX_DIAS) {
      throw new BadRequestException(`El rango máximo es de ${KPI_MAX_DIAS} días`);
    }
    return { desde: d, hasta: h };
  }

  /** Pesos y metas de Parámetros › Desempeño; si no se pueden leer, rigen los aprobados. */
  private async ajustes(companyId: number | null): Promise<AjustesDesempeno | null> {
    return (await this.parametros?.desempeno(companyId).catch(() => null)) ?? null;
  }

  async getEquipo(
    viewer: Viewer,
    companyId: number | null,
    rango: { desde: string; hasta: string },
    soloUserId?: number | null,
    /** `paraNomina`: suma a quien se le paga aunque no se mida (`enNominaSinMedirse`). */
    opciones: { conDias?: boolean; paraNomina?: boolean } = {},
  ): Promise<KpisEquipoResponse> {
    const ajustes = await this.ajustes(companyId);
    return conAjustesDesempeno(ajustes, () => this.calcularEquipo(viewer, companyId, rango, soloUserId, opciones));
  }

  private async calcularEquipo(
    viewer: Viewer,
    companyId: number | null,
    rango: { desde: string; hasta: string },
    soloUserId?: number | null,
    opciones: { conDias?: boolean; paraNomina?: boolean } = {},
  ): Promise<KpisEquipoResponse> {
    const { companyWide, scoped, now } = await this.teamBoard.resolveScope(viewer, companyId, true);
    // Tere (rh) y Liz (coord_admin) son externas: no se miden en KPIs/Desempeño.
    const medibles = scoped.filter((u) => !noSeMide(u) || (opciones.paraNomina === true && enNominaSinMedirse(u)));
    const gente = soloUserId ? medibles.filter((u) => u.id === soloUserId) : medibles;
    if (soloUserId && !gente.length) {
      const pedida = scoped.find((u) => u.id === soloUserId);
      if (pedida && noSeMide(pedida)) {
        throw new NotFoundException('Esta persona no se mide en KPIs ni Desempeño');
      }
      throw new NotFoundException('Usuario fuera de tu alcance');
    }

    const datos = await this.cargar(gente.map((u) => u.id), companyId, rango, null);
    const calculadas = await this.calcularTodos(gente, datos, rango, now, companyId);
    // Cada quien se mide contra el equipo (ritmo y contracción): hace falta ver a todos primero.
    const referencia = referenciasDelEquipo(calculadas.map((c) => c.totales));
    const personas = calculadas.map(({ u, d, dias, totales }): KpiPersonaFila => {
      const t = conReferencia(totales, referencia);
      const base = {
        ...fila(u, d.horario, t),
        actividadPorDia: actividadPorDiaDe(dias),
        extraPorDecidir: decideExtraDe(viewer, u, scoped) ? extraPorDecidirDe(dias) : [],
      };
      return opciones.conDias ? { ...base, dias } : base;
    });

    const totalesEquipo = conReferencia(sumaEquipo(personas.map((p) => p.totales)), referencia);
    return {
      scope: companyWide ? 'company' : 'subtree',
      desde: rango.desde,
      hasta: rango.hasta,
      generadoAt: now.toISOString(),
      supuestos: supuestosKpi(),
      equipo: { totales: totalesEquipo, ...semaforoKpi(totalesEquipo) },
      personas,
      ritmoReferencia: referencia.ritmo,
    };
  }

  /**
   * Los totales de cada persona con lo que la v2 necesita de fuera del cálculo puro: su familia (meta de
   * Rendimiento), su calificación calibrada y, si tiene gente a cargo, su equipo y sus revisiones.
   */
  private async calcularTodos(
    gente: ScopedPersona[],
    datos: Map<number, DatosPersona>,
    rango: { desde: string; hasta: string },
    now: Date,
    companyId: number | null,
  ): Promise<Calculada[]> {
    const calculadas: Calculada[] = gente.map((u) => {
      const d = datos.get(u.id) ?? vacio();
      const { dias, totales } = calculaKpisPersona({
        desde: rango.desde,
        hasta: rango.hasta,
        ahora: now,
        horario: d.horario,
        checadas: d.checadas,
        comidas: d.comidas,
        actividades: d.actividades,
        justificadas: d.justificadas.map((j) => j.fecha),
        festivos: d.festivos,
        aprobacionesExtra: d.aprobacionesExtra,
        citados: d.citados,
        entregas: d.entregas,
        fechaIngreso: d.fechaIngreso,
      });
      return { u, d, dias, totales: { ...totales, familia: familiaDePuesto(u.puesto), calificacion: d.calificacion } };
    });
    const coordinacion = await this.coordinacion(calculadas, rango, companyId);
    return calculadas.map((c) => {
      const x = coordinacion.get(c.u.id);
      return x ? { ...c, totales: { ...c.totales, equipo: x.equipo, metaRendimiento: x.metaRendimiento } } : c;
    });
  }

  /**
   * Coordinación (§7.4.5): quien tiene gente a cargo (por organigrama, dentro de lo que se ve) se mide
   * por su equipo —él incluido— y por revisar dentro de 24 h hábiles. Sin gente a cargo, nada.
   */
  private async coordinacion(
    calculadas: Calculada[],
    rango: { desde: string; hasta: string },
    companyId: number | null,
  ): Promise<Map<number, ReturnType<typeof equipoCoordinadoDe>>> {
    const out = new Map<number, ReturnType<typeof equipoCoordinadoDe>>();
    const hijos = new Map<number, number[]>();
    for (const c of calculadas) {
      const jefe = c.u.managerId;
      if (jefe == null || jefe === c.u.id) continue;
      hijos.set(jefe, [...(hijos.get(jefe) ?? []), c.u.id]);
    }
    const equipos = new Map<number, number[]>();
    for (const c of calculadas) {
      if (!hijos.has(c.u.id)) continue;
      const vistos = new Set<number>([c.u.id]);
      const cola = [...(hijos.get(c.u.id) ?? [])];
      while (cola.length) {
        const id = cola.shift()!;
        if (vistos.has(id)) continue;
        vistos.add(id);
        cola.push(...(hijos.get(id) ?? []));
      }
      equipos.set(c.u.id, [...vistos]);
    }
    if (!equipos.size) return out;

    const pares = await this.leerRevisionesDe([...equipos.keys()], rango, companyId);
    // Los festivos que no se laboran no cuentan en las 24 h hábiles (una evidencia enviada antes puede
    // revisarse dentro del rango: se miran 30 días antes).
    const noHabiles = new Set(
      (await leerFestivos(this.prisma, companyId, sumaDias(rango.desde, -30), rango.hasta))
        .filter((f) => f.modo === 'NO_SE_LABORA' && !f.finDeSemana)
        .map((f) => f.fecha),
    );
    const porId = new Map(calculadas.map((c) => [c.u.id, c.totales]));
    for (const [id, miembros] of equipos) {
      out.set(
        id,
        equipoCoordinadoDe(
          miembros.map((m) => porId.get(m)).filter((t): t is TotalesKpi => t != null),
          revisionesEnPlazo(pares.get(id) ?? [], noHabiles),
        ),
      );
    }
    return out;
  }

  /** Revisiones que hizo cada quien en el rango, con la hora en que se le envió la evidencia. */
  private async leerRevisionesDe(
    revisores: number[],
    rango: { desde: string; hasta: string },
    companyId: number | null,
  ): Promise<Map<number, Array<{ envio: Date | null; revision: Date }>>> {
    const out = new Map<number, Array<{ envio: Date | null; revision: Date }>>();
    const prisma = this.prisma as any;
    if (typeof prisma?.activityEvidenceReview?.findMany !== 'function') return out;
    const revisiones: Array<{ reviewerId: number | null; activityId: number; evidenceUserId: number; createdAt: Date }> =
      (await prisma.activityEvidenceReview.findMany({
        where: {
          reviewerId: { in: revisores },
          createdAt: { gte: workDayStart(parseWorkDate(rango.desde)), lte: workDayEnd(parseWorkDate(rango.hasta)) },
          ...companyWhere(companyId),
        },
        select: { reviewerId: true, activityId: true, evidenceUserId: true, createdAt: true },
      })) ?? [];
    if (!revisiones.length) return out;
    const evidencias: Array<{ activityId: number; userId: number; completedAt: Date | null }> =
      typeof prisma?.activityEvidence?.findMany === 'function'
        ? ((await prisma.activityEvidence.findMany({
            where: { OR: revisiones.map((r) => ({ activityId: r.activityId, userId: r.evidenceUserId })) },
            select: { activityId: true, userId: true, completedAt: true },
          })) ?? [])
        : [];
    const envioPor = new Map(evidencias.map((e) => [`${e.userId}:${e.activityId}`, e.completedAt ?? null]));
    for (const r of revisiones) {
      if (r.reviewerId == null) continue;
      const lista = out.get(r.reviewerId) ?? [];
      lista.push({ envio: envioPor.get(`${r.evidenceUserId}:${r.activityId}`) ?? null, revision: r.createdAt });
      out.set(r.reviewerId, lista);
    }
    return out;
  }

  /** Detalle de una persona, día por día, con los tramos para la línea de tiempo. */
  async getPersona(
    viewer: Viewer,
    companyId: number | null,
    userId: number,
    rango: { desde: string; hasta: string },
  ): Promise<KpisPersonaResponse> {
    const ajustes = await this.ajustes(companyId);
    return conAjustesDesempeno(ajustes, () => this.calcularPersona(viewer, companyId, userId, rango));
  }

  private async calcularPersona(
    viewer: Viewer,
    companyId: number | null,
    userId: number,
    rango: { desde: string; hasta: string },
  ): Promise<KpisPersonaResponse> {
    const { scoped, now } = await this.teamBoard.resolveScope(viewer, companyId, true);
    const persona = scoped.find((u) => u.id === userId);
    if (!persona) throw new NotFoundException('Usuario fuera de tu alcance');
    // El detalle propio no esconde lo que le asignaron por ser de otro tipo.
    const tipos = userId === viewer.id ? null : tiposVisibles(viewer);
    // Se lee a todo su equipo: se mide contra el mismo equipo que en la lista, y así el % coincide.
    const datos = await this.cargar(scoped.map((u) => u.id), companyId, rango, tipos);
    const calculadas = await this.calcularTodos(scoped, datos, rango, now, companyId);
    const referencia = referenciasDelEquipo(calculadas.map((c) => c.totales));
    const suyo = calculadas.find((c) => c.u.id === userId);
    const d = datos.get(userId) ?? vacio();
    const { dias, totales: crudos, entregas } = calculaKpisPersona({
      desde: rango.desde,
      hasta: rango.hasta,
      ahora: now,
      horario: d.horario,
      checadas: d.checadas,
      comidas: d.comidas,
      actividades: d.actividades,
      justificadas: d.justificadas.map((j) => j.fecha),
      festivos: d.festivos,
      aprobacionesExtra: d.aprobacionesExtra,
      citados: d.citados,
      entregas: d.entregas,
      fechaIngreso: d.fechaIngreso,
      detalle: true,
    });
    const totales = conReferencia(
      {
        ...crudos,
        familia: suyo?.totales.familia,
        calificacion: suyo?.totales.calificacion,
        equipo: suyo?.totales.equipo,
        metaRendimiento: suyo?.totales.metaRendimiento,
      },
      referencia,
    );
    return {
      ...fila(persona, d.horario, totales),
      desde: rango.desde,
      hasta: rango.hasta,
      generadoAt: now.toISOString(),
      supuestos: supuestosKpi(),
      // Lo más reciente arriba: es lo que el jefe viene a ver.
      dias: [...dias].reverse(),
      justificaciones: d.justificadas,
      entregas,
      ritmoReferencia: referencia.ritmo,
    };
  }

  /**
   * Los números de UNA persona (la de la sesión) en un rango, con el mismo cálculo que Desempeño y el tablero del jefe.
   * Para «Mis números del mes» del Perfil de las apps.
   *
   * No pasa por el alcance de la pizarra (`resolveScope`): ese se arma para quien mira a otros y deja fuera al propio
   * observador cuando ve a toda la empresa. Aquí cada quien ve solo lo suyo, sin la referencia del equipo.
   * Las cuentas que no se miden (dirección externa, RH, coordinación administrativa) vuelven con `seMide: false`.
   */
  async getMios(
    viewer: Viewer,
    companyId: number | null,
    rango: { desde: string; hasta: string },
    ahora: Date = new Date(),
  ): Promise<MisKpisDelRango> {
    const ajustes = await this.ajustes(companyId);
    return conAjustesDesempeno(ajustes, async () => {
      if (noSeMide(viewer)) return { seMide: false as const };
      const datos = await this.cargar([viewer.id], companyId, rango, null);
      const d = datos.get(viewer.id) ?? vacio();
      const { dias, totales } = calculaKpisPersona({
        desde: rango.desde,
        hasta: rango.hasta,
        ahora,
        horario: d.horario,
        checadas: d.checadas,
        comidas: d.comidas,
        actividades: d.actividades,
        justificadas: d.justificadas.map((j) => j.fecha),
        festivos: d.festivos,
        aprobacionesExtra: d.aprobacionesExtra,
        citados: d.citados,
        entregas: d.entregas,
        fechaIngreso: d.fechaIngreso,
      });
      return {
        seMide: true as const,
        horario: d.horario,
        totales,
        dias,
        festivos: d.festivos,
        justificadas: d.justificadas.map((j) => j.fecha),
        fechaIngreso: d.fechaIngreso,
      };
    });
  }

  /**
   * Un solo día de todo el equipo, con los tramos de la línea de tiempo (28-10, Pizarra
   * «Línea del día»). Mismo alcance y mismo cálculo que el detalle por persona: lo que se dibuja
   * aquí es lo mismo que mide Desempeño.
   */
  async getLineaDelDia(viewer: Viewer, companyId: number | null, fecha?: string | null): Promise<LineaDelDiaResponse> {
    const rango = this.resolveDias(fecha, fecha);
    const { companyWide, scoped, now } = await this.teamBoard.resolveScope(viewer, companyId, true);
    const datos = await this.cargar(
      scoped.map((u) => u.id),
      companyId,
      rango,
      null,
    );
    const personas = scoped.map((u): LineaDelDiaPersona => {
      const d = datos.get(u.id) ?? vacio();
      const { dias, totales } = calculaKpisPersona({
        desde: rango.desde,
        hasta: rango.hasta,
        ahora: now,
        horario: d.horario,
        checadas: d.checadas,
        comidas: d.comidas,
        actividades: d.actividades,
        justificadas: d.justificadas.map((j) => j.fecha),
        festivos: d.festivos,
        citados: d.citados,
        entregas: d.entregas,
        fechaIngreso: d.fechaIngreso,
        detalle: true,
      });
      const { persona, horario } = fila(u, d.horario, totales);
      const dia = dias.find((x) => x.fecha === rango.desde);
      return {
        persona,
        horario,
        dia: dia
          ? {
              entrada: dia.entrada,
              salida: dia.salida,
              abierta: dia.abierta,
              retardo: dia.retardo,
              minutosTarde: dia.minutosTarde,
              sinChecada: dia.sinChecada,
              faltaJustificada: dia.faltaJustificada,
              minutosLaborados: dia.minutosLaborados,
              minutosOcupados: dia.minutosOcupados,
              entregasDelDia: dia.entregasDelDia,
              jornada: dia.tramos?.jornada ?? [],
              comida: dia.tramos?.comida ?? [],
              actividades: dia.actividades ?? [],
            }
          : null,
      };
    });
    return {
      fecha: rango.desde,
      scope: companyWide ? 'company' : 'subtree',
      generadoAt: now.toISOString(),
      personas,
    };
  }

  /**
   * Checadas, comidas y tramos de actividad de estas personas alrededor del rango.
   *
   * Se lee un día de más por cada lado: una entrada de la víspera puede cerrarse pasada la
   * medianoche, y la salida de la última jornada del rango puede caer al día siguiente.
   *
   * `tipos` (el filtro de Luis, que solo coordina servicios) esconde el **título** de las
   * actividades de otro tipo en el detalle, no su tiempo: la productividad es de la persona.
   */
  private async cargar(
    userIds: number[],
    companyId: number | null,
    rango: { desde: string; hasta: string },
    tipos: string[] | null,
  ): Promise<Map<number, DatosPersona>> {
    const out = new Map<number, DatosPersona>();
    if (!userIds.length) return out;
    const jornadaEmpresa = (await this.parametros?.jornada(companyId).catch(() => null)) ?? null;

    const ini = new Date(workDayStart(parseWorkDate(rango.desde)).getTime() - DIA_MS);
    const fin = new Date(workDayEnd(parseWorkDate(rango.hasta)).getTime() + DIA_MS);
    const ventana = { gte: ini, lte: fin };
    const tenant = companyWhere(companyId);

    const [usuarios, checadas, comidas, asignaciones, evidencias, justificaciones] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          isActive: true,
          roleKey: true,
          tipoContrato: true,
          fechaIngreso: true,
          role: { select: { orgRoleKey: true } },
        },
      }),
      this.prisma.attendance.findMany({
        where: { userId: { in: userIds }, timestamp: ventana, ...tenant },
        select: { id: true, userId: true, type: true, timestamp: true, cierreAutomatico: true, uniformeOk: true },
        orderBy: { timestamp: 'asc' },
      }),
      this.prisma.lunchBreak.findMany({
        where: {
          userId: { in: userIds },
          date: { gte: workDateColumn(ini), lte: workDateColumn(fin) },
          ...tenant,
        },
        select: { userId: true, checkinTime: true, checkoutTime: true },
      }),
      this.prisma.activityAssignee.findMany({
        where: {
          userId: { in: userIds },
          ...tenant,
          activity: { deletedAt: null },
          OR: [
            { inicioRealAt: ventana },
            { finRealAt: ventana },
            { inicioRealAt: { lte: ini }, finRealAt: { gte: fin } },
          ],
        },
        select: { activityId: true, userId: true, inicioRealAt: true, finRealAt: true, horasPlan: true },
      }),
      this.prisma.activityEvidence.findMany({
        where: {
          userId: { in: userIds },
          ...tenant,
          activity: { deletedAt: null },
          OR: [
            { entryPhotoUploadedAt: ventana },
            { exitPhotoUploadedAt: ventana },
            { completedAt: ventana },
            { entryPhotoUploadedAt: { lte: ini }, exitPhotoUploadedAt: { gte: fin } },
          ],
        },
        select: {
          activityId: true,
          userId: true,
          status: true,
          entryPhotoUploadedAt: true,
          exitPhotoUploadedAt: true,
          completedAt: true,
        },
      }),
      this.prisma.attendanceJustification.findMany({
        where: {
          userId: { in: userIds },
          date: { gte: workDateColumn(parseWorkDate(rango.desde)), lte: workDateColumn(parseWorkDate(rango.hasta)) },
          ...tenant,
        },
        select: { userId: true, date: true, reason: true },
      }),
    ]);

    // Horario propio y decisiones de horas extra. Van aparte del `Promise.all` de arriba
    // porque son tablas nuevas: un cliente Prisma sin ellas (pruebas con mock) no debe
    // tumbar el tablero entero, solo quedarse sin ese dato.
    const [horarios, aprobaciones, festivos, citados] = await Promise.all([
      this.leerHorarios(userIds, companyId),
      this.leerAprobacionesExtra(userIds, rango, companyId),
      // En fin de semana el festivo no cambia nada aquí: ya no es laborable.
      leerFestivos(this.prisma, companyId, rango.desde, rango.hasta).then((l) => l.filter((f) => !f.finDeSemana)),
      leerCitados(this.prisma, companyId, userIds, rango.desde, rango.hasta),
    ]);
    const fechasDelRango = diasDelRango(rango.desde, rango.hasta);
    const citadosDe = (userId: number, base: HorarioKpi) => {
      const out: NonNullable<EntradaKpiPersona['citados']> = {};
      for (const fecha of fechasDelRango) {
        const c = citados.get(claveCitado(userId, fecha));
        if (c) out[fecha] = { ...horarioCitado(base, c), graciaMin: c.graciaMin, programado: c.programado };
      }
      return out;
    };

    // Sesiones de trabajo que tocan la ventana. Una actividad iniciada hace semanas no aparece
    // por su `inicioRealAt`, pero sí por la sesión que tuvo esta semana.
    await cerrarSesionesVencidas(this.prisma, { userIds, companyId });
    const sesionesEnVentana = await leerSesiones(this.prisma, { userIds, companyId, desde: ini, hasta: fin });
    const paresConSesion = [...sesionesEnVentana.values()].map((lista) => lista[0]);

    // Una fila por persona y actividad, juntando lo que diga la asignación y la evidencia.
    const clave = (userId: number, activityId: number) => `${userId}:${activityId}`;
    const asignacionPor = new Map(asignaciones.map((a) => [clave(a.userId, a.activityId), a]));
    const evidenciaPor = new Map(evidencias.map((e) => [clave(e.userId, e.activityId), e]));
    const claves = new Set([...asignacionPor.keys(), ...evidenciaPor.keys(), ...sesionesEnVentana.keys()]);
    const activityIds = [
      ...new Set([...asignaciones, ...evidencias, ...paresConSesion].map((r) => r.activityId)),
    ];
    // Todas las sesiones de esas actividades (no solo las de la ventana): si una persona ya
    // tiene sesiones, su intervalo de antes deja de medir aunque caiga dentro del rango.
    const sesiones = await leerSesiones(this.prisma, { userIds, activityIds, companyId });

    // Las que se encontraron por un lado pero tienen fila del otro fuera de la ventana.
    const [actividades, asignacionesExtra, evidenciasExtra] = activityIds.length
      ? await Promise.all([
          this.prisma.activity.findMany({
            where: { id: { in: activityIds }, deletedAt: null },
            select: {
              id: true,
              anNumber: true,
              titulo: true,
              estatus: true,
              coreKind: true,
              fechaFinalizacion: true,
              periodoInicio: true,
              periodoFin: true,
              tiempoEstimadoMin: true,
              estandarCambiadoMotivo: true,
              tiempoMaximoMin: true,
              deletedAt: true,
            },
          }),
          this.prisma.activityAssignee.findMany({
            where: { activityId: { in: activityIds }, userId: { in: userIds } },
            select: { activityId: true, userId: true, inicioRealAt: true, finRealAt: true, horasPlan: true },
          }),
          this.prisma.activityEvidence.findMany({
            where: { activityId: { in: activityIds }, userId: { in: userIds } },
            select: {
              activityId: true,
              userId: true,
              status: true,
              entryPhotoUploadedAt: true,
              exitPhotoUploadedAt: true,
              completedAt: true,
            },
          }),
        ])
      : [[], [], []];
    for (const a of asignacionesExtra) {
      const k = clave(a.userId, a.activityId);
      if (claves.has(k) && !asignacionPor.has(k)) asignacionPor.set(k, a);
    }
    for (const e of evidenciasExtra) {
      const k = clave(e.userId, e.activityId);
      if (claves.has(k) && !evidenciaPor.has(k)) evidenciaPor.set(k, e);
    }
    const actividadPor = new Map(actividades.map((a) => [a.id, a]));

    for (const u of usuarios) {
      const plantilla = resolveAccessScheduleKey({
        isActive: u.isActive,
        roleKey: u.roleKey,
        orgRoleKey: u.role?.orgRoleKey ?? null,
        tipoContrato: u.tipoContrato,
      });
      const horario = horarioDePersona(plantilla, horarios.get(u.id) ?? null, jornadaEmpresa);
      out.set(u.id, {
        // Sin fila propia esto devuelve exactamente la plantilla de siempre.
        horario,
        citados: citadosDe(u.id, horario),
        fechaIngreso: u.fechaIngreso ?? null,
        checadas: [],
        comidas: [],
        actividades: [],
        justificadas: [],
        aprobacionesExtra: aprobaciones.get(u.id) ?? [],
        festivos: Object.fromEntries(
          festivos.map((f) => {
            const como = comoLeToca(f, { userId: u.id });
            return [
              f.fecha,
              { nombre: f.nombre, trabaja: como.trabaja, entrada: como.horario?.entrada ?? null, salida: como.horario?.salida ?? null },
            ];
          }),
        ),
        entregas: [],
        calificacion: { n: 0, pct: null },
      });
    }

    for (const c of checadas) {
      out.get(c.userId)?.checadas.push({
        id: c.id,
        tipo: c.type,
        at: c.timestamp,
        cierreAutomatico: c.cierreAutomatico,
        uniformeOk: c.uniformeOk,
      });
    }
    for (const c of comidas) {
      out.get(c.userId)?.comidas.push({ inicio: c.checkinTime, fin: c.checkoutTime ?? null });
    }
    for (const j of justificaciones) {
      // `date` es `@db.Date`: llega a medianoche UTC y se lee en UTC.
      out.get(j.userId)?.justificadas.push({ fecha: j.date.toISOString().slice(0, 10), motivo: j.reason });
    }
    // Permisos y vacaciones aprobados: esos días tampoco cuentan como perdidos.
    for (const p of await this.leerPermisos(userIds, rango, companyId)) {
      const d = out.get(p.userId);
      if (d && !d.justificadas.some((j) => j.fecha === p.fecha)) d.justificadas.push({ fecha: p.fecha, motivo: p.motivo });
    }
    for (const k of claves) {
      const [userId, activityId] = k.split(':').map(Number);
      const act = actividadPor.get(activityId);
      if (!act || act.deletedAt) continue;
      const asig = asignacionPor.get(k) ?? null;
      const ev = evidenciaPor.get(k) ?? null;
      const cerrada = estatusCerrado(act.estatus);
      const tiempos = tiemposReales({
        inicioRealAt: asig?.inicioRealAt ?? null,
        finRealAt: asig?.finRealAt ?? null,
        entryPhotoUploadedAt: ev?.entryPhotoUploadedAt ?? null,
        exitPhotoUploadedAt: ev?.exitPhotoUploadedAt ?? null,
        evidenciaCompletedAt: ev?.completedAt ?? null,
        fechaFinalizacion: act.fechaFinalizacion,
        cerrada,
      });
      const visible = !tipos || (act.coreKind != null && tipos.includes(act.coreKind));
      const periodo = periodoDeActividad(act);
      out.get(userId)?.actividades.push({
        activityId,
        anNumber: visible ? act.anNumber : null,
        titulo: visible ? act.titulo : 'Actividad de otra área',
        inicio: tiempos.inicio,
        fin: tiempos.fin,
        terminada: cerrada || ev?.status === 'COMPLETED',
        periodoFin: esMultiDia(periodo) ? periodo!.fin : null,
        sesiones: sesiones.get(k) ?? null,
        topeDiarioMin: topeDeTiempo(planDe(asig?.horasPlan, estimadoParaKpi(act)), act.tiempoMaximoMin),
      });
    }

    // Entregas: lo último que se lee, aparte, para no cambiar el orden de lo de arriba.
    const { entregas, calificaciones } = await this.leerEntregas(userIds, companyId, ini, fin, tipos);
    for (const [userId, lista] of entregas) {
      const d = out.get(userId);
      if (d) d.entregas = lista;
    }
    for (const [userId, c] of calificaciones) {
      const d = out.get(userId);
      if (d) d.calificacion = c;
    }

    return out;
  }

  /**
   * Las actividades de estas personas vistas como entregas: hasta cuándo había que entregarlas
   * (el límite del semáforo), cuándo las entregó cada quien y qué dijo el jefe la primera vez.
   *
   * «Entregada» es lo mismo que en la pizarra: envió su evidencia completa o la actividad se
   * cerró, y la hora es la de SU fin (fin real, foto de salida o evidencia), no la de la
   * aprobación. Quien solo reparte un despacho no entrega nada. Se leen las asignadas hasta
   * `ENTREGAS_ANTES_DIAS` antes del rango; el filtro fino (entregó o venció dentro) es de
   * `entregasDelRango`.
   */
  private async leerEntregas(
    userIds: number[],
    companyId: number | null,
    ini: Date,
    fin: Date,
    tipos: string[] | null,
  ): Promise<{ entregas: Map<number, EntregaKpi[]>; calificaciones: Map<number, { n: number; pct: number | null }> }> {
    const out = new Map<number, EntregaKpi[]>();
    const calificaciones = new Map<number, { n: number; pct: number | null }>();
    const desde = new Date(ini.getTime() - ENTREGAS_ANTES_DIAS * DIA_MS);
    const filas = ((await this.prisma.activityAssignee.findMany({
      where: {
        userId: { in: userIds },
        retiradoAt: null,
        ...companyWhere(companyId),
        activity: { deletedAt: null, cancelledAt: null, fechaAsignacion: { gte: desde, lte: fin } },
      },
      select: {
        activityId: true,
        userId: true,
        rol: true,
        inicioRealAt: true,
        finRealAt: true,
        horasPlan: true,
        activity: {
          select: {
            anNumber: true,
            titulo: true,
            estatus: true,
            coreKind: true,
            tipoClave: true,
            ticketType: true,
            ticketTypeCustom: true,
            creadoPorId: true,
            cotizacion: { select: { status: true } },
            assignmentCharge: true,
            fechaInicio: true,
            fechaMaxima: true,
            fechaEntregaEsperada: true,
            fechaFinalizacion: true,
            periodoInicio: true,
            periodoFin: true,
            tiempoEstimadoMin: true,
              estandarCambiadoMotivo: true,
            tiempoMaximoMin: true,
            tiempoEstandarMin: true,
            activityEvidences: {
              where: { userId: { in: userIds } },
              select: {
                userId: true,
                status: true,
                reviewStatus: true,
                reviewNotes: true,
                completedAt: true,
                entryPhotoUploadedAt: true,
                exitPhotoUploadedAt: true,
              },
            },
          },
        },
      },
    })) ?? []);
    const propias = filas.filter(
      (f) =>
        f.activity &&
        !/cancel/i.test(f.activity.estatus ?? '') &&
        !(f.activity.assignmentCharge === 'despacho' && String(f.rol) === 'LEAD'),
    );
    if (!propias.length) return { entregas: out, calificaciones };

    // Revisiones de su evidencia, en orden: la primera decide «a la primera».
    // (Un cliente Prisma sin la tabla —pruebas con mock— se queda sin revisiones, no sin tablero.)
    const prisma = this.prisma as any;
    const conRevisiones = typeof prisma?.activityEvidenceReview?.findMany === 'function';
    const revisiones: Array<{
      activityId: number;
      evidenceUserId: number;
      decision: string;
      createdAt?: Date | null;
      score?: number | null;
      reviewerId?: number | null;
    }> = conRevisiones
      ? ((await prisma.activityEvidenceReview.findMany({
          where: {
            evidenceUserId: { in: userIds },
            activityId: { in: [...new Set(propias.map((f) => f.activityId))] },
            ...companyWhere(companyId),
          },
          select: { activityId: true, evidenceUserId: true, decision: true, createdAt: true, score: true, reviewerId: true },
          orderBy: { createdAt: 'asc' },
        })) ?? [])
      : [];
    // El promedio de cada revisor sale de todo lo que calificó en la empresa, no solo de esta gente.
    const todasLasCalificaciones: CalificacionRevision[] = conRevisiones
      ? (((await prisma.activityEvidenceReview.findMany({
          where: {
            score: { not: null },
            createdAt: { gte: desde, lte: fin },
            ...companyWhere(companyId),
          },
          select: { reviewerId: true, score: true },
        })) ?? []) as Array<{ reviewerId: number | null; score: number | null }>)
          .filter((r) => r.score != null)
          .map((r) => ({ reviewerId: r.reviewerId, score: Number(r.score) }))
      : [];
    const medias = mediasDeRevisores(todasLasCalificaciones);
    const calificadasPor = new Map<number, CalificacionRevision[]>();
    for (const r of revisiones) {
      if (r.score == null || !r.createdAt || r.createdAt < ini || r.createdAt > fin) continue;
      const lista = calificadasPor.get(r.evidenceUserId) ?? [];
      lista.push({ reviewerId: r.reviewerId ?? null, score: Number(r.score) });
      calificadasPor.set(r.evidenceUserId, lista);
    }
    for (const [userId, lista] of calificadasPor) calificaciones.set(userId, calificacionCalibrada(lista, medias));
    // Sus sesiones de reloj: de ahí sale cuánto trabajó de verdad en cada una.
    const sesiones = await leerSesiones(this.prisma, {
      userIds,
      activityIds: [...new Set(propias.map((f) => f.activityId))],
      companyId,
    });
    const ahora = new Date();

    const revisionesPor = new Map<string, string[]>();
    for (const r of revisiones) {
      const k = `${r.evidenceUserId}:${r.activityId}`;
      const lista = revisionesPor.get(k) ?? [];
      lista.push(r.decision);
      revisionesPor.set(k, lista);
    }

    // Lo de antes del 29-10 no trae tiempo estándar: se usa la mediana real de su tipo (ver `estandarDeRespaldo`).
    const sinEstandar: Array<{ entrega: EntregaKpi; tipo: string }> = [];
    const realesPorTipo = new Map<string, number[]>();
    for (const f of propias) {
      const a = f.activity;
      const ev = (a.activityEvidences ?? []).find((e) => e.userId === f.userId) ?? null;
      // Una no cumplida / cierre administrativo o de jornada: cerrada sin entrega real.
      const noCumplida = estatusNoCumplida(a.estatus);
      const cierreAdmin =
        /cerrada por/i.test(String(ev?.reviewNotes ?? '')) ||
        /cierre de jornada|fin de jornada|CIERRE_JORNADA/i.test(String(ev?.reviewNotes ?? ''));
      const cerrada = estatusCerrado(a.estatus) && !noCumplida && !cierreAdmin;
      const envio = ev?.status === 'COMPLETED' && !cierreAdmin;
      const tiempos = tiemposReales({
        inicioRealAt: f.inicioRealAt ?? null,
        finRealAt: f.finRealAt ?? null,
        entryPhotoUploadedAt: ev?.entryPhotoUploadedAt ?? null,
        exitPhotoUploadedAt: ev?.exitPhotoUploadedAt ?? null,
        evidenciaCompletedAt: ev?.completedAt ?? null,
        fechaFinalizacion: a.fechaFinalizacion,
        cerrada,
      });
      // Entrega = evidencia de la persona (finRealAt / COMPLETED), no la aprobación ni el cierre admin.
      const entregadaAt =
        noCumplida || cierreAdmin
          ? null
          : envio
            ? (tiempos.fin ?? ev?.completedAt ?? null)
            : cerrada
              ? // Cerrada normal sin evidencia (tipos que no la piden): sigue contando con su fin real.
                (tiempos.fin ?? a.fechaFinalizacion ?? null)
              : null;
      const decisiones = revisionesPor.get(`${f.userId}:${f.activityId}`) ?? [];
      const devuelta = (d: string) => /^DEVUELTA/i.test(d);
      const visible = !tipos || (a.coreKind != null && tipos.includes(a.coreKind));
      const periodo = periodoDeActividad(a);
      const lista = out.get(f.userId) ?? [];
      const entrega: EntregaKpi = {
        activityId: f.activityId,
        anNumber: visible ? a.anNumber : null,
        titulo: visible ? a.titulo : 'Actividad de otra área',
        limite: limiteDeEntrega(a),
        entregadaAt,
        primeraRevision: decisiones.length ? (devuelta(decisiones[0]) ? 'DEVUELTA' : 'APROBADA') : null,
        devoluciones: decisiones.filter(devuelta).length,
        minutosPlan: planDe(f.horasPlan, estimadoParaKpi(a)),
        minutosMaximo: a.tiempoMaximoMin ?? null,
        minutosReales: minutosTrabajados({
          inicio: tiempos.inicio,
          fin: tiempos.fin,
          sesiones: sesiones.get(`${f.userId}:${f.activityId}`) ?? null,
          ahora,
        }),
        diasPeriodo: periodo ? diasDelRango(periodo.inicio, periodo.fin).length : 1,
        minutosEstandar: a.tiempoEstandarMin ?? null,
        // §7.4.3: la creó quien la hace; gana la mitad hasta que un superior la aprueba.
        autoasignada: a.creadoPorId != null && a.creadoPorId === f.userId,
        aprobada:
          ev?.reviewStatus === 'APPROVED' || decisiones.some((x) => /^APROBADA/i.test(x)) || /finalizad/i.test(a.estatus ?? ''),
        // §7.4.10: la cotización solo cuenta marcada como enviada (o ya aprobada, rechazada o vencida). «Comercial»
        // se usa también para contabilidad o seguimiento: la regla es solo para lo que es una cotización.
        sinCotizacionEnviada: esCotizacion(a) && (a.cotizacion?.status ?? 'DRAFT') === 'DRAFT',
      };
      lista.push(entrega);
      out.set(f.userId, lista);
      // El tipo de los 28 cuando lo tiene (auditoría 19-12): el respaldo de una visita no sale de las cotizaciones.
      const tipo = claveDeTipoNuevo((a as { tipoClave?: string | null }).tipoClave) ?? claveDeTipo(a) ?? 'otro';
      if (a.tiempoEstandarMin == null) sinEstandar.push({ entrega, tipo });
      if (entregadaAt && (entrega.minutosReales ?? 0) > 0) {
        realesPorTipo.set(tipo, [...(realesPorTipo.get(tipo) ?? []), entrega.minutosReales!]);
      }
    }
    // Un tipo con pocos casos usa la mediana de todo lo entregado (con el mismo tope de lo que duró).
    const todos = [...realesPorTipo.values()].flat();
    const general = todos.length >= MUESTRAS_MINIMAS ? mediana(todos) : null;
    for (const { entrega, tipo } of sinEstandar) {
      const reales = realesPorTipo.get(tipo) ?? [];
      entrega.minutosEstandar = estandarDeRespaldo(
        reales.length >= MUESTRAS_MINIMAS ? mediana(reales) : general,
        entrega.minutosReales ?? null,
        entrega.minutosPlan ?? null,
      );
    }
    return { entregas: out, calificaciones };
  }

  /**
   * Días de permiso o vacaciones aprobados dentro del rango, uno por fecha. Una tabla vacía o
   * un cliente sin ella (pruebas con mock) devuelve nada: los días cuentan como siempre.
   */
  private async leerPermisos(
    userIds: number[],
    rango: { desde: string; hasta: string },
    companyId: number | null,
  ): Promise<Array<{ userId: number; fecha: string; motivo: string }>> {
    const prisma = this.prisma as any;
    if (typeof prisma?.leaveRequest?.findMany !== 'function') return [];
    const ETIQUETA: Record<string, string> = {
      VACATION: 'Vacaciones',
      SICK: 'Incapacidad',
      PERSONAL: 'Permiso personal',
      MATERNITY: 'Maternidad',
      PATERNITY: 'Paternidad',
      BEREAVEMENT: 'Duelo',
      UNPAID: 'Permiso sin goce',
    };
    try {
      const filas = await prisma.leaveRequest.findMany({
        where: {
          userId: { in: userIds },
          status: 'APPROVED',
          // Un permiso por horas no quita el día: solo mueve su entrada o su salida (`leerCitados`).
          horaDesde: null,
          startDate: { lte: workDateColumn(parseWorkDate(rango.hasta)) },
          endDate: { gte: workDateColumn(parseWorkDate(rango.desde)) },
          ...companyWhere(companyId),
        },
        select: { userId: true, type: true, startDate: true, endDate: true },
      });
      const out: Array<{ userId: number; fecha: string; motivo: string }> = [];
      for (const f of filas ?? []) {
        // `@db.Date`: medianoche UTC, se lee en UTC.
        const ini = f.startDate.toISOString().slice(0, 10);
        const fin = f.endDate.toISOString().slice(0, 10);
        const desde = ini > rango.desde ? ini : rango.desde;
        const hasta = fin < rango.hasta ? fin : rango.hasta;
        for (const fecha of diasDelRango(desde, hasta)) {
          out.push({ userId: f.userId, fecha, motivo: ETIQUETA[f.type] ?? 'Permiso aprobado' });
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  /**
   * Horario propio de cada persona, si alguien se lo escribió.
   *
   * El mapa vuelve vacío cuando la tabla no existe todavía o la lectura falla, y eso
   * significa exactamente «manda su plantilla»: es el comportamiento de siempre, así que
   * un fallo aquí no le cambia el retardo ni el tiempo extra a nadie.
   */
  private async leerHorarios(
    userIds: number[],
    companyId: number | null,
  ): Promise<Map<number, {
    horaEntrada: string | null;
    horaSalida: string | null;
    dias: number[];
    graciaMin: number | null;
    jornadaOrdinariaMin: number | null;
  }>> {
    const out = new Map<number, any>();
    const prisma = this.prisma as any;
    if (typeof prisma?.workSchedule?.findMany !== 'function') return out;
    try {
      const filas = await prisma.workSchedule.findMany({
        where: { userId: { in: userIds }, ...companyWhere(companyId) },
        select: {
          userId: true,
          horaEntrada: true,
          horaSalida: true,
          dias: true,
          graciaMin: true,
          jornadaOrdinariaMin: true,
        },
      });
      for (const f of filas ?? []) {
        out.set(f.userId, {
          horaEntrada: f.horaEntrada ?? null,
          horaSalida: f.horaSalida ?? null,
          dias: Array.isArray(f.dias) ? f.dias : [],
          graciaMin: f.graciaMin ?? null,
          jornadaOrdinariaMin: f.jornadaOrdinariaMin ?? null,
        });
      }
    } catch {
      /* sin horario propio: manda la plantilla */
    }
    return out;
  }

  /** Decisiones de horas extra del rango, por persona y día. */
  private async leerAprobacionesExtra(
    userIds: number[],
    rango: { desde: string; hasta: string },
    companyId: number | null,
  ): Promise<Map<number, AprobacionExtra[]>> {
    const out = new Map<number, AprobacionExtra[]>();
    const prisma = this.prisma as any;
    if (typeof prisma?.overtimeApproval?.findMany !== 'function') return out;
    try {
      const filas = await prisma.overtimeApproval.findMany({
        where: {
          userId: { in: userIds },
          fecha: {
            gte: workDateColumn(parseWorkDate(rango.desde)),
            lte: workDateColumn(parseWorkDate(rango.hasta)),
          },
          ...companyWhere(companyId),
        },
        select: { userId: true, fecha: true, minutos: true, estado: true, nota: true },
      });
      for (const f of filas ?? []) {
        const lista = out.get(f.userId) ?? [];
        // `fecha` es `@db.Date`: llega a medianoche UTC y se lee en UTC.
        lista.push({
          fecha: f.fecha.toISOString().slice(0, 10),
          minutos: f.minutos,
          estado: f.estado as EstadoExtra,
          nota: f.nota ?? null,
        });
        out.set(f.userId, lista);
      }
    } catch {
      /* sin decisiones: todo el extra queda pendiente, que es lo honesto */
    }
    return out;
  }
}

/**
 * Quién decide el tiempo extra de quién, para no ofrecer un botón que `HorasExtraService` va a rechazar: nadie el suyo, y
 * Recursos Humanos solo el de quien le reporta (Adam, 29-10 y 30-11-2026).
 */
export function decideExtraDe(viewer: Viewer, persona: ScopedPersona, gente: readonly ScopedPersona[]): boolean {
  if (persona.id === viewer.id) return false;
  if (esDireccion(viewer) || viewer.roleKey !== 'rh') return true;
  const jefeDe = new Map(gente.map((g) => [g.id, g.managerId ?? null]));
  const vistos = new Set<number>([persona.id]);
  let jefe = persona.managerId ?? null;
  while (jefe != null && !vistos.has(jefe)) {
    if (jefe === viewer.id) return true;
    vistos.add(jefe);
    jefe = jefeDe.get(jefe) ?? null;
  }
  return false;
}

/** Del más reciente al más viejo. Una jornada que sigue abierta todavía no se decide: aún está sumando. */
export function extraPorDecidirDe(dias: readonly DiaKpi[]): ExtraPorDecidir[] {
  return dias
    .filter((d) => !d.abierta && (d.minutosExtra ?? 0) > 0 && (d.extraEstado ?? 'PENDIENTE') === 'PENDIENTE')
    .map((d) => ({ fecha: d.fecha, minutos: d.minutosExtra ?? 0, entrada: d.entrada, salida: d.salida }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** Plan de una persona en una actividad: su `horasPlan` si se lo pusieron, si no el estimado de la actividad. */
function planDe(horasPlan: unknown, tiempoEstimadoMin?: number | null): number | null {
  const n = horasPlan == null ? null : Number(horasPlan);
  return minutosPlanDeHoras(n != null && Number.isFinite(n) ? n : null) ?? tiempoEstimadoMin ?? null;
}

/** Una actividad comercial que es una cotización: ligada a una, o con «cotiza…» en el título. */
export function esCotizacion(a: { coreKind?: string | null; titulo?: string | null; cotizacion?: unknown }): boolean {
  return a.coreKind === 'comercial' && (a.cotizacion != null || /cotiza/i.test(a.titulo ?? ''));
}

function vacio(): DatosPersona {
  return {
    horario: horarioDePlantilla(null),
    fechaIngreso: null,
    checadas: [],
    comidas: [],
    actividades: [],
    justificadas: [],
    aprobacionesExtra: [],
    entregas: [],
    festivos: {},
    calificacion: { n: 0, pct: null },
  };
}

function fila(
  u: { id: number; nombre: string; email: string; avatarUrl: string | null; puesto: string | null },
  horario: HorarioKpi,
  totales: TotalesKpi,
): KpiPersonaFila {
  return {
    persona: { id: u.id, nombre: u.nombre, email: u.email, avatarUrl: u.avatarUrl, puesto: u.puesto },
    horario: {
      clave: horario.clave,
      etiqueta: horario.personalizado
        ? `Horario propio${horario.entrada ? ` · entra ${horario.entrada}` : ''}`
        : (ETIQUETA_HORARIO[horario.clave ?? 'none'] ?? 'Sin horario'),
      entrada: horario.entrada,
      salida: horario.salida,
      graciaMin: horario.graciaMin,
      jornadaOrdinariaMin: horario.jornadaOrdinariaMin,
      dias: horario.diasLaborables,
      personalizado: horario.personalizado,
    },
    totales,
    ...semaforoKpi(totales),
  };
}
