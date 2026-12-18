/**
 * Pasar un proyecto a Comercial (Adam, 18-12-2026: «un cliente, así como puede ser de proyecto, puede ser de
 * comercial… IPADE tiene suministro de consumibles, el cual debe estar en la parte comercial, no en proyectos…
 * renovación de licencias, suministro de equipos también es comercial»).
 *
 * Un mismo cliente del padrón tiene dos caras: su parte de proyectos (obras: `OperationalProject` ligado a su cliente
 * de operación) y su parte comercial (suministros, licencias, equipos: su `ClienteFinal` en Operativo › Comercial, un
 * cliente independiente con `origenSalesClientId` al padrón). Lo que se dio de alta como proyecto y en realidad es
 * comercial se pasa entero: sus actividades, cotizaciones, documentos y reuniones quedan con el cliente comercial y el
 * proyecto se cancela con borrado lógico (no se pierde historia).
 *
 * Módulo puro: sin Nest ni Prisma. El servicio consulta, decide con esto y guarda en una transacción.
 */

/** Lo que amarra al proyecto y no tiene equivalente comercial: con algo de esto no se pasa solo. */
export type AmarresDeProyecto = {
  facturas: number;
  viaticos: number;
  prestamosVehiculo: number;
  prestamosHerramienta: number;
  movimientosAlmacen: number;
  contratoMantenimiento: boolean;
};

const NOMBRE_AMARRE: Record<keyof AmarresDeProyecto, [string, string]> = {
  facturas: ['factura', 'facturas'],
  viaticos: ['viático', 'viáticos'],
  prestamosVehiculo: ['préstamo de vehículo', 'préstamos de vehículo'],
  prestamosHerramienta: ['préstamo de herramienta', 'préstamos de herramienta'],
  movimientosAlmacen: ['movimiento de almacén', 'movimientos de almacén'],
  contratoMantenimiento: ['contrato de mantenimiento', 'contrato de mantenimiento'],
};

/** Texto para la persona, o `null` si nada lo amarra. */
export function motivoParaNoPasar(a: AmarresDeProyecto): string | null {
  const partes: string[] = [];
  for (const k of Object.keys(NOMBRE_AMARRE) as Array<keyof AmarresDeProyecto>) {
    const v = a[k];
    const n = typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) || 0;
    if (n > 0) partes.push(`${n} ${NOMBRE_AMARRE[k][n === 1 ? 0 : 1]}`);
  }
  if (!partes.length) return null;
  return `Este proyecto tiene ${partes.join(', ')}: eso es de proyectos y no se mueve solo. Revísalo con Dirección antes de pasarlo a Comercial.`;
}

/** El estado con el que queda el proyecto que se pasó. */
export function cierreDelProyecto(nombreComercial: string, ahora: Date) {
  return {
    status: 'CANCELLED' as const,
    cancelReason: `Pasó a Comercial: cliente «${nombreComercial}»`.slice(0, 500),
    deletedAt: ahora,
  };
}

/** Lo que cambia en cada actividad: sale del proyecto y del cliente de operación; queda con el cliente comercial. */
export function actividadEnComercial(clienteFinalId: number) {
  return { projectId: null, projectMilestoneId: null, clientId: null, clienteFinalId, coreKind: 'comercial' };
}

/** Nombre del cliente comercial: el del padrón; si no hay padrón, el del cliente de operación. */
export function nombreComercial(padron: { name?: string | null } | null, operacion: { name?: string | null } | null): string {
  return String(padron?.name || operacion?.name || '').trim().slice(0, 200);
}
