/**
 * «Mis números del mes» del Perfil de las apps (20-12-2026): horas trabajadas, puntualidad y actividades.
 *
 * No calcula nada nuevo de asistencia ni de desempeño: toma los totales que `calculaKpisPersona` ya da a Desempeño y al
 * tablero del jefe (`kpis-equipo.ts`) y solo los pone en la forma que pinta la pantalla. Lo único propio es la jornada
 * que le tocaba en el mes (el «144» de «112 de 144 h»), que sale del mismo horario, los mismos festivos y las mismas
 * faltas justificadas que usa ese cálculo.
 *
 * Módulo puro: sin Nest ni Prisma.
 */
import { workDateKeyOf } from '../common/time/workday.js';
import { diasDelRango, esLaborable, horarioDelDia, sumaDias, type FestivoKpi, type HorarioKpi, type TotalesKpi } from './kpis-equipo.js';

/** Hasta dónde atrás se puede pedir un mes (no hay datos de checador antes). */
export const PRIMER_MES_CONSULTABLE = '2020-01';

export type RangoDelMes = {
  /** `AAAA-MM`. */
  mes: string;
  /** Primer y último día del mes, `AAAA-MM-DD`. */
  desde: string;
  hasta: string;
  /** El mes corre todavía: el último día que cuenta es hoy. */
  enCurso: boolean;
  /** Último día que ya pasó (o es hoy): `min(hasta, hoy)`. */
  hastaEfectivo: string;
};

export type ResultadoMes = { ok: true; rango: RangoDelMes } | { ok: false; error: string };

/** `YYYY-MM` → los días del mes. Sin parámetro, el mes de hoy (en hora de México). Un mes futuro no existe todavía. */
export function resolverMes(mes: string | null | undefined, hoy: string): ResultadoMes {
  const pedido = (mes ?? '').trim() || hoy.slice(0, 7);
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(pedido);
  if (!m) return { ok: false, error: 'El mes debe venir como AAAA-MM, por ejemplo 2026-12.' };
  if (pedido > hoy.slice(0, 7)) return { ok: false, error: 'Ese mes todavía no llega.' };
  if (pedido < PRIMER_MES_CONSULTABLE) return { ok: false, error: `No hay datos antes de ${PRIMER_MES_CONSULTABLE}.` };
  const desde = `${pedido}-01`;
  const anio = Number(m[1]);
  const numero = Number(m[2]);
  const siguiente = numero === 12 ? `${anio + 1}-01-01` : `${anio}-${String(numero + 1).padStart(2, '0')}-01`;
  const hasta = sumaDias(siguiente, -1);
  const enCurso = hoy <= hasta;
  return { ok: true, rango: { mes: pedido, desde, hasta, enCurso, hastaEfectivo: enCurso ? hoy : hasta } };
}

export type JornadaDelMes = {
  /** Minutos que le tocaba trabajar en todo el mes. */
  planMin: number;
  /** Lo mismo, solo de los días que ya pasaron (o es hoy). */
  planAlDiaMin: number;
  /** Días laborables que le tocaban (todo el mes). */
  diasPlan: number;
};

/**
 * La jornada que le tocaba: cada día laborable (su horario y sus festivos) por su jornada ordinaria neta, sin los días
 * que justificó (permiso, vacaciones, incapacidad) ni los anteriores a su ingreso. Sin horario (dirección 24/7) es 0.
 */
export function jornadaDelMes(e: {
  rango: RangoDelMes;
  horario: HorarioKpi;
  festivos: Record<string, FestivoKpi>;
  justificadas: readonly string[];
  /** Día de ingreso `AAAA-MM-DD` o null. */
  ingreso: string | null;
}): JornadaDelMes {
  const justificadas = new Set(e.justificadas);
  let planMin = 0;
  let planAlDiaMin = 0;
  let diasPlan = 0;
  for (const fecha of diasDelRango(e.rango.desde, e.rango.hasta)) {
    const festivo = e.festivos[fecha] ?? null;
    if (!esLaborable(e.horario, fecha, festivo)) continue;
    if (justificadas.has(fecha)) continue;
    if (e.ingreso && fecha < e.ingreso) continue;
    const min = horarioDelDia(e.horario, festivo).jornadaOrdinariaMin;
    if (!min) continue;
    planMin += min;
    diasPlan += 1;
    if (fecha <= e.rango.hastaEfectivo) planAlDiaMin += min;
  }
  return { planMin, planAlDiaMin, diasPlan };
}

