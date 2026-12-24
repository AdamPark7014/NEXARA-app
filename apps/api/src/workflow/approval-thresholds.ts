/**
 * Topes de aprobación por monto (política de empresa).
 *
 * Hoy cualquiera con permiso puede enviar una cotización o aprobar una compra, de cualquier monto.
 * Para que el CEO solo revise lo que de verdad le toca, cada empresa puede fijar desde qué monto se
 * necesita la autorización de dirección. Se guarda como `SystemSetting` con `companyId`
 * (`approvals.thresholds`, JSON `{"COTIZACION":{"desde":250000},"PURCHASE_ORDER":{"desde":25000}}`).
 * **Sin configurar no hay tope por monto**; el margen mínimo de cotizaciones (10 %) sí rige siempre.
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
   * 18-12-2026). Adam lo fijó en 10 % (18-12-2026): rige aunque la empresa no lo configure. Se cambia con
   * `{"COTIZACION":{"margenMinimo":15}}` y se apaga con `margenMinimo: 0`.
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

/** Margen mínimo de una cotización si la empresa no fijó otro (Adam, 18-12-2026: «10 por ciento por partida o general»). */
export const MARGEN_MINIMO_POR_OMISION = 10;

/** Valor guardado → umbrales sanos. Tolera JSON roto, tipos desconocidos, negativos y textos. */
export function parsearUmbrales(raw: string | null | undefined): UmbralesAprobacion {
  const porOmision: UmbralesAprobacion = { margenMinimoCotizacion: MARGEN_MINIMO_POR_OMISION };
  if (raw == null || String(raw).trim() === '') return porOmision;
  let data: unknown;
  try {
    data = JSON.parse(String(raw));
  } catch {
    return porOmision;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return porOmision;
  const out: UmbralesAprobacion = {};
  for (const tipo of TIPOS_CON_TOPE) {
    const entrada = (data as Record<string, unknown>)[tipo];
    const crudo = entrada && typeof entrada === 'object' ? (entrada as Record<string, unknown>)['desde'] : entrada;
    const desde = Number(crudo);
    if (Number.isFinite(desde) && desde > 0) out[tipo] = { desde };
  }
  // Sin `margenMinimo` (o ilegible) rige el de omisión; `0` lo apaga a propósito.
  const cot = (data as Record<string, unknown>)['COTIZACION'];
  const crudoMin = cot && typeof cot === 'object' ? (cot as Record<string, unknown>)['margenMinimo'] : undefined;
  const minimo = Number(crudoMin);
  if (crudoMin != null && crudoMin !== '' && Number.isFinite(minimo) && minimo >= 0 && minimo < 1000) {
    if (minimo > 0) out.margenMinimoCotizacion = minimo;
  } else {
    out.margenMinimoCotizacion = MARGEN_MINIMO_POR_OMISION;
  }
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
 * Adam (18-12-2026): el margen puede ir «por partida o general», cualquiera de los dos. Cada partida se mide así:
 *  · con costo, contra su costo (precio con descuento − costo);
 *  · sin costo pero con margen propio, su costo se deduce del precio: precio / (1 + margen/100);
 *  · sin costo ni margen propio, la cubre solo el margen general (si lo hay).
 * El margen general multiplica lo que pagan las partidas; el IVA no cuenta como ganancia.
 *
 *  · `capturado`: hay con qué saber el margen (margen general, margen de alguna partida o costo en todas).
 *  · `porcentaje`: `null` si alguna partida no se puede medir (sin costo, sin margen propio y sin margen general)
 *    o el costo total es cero: no se juzga lo que no se puede medir.
 */
export function margenDeCotizacion(
  partidas: readonly PartidaParaMargen[],
  margenGeneral: unknown,
): { capturado: boolean; porcentaje: number | null } {
  const { capturado, porcentaje } = cuentasDeMargen(partidas, margenGeneral);
  return { capturado, porcentaje };
}

/** Lo mismo que `margenDeCotizacion`, con la venta (sin IVA) y el costo de los que sale. `null` si no se puede medir. */
export function cuentasDeMargen(
  partidas: readonly PartidaParaMargen[],
  margenGeneral: unknown,
): { capturado: boolean; porcentaje: number | null; venta: number | null; costo: number | null } {
  const sinMedir = { porcentaje: null, venta: null, costo: null };
  const general = num(margenGeneral);
  const todasConCosto = partidas.length > 0 && partidas.every((p) => num(p.unitCost) != null);
  const algunaConMargen = partidas.some((p) => num(p.marginPercent) != null);
  const capturado = general != null || algunaConMargen || todasConCosto;
  if (!partidas.length) return { capturado, ...sinMedir };
  let venta = 0;
  let costo = 0;
  for (const p of partidas) {
    const qty = num(p.qty) ?? 1;
    const desc = Math.min(Math.max(num(p.discount) ?? 0, 0), 100);
    const ventaPartida = (num(p.unitPrice) ?? 0) * qty * (1 - desc / 100);
    const costoUnitario = num(p.unitCost);
    const margenPropio = num(p.marginPercent);
    venta += ventaPartida;
    if (costoUnitario != null) costo += costoUnitario * qty;
    else if (margenPropio != null && margenPropio > -100) costo += ventaPartida / (1 + margenPropio / 100);
    else if (general != null) costo += ventaPartida;
    else return { capturado, ...sinMedir };
  }
  venta *= 1 + (general ?? 0) / 100;
  if (costo <= 0) return { capturado, ...sinMedir };
  return { capturado, porcentaje: Math.round(((venta - costo) / costo) * 10_000) / 100, venta, costo };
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
