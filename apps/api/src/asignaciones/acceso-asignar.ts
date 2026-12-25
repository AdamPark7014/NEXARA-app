/**
 * Quién asigna directamente cada recurso (Adam, 25-12-2026: «petición y aprobación […] así como asignación, que es que
 * tú se los apruebas antes de que ellos te lo pidan»). Web y apps pintan «Asignar» con esto, así no ofrecen lo que las
 * guardas niegan: hace falta el permiso y, además, que la matriz de rutas deje pasar.
 */
import { PERMISSIONS } from '../common/permissions.js';
import { ALMACEN_POR_CORREO_URL_RULES, checkUrlAccess, checkUrlRules } from '../common/rbac/url-matrix.js';
import { canManageTools } from '../tool-requests/tools-access.js';
import { accesoVehiculos } from '../vehicles/acceso-vehiculos.js';
import { canManageAlmacen } from '../warehouse/almacen-access.js';

export type PuedeAsignar = { vehiculo: boolean; viatico: boolean; herramienta: boolean; material: boolean };

export type UsuarioQueAsigna = {
  id?: number | string | null;
  isSuperAdmin?: boolean;
  roleKey?: string | null;
  role?: { orgRoleKey?: string | null } | null;
  email?: string | null;
  permissions?: string[] | null;
};

export function puedeAsignar(user: UsuarioQueAsigna | null | undefined): PuedeAsignar {
  if (!user) return { vehiculo: false, viatico: false, herramienta: false, material: false };
  const sa = Boolean(user.isSuperAdmin);
  const rol = (user.roleKey ?? user.role?.orgRoleKey ?? null) as Parameters<typeof checkUrlAccess>[0] | null;
  const tiene = (...p: string[]) => sa || p.some((x) => user.permissions?.includes(x));
  const pasa = (url: string) =>
    sa ||
    Boolean(rol && checkUrlAccess(rol, url, 'POST').allowed) ||
    (canManageAlmacen(user.email) && checkUrlRules(ALMACEN_POR_CORREO_URL_RULES, url, 'POST').allowed);
  return {
    vehiculo: accesoVehiculos(user).gestiona && pasa('/api/vehicles/prestamos/asignar'),
    viatico: tiene(PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN) && pasa('/api/viatics/assign'),
    herramienta: tiene(PERMISSIONS.TOOLS_MANAGE) && canManageTools(user.email) && pasa('/api/tool-requests/asignar'),
    material: tiene(PERMISSIONS.STOCK_MANAGE) && pasa('/api/stock/material/asignar'),
  };
}

export const asignaAlgo = (p: PuedeAsignar) => p.vehiculo || p.viatico || p.herramienta || p.material;
