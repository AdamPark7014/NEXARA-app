/**
 * Reglas puras de los préstamos de vehículo que la pantalla y las apps solo enseñan: si las fechas pedidas chocan con
 * otro préstamo, si la unidad está en el taller, quién firma ahora y qué decirle a quien va a decidir. Sin IA y sin base.
 */
import type { ApprovalStep } from '../common/rbac/approval-policy.js';
import { canActOnStep, stepRoleAt } from '../common/rbac/hierarchical-approval.js';
import type { RoleKey } from '../common/rbac/roles.v2.js';

export type Rango = { desde: Date | string | null | undefined; hasta: Date | string | null | undefined };

const ms = (v: Date | string | null | undefined, siFalta: number) => {
  if (!v) return siFalta;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? siFalta : t;
};

/** ¿Se enciman dos préstamos? Sin fecha de inicio cuenta desde siempre; sin regreso, para siempre. */
export function seEnciman(a: Rango, b: Rango): boolean {
  return ms(a.desde, -Infinity) < ms(b.hasta, Infinity) && ms(b.desde, -Infinity) < ms(a.hasta, Infinity);
}

/** Desde cuándo corre un préstamo al aprobarlo: a la hora que lo pidió o, si esa hora ya pasó y el regreso no, desde `ahora`. */
export function inicioAlAprobar(sale: Date | null, regresa: Date | null, ahora: Date): Date | null {
  if (!sale || sale.getTime() >= ahora.getTime()) return sale;
  return regresa && regresa.getTime() <= ahora.getTime() ? sale : ahora;
}

/** Con un préstamo aprobado que sale en menos de esto, la unidad ya no se toma sin pedirla. */
export const HORAS_APARTADO = 12;

type Prestamo = {
  id?: number;
  solicitanteId?: number | null;
  encargadoId?: number | null;
  estatusAprobacion?: string | null;
  entregaEstatus?: string | null;
  fechaInicioAprobada?: Date | string | null;
  fechaFinAprobada?: Date | string | null;
  solicitante?: { nombre: string } | null;
  encargado?: { nombre: string } | null;
};

/**
 * El préstamo aprobado de otra persona que está por salir. Sin esto, quien tomaba la unidad «de paso» dejaba a pie a
 * quien ya la tenía autorizada. Uno que ya se venció sin salir no aparta nada.
 */
export function apartadoPorOtro<T extends Prestamo>(prestamos: readonly T[], quienId: number, ahora: Date = new Date()): T | null {
  const limite = ahora.getTime() + HORAS_APARTADO * 3_600_000;
  return (
    prestamos
      .filter(
        (c) =>
          c.estatusAprobacion === 'Aprobado' &&
          c.entregaEstatus === 'Pendiente' &&
          c.solicitanteId !== quienId &&
          c.encargadoId !== quienId &&
          ms(c.fechaInicioAprobada, -Infinity) <= limite &&
          ms(c.fechaFinAprobada, Infinity) > ahora.getTime(),
      )
      .sort((a, b) => ms(a.fechaInicioAprobada, -Infinity) - ms(b.fechaInicioAprobada, -Infinity))[0] ?? null
  );
}

/** Unidad en taller por su estatus escrito («Mantenimiento», «En taller», «En revisión»…). */
export function estaEnTaller(estatus: string | null | undefined): boolean {
  return /manten|taller|revisi|repar/i.test(String(estatus ?? ''));
}

const QUIEN_FIRMA: Partial<Record<string, string>> = {
  coord_admin: 'la gestora de vehículos',
  ceo: 'dirección',
  super_admin: 'dirección',
  dir_admin: 'dirección administrativa',
  dir_operaciones: 'el supervisor general',
};

export function quienFirma(paso: ApprovalStep | undefined | null): string | null {
  if (!paso) return null;
  return QUIEN_FIRMA[String(paso.role)] ?? (paso.label ? paso.label.replace(/\s*\(.*\)\s*$/, '') : null);
}

export type Firma = { puedeDecidir: boolean; faltaDe: string | null; despues: string | null };

/**
 * Lo mismo que exige `VehiclesService.approveOrReject`, dicho antes de tocar el botón: quien ya firmó no vuelve a ver
 * «Aprobar» (le daba un error) y nadie decide lo suyo, salvo dirección.
 */
export function firmaDe(
  cadena: ApprovalStep[],
  paso: number,
  solicitanteId: number,
  quien: { id: number; roleKey: string | null; isSuperAdmin: boolean },
): Firma {
  const rol = (quien.isSuperAdmin ? 'super_admin' : quien.roleKey) as RoleKey | null;
  const direccion = quien.isSuperAdmin || rol === ('ceo' as RoleKey);
  const suTurno = quien.isSuperAdmin || canActOnStep(rol, paso, cadena) || (rol === ('ceo' as RoleKey) && paso < cadena.length);
  const propia = solicitanteId === quien.id;
  return {
    puedeDecidir: Boolean(stepRoleAt(cadena, paso)) && suTurno && (!propia || direccion),
    faltaDe: quienFirma(cadena[paso]),
    despues: quienFirma(cadena[paso + 1]),
  };
}

