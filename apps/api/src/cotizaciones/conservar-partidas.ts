import { round2, type RawCotizacionItem } from './cotizacion-totals.js';

type PartidaGuardada = RawCotizacionItem & { id: number };
type PartidaEntrante = RawCotizacionItem & { id?: number | null };

/** Todo lo que la cotización guarda de una partida, menos lo que calcula o liga el servidor. */
const NO_SE_COPIA = new Set(['id', 'cotizacionId', 'lineTotal', 'createdAt', 'cotizacion', 'product', 'supplier']);

/**
 * Editar desde el teléfono: la app solo enseña concepto, cantidad y precio, y al guardar las partidas se reescriben
 * completas. Si la partida trae el `id` de una que ya estaba, lo que no manda (mano de obra, proveedor, garantía,
 * notas, imagen…) se conserva. Sin `id` (la web, que manda la partida entera) no cambia nada.
 *
 * El precio de una partida con costo y margen propios lo calcula el servidor. Si quien edita escribe otro precio,
 * manda el escrito: se quita ese margen, o el precio nuevo se perdería al guardar.
 */
export function conservarPartidas(entrantes: PartidaEntrante[], guardadas: PartidaGuardada[]): RawCotizacionItem[] {
  const porId = new Map(guardadas.map((p) => [p.id, p]));
  return entrantes.map(({ id, ...nueva }) => {
    const antes = id == null ? undefined : porId.get(Number(id));
    if (!antes) return nueva;
    const base = Object.fromEntries(Object.entries(antes).filter(([clave]) => !NO_SE_COPIA.has(clave)));
    const cambios = Object.fromEntries(Object.entries(nueva).filter(([, valor]) => valor !== undefined));
    const partida = { ...base, ...cambios } as RawCotizacionItem;
    const cambioPrecio = nueva.unitPrice != null && round2(Number(nueva.unitPrice)) !== round2(Number(antes.unitPrice));
    if (cambioPrecio && nueva.marginPercent === undefined) partida.marginPercent = null;
    return partida;
  });
}
