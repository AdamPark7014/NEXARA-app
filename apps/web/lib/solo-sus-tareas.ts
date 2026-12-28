/**
 * Lizeth, ventas y finanzas solo agregan tareas para sí mismas (Adam, 28-12-2026: «no tienen por qué agregar para otras
 * personas»). Espejo de `soloSusTareas` de la API, que es quien lo exige; aquí solo se quita el selector de persona.
 */
import { isCeoEquivalentEmail } from "@/lib/platform-accounts";

const ROLES_SOLO_SUS_TAREAS = new Set(["coord_admin", "administrativo", "coord_ventas", "vendedor"]);

export function soloSusTareas(user: { roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean | null } | null | undefined): boolean {
  if (!user || user.isSuperAdmin || isCeoEquivalentEmail(user.email)) return false;
  return ROLES_SOLO_SUS_TAREAS.has((user.roleKey ?? "").trim());
}