export type LecturaSolicitud = { tono: 'ok' | 'aviso'; texto: string };

const FMT = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  // Como en las apps; con «a.m.» la frase terminaba en dos puntos.
  hourCycle: 'h23',
  timeZone: 'America/Mexico_City',
});

export const fechaHora = (v: Date | string) => FMT.format(new Date(v)).replace(/\u202f|\u00a0/g, ' ');

/** La frase bajo la solicitud: lo que conviene saber antes de aprobar, lo más grave primero. */
export function lecturaDeSolicitud(d: {
  tieneUnidad: boolean;
  activa: boolean;
  taller: string | null;
  choque: { persona: string; hasta: Date | string | null } | null;
  papelVencido: 'POLIZA' | 'VERIFICACION' | null;
  papelesConFecha: number;
}): LecturaSolicitud {
  if (!d.tieneUnidad) return { tono: 'aviso', texto: 'No dijo qué vehículo quiere.' };
  if (!d.activa) return { tono: 'aviso', texto: 'Ese vehículo está desactivado.' };
  if (d.choque) {
    return {
      tono: 'aviso',
      texto: `En esas fechas lo trae ${d.choque.persona}${d.choque.hasta ? `, hasta el ${fechaHora(d.choque.hasta)}` : ''}`.replace(/\.?$/, '.'),
    };
  }
  if (d.taller) return { tono: 'aviso', texto: `Está en reparación: ${d.taller}` };
  if (d.papelVencido) {
    return { tono: 'aviso', texto: `Está libre, pero ${d.papelVencido === 'POLIZA' ? 'el seguro vence' : 'la verificación vence'} antes de que regrese.` };
  }
  return { tono: 'ok', texto: d.papelesConFecha ? 'Está libre en esas fechas y sus papeles están al día.' : 'Está libre en esas fechas.' };
}

/** Hasta cuándo se extiende: una fecha válida, después de ahora y después del regreso que ya tenía. */
export function errorDeExtension(hasta: Date | null, actual: Date | string | null | undefined, ahora: Date): string | null {
  if (!hasta || Number.isNaN(hasta.getTime())) return 'Di hasta cuándo se extiende';
  if (hasta.getTime() <= ahora.getTime()) return 'La nueva hora de regreso ya pasó';
  if (actual && hasta.getTime() <= new Date(actual).getTime()) return `Elige una hora después del regreso que ya tiene (${fechaHora(actual)})`;
  return null;
}

/** Por qué no sirve el horario nuevo de una solicitud; null si sirve. Cinco minutos de gracia: «ahora mismo» tarda en mandarse. */
export function errorDeHorario(desde: Date | null, hasta: Date | null, ahora: Date): string | null {
  if (!desde || Number.isNaN(desde.getTime())) return 'Di cuándo sales';
  if (!hasta || Number.isNaN(hasta.getTime())) return 'Di cuándo regresas';
  if (desde.getTime() < ahora.getTime() - 5 * 60_000) return 'La nueva hora de salida ya pasó';
  if (hasta.getTime() <= desde.getTime()) return 'El regreso tiene que ser después de la salida';
  return null;
}

/** Quién lo asignó ya aprobado, según el rastro; null si la persona lo pidió. */
export function quienAsigno(rastro: unknown): string | null {
  const e = (Array.isArray(rastro) ? rastro : []).find((x: any) => x?.action === 'ASIGNADO') as { userName?: unknown } | undefined;
  if (!e) return null;
  return typeof e.userName === 'string' && e.userName.trim() ? e.userName.trim() : 'Administración';
}

/** Fechas de una asignación: sin salida empieza ahora; una salida que ya pasó también cuenta desde ahora. */
export function fechasDeAsignacion(
  d: { desde?: unknown; hasta?: unknown },
  ahora: Date = new Date(),
): { desde: Date; hasta: Date } | { error: string } {
  const leer = (v: unknown) => (v == null || v === '' ? null : new Date(String(v)));
  const sale = leer(d.desde);
  const hasta = leer(d.hasta);
  if (sale && Number.isNaN(sale.getTime())) return { error: 'La fecha de salida no se entiende' };
  if (!hasta || Number.isNaN(hasta.getTime()) || hasta.getTime() < ahora.getTime() - 60_000) return { error: 'Di hasta cuándo lo trae' };
  const desde = sale && sale.getTime() > ahora.getTime() ? sale : ahora;
  if (sale && hasta.getTime() <= sale.getTime()) return { error: 'El regreso va después de la salida' };
  return { desde, hasta };
}
