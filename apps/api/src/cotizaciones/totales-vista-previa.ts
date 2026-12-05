/**
 * Vista previa de totales de una cotización SIN guardarla (`POST /api/cotizaciones/vista-previa`).
 *
 * Es el mismo cálculo que al guardar (`CotizacionesService.create`): las mismas `normalizeItems` y `calculateTotals`
 * de `cotizacion-totals.ts` y el mismo redondeo a centavos de lo que se escribe en la cotización. Lo que no se manda se
 * calcula como lo calcularía guardar: sin margen general, sin anticipo, con IVA. Una prueba compara este resultado con
 * lo que `create` escribe.
 */
import {
  calculateLine,
  calculateTotals,
  normalizeItems,
  porcentajeMargen,
  type RawCotizacionItem,
} from './cotizacion-totals.js';

/** Igual que el redondeo con el que `CotizacionesService` guarda los totales. */
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Campos de una partida que cambian el cálculo; el resto (nombres, textos) no hace falta para totales. */
const CAMPOS_NUMERICOS = [
  'qty',
  'unitPrice',
  'unitCost',
  'marginPercent',
  'discount',
  'tax',
  'ieps',
  'retention',
  'laborHours',
  'laborRate',
  'productCtId',
] as const;

/** Partidas máximas por consulta (igual que la vista previa del PDF). */
export const VISTA_PREVIA_MAX_PARTIDAS = 400;

export type VistaPreviaEntrada = {
  items?: unknown[] | null;
  marginPercent?: number | null;
  depositPercent?: number | null;
  conIva?: boolean | null;
};

export type VistaPreviaTotales = {
  conIva: boolean;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  iepsTotal: number;
  retentionTotal: number;
  /** Subtotal − descuento + IVA + IEPS − retención, antes del margen general. */
  baseConImpuestos: number;
  /** Margen general (20 = 20 %); `null` si no hay. */
  marginPercent: number | null;
  /** Lo que el margen suma al total: `total − baseConImpuestos`. */
  marginAmount: number;
  total: number;
  depositPercent: number;
  /** Anticipo = total × porcentaje. */
  depositAmount: number;
  /** Total − anticipo. */
  balanceAmount: number;
  /** Cada partida en el orden en que llegó: su precio final y su total de línea, como se guardarían. */
  items: Array<{ unitPrice: number; lineTotal: number }>;
};

/** Toma de cada partida solo números o texto numérico; cualquier otra cosa (objetos, booleanos) se ignora. */
function partidaCruda(item: unknown): RawCotizacionItem {
  const origen = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
  const cruda: Record<string, number | string | null> = {};
  for (const campo of CAMPOS_NUMERICOS) {
    const v = origen[campo];
    cruda[campo] = typeof v === 'number' || typeof v === 'string' ? v : null;
  }
  const proveedor = origen['supplierCode'];
  return { ...cruda, supplierCode: typeof proveedor === 'string' ? proveedor : null };
}

export function vistaPreviaDeTotales(entrada: VistaPreviaEntrada): VistaPreviaTotales {
  const margen = porcentajeMargen(entrada.marginPercent);
  const conIva = entrada.conIva !== false;
  const depositPercent = Math.min(100, Math.max(0, Math.round(Number(entrada.depositPercent) || 0)));
  const items = entrada.items?.length ? normalizeItems(entrada.items.map(partidaCruda)) : [];

  const totals = calculateTotals(items, margen, { conIva });
  const sinMargen = calculateTotals(items, null, { conIva });
  const total = round2(totals.total);
  const baseConImpuestos = round2(sinMargen.total);
  // Mismo cálculo del anticipo que imprime el PDF (`Math.round(total × %) / 100`).
  const depositAmount = Math.round(total * depositPercent) / 100;

  return {
    conIva,
    subtotal: round2(totals.subtotal),
    discountTotal: round2(totals.discountTotal),
    taxTotal: round2(totals.taxTotal),
    iepsTotal: round2(totals.iepsTotal),
    retentionTotal: round2(totals.retentionTotal),
    baseConImpuestos,
    marginPercent: margen,
    marginAmount: round2(total - baseConImpuestos),
    total,
    depositPercent,
    depositAmount: round2(depositAmount),
    balanceAmount: round2(total - depositAmount),
    items: items.map((item) => ({ unitPrice: item.unitPrice, lineTotal: round2(calculateLine(item, { conIva }).total) })),
  };
}
