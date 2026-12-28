import { PERMISSIONS } from '../common/permissions.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';

const ROLES_GESTION_OPERATIVA = new Set(['ceo', 'dir_admin', 'dir_operaciones', 'arquitecto', 'coord_operaciones']);

type QuienAsigna = { isSuperAdmin?: boolean; permissions?: string[] | null; roleKey?: string | null; email?: string | null } | null | undefined;

export function esGestorOperativo(user: QuienAsigna): boolean {
  if (!user || soloSusTareas(user)) return false;
  if (user.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN)) return true;
  return Boolean(user.roleKey && ROLES_GESTION_OPERATIVA.has(user.roleKey));
}

/** ¿Puede asignar actividades a otra persona? Una sola regla para el alta y para los formatos. */
export function puedeGestionarActividades(user: QuienAsigna): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  // Lizeth conserva ACTIVITIES_MANAGE por proyectos y multas, pero no le asigna a nadie (Adam, 28-12-2026).
  if (soloSusTareas(user)) return false;
  if (user.permissions?.includes(PERMISSIONS.ACTIVITIES_MANAGE)) return true;
  if (user.roleKey === 'enc_soporte') return true;
  // Tere (RH) reparte y mueve el trabajo de todos menos el de dirección (Adam, 24-12-2026). No recibe ACTIVITIES_MANAGE:
  // ese permiso también abre proyectos, multas y la revisión de evidencia.
  if (user.roleKey === 'rh') return true;
  return esGestorOperativo(user);
}
