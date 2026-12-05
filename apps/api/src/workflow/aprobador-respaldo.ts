/**
 * Quien puede decidir cualquier paso aunque no sea su aprobador: el equipo de desarrollo y los roles
 * con acceso de administración de consola (la dirección). Es el mismo criterio con el que `decide`
 * autoriza, para que la bandeja muestre exactamente lo que esa persona puede resolver.
 *
 * Vive aparte de `workflow.service.ts` para que las reglas de delegación (`delegacion-aprobaciones.ts`) lo
 * usen sin un ciclo de importación; `workflow.service.ts` lo vuelve a exportar con el mismo nombre.
 */
export function esAprobadorDeRespaldo(
  actor: { roleKey?: string | null; role?: { nombre?: string | null; accesoConsoleAdmin?: boolean | null } | null } | null | undefined,
): boolean {
  return (
    actor?.roleKey === 'super_admin' ||
    Boolean(actor?.role?.accesoConsoleAdmin) ||
    (actor?.role?.nombre || '').toLowerCase().includes('super')
  );
}
