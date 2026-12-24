import { ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL } from '../common/platform-accounts.js';
import { PERMISSIONS } from '../common/permissions.js';

/**
 * Quién pide una compra de material (Adam, 24-12-2026: «Iván, Luis y David»).
 *
 * Quien ya lleva compras por su rol (dirección, Liz, Luis) trae `PROCUREMENT_REQUEST`. Iván y David entran por correo,
 * como el almacén (`warehouse/almacen-access.ts`): sus roles los comparten personas que no piden compras. Pedir no abre
 * nada más: aprobar, los proveedores y sus precios siguen donde estaban.
 */
export const PEDIR_COMPRA_EMAILS = [
  ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL, // Iván
  'operaciones@nexara.com.mx', // David
] as const;

export function puedePedirCompra(user: { email?: string | null; permissions?: readonly string[] | null; isSuperAdmin?: boolean } | null | undefined): boolean {
  if (!user) return false;
  if (user.isSuperAdmin || user.permissions?.includes(PERMISSIONS.PROCUREMENT_REQUEST)) return true;
  return (PEDIR_COMPRA_EMAILS as readonly string[]).includes(String(user.email ?? '').trim().toLowerCase());
}
