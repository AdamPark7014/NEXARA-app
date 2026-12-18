/**
 * Topes de aprobación por monto (política de empresa).
 *
 * Hoy cualquiera con permiso puede enviar una cotización o aprobar una compra, de cualquier monto.
 * Para que el CEO solo revise lo que de verdad le toca, cada empresa puede fijar desde qué monto se
 * necesita la autorización de dirección. Se guarda como `SystemSetting` con `companyId`
 * (`approvals.thresholds`, JSON `{"COTIZACION":{"desde":250000},"PURCHASE_ORDER":{"desde":25000}}`).
 * **Sin configurar no cambia nada.**
 *
 * Módulo puro (sin Nest ni Prisma): interpreta la política y decide si un monto necesita firma.
 */
export const APPROVAL_THRESHOLDS_SETTING_KEY = 'approvals.thresholds';

/** Lo que tiene tope. `COTIZACION_MONTO` es el flujo propio de la autorización por monto de cotizaciones. */
export type TipoConTope = 'COTIZACION' | 'PURCHASE_ORDER';

export const TIPOS_CON_TOPE: readonly TipoConTope[] = ['COTIZACION', 'PURCHASE_ORDER'];

export type UmbralesAprobacion = Partial<Record<TipoConTope, { desde: number }>> & {
  /**
   * Margen mínimo de una cotización, en % sobre el costo (20 = vender a costo × 1.20). Debajo de él sale solo con
   * la autorización de dirección, y sin margen capturado no sale (decisión 2 de «Cómo opera Nexara hoy»,
   * 18-12-2026). Se guarda como `{"COTIZACION":{"margenMinimo":20}}`. Sin configurar no se exige.
   */
  margenMinimoCotizacion?: number;
};

/** Tipo de entidad del flujo de autorización por monto. Las OC ya tienen su flujo («toda OC»). */
export const ENTITY_TYPE_DE_TOPE: Record<TipoConTope, string> = {
  COTIZACION: 'COTIZACION_MONTO',
  PURCHASE_ORDER: 'PURCHASE_ORDER',
};

/** Etiqueta para los avisos. */
export const ETIQUETA_TOPE: Record<TipoConTope, string> = {
  COTIZACION: 'La cotización',
  PURCHASE_ORDER: 'La orden de compra',
};

/** Valor guardado → umbrales sanos. Tolera JSON roto, tipos desconocidos, negativos y textos. */
export function parsearUmbrales(raw: string | null | undefined): UmbralesAprobacion {
  if (raw == null || String(raw).trim() === '') return {};
  let data: unknown;
  try {
    data = JSON.parse(String(raw));
  } catch {
    return {};
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out: UmbralesAprobacion = {};
  for (const tipo of TIPOS_CON_TOPE) {
    const entrada = (data as Record<string, unknown>)[tipo];
    const crudo = entrada && typeof entrada === 'object' ? (entrada as Record<string, unknown>)['desde'] : entrada;
    const desde = Number(crudo);
    if (Number.isFinite(desde) && desde > 0) out[tipo] = { desde };
  }
  const cot = (data as Record<string, unknown>)['COTIZACION'];
  const minimo = cot && typeof cot === 'object' ? Number((cot as Record<string, unknown>)['margenMinimo']) : NaN;
  if (Number.isFinite(minimo) && minimo > 0 && minimo < 1000) out.margenMinimoCotizacion = minimo;
  return out;
}

/** ¿Este monto necesita la autorización de dirección? Sin tope configurado, nunca. */
export function requiereAutorizacion(umbrales: UmbralesAprobacion, tipo: TipoConTope, monto: unknown): boolean {
  const tope = umbrales[tipo]?.desde;
  if (tope == null) return false;
  const m = Number(monto);
  return Number.isFinite(m) && m >= tope;
}

/** Tipo de entidad sin el sufijo del flujo por monto (`COTIZACION_MONTO` → `COTIZACION`). */
export const tipoBase = (entityType: string): string => String(entityType).toUpperCase().replace(/_MONTO$/, '');

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });

export function mensajeDeAutorizacion(tipo: TipoConTope, monto: number, yaSolicitada: boolean): string {
  const hecho = `${ETIQUETA_TOPE[tipo]} es de ${MXN.format(monto)} y, por su monto, necesita la autorización de dirección`;
  return yaSolicitada
    ? `${hecho}: ya se pidió y sigue esperando su respuesta; te avisamos cuando la resuelva.`
    : `${hecho}: se la pedimos ahora y te avisamos cuando la resuelva.`;
}

/** Una partida tal como la guarda la cotización: precio, costo, cantidad, descuento (%) y margen propio. */
export type PartidaParaMargen = {
  unitPrice: unknown;
  unitCost?: unknown;
  qty?: unknown;
  discount?: unknown;
  marginPercent?: unknown;
};

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Margen de la cotización sobre el costo, en % (venta sin IVA − costo) / costo.
 *
 *  · `capturado`: hay con qué saber el margen (margen general, margen de alguna partida o costo en todas).
 *  · `porcentaje`: solo si todas las partidas traen costo y el costo es mayor que cero; si no, `null` (no se
 *    juzga lo que no se puede medir).
 *
 * El margen general multiplica lo que pagan las partidas; el IVA no cuenta como ganancia.
 */
export function margenDeCotizacion(
  partidas: readonly PartidaParaMargen[],
  margenGeneral: unknown,
): { capturado: boolean; porcentaje: number | null } {
  const general = num(margenGeneral);
  const todasConCosto = partidas.length > 0 && partidas.every((p) => num(p.unitCost) != null);
  const algunaConMargen = partidas.some((p) => num(p.marginPercent) != null);
  const capturado = general != null || algunaConMargen || todasConCosto;
  if (!todasConCosto) return { capturado, porcentaje: null };
  let venta = 0;
  let costo = 0;
  for (const p of partidas) {
    const qty = num(p.qty) ?? 1;
    const desc = Math.min(Math.max(num(p.discount) ?? 0, 0), 100);
    venta += (num(p.unitPrice) ?? 0) * qty * (1 - desc / 100);
    costo += (num(p.unitCost) ?? 0) * qty;
  }
  venta *= 1 + (general ?? 0) / 100;
  if (costo <= 0) return { capturado, porcentaje: null };
  return { capturado, porcentaje: Math.round(((venta - costo) / costo) * 10_000) / 100 };
}

/** ¿El margen queda debajo del mínimo de la empresa? Sin mínimo o sin margen medible, no. */
export function margenBajo(umbrales: UmbralesAprobacion, porcentaje: number | null | undefined): boolean {
  const minimo = umbrales.margenMinimoCotizacion;
  return minimo != null && porcentaje != null && Number.isFinite(porcentaje) && porcentaje < minimo;
}

export function mensajeMargenBajo(porcentaje: number, minimo: number, yaSolicitada: boolean): string {
  const hecho = `La cotización deja ${porcentaje.toLocaleString('es-MX', { maximumFractionDigits: 1 })} % de margen, debajo del ${minimo} % mínimo, y necesita la autorización de dirección`;
  return yaSolicitada
    ? `${hecho}: ya se pidió y sigue esperando su respuesta; te avisamos cuando la resuelva.`
    : `${hecho}: se la pedimos ahora y te avisamos cuando la resuelva.`;
}
