/**
 * Quién firma un viático y en qué orden. Reglas puras, sin base de datos: las usan la decisión (`approveOrReject`), la
 * lista (`puedeDecidir`), la mesa de viáticos y «Te toca decidir» del Inicio, para que ninguna enseñe un botón que
 * otra niega.
 *
 * 21-12-2026: «una vez que se generan, tiene que haber aprobación, primero del project manager y después del
 * dueño». La cadena sale de `reglas_aprobacion` (Ajustes › Reglas › Quién firma); aquí vive el orden:
 *
 *  · Administración asigna, atiende y paga, pero no aprueba (21-12-2026): un paso suyo en una regla guardada se
 *    salta. Los tickets con los que se comprueba el gasto son otra cosa y los sigue revisando ella.
 *  · Cada paso lo firma su rol y nadie se adelanta. Dirección ya no cierra antes de su turno (del 18-12 al 21-12 sí
 *    podía); lo que sí puede en cualquier momento es rechazar, porque frenar un viático nunca saca dinero.
 *  · Nadie autoriza un viático suyo, dirección incluida: lo firma otra persona de dirección.
 *  · Si el proyecto lo lleva un arquitecto, el primer paso es suyo y no del project manager (Adam, 24-12-2026). Es de
 *    esa persona, no de su puesto. Si en un día no contesta, el project manager lo puede cubrir.
 *  · Si el paso no lo puede firmar nadie de ese puesto (el viático es de la única persona que lo tiene, o ella misma
 *    lo asignó), lo cubre dirección y esa firma cuenta también como la suya.
 */
import type { ApprovalStep } from '../common/rbac/approval-policy.js';
import type { TrailEntry } from '../common/rbac/hierarchical-approval.js';

const DIRECCION = 'ceo';
const PROJECT_MANAGER = 'coord_operaciones';
/** Lo que se espera al arquitecto antes de que el project manager pueda cubrirlo. */
export const HORAS_PARA_CUBRIR_AL_ARQUITECTO = 24;
/** La gestora de viáticos: los asigna, los atiende y los paga. No firma. */
export const ADMINISTRACION = 'coord_admin';
const CERRADOS: readonly string[] = ['Rechazado', 'Aprobado', 'Pagado'];

/** Un paso de la cadena; con `personaId` es de esa persona y no de todo su puesto, y `cubre` es el puesto que puede firmarlo por ella. */
export type PasoDeFirma = ApprovalStep & { personaId?: number; cubre?: string };
type PasoLeido = Pick<PasoDeFirma, 'role' | 'personaId' | 'cubre'>;

type Actor = { id?: number | string | null; isSuperAdmin?: boolean; roleKey?: string | null; role?: { orgRoleKey?: string | null } | null };

export type ViaticoPorFirmar = {
  usuarioId?: number | null;
  origen?: string | null;
  asignadoPorId?: number | null;
  estatus?: string | null;
  approvalStep?: number | null;
};

/**
 * El puesto con el que alguien firma. Las cuentas de dirección entran con `isSuperAdmin`, y con eso podían firmar
 * cualquier paso (también el del project manager): para un viático cuentan como dirección y nada más.
 */
export function rolQueFirma(actor: Actor | null | undefined): string | null {
  if (!actor) return null;
  if (actor.isSuperAdmin) return DIRECCION;
  return actor.roleKey ?? actor.role?.orgRoleKey ?? null;
}

/**
 * Lo que dirección le asigna a otra persona nace autorizado (Adam, 25-12-2026: «tú se los apruebas antes de que ellos te
 * lo pidan»): su firma es la última y ya la puso al asignarlo. Lo suyo no, porque nadie autoriza su propio viático.
 */
export function naceAutorizado(actor: Actor | null | undefined, beneficiarioId: number): boolean {
  const yo = Number(actor?.id) || null;
  return yo != null && yo !== Number(beneficiarioId) && rolQueFirma(actor) === DIRECCION;
}

/**
 * Lo que asigna la administración no pasa por su propia revisión: project manager y luego dirección, sea del monto que
 * sea (18-12-2026).
 */
