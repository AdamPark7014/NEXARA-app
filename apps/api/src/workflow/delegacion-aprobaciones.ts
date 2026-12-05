/**
 * «Cuando no esté»: reglas puras de la delegación de aprobaciones (sin Prisma ni Nest, para probarlas solas).
 *
 * Quien aprueba (el delegador) cede sus aprobaciones del flujo a otra persona (el delegado) entre dos días de
 * México, ambos inclusive. Mientras dura, lo que le tocaría al delegador también le toca al delegado, y la
 * decisión queda registrada «en nombre de» el delegador. NO es `users-delegation` (alta delegada de usuarios).
 *
 * Supuestos escritos (D-01 a D-04, dirección v2, 04-12-2026):
 *  - D-01: se delega solo lo del flujo de `workflow` (cotizaciones por monto o descuento, gastos, viáticos, compras,
 *    proyectos y cierres de actividad). Las cadenas por rol de vehículos, multas y viáticos, las solicitudes de RH y
 *    las evidencias NO se delegan todavía: cada una decide por su cuenta.
 *  - D-02: el delegado actúa solo por quien lo delegó directamente (no se encadena) y no puede estar ausente él mismo.
 *  - D-03: una delegación dura máximo 90 días; para más, se renueva. Evita un permiso que se olvida abierto.
 *  - D-04: nadie aprueba lo suyo por delegación: ni lo que el delegado pidió, ni lo que pidió quien lo delegó.
 */
import { PERMISSIONS } from '../common/permissions.js';
import { esAprobadorDeRespaldo } from './aprobador-respaldo.js';

/** Los mismos permisos con los que el controlador deja pasar a `POST workflow/approvals/:id/decide`. */
export const PERMISOS_DECIDIR_FLUJO: string[] = [
  PERMISSIONS.WORKFLOW_VIEW,
  PERMISSIONS.WORKFLOW_MANAGE,
  PERMISSIONS.CONSOLE_ADMIN,
];

/** Ruta con la que se comprueba, contra la matriz de roles, que alguien puede decidir un paso. */
export const RUTA_DECIDIR_FLUJO = '/api/workflow/approvals/0/decide';

export const DELEGACION_MAX_DIAS = 90;
export const MOTIVO_MIN = 3;
export const MOTIVO_MAX = 300;

export type EstadoDelegacion = 'programada' | 'vigente' | 'vencida' | 'cancelada';

export type PersonaAprobadora = {
  id: number;
  roleId?: number | null;
  roleKey?: string | null;
  role?: { nombre?: string | null; accesoConsoleAdmin?: boolean | null } | null;
};

export type PasoDeAprobacion = { approverUserId: number | null; approverRoleId: number | null };

export type DelegacionBase = { desde: string; hasta: string };

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `AAAA-MM-DD` de un día que existe en el calendario; `null` si no. */
export function diaValido(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const m = DIA.exec(valor.trim());
  if (!m) return null;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  if (f.getUTCFullYear() !== anio || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== dia) return null;
  return valor.trim();
}

