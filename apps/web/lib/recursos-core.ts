/**
 * Recursos de Core: almacén, herramientas, vehículos y organigrama.
 *
 * Las pantallas nacieron en OPS (`/ops/tools`, `/ops/vehicles`, `/ops/my-vehicles`) y en RH
 * (`/erp/warehouse`, `/erp/hr/orgchart`). Core las monta bajo `/erp` sin copiarlas: estas rutas y
 * reglas son lo que comparten las páginas nuevas y las viejas para armar sus enlaces.
 */
import { isCeoEquivalentEmail } from '@/lib/platform-accounts';
import { resolveOpsPairNav } from '@/lib/section-views';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { UserAccessInput } from '@/lib/rbac/role-mapping';

export const ALMACEN_PATH = '/erp/almacen';
export const HERRAMIENTAS_PATH = '/erp/almacen/herramientas';
export const VEHICULOS_PATH = '/erp/vehiculos';
export const MIS_VEHICULOS_PATH = '/erp/vehiculos/mis-vehiculos';
export const VEHICULOS_GPS_PATH = '/erp/vehiculos/gps';
export const VEHICULOS_REVISION_PATH = '/erp/vehiculos/revision';
export const ORGANIGRAMA_PATH = '/erp/organigrama';

/** Ubicación y recorrido de la gente: dirección y RH (Adam, 21-12-2026). Espejo de la API; los vehículos siguen aparte. */
export function puedeVerUbicacionDeTodos(user?: { email?: string | null; roleKey?: string | null } | null): boolean {
  return puedeVerGpsDireccion(user) || String(user?.roleKey ?? "").trim().toLowerCase() === "rh";
}

/**
 * Quién ve dónde está alguien más: dirección y RH, a todos; Luis y David, solo a la gente que les reporta (Adam,
 * 24-12-2026). A quién ve cada uno lo recorta la API.
 */
export function puedeVerUbicacionDeOtros(user?: { email?: string | null; roleKey?: string | null } | null): boolean {
  const rol = String(user?.roleKey ?? "").trim().toLowerCase();
  return puedeVerUbicacionDeTodos(user) || rol === "dir_operaciones" || rol === "coord_operaciones";
}

/**
 * GPS de la flotilla: solo Dirección General. Espejo de `puedeVerGpsDireccion`
 * (`apps/api/src/attendance/asistencia-confiable.ts`), que decide lo mismo en la API.
 */
export function puedeVerGpsDireccion(user?: { email?: string | null } | null): boolean {
  return isCeoEquivalentEmail(user?.email);
}

/** ¿La pantalla está montada dentro de Core (`/erp/...`)? */
export function isCoreMount(pathname: string | null | undefined): boolean {
  return Boolean(pathname && (pathname === '/erp' || pathname.startsWith('/erp/')));
}

/** Base de los enlaces de flotilla: `/erp/vehiculos` en Core, `/ops/vehicles` fuera. */
export function vehiclesBasePath(pathname: string | null | undefined): string {
  return isCoreMount(pathname) ? VEHICULOS_PATH : '/ops/vehicles';
}

/**
 * Pantalla de vehículos de cada quien en Core: quien gestiona flotilla (`resolveOpsPairNav` =
 * equipo) ve la flotilla; todos los demás piden y ven los suyos. Fuera de Core, el que no tenía
 * par (`null`) caía en la flotilla y no podía pedir nada.
 */
export function coreVehiclesHome(user: UserAccessInput | null | undefined): string {
  return resolveOpsPairNav(user, 'vehicles') === 'team' ? VEHICULOS_PATH : MIS_VEHICULOS_PATH;
}

/** ¿Puede dar de alta una unidad? La gestora de vehículos (Lizeth) y dirección; Iván ya no (Adam, 28-12-2026). Mismo permiso que POST vehicles/inventory. */
export function puedeDarDeAltaVehiculos(
  user?: { isSuperAdmin?: boolean; permissions?: string[] | null } | null,
): boolean {
  return Boolean(user) && hasPermission({ isSuperAdmin: user?.isSuperAdmin, permissions: user?.permissions ?? undefined }, PERMISSIONS.VEHICLES_CREATE);
}

/** ¿Puede corregir las unidades de la flotilla? Mismo permiso que PATCH vehicles/inventory/:id. */
export function puedeGestionarInventarioVehiculos(
  user?: { isSuperAdmin?: boolean; permissions?: string[] | null } | null,
): boolean {
  if (!user) return false;
  return hasPermission(
    {
      isSuperAdmin: user.isSuperAdmin,
      permissions: user.permissions ?? undefined,
    },
    PERMISSIONS.VEHICLES_INVENTORY,
  );
}
/**
 * ¿Revisa vehículos (Liz y dirección)? Mismo permiso que `GET vehicles/danos` e `incidencias`
 * (`VEHICLES_REVIEW`): sin él la pestaña «Revisión» ni se enseña.
 */
export function puedeRevisarVehiculos(
  user?: { isSuperAdmin?: boolean; permissions?: string[] | null } | null,
): boolean {
  if (!user) return false;
  return hasPermission({ isSuperAdmin: user.isSuperAdmin, permissions: user.permissions ?? undefined }, PERMISSIONS.VEHICLES_REVIEW);
}
