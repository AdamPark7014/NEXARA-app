import { PERMISSIONS, hasPermission, type UserPermissions } from "@/lib/permissions";

/**
 * Espejo cliente de `apps/api/src/warehouse/almacen-access.ts` (la API es la autoridad).
 *
 * Control de almacén por persona, sin cambiarle el rol (Adam, 07-10-2026: «agrégale el control
 * de almacén a Iván, no solo herramientas»).
 */
export const ALMACEN_MANAGE_EMAILS = [
  "administracion.ventas@nexara.com.mx", // Iván Camargo
] as const;

export function canManageAlmacen(email: string | null | undefined): boolean {
  const e = String(email ?? "").trim().toLowerCase();
  return (ALMACEN_MANAGE_EMAILS as readonly string[]).includes(e);
}

/**
 * Qué puede hacer quien mira en Almacén: sale de los permisos que manda la API, no del rol. Por rol se colaban botones
 * que contestaban 403 (el supervisor general consulta existencias y veía «Entrada»; administración, «Editar mínimo»).
 */
export function permisosDeAlmacen(user: UserPermissions | null | undefined): {
  /** Entradas, salidas, conteos, reservas, lotes y mínimos. */
  mover: boolean;
  /** Dar de alta almacenes. */
  almacenes: boolean;
  /** Dar de alta y editar artículos. */
  catalogo: boolean;
} {
  return {
    mover: hasPermission(user, PERMISSIONS.STOCK_MANAGE),
    almacenes: hasPermission(user, PERMISSIONS.WAREHOUSE_MANAGE),
    catalogo: hasPermission(user, PERMISSIONS.CATALOG_MANAGE),
  };
}

/** ¿Es una página del almacén de Core? */
export function esRutaDeAlmacen(pathname: string): boolean {
  const limpio = String(pathname ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
  return /^\/erp\/almacen(\/|$)/.test(limpio);
}
