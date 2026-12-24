/**
 * Vacaciones y permisos: reglas puras (Adam, 24-12-2026).
 *
 * - Cada persona tiene sus propios días: una semana, dos o días sueltos. Cuentan como justificados.
 * - Un permiso puede ser de día completo o por horas (llegar tarde, salir antes o un hueco a media jornada).
 * - Los administran los perfiles altos y RH. RH no se autoriza a sí misma.
 */
import { isCeoEquivalentEmail, isSuperAdminEmail } from '../../common/platform-accounts.js';
import { hmAMinutos, horaValida, sumaDias } from '../../attendance/horario/horario-de.js';

export const TIPOS_AUSENCIA = ['VACATION', 'PERSONAL', 'SICK', 'UNPAID', 'BEREAVEMENT', 'MATERNITY', 'PATERNITY'] as const;
export type TipoAusencia = (typeof TIPOS_AUSENCIA)[number];

export const ETIQUETA_AUSENCIA: Record<TipoAusencia, string> = {
  VACATION: 'Vacaciones',
  PERSONAL: 'Permiso con goce',
  SICK: 'Incapacidad',
  UNPAID: 'Permiso sin goce',
  BEREAVEMENT: 'Duelo',
  MATERNITY: 'Maternidad',
  PATERNITY: 'Paternidad',
};

/** Tope de días por persona en una sola captura: un año completo es un error de dedo. */
export const MAX_DIAS_AUSENCIA = 120;

export type ActorAusencias = { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean };

export function esPerfilAlto(a: ActorAusencias | null | undefined): boolean {
  if (!a) return false;
  const rol = String(a.roleKey ?? '').trim().toLowerCase();
  if (a.isSuperAdmin || rol === 'ceo' || rol === 'super_admin') return true;
  return isSuperAdminEmail(a.email) || isCeoEquivalentEmail(a.email);
}

export function administraAusencias(a: ActorAusencias | null | undefined): boolean {
  return esPerfilAlto(a) || String(a?.roleKey ?? '').trim().toLowerCase() === 'rh';
}

/** Un perfil alto puede con cualquiera; RH con todos menos consigo misma. */
export function puedeConAusenciaDe(a: ActorAusencias, userId: number): boolean {
  return esPerfilAlto(a) || (administraAusencias(a) && a.id !== userId);
}

const ES_FECHA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export function esFechaReal(f: unknown): f is string {
  if (typeof f !== 'string' || !ES_FECHA.test(f)) return false;
  const d = new Date(`${f}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

export type Rango = { desde: string; hasta: string };

/** Días sueltos → tramos seguidos, sin repetir y en orden. */
export function rangosDeFechas(fechas: readonly string[]): Rango[] {
  const out: Rango[] = [];
  for (const f of [...new Set(fechas)].sort()) {
    const ultimo = out[out.length - 1];
    if (ultimo && sumaDias(ultimo.hasta, 1) === f) ultimo.hasta = f;
    else out.push({ desde: f, hasta: f });
  }
  return out;
}

export function fechasDeRango(r: Rango): string[] {
  const out: string[] = [];
  for (let f = r.desde; f <= r.hasta && out.length < 400; f = sumaDias(f, 1)) out.push(f);
  return out;
}

/** Días que de verdad se le descuentan: los suyos de trabajo, sin festivos. Si ninguno lo es, los que se eligieron. */
export function diasQueCuentan(fechas: readonly string[], laborables: readonly number[], festivos: ReadonlySet<string>): number {
  const n = fechas.filter((f) => laborables.includes(new Date(`${f}T00:00:00Z`).getUTCDay()) && !festivos.has(f)).length;
  return n || fechas.length;
}

/** Horas de un permiso ya validadas, o el mensaje de por qué no. Sin ninguna de las dos = día completo. */
export function horasDePermiso(desde: unknown, hasta: unknown): { horas: { desde: string; hasta: string } | null; error: string | null } {
  if (!desde && !hasta) return { horas: null, error: null };
  const d = horaValida(String(desde ?? ''));
  const h = horaValida(String(hasta ?? ''));
  if (!d || !h) return { horas: null, error: 'Indica las dos horas del permiso: desde y hasta.' };
  if (hmAMinutos(h) <= hmAMinutos(d)) return { horas: null, error: 'La hora final del permiso debe ser después de la inicial.' };
  return { horas: { desde: d, hasta: h }, error: null };
}

/** Dos permisos por horas del mismo día chocan solo si sus horas se pisan; uno de día completo choca con todo. */
export function chocan(a: { horaDesde?: string | null; horaHasta?: string | null }, b: { horaDesde?: string | null; horaHasta?: string | null }): boolean {
  if (!a.horaDesde || !a.horaHasta || !b.horaDesde || !b.horaHasta) return true;
  return a.horaDesde < b.horaHasta && b.horaDesde < a.horaHasta;
}
