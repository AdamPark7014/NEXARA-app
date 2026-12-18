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

/**
 * Dirección autoriza de una vez cualquier viático que ya pasó la revisión de Liz (paso 0), y desde el principio el
 * que asignó alguien de la administración: ese no lo revisa quien lo asignó.
 */
export function direccionCierra(actorRole: string | null | undefined, paso: number, asignadoPorOtro = false): boolean {
  return actorRole === 'ceo' && (paso >= 1 || asignadoPorOtro);
}

/**
 * Quien asigna un viático no lo aprueba (Adam, 18-12-2026: «¿por qué le aparecen a Liz que los apruebe los mismos
 * que ella les asignó si los tiene que aprobar Christian o cualquiera que tenga el nivel de Christian?»). Dirección
 * (rol `ceo`: Christian, Adam, Getzemaní) sí puede, aunque lo haya asignado.
 */
export function asignoYQuiereAprobar(
  v: { origen?: string | null; asignadoPorId?: number | null },
  actor: { id?: number | null; isSuperAdmin?: boolean } | null | undefined,
  actorRole: string | null | undefined,
): boolean {
  if (!actor?.id || actor.isSuperAdmin || actorRole === 'ceo') return false;
  return v.origen === 'ASIGNACION' && v.asignadoPorId != null && Number(v.asignadoPorId) === Number(actor.id);
}

/**
 * Lo que asigna la administración (Liz) no pasa por su propia revisión: lo autoriza primero David (project manager) y
 * luego dirección, sea del monto que sea (Adam, 18-12-2026: «que David le apruebe los viáticos a Liz, y luego yo»).
 */
export const CADENA_ASIGNADO_POR_ADMIN = [
  { role: 'coord_operaciones', label: 'David, project manager' },
  { role: 'ceo', label: 'Dirección', isFinal: true },
] as const;

export function esAsignadoPorAdministracion(
  v: { origen?: string | null; asignadoPorId?: number | null },
  rolDeQuienAsigno: string | null | undefined,
): boolean {
  return v.origen === 'ASIGNACION' && v.asignadoPorId != null && rolDeQuienAsigno === 'coord_admin';
}

/** A quién avisar, sin repetir al que ya se le avisa por ser el siguiente paso. */
export function rolesParaAvisar(siguiente: string | null | undefined): string[] {
  return ROLES_AVISO_VIATICOS.filter((r) => r !== siguiente);
}
