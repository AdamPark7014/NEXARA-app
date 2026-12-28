/**
 * La dirección se reconoce por la clave del rol. La bandera `accesoConsoleAdmin` no basta: en producción ningún rol la
 * tiene prendida (el permiso de consola del CEO sale de su `roleKey`), y el 28-12-2026 las cotizaciones que piden firma
 * de dirección no le aparecían a nadie, no avisaban y nadie las podía decidir.
 */
export const ROLES_DE_RESPALDO = ['super_admin', 'ceo'] as const;

/** El mismo criterio que `esAprobadorDeRespaldo`, para buscar a esas personas en la base. */
export const filtroDeRespaldo = () => ({
  OR: [{ roleKey: { in: [...ROLES_DE_RESPALDO] as string[] } }, { role: { accesoConsoleAdmin: true } }],
});

/**
 * Quien puede decidir cualquier paso aunque no sea su aprobador: la dirección (súper admin y CEO) y los roles
 * con acceso de administración de consola. Es el mismo criterio con el que `decide`
 * autoriza, para que la bandeja muestre exactamente lo que esa persona puede resolver.
 *
 * Vive aparte de `workflow.service.ts` para que las reglas de delegación (`delegacion-aprobaciones.ts`) lo
 * usen sin un ciclo de importación; `workflow.service.ts` lo vuelve a exportar con el mismo nombre.
 */
export function esAprobadorDeRespaldo(
  actor: { roleKey?: string | null; role?: { nombre?: string | null; accesoConsoleAdmin?: boolean | null } | null } | null | undefined,
): boolean {
  return (
    ROLES_DE_RESPALDO.some((rol) => rol === actor?.roleKey) ||
    // Antes también bastaba un rol cuyo NOMBRE dijera «super» («Supervisor general» incluido): eso dejaba decidir
    // cualquier paso y saltarse tope y margen. Respaldo = súper admin o acceso de consola, nada por el nombre (19-12).
    Boolean(actor?.role?.accesoConsoleAdmin)
  );
}
