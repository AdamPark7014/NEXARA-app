import { PERMISSIONS } from '../permissions.js';
import { isCeoEquivalentEmail } from '../platform-accounts.js';

/**
 * Lizeth, ventas y finanzas (Adam, 28-12-2026): «eso de poder agregar solo de ellos mismos. Pero no tienen por qué agregar
 * para otras personas». Sus tareas las ven y las agregan ellas; las de los demás las crean sus superiores. Para cargar un
 * viático o un vehículo sí buscan entre todas las actividades (`asignaciones/actividades`), solo para elegir.
 */
const ROLES_SOLO_SUS_TAREAS = new Set(['coord_admin', 'administrativo', 'coord_ventas', 'vendedor']);

/** Lizeth «ya no tiene por qué ver evidencias» (Adam, 28-12-2026): solo la que ella misma sube. */
const ROLES_SIN_EVIDENCIA_AJENA = new Set(['coord_admin']);

/**
 * Al arquitecto se le quitan los viáticos de otros y el margen de ganancia (Adam, 29-12-2026). Se queda con los suyos, los de
 * los proyectos que lleva (los firma primero, 24-12-2026) y el margen de las cotizaciones que él hace o le pasaron.
 */
const ROLES_SIN_DINERO_AJENO = new Set(['arquitecto']);

/** Del arquitecto, «Solo la suya» (Adam, 29-12-2026): ni ve ni corrige la asistencia, las fotos o las comidas de los demás. */
const ROLES_SOLO_SU_ASISTENCIA = new Set(['arquitecto']);

export type QuienMira = { roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean | null } | null | undefined;

const conRol = (user: QuienMira, roles: Set<string>) =>
  Boolean(user && !user.isSuperAdmin && !isCeoEquivalentEmail(user.email ?? '') && roles.has((user.roleKey ?? '').trim()));

export const soloSusTareas = (user: QuienMira): boolean => conRol(user, ROLES_SOLO_SUS_TAREAS);
export const sinViaticosAjenos = (user: QuienMira): boolean => conRol(user, ROLES_SIN_DINERO_AJENO);
/** Los que sí ve: los suyos y los de los proyectos que lleva (directo, o por su actividad si no dice destino). */
export const viaticosQueVeElArquitecto = (userId: number) => ({
  OR: [{ usuarioId: userId }, { proyecto: { responsableId: userId } }, { destino: null, Activity: { project: { responsableId: userId } } }],
});
export const sinMargenAjeno = (user: QuienMira): boolean => conRol(user, ROLES_SIN_DINERO_AJENO);
export const soloSuAsistencia = (user: QuienMira): boolean => conRol(user, ROLES_SOLO_SU_ASISTENCIA);
export const sinEvidenciaAjena = (user: QuienMira): boolean => conRol(user, ROLES_SIN_EVIDENCIA_AJENA);

/**
 * Lo único que puede la coordinación administrativa (Adam, 28-12-2026: Lizeth «solo ve esas dos cosas»): viáticos,
 * vehículos y lo de cualquier empleado. Es una lista cerrada: aunque el rol viejo o una regla nueva le sume algo, no pasa.
 */
export const PERMISOS_SOLO_VIATICOS_Y_VEHICULOS: ReadonlySet<string> = new Set([
  PERMISSIONS.VIATICS_VIEW,
  PERMISSIONS.VIATICS_CREATE,
  PERMISSIONS.VIATICS_MANAGE,
  PERMISSIONS.VIATICS_PAY,
  PERMISSIONS.VEHICLES_VIEW,
  PERMISSIONS.VEHICLES_REQUEST,
  PERMISSIONS.VEHICLES_REVIEW,
  PERMISSIONS.VEHICLES_INVENTORY,
  PERMISSIONS.VEHICLES_CREATE,
  PERMISSIONS.CONSOLE_ACCESS,
  PERMISSIONS.ACTIVITIES_VIEW,
  PERMISSIONS.EVIDENCES_VIEW,
  PERMISSIONS.EVIDENCES_CREATE,
  PERMISSIONS.ATTENDANCE_VIEW,
  PERMISSIONS.LUNCH_BREAKS_VIEW,
  PERMISSIONS.GPS_VIEW,
  PERMISSIONS.WORKFLOW_VIEW,
]);
