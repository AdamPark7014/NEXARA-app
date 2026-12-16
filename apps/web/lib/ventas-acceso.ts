/**
 * Ventas (`/erp/ventas`): quién entra. Espejo de `apps/api/src/crm/crm-reglas.ts`; la API es la autoridad.
 *
 * Adam, 13-12-2026: «hay gente que está en campo pero trae clientes… podamos añadirle a algún perfil que su
 * perfil también sea de vendedor». Ese «también» es el acceso por persona `ventas.vender`, que dirección prende
 * en Usuarios.
 */
export const ACCESO_VENDER = "ventas.vender";

type QuienVende = {
  id?: number | string | null;
  roleKey?: string | null;
  isSuperAdmin?: boolean | null;
  accesos?: readonly string[] | null;
} | null | undefined;

const ROLES_QUE_VENDEN = new Set(["vendedor", "coord_ventas", "ceo", "dir_admin", "dir_operaciones", "super_admin"]);
const ROLES_QUE_VEN_AL_EQUIPO = new Set(["coord_ventas", "ceo", "dir_admin", "dir_operaciones", "super_admin"]);

export function puedeVender(u: QuienVende): boolean {
  if (!u) return false;
  if (u.isSuperAdmin) return true;
  if (ROLES_QUE_VENDEN.has(String(u.roleKey ?? "").toLowerCase())) return true;
  return Boolean(u.accesos?.includes(ACCESO_VENDER));
}

export function veTodoElEquipo(u: QuienVende): boolean {
  if (!u) return false;
  return Boolean(u.isSuperAdmin) || ROLES_QUE_VEN_AL_EQUIPO.has(String(u.roleKey ?? "").toLowerCase());
}

export const esRutaDeVentas = (pathname: string): boolean => /^\/erp\/ventas(\/|$)/.test(pathname);
