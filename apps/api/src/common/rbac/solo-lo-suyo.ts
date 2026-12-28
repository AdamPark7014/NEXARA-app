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

export type QuienMira = { roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean | null } | null | undefined;

const conRol = (user: QuienMira, roles: Set<string>) =>
  Boolean(user && !user.isSuperAdmin && !isCeoEquivalentEmail(user.email ?? '') && roles.has((user.roleKey ?? '').trim()));

export const soloSusTareas = (user: QuienMira): boolean => conRol(user, ROLES_SOLO_SUS_TAREAS);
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
