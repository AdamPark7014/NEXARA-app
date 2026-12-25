/** Espejo cliente de apps/api tool-requests/tools-access (API es la autoridad). */
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { isCeoEquivalentEmail } from "@/lib/platform-accounts";
import { resolveV2RoleKey, type UserAccessInput } from "@/lib/rbac/role-mapping";

export const TOOLS_MANAGE_EMAILS = [
  "gerencia@nexara.com.mx", // Christian
  "administracion.ventas@nexara.com.mx", // Iván Camargo
] as const;

type Solicitante = { roleKey?: string | null; isSuperAdmin?: boolean | null };

/** Todo el personal pide préstamo (Adam, 04-11-2026). Dirección administra; una cuenta de cliente no es personal. */
const ROLES_SIN_PRESTAMO: ReadonlySet<string> = new Set(["ceo", "super_admin", "cliente"]);

export function normalizeEmail(email: string | null | undefined): string {
  return String(email ?? "")
    .trim()
    .toLowerCase();
}

/** Los de la lista y las cuentas que hacen lo del CEO (Dirección General). */
export function canManageTools(email: string | null | undefined): boolean {
  const e = normalizeEmail(email);
  return (TOOLS_MANAGE_EMAILS as readonly string[]).includes(e) || isCeoEquivalentEmail(e);
}

export function canCreateToolLoan(solicitante: Solicitante | null | undefined): boolean {
  if (!solicitante || solicitante.isSuperAdmin) return false;
  const rol = String(solicitante.roleKey ?? "").trim().toLowerCase();
  return rol !== "" && !ROLES_SIN_PRESTAMO.has(rol);
}

export type AccesoHerramientas = {
  /** Aprobar, entregar, mover la fecha y avisar. Va por persona: la API lo niega hasta a la cuenta técnica. */
  decidir: boolean;
  /** Dar de alta, editar, reemplazar, etiquetas y kits. */
  inventariar: boolean;
  /** Ver el inventario y los préstamos de todos. */
  consultar: boolean;
  /** Pedir prestado, y pedir material. */
  pedir: boolean;
  /** Aprobar, asignar, entregar y recibir material: quien mueve existencias. */
  material: boolean;
};

/**
 * Qué le toca a quien mira en Herramientas, con los mismos permisos que revisa la API. Los mandos tenían permiso de ver
 * el inventario y la pantalla solo les enseñaba «Mis herramientas»; la cuenta técnica veía «Aprobar» y contestaba 403.
 */
export function accesoHerramientas(user: UserAccessInput | null | undefined): AccesoHerramientas {
  const permisos = user ? { isSuperAdmin: user.isSuperAdmin, permissions: user.permissions ?? undefined } : null;
  const decidir = canManageTools(user?.email);
  const inventariar = decidir || hasPermission(permisos, PERMISSIONS.TOOLS_MANAGE);
  return {
    decidir,
    inventariar,
    consultar: inventariar || hasPermission(permisos, PERMISSIONS.TOOLS_INVENTORY),
    pedir: canCreateToolLoan(user ? { roleKey: resolveV2RoleKey(user), isSuperAdmin: user.isSuperAdmin } : null),
    material: hasPermission(permisos, PERMISSIONS.STOCK_MANAGE),
  };
}