/** Días que abarca `[desde, hasta]` contando ambos extremos. */
export function diasDeLaDelegacion(desde: string, hasta: string): number {
  const ms = Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Dos rangos de días se traslapan si comparten al menos un día (las claves `AAAA-MM-DD` ordenan como texto). */
export function seTraslapan(a: DelegacionBase, b: DelegacionBase): boolean {
  return a.desde <= b.hasta && b.desde <= a.hasta;
}

export function estadoDelegacion(
  d: DelegacionBase & { canceladaAt?: Date | string | null },
  hoy: string,
): EstadoDelegacion {
  if (d.canceladaAt) return 'cancelada';
  if (hoy < d.desde) return 'programada';
  if (hoy > d.hasta) return 'vencida';
  return 'vigente';
}

export type DelegacionValida = { delegadoId: number; desde: string; hasta: string; motivo: string };

/** Valida el cuerpo de «crear». `hoy` es el día de México (`AAAA-MM-DD`). */
export function validarDelegacion(
  body: { delegadoId?: unknown; desde?: unknown; hasta?: unknown; motivo?: unknown } | null | undefined,
  contexto: { delegadorId: number; hoy: string },
): { ok: true; valor: DelegacionValida } | { ok: false; error: string } {
  const delegadoId = Number(body?.delegadoId);
  if (!Number.isSafeInteger(delegadoId) || delegadoId <= 0) return { ok: false, error: 'Elige a quién le delegas tus aprobaciones.' };
  if (delegadoId === contexto.delegadorId) return { ok: false, error: 'No puedes delegarte tus propias aprobaciones.' };

  const desde = diaValido(body?.desde);
  const hasta = diaValido(body?.hasta);
  if (!desde || !hasta) return { ok: false, error: 'Indica desde y hasta con una fecha válida (AAAA-MM-DD).' };
  if (desde < contexto.hoy) return { ok: false, error: 'La delegación no puede empezar en el pasado.' };
  if (hasta < desde) return { ok: false, error: 'La fecha final no puede ser anterior a la inicial.' };
  if (diasDeLaDelegacion(desde, hasta) > DELEGACION_MAX_DIAS) {
    return { ok: false, error: `Una delegación dura máximo ${DELEGACION_MAX_DIAS} días; renuévala al terminar.` };
  }

  const motivo = typeof body?.motivo === 'string' ? body.motivo.trim() : '';
  if (motivo.length < MOTIVO_MIN || motivo.length > MOTIVO_MAX) {
    return { ok: false, error: `Escribe el motivo (de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres).` };
  }
  return { ok: true, valor: { delegadoId, desde, hasta, motivo } };
}

/**
 * ¿Este paso le «toca» en la bandeja? Igual que `listMyPending`: su persona, su rol o —solo la dirección— un paso que
 * nadie tiene asignado. Es también lo único que se delega: el delegado decide exactamente lo que le aparecería al
 * delegador en su bandeja, no todo lo que la dirección podría decidir por ser respaldo.
 */
export function leTocaEnBandeja(persona: PersonaAprobadora, paso: PasoDeAprobacion): boolean {
  if (paso.approverUserId === persona.id) return true;
  if (paso.approverRoleId != null && paso.approverRoleId === (persona.roleId ?? null)) return true;
  return paso.approverUserId == null && paso.approverRoleId == null && esAprobadorDeRespaldo(persona);
}

/** Las condiciones `OR` de Prisma de la bandeja de una persona (las mismas que usaba `listMyPending`). */
export function clausulasDeBandeja(persona: PersonaAprobadora): Array<{ step: Record<string, number | null> }> {
  return [
    { step: { approverUserId: persona.id } },
    { step: { approverRoleId: persona.roleId ?? -1 } },
    ...(esAprobadorDeRespaldo(persona) ? [{ step: { approverUserId: null, approverRoleId: null } }] : []),
  ];
}

/**
 * Nadie aprueba lo suyo por delegación. Devuelve el motivo si `actorId` no puede aprobar en nombre de `delegador`
 * esta solicitud (la pidió él, la pidió el delegador, es suya por su dueño —gasto, viático, cotización…— o no se sabe
 * de quién es: `solicitantes` en `null`).
 */
export function motivoNoAprobarLoSuyo(args: {
  actorId: number;
  delegador: { id: number; nombre?: string | null };
  startedById: number | null | undefined;
  solicitantes: number[] | null;
}): string | null {
  const involucrados = [args.startedById, ...(args.solicitantes ?? [])].filter((n): n is number => typeof n === 'number');
  if (involucrados.includes(args.actorId)) return 'No puedes aprobar lo que tú mismo solicitaste.';
  if (involucrados.includes(args.delegador.id)) {
    const quien = args.delegador.nombre?.trim() || 'quien te delegó';
    return `No puedes aprobar en nombre de ${quien} algo que ${quien} mismo solicitó.`;
  }
  if (args.solicitantes == null) return 'No se puede aprobar por delegación algo cuyo solicitante no se conoce.';
  return null;
}
