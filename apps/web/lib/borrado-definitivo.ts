/**
 * Espejo cliente de `apps/api/src/common/borrado-definitivo.ts` (la API es la autoridad y contesta 403).
 *
 * Adam (20-12-2026): solo el nivel alto (Christian, Getzemani y Adam) borra de forma definitiva, que el
 * registro desaparezca de la base. Los demás, aunque tengan el permiso del módulo, no ven el botón.
 */
export const BORRADO_DEFINITIVO_EMAILS = [
  "gerencia@nexara.com.mx", // Christian (CEO)
  "getzemani.delvalle@nexara.com.mx", // Getzemani (Dirección General)
  "developer@nexara.com.mx", // Adam (desarrollo)
] as const;

export function puedeBorrarDefinitivo(
  user: { id?: number | string | null; email?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  const email = String(user.email ?? "").trim().toLowerCase();
  if ((BORRADO_DEFINITIVO_EMAILS as readonly string[]).includes(email)) return true;
  return Number(user.id) === 1;
}

export const AVISO_BORRADO_DEFINITIVO =
  "Se borra para siempre, sin forma de recuperarlo. Solo dirección puede hacerlo.";
