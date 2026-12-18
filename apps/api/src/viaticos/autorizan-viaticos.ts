/**
 * Quién se entera y quién puede autorizar un viático después de la revisión de Liz (Adam, 18-12-2026: «deben pasar
 * por un permiso de notificación… CEO, project manager que es David y gerente operativo que aún no existe… y se debe
 * poder aprobar»).
 *
 * - Aviso a la app: dirección (`ceo`), project manager (`coord_operaciones`, David) y gerente operativo
 *   (`gerente_operativo`: el puesto todavía no existe; cuando se dé de alta a alguien con esa clave, le llega solo).
 * - La cadena de firmas sigue en `reglas_aprobacion` (Liz → David hasta $5,000 → dirección arriba). Además, dirección
 *   puede cerrar la autorización en cualquier paso después de Liz: decide igual que siempre, sin esperar a los demás.
 */
export const ROLES_AVISO_VIATICOS: readonly string[] = ['ceo', 'coord_operaciones', 'gerente_operativo'];

/** Dirección autoriza de una vez cualquier viático que ya pasó la revisión de Liz (paso 0). */
export function direccionCierra(actorRole: string | null | undefined, paso: number): boolean {
  return actorRole === 'ceo' && paso >= 1;
}

/** A quién avisar, sin repetir al que ya se le avisa por ser el siguiente paso. */
export function rolesParaAvisar(siguiente: string | null | undefined): string[] {
  return ROLES_AVISO_VIATICOS.filter((r) => r !== siguiente);
}