export const CADENA_ASIGNADO_POR_ADMIN = [
  { role: 'coord_operaciones', label: 'Project manager' },
  { role: 'ceo', label: 'Dirección', isFinal: true },
] as const;

export function esAsignadoPorAdministracion(
  v: { origen?: string | null; asignadoPorId?: number | null },
  rolDeQuienAsigno: string | null | undefined,
): boolean {
  return v.origen === 'ASIGNACION' && v.asignadoPorId != null && rolDeQuienAsigno === ADMINISTRACION;
}

/**
 * El paso que de verdad está en curso: los de administración se saltan. Se hace al leer y no quitando el paso de la
 * cadena, porque el número guardado en los viáticos que ya van a medio camino apunta a la cadena completa.
 */
export function pasoVigente(chain: readonly Pick<ApprovalStep, 'role'>[], paso: number | null | undefined): number {
  let p = paso ?? 0;
  while (chain[p]?.role === ADMINISTRACION) p += 1;
  return p;
}

/** Desde cuándo espera la firma en curso: la solicitud, o lo último que se decidió. */
function esperaDesde(v: { fechaSolicitud?: Date | string | null; approvalTrail?: unknown }): number | null {
  const fechas = [v.fechaSolicitud, ...(Array.isArray(v.approvalTrail) ? v.approvalTrail.map((e) => (e as TrailEntry | null)?.at) : [])]
    .map((f) => (f ? new Date(f as string | Date).getTime() : Number.NaN))
    .filter((t) => !Number.isNaN(t));
  return fechas.length ? Math.max(...fechas) : null;
}

/**
 * La cadena con el arquitecto que lleva el proyecto en el lugar del project manager. Si el viático es suyo o lo asignó
 * él, no lo puede firmar y se queda el project manager.
 */
export function conArquitecto(
  chain: readonly ApprovalStep[],
  v: ViaticoPorFirmar & { fechaSolicitud?: Date | string | null; approvalTrail?: unknown },
  arquitecto: { id: number; nombre?: string | null } | null | undefined,
  ahora: Date = new Date(),
): PasoDeFirma[] {
  if (!arquitecto || Number(v.usuarioId) === arquitecto.id) return [...chain];
  if (v.origen === 'ASIGNACION' && Number(v.asignadoPorId) === arquitecto.id) return [...chain];
  const desde = esperaDesde(v);
  const yaTardo = desde != null && ahora.getTime() - desde >= HORAS_PARA_CUBRIR_AL_ARQUITECTO * 3_600_000;
  return chain.map((p) =>
    p.role === PROJECT_MANAGER
      ? {
          ...p,
          role: 'arquitecto' as ApprovalStep['role'],
          label: arquitecto.nombre?.trim() || 'Arquitecto',
          personaId: arquitecto.id,
          ...(yaTardo ? { cubre: PROJECT_MANAGER } : {}),
        }
      : p,
  );
}

/** Lo que hay que saber de las personas del viático, además del viático mismo. */
export type PersonasDelViatico = {
  rolDelBeneficiario?: string | null;
  rolDeQuienAsigno?: string | null;
  /** Alguien más, activo, tiene el puesto del paso en curso. Solo importa cuando el viático es de quien lo tiene. */
  hayOtroDelPuesto?: boolean;
};

/** El paso en curso lo cubre dirección porque nadie de ese puesto puede firmarlo. */
export function loCubreDireccion(
  chain: readonly PasoLeido[],
  paso: number,
  v: ViaticoPorFirmar,
  personas: PersonasDelViatico,
): boolean {
  const enCurso = chain[pasoVigente(chain, paso)];
  const rol = enCurso?.role;
  // Un paso de una persona concreta la espera a ella: que quien pidió tenga su mismo puesto no cambia nada.
  if (!rol || rol === DIRECCION || enCurso.personaId) return false;
  if (v.origen === 'ASIGNACION' && v.asignadoPorId != null && personas.rolDeQuienAsigno === rol) return true;
  return personas.rolDelBeneficiario === rol && !personas.hayOtroDelPuesto;
}

