/**
 * Disponibilidad de la gente al asignar con IA (13-12-2026). Sin IA, puro y con pruebas.
 *
 * Antes la propuesta elegía persona sin saber si ese día estaba de vacaciones, incapacitada o con
 * la jornada llena. Ahora el servicio carga las ausencias aprobadas y los minutos que ya tiene
 * asignados cada quien, y aquí se decide:
 * - Si nadie dijo quién, no se sugiere a quien falta ese día y, entre parecidas, va la menos cargada.
 * - Si la nombraron, se respeta (manda quien asigna), pero la tarjeta avisa.
 */
export type TipoAusencia = 'VACATION' | 'SICK' | 'PERSONAL' | 'MATERNITY' | 'PATERNITY' | 'BEREAVEMENT' | 'UNPAID';

/** Permiso aprobado, con días en hora de México (`AAAA-MM-DD`, ambos incluidos). */
export type Ausencia = { userId: number; desde: string; hasta: string; tipo: TipoAusencia | string };

/** Minutos ya asignados a una persona en un día (actividades abiertas que empiezan ese día). */
export type CargaDia = { userId: number; dia: string; minutos: number; actividades: number };

const ETIQUETA_AUSENCIA: Record<string, string> = {
  VACATION: 'de vacaciones',
  SICK: 'con incapacidad',
  PERSONAL: 'con permiso',
  MATERNITY: 'con licencia',
  PATERNITY: 'con licencia',
  BEREAVEMENT: 'con permiso por duelo',
  UNPAID: 'con permiso sin goce',
};

/** Jornada de referencia cuando la persona no tiene horario: 8 h. */
export const JORNADA_MIN = 8 * 60;

export function ausenciaDe(userId: number, dia: string | null, ausencias: readonly Ausencia[] | undefined): Ausencia | null {
  if (!dia || !ausencias?.length) return null;
  return ausencias.find((a) => a.userId === userId && a.desde <= dia && dia <= a.hasta) ?? null;
}

export function cargaDe(userId: number, dia: string | null, cargas: readonly CargaDia[] | undefined): CargaDia | null {
  if (!dia || !cargas?.length) return null;
  return cargas.find((c) => c.userId === userId && c.dia === dia) ?? null;
}

/** Minutos de jornada de la persona según su horario (`HH:MM`); sin horario, 8 h. */
export function jornadaMin(entrada?: string | null, salida?: string | null): number {
  const min = (h?: string | null) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(h ?? '');
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = min(entrada);
  const b = min(salida);
  if (a === null || b === null || b <= a) return JORNADA_MIN;
  // Un horario de más de 8 h trae la hora de comida (8 a 17 de la cuadrilla son 8 h de trabajo).
  return Math.max(60, b - a - (b - a > 8 * 60 ? 60 : 0));
}

const horas = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

function diaLegible(dia: string, hoy: string): string {
  if (dia === hoy) return 'hoy';
  const [y, mo, d] = dia.split('-').map(Number);
  const fecha = new Date(Date.UTC(y, mo - 1, d, 12));
  const nombre = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(fecha);
  return `el ${nombre}`;
}

/** Aviso de ausencia para la tarjeta, o null. */
export function avisoAusencia(nombre: string, ausencia: Ausencia | null, dia: string | null, hoy: string): string | null {
  if (!ausencia || !dia) return null;
  return `${nombre} está ${ETIQUETA_AUSENCIA[ausencia.tipo] ?? 'ausente'} ${diaLegible(dia, hoy)}: cambia la persona o la fecha.`;
}

/**
 * Aviso de carga: si con esta actividad se pasa de su jornada. Solo avisa; quien asigna decide.
 * `nueva` son los minutos de la actividad que se propone.
 */
export function avisoCarga(
  nombre: string,
  carga: CargaDia | null,
  nueva: number,
  jornada: number,
  dia: string | null,
  hoy: string,
): string | null {
  if (!carga || !dia || carga.minutos <= 0) return null;
  const total = carga.minutos + Math.max(0, nueva);
  if (total <= jornada) return null;
  const n = carga.actividades;
  return `${nombre} ya tiene ${n === 1 ? '1 actividad' : `${n} actividades`} (${horas(carga.minutos)}) ${diaLegible(dia, hoy)}; con esta suma ${horas(total)} y su jornada es de ${horas(jornada)}.`;
}

/**
 * Filtra y reordena candidatas sugeridas (nadie dijo quién): fuera quien falta ese día y, sin
 * cambiar el orden de mérito más que en empates cercanos, primero quien aún tiene tiempo.
 * `puntos` es el mérito de `ordenarPorProbabilidad`; dos candidatas «empatan» si difieren < 20.
 */
export function ordenarPorDisponibilidad<T extends { persona: { id: number; horaEntrada?: string | null; horaSalida?: string | null }; puntos: number }>(
  evaluadas: T[],
  dia: string | null,
  ausencias: readonly Ausencia[] | undefined,
  cargas: readonly CargaDia[] | undefined,
): T[] {
  const presentes = evaluadas.filter((e) => !ausenciaDe(e.persona.id, dia, ausencias));
  const libre = (e: T) => jornadaMin(e.persona.horaEntrada, e.persona.horaSalida) - (cargaDe(e.persona.id, dia, cargas)?.minutos ?? 0);
  return presentes
    .map((e, orden) => ({ e, orden, libre: libre(e) }))
    .sort((a, b) => {
      if (Math.abs(a.e.puntos - b.e.puntos) < 20 && (a.libre > 0) !== (b.libre > 0)) return a.libre > 0 ? -1 : 1;
      return a.orden - b.orden;
    })
    .map((x) => x.e);
}
