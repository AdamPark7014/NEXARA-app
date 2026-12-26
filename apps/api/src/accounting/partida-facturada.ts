/** Lo que hay que leer de la liga partida de la orden → factura para saber si sigue vigente. */
export const FACTURA_DE_PARTIDA = {
  id: true,
  invoiceId: true,
  invoice: { select: { isCancelled: true, deletedAt: true } },
} as const;

type PartidaConFactura = {
  invoiceItem?: { invoice?: { isCancelled?: boolean | null; deletedAt?: Date | null } | null } | null;
};

/**
 * Una partida de la orden de venta está facturada si su factura sigue viva. Antes bastaba con que la liga existiera:
 * al borrar un borrador o cancelar la factura, la partida decía «ya facturada» y no había forma de volver a facturarla.
 */
export function partidaFacturada(linea: PartidaConFactura): boolean {
  if (!linea.invoiceItem) return false;
  const f = linea.invoiceItem.invoice;
  return !f?.isCancelled && !f?.deletedAt;
}

/**
 * A qué concepto guardado corresponde cada uno de los que llegan al editar un borrador. Manda la descripción (aunque
 * se haya quitado una fila de arriba); si solo cambió el texto, la posición. Ningún concepto guardado se usa dos veces.
 */
export function conceptosPrevios<T extends { description: string }>(
  nuevos: Array<{ description: string }>,
  guardados: T[],
): Array<T | null> {
  const clave = (x: { description: string }) => x.description.trim();
  const libres = new Set(guardados);
  const tomar = (g: T | undefined): T | null => (g && libres.delete(g) ? g : null);
  const salida = nuevos.map((n, i) =>
    guardados[i] && clave(guardados[i]) === clave(n) ? tomar(guardados[i]) : null,
  );
  nuevos.forEach((n, i) => {
    salida[i] ??= tomar([...libres].find((g) => clave(g) === clave(n)));
  });
  // Solo si no se quitaron filas: con una fila menos, la posición ya no dice cuál era.
  if (nuevos.length >= guardados.length) {
    nuevos.forEach((_, i) => {
      salida[i] ??= tomar(guardados[i]);
    });
  }
  return salida;
}
