import { PERMISSIONS } from '../common/permissions.js';
import { ALMACEN_POR_CORREO_URL_RULES, checkUrlAccess, checkUrlRules } from '../common/rbac/url-matrix.js';
import { canManageAlmacen } from '../warehouse/almacen-access.js';

/**
 * Qué puede hacer de verdad esta persona en Vehículos (24-12-2026). El permiso solo no alcanza: la matriz de rutas
 * también decide, y a cuatro roles la pantalla les ofrecía «Aprobar», «Prestar» y «Desactivar» que contestaban 403.
 * La pantalla pinta sus botones con esto y así no puede ofrecer lo que las guardas niegan.
 */
export type AccesoVehiculos = {
  /** Aprobar, prestar, extender, recibir en persona y revisar daños. */
  gestiona: boolean;
  /** Dar de alta, editar y desactivar unidades. */
  inventario: boolean;
};

type Usuario = {
  isSuperAdmin?: boolean;
  roleKey?: string | null;
  role?: { orgRoleKey?: string | null } | null;
  email?: string | null;
  permissions?: string[] | null;
};

export function accesoVehiculos(user: Usuario | null | undefined): AccesoVehiculos {
  if (!user) return { gestiona: false, inventario: false };
  if (user.isSuperAdmin) return { gestiona: true, inventario: true };
  const rol = (user.roleKey ?? user.role?.orgRoleKey ?? null) as Parameters<typeof checkUrlAccess>[0] | null;
  const pasa = (url: string, metodo: 'PATCH') =>
    Boolean(rol && checkUrlAccess(rol, url, metodo).allowed) ||
    (canManageAlmacen(user.email) && checkUrlRules(ALMACEN_POR_CORREO_URL_RULES, url, metodo).allowed);
  const tiene = (p: string) => Boolean(user.permissions?.includes(p));
  return {
    gestiona: (tiene(PERMISSIONS.VEHICLES_REVIEW) || tiene(PERMISSIONS.CONSOLE_ADMIN)) && pasa('/api/vehicles/1/approve', 'PATCH'),
    inventario: tiene(PERMISSIONS.VEHICLES_INVENTORY) && pasa('/api/vehicles/inventory/1', 'PATCH'),
  };
}
