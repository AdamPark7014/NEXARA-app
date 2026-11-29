import { ROLES } from '../rbac/roles.v2.js';

/**
 * ¿Es de la plataforma (desarrollo y dirección general) y no solo administrador de una empresa? Se lee igual que
 * `RbacGuard` y `SoloPlataformaGuard`. `console.admin` NO basta: lo tienen el CEO y la dirección de cada empresa.
 * Lo usan las dos rutas de esta carpeta (`/api/vigilante/reglas` y `/api/vigilante/hallazgos`): las dos cruzan empresas.
 */
export function esDePlataforma(user: any): boolean {
  return Boolean(user?.isSuperAdmin || user?.superadmin || user?.role === ROLES.SUPER_ADMIN || user?.roleKey === ROLES.SUPER_ADMIN);
}