/** A qué puesto le toca ahora (y a quién se avisa). `null` si la cadena ya se acabó. */
export function rolDelTurno(
  chain: readonly Pick<ApprovalStep, 'role'>[],
  paso: number,
  v: ViaticoPorFirmar,
  personas: PersonasDelViatico,
): string | null {
  if (loCubreDireccion(chain, paso, v, personas)) return DIRECCION;
  return chain[pasoVigente(chain, paso)]?.role ?? null;
}

/**
 * El paso que sigue después de aprobar el actual. Cuando dirección cubrió el paso de otro, su firma vale también por el
 * suyo si es el inmediato siguiente: no se le pide dos veces lo mismo.
 */
export function pasoSiguiente(chain: readonly Pick<ApprovalStep, 'role'>[], paso: number, cubrio: boolean): number {
  let siguiente = pasoVigente(chain, pasoVigente(chain, paso) + 1);
  if (cubrio) while (chain[siguiente]?.role === DIRECCION) siguiente = pasoVigente(chain, siguiente + 1);
  return siguiente;
}

export type FirmaPosible = { aprobar: boolean; rechazar: boolean; motivo?: string };

/** Si esta persona puede autorizar o rechazar este viático ahora, y si no, por qué. */
export function firmaPosible(
  chain: readonly (PasoLeido & Pick<ApprovalStep, 'label'>)[],
  v: ViaticoPorFirmar,
  actor: Actor | null | undefined,
  personas: PersonasDelViatico,
): FirmaPosible {
  const yo = Number(actor?.id) || null;
  const rol = rolQueFirma(actor);
  if (!yo || !rol || CERRADOS.includes(String(v.estatus ?? ''))) return { aprobar: false, rechazar: false };
  const paso = pasoVigente(chain, v.approvalStep);
  const turno = rolDelTurno(chain, paso, v, personas);
  const esDireccion = rol === DIRECCION;
  // Un viático abierto con la cadena ya recorrida (dato viejo) no se queda atorado: lo cierra dirección.
  const enCurso = chain[paso];
  const esSuyo = enCurso?.personaId ? enCurso.personaId === yo || enCurso.cubre === rol : turno === rol;
  const esMiTurno = turno == null ? esDireccion : esSuyo;
  if (Number(v.usuarioId) === yo) {
    return { aprobar: false, rechazar: esMiTurno || esDireccion, motivo: 'Es tu propio viático: lo autoriza otra persona.' };
  }
  if (!esMiTurno) {
    if (!esDireccion) {
      const motivo = enCurso?.personaId
        ? `Le toca a ${enCurso.label}, que lleva el proyecto.${rol === PROJECT_MANAGER ? ' Si en un día no contesta, lo puedes cubrir tú.' : ''}`
        : 'Le toca a otra persona de la cadena.';
      return { aprobar: false, rechazar: false, motivo };
    }
    return { aprobar: false, rechazar: true, motivo: `Primero lo autoriza ${chain[paso]?.label ?? 'el paso anterior'}.` };
  }
  // Quien asignó un viático no lo aprueba; dirección sí puede con lo que asignó (18-12-2026).
  if (!esDireccion && v.origen === 'ASIGNACION' && Number(v.asignadoPorId) === yo) {
    return { aprobar: false, rechazar: true, motivo: 'Lo asignaste tú: lo autoriza quien sigue.' };
  }
  return { aprobar: true, rechazar: true };
}

/**
 * Lo que va autorizado hasta ahora: si el project manager recortó («$800 de $1,200»), dirección parte de esa cifra y no
 * de la pedida. Una decisión regresada borra los recortes anteriores.
 */
export function montoQueVa(solicitado: number, rastro: unknown): number {
  let va = solicitado;
  for (const e of Array.isArray(rastro) ? (rastro as TrailEntry[]) : []) {
    if (e?.action === 'revert') va = solicitado;
    if (e?.action === 'approve' && typeof e.monto === 'number' && e.monto > 0) va = Math.min(e.monto, solicitado);
  }
  return va;
}
