import { hasPermission, PERMISSIONS } from "@/lib/permissions";

/**
 * Asignar, corregir y mover el trabajo de otros: quien gestiona actividades y Tere (RH), a todos menos a dirección (Adam,
 * 24-12-2026). RH no lleva `activities.manage` porque ese permiso también abre proyectos, multas y la revisión de
 * evidencia. Espejo de `puedeGestionarActividades` de la API.
 */
export function puedeMoverActividades(
  user: Parameters<typeof hasPermission>[0] & { isSuperAdmin?: boolean; roleKey?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  return Boolean(user.isSuperAdmin) || hasPermission(user, PERMISSIONS.ACTIVITIES_MANAGE) || user.roleKey === "rh";
}

/**
 * «Editar» en el detalle de una actividad: lo decide el permiso que exige el PATCH
 * (`activities.manage`), no el rol. Antes ing_campo veía el botón y el guardado daba 403.
 * El responsable sigue iniciando y terminando la suya sin este permiso.
 */
export function puedeEditarActividad(user: Parameters<typeof hasPermission>[0] & { isSuperAdmin?: boolean } | null | undefined): boolean {
  return puedeMoverActividades(user);
}
