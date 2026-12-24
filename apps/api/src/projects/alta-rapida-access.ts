import { ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL } from '../common/platform-accounts.js';
import { ROLES, type RoleKey } from '../common/rbac/roles.v2.js';
import { checkUrlAccess } from '../common/rbac/url-matrix.js';

export const ALTA_RAPIDA_PROHIBIDA = 'No puedes crear proyectos: pídele a tu encargado que lo dé de alta.';

/**
 * «¿No está el proyecto? Créalo aquí», en el formulario de actividad: quien ya crea proyectos por su rol, más Luis
 * (supervisor general) e Iván (ventas). Iván entra por correo porque su rol lo comparten personas que no los crean.
 * No abre editar ni cerrar proyectos.
 */
export function puedeAltaRapidaDeProyecto(user: { email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean } | null | undefined): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  const rol = String(user.roleKey ?? '').trim() as RoleKey;
  if (rol === ROLES.CEO || rol === ROLES.DIR_OPERACIONES) return true;
  if (String(user.email ?? '').trim().toLowerCase() === ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL) return true;
  return Boolean(rol) && checkUrlAccess(rol, '/api/operational-projects', 'POST').allowed;
}
