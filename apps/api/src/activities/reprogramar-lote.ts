/**
 * Reprogramar «No cumplida» en lote (plan a 10, ola 2, 20-12-2026). Hoy solo 1 de cada 84 actividades no cumplidas
 * se reprograma: el jefe tenía que abrir una por una. Aquí viven las reglas puras; el servicio lee, valida con la
 * cadena de mando de cada actividad (la misma regla que reprogramar una) y escribe.
 */
import { WORKDAY_TIMEZONE, addDaysToKey, parseWorkDate, workDateKey } from '../common/time/workday.js';

/** Cuántas actividades caben en un lote: lo que se ve en una pantalla sin que la petición tarde demasiado. */
export const MAX_LOTE = 50;
/** Por omisión, cuántos días atrás se buscan no cumplidas sin reprogramar. */
export const DIAS_POR_OMISION = 14;
export const DIAS_MAXIMOS = 60;

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Hora y minuto de un instante en el reloj de la empresa. */
export function relojEn(instante: Date, tz = WORKDAY_TIMEZONE): { hora: number; minuto: number } {
  const partes = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(instante)
    .reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return { hora: Number(partes.hour) || 0, minuto: Number(partes.minute) || 0 };
}

/** Día laborable siguiente a `dia` (AAAA-MM-DD): se salta el domingo y los días de `sinLaborar` (festivos). */
export function siguienteDiaLaborable(dia: string, sinLaborar: readonly string[] = []): string {
  let siguiente = addDaysToKey(dia, 1);
  const libre = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0 || sinLaborar.includes(d);
  for (let i = 0; i < 30 && libre(siguiente); i += 1) siguiente = addDaysToKey(siguiente, 1);
  return siguiente;
}

/** El instante de `dia` (AAAA-MM-DD) a la hora y minuto dados, en el reloj de la empresa. */
export function instanteEnDia(dia: string, hora: number, minuto: number, tz = WORKDAY_TIMEZONE): Date {
  return new Date(parseWorkDate(dia, tz).getTime() + (hora * 60 + minuto) * 60_000);
}

/**
 * La fecha nueva de una actividad del lote.
 * - Sin fecha: el siguiente día laborable a la misma hora que tenía (si no tenía hora, a las 9:00).
 * - `AAAA-MM-DD`: ese día, a la misma hora que tenía.
 * - Fecha y hora completas: tal cual.
 * Devuelve null si la fecha no se entiende.
 */
export function fechaNueva(
  pedida: unknown,
  original: Date | null | undefined,
  ahora: Date,
  tz = WORKDAY_TIMEZONE,
  sinLaborar: readonly string[] = [],
): Date | null {
  const valida = original && !Number.isNaN(original.getTime()) ? original : null;
  const { hora, minuto } = valida ? relojEn(valida, tz) : { hora: 9, minuto: 0 };
  if (pedida == null || pedida === '') {
    return instanteEnDia(siguienteDiaLaborable(workDateKey(ahora, tz), sinLaborar), hora, minuto, tz);
  }
  if (typeof pedida !== 'string') return null;
  const texto = pedida.trim();
  if (DIA.test(texto)) return instanteEnDia(texto, hora, minuto, tz);
  const exacta = new Date(texto);
  return Number.isNaN(exacta.getTime()) ? null : exacta;
}

/** Ids del lote limpios: enteros positivos, sin repetir, en el orden en que llegaron. */
export function idsDelLote(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const vistos = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isSafeInteger(n) && n > 0) vistos.add(n);
  }
  return [...vistos];
}

/** Días de la búsqueda, acotados entre 1 y `DIAS_MAXIMOS`. */
export function diasDeBusqueda(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DIAS_POR_OMISION;
  return Math.min(DIAS_MAXIMOS, Math.floor(n));
}
