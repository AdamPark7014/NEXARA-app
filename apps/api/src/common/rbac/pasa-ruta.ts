import { canUsarMesaContable } from '../../accounting/mesa-contable/mesa-por-correo.js';
import { canManageAlmacen } from '../../warehouse/almacen-access.js';
import {
  ALMACEN_POR_CORREO_URL_RULES,
  MESA_CONTABLE_POR_CORREO_URL_RULES,
  checkUrlAccess,
  checkUrlRules,
} from './url-matrix.js';

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type UsuarioQueLlama = {
  isSuperAdmin?: boolean;
  roleKey?: string | null;
  role?: { orgRoleKey?: string | null } | null;
  email?: string | null;
};

/**
 * ¿La matriz de rutas deja pasar a esta persona? La misma cuenta que hace `UrlAccessGuard`, sin el borrado definitivo.
 * El permiso solo no alcanza: lo que se ofrece en pantalla con el permiso y la matriz niega acaba en un 403. Quien
 * decida si pinta un botón pregunta aquí por la ruta que ese botón llama.
 */
export function pasaRuta(user: UsuarioQueLlama | null | undefined, url: string, metodo: Metodo): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  const rol = (user.roleKey ?? user.role?.orgRoleKey ?? null) as Parameters<typeof checkUrlAccess>[0] | null;
  return (
    Boolean(rol && checkUrlAccess(rol, url, metodo).allowed) ||
    (canManageAlmacen(user.email) && checkUrlRules(ALMACEN_POR_CORREO_URL_RULES, url, metodo).allowed) ||
    (canUsarMesaContable(user.email) && checkUrlRules(MESA_CONTABLE_POR_CORREO_URL_RULES, url, metodo).allowed)
  );
}