const aHoras = (min: number): number => Math.round((min / 60) * 10) / 10;
const pct = (parte: number, todo: number): number | null => (todo > 0 ? Math.round((parte / todo) * 100) : null);

export type ResumenMes = {
  mes: string;
  desde: string;
  hasta: string;
  /** El mes todavía corre: las cifras llegan hasta `hastaEfectivo`. */
  enCurso: boolean;
  hastaEfectivo: string;
  /** false = cuenta que no se mide en Desempeño (dirección, RH externa…): no hay cifras que enseñar. */
  seMide: boolean;
  horas: {
    /** Horas trabajadas en el mes (checadas menos comida), un decimal. */
    trabajadas: number;
    /** Lo mismo en minutos exactos: «0.4 h» vuelto a minutos decía 24 junto a los 22 de «Tu semana». */
    trabajadasMin: number;
    /** Lo que le tocaba en todo el mes, un decimal. */
    plan: number;
    /** Lo que le tocaba hasta hoy. En un mes cerrado es igual a `plan`. */
    planAlDia: number;
    /** Trabajadas contra `plan` (barra del mes). null si no tiene jornada fija. */
    pctDelMes: number | null;
    /** Trabajadas contra `planAlDia`. */
    pctAlDia: number | null;
  } | null;
  puntualidad: {
    /** % de entradas a tiempo. null mientras no haya días que medir. */
    pct: number | null;
    puntuales: number;
    /** Días en que debía checar. */
    esperados: number;
    retardos: number;
  } | null;
  actividades: {
    /** Entregadas en el mes más las que vencieron sin entregar (lo que Desempeño califica). */
    medidas: number;
    terminadas: number;
    aTiempo: number;
    tarde: number;
    sinEntregar: number;
    /** De las medidas, % entregado a tiempo. */
    pctATiempo: number | null;
  } | null;
  generadoAt: string;
};

/** Los totales del cálculo de Desempeño y la jornada del mes → lo que pinta la tarjeta. */
export function armarResumenMes(e: {
  rango: RangoDelMes;
  seMide: boolean;
  totales: Pick<TotalesKpi, 'minutosLaborados' | 'retardos' | 'asistenciaPuntual' | 'entregas'> | null;
  jornada: JornadaDelMes | null;
  ahora: Date;
}): ResumenMes {
  const base = {
    mes: e.rango.mes,
    desde: e.rango.desde,
    hasta: e.rango.hasta,
    enCurso: e.rango.enCurso,
    hastaEfectivo: e.rango.hastaEfectivo,
    generadoAt: e.ahora.toISOString(),
  };
  if (!e.seMide || !e.totales) return { ...base, seMide: false, horas: null, puntualidad: null, actividades: null };
  const t = e.totales;
  const j = e.jornada ?? { planMin: 0, planAlDiaMin: 0, diasPlan: 0 };
  return {
    ...base,
    seMide: true,
    horas: {
      trabajadas: aHoras(t.minutosLaborados),
      trabajadasMin: Math.round(t.minutosLaborados),
      plan: aHoras(j.planMin),
      planAlDia: aHoras(j.planAlDiaMin),
      pctDelMes: pct(t.minutosLaborados, j.planMin),
      pctAlDia: pct(t.minutosLaborados, j.planAlDiaMin),
    },
    puntualidad: {
      pct: t.asistenciaPuntual.pct,
      puntuales: t.asistenciaPuntual.puntuales,
      esperados: t.asistenciaPuntual.esperados,
      retardos: t.retardos,
    },
    actividades: {
      medidas: t.entregas.medidas,
      terminadas: t.entregas.aTiempo + t.entregas.tarde,
      aTiempo: t.entregas.aTiempo,
      tarde: t.entregas.tarde,
      sinEntregar: t.entregas.sinEntregar,
      pctATiempo: t.entregas.pctATiempo,
    },
  };
}

/** Día de ingreso en calendario (el campo es `@db.Date`: llega a medianoche UTC). */
export function ingresoComoDia(fechaIngreso: Date | null | undefined, ahora: Date): string | null {
  return fechaIngreso ? workDateKeyOf(fechaIngreso, ahora) : null;
}
