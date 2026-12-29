import { factorMargen, margenModoGuardado, round2 } from './cotizacion-totals.js';

/**
 * El margen de una cotización ajena (Adam, 29-12-2026: al arquitecto se le quita «el margen de ganancia»). La suya —la que
 * hizo o la que le pasaron— la ve completa, porque sin margen no se puede enviar. La de otra persona la ve como el
 * cliente: el margen ya va dentro de cada precio, así que tampoco sale restando las partidas del total. Módulo PURO.
 */
export const esSuyaLaCotizacion = (
  q: { createdById?: number | null; asignadoAId?: number | null } | null | undefined,
  userId: number | null | undefined,
): boolean => Boolean(userId && q && (Number(q.createdById) === Number(userId) || Number(q.asignadoAId) === Number(userId)));

export const COTIZACION_AJENA = 'Esta cotización la lleva otra persona. Pídele que te la pase para cambiar partidas o precios.';

type Objeto = Record<string, any>;
const por = (v: unknown, factor: number): unknown => (v == null || v === '' || !Number.isFinite(Number(v)) ? v : round2(Number(v) * factor));

/** Una partida con el margen general dentro de su precio, sin costo ni margen propio. */
function partidaDelCliente(p: Objeto, factor: number): Objeto {
  const limpia: Objeto = { ...p };
  for (const k of ['unitPrice', 'laborRate', 'lineTotal']) if (k in limpia) limpia[k] = por(limpia[k], factor);
  for (const k of ['unitCost', 'marginPercent', 'costoDeHoy']) if (k in limpia) limpia[k] = null;
  return limpia;
}

/** La respuesta de una cotización sin su margen. Lo que no es una cotización (listas, avisos) pasa igual. */
export function sinSuMargen<T>(valor: T): T {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return valor;
  const q = valor as Objeto;
  if (!('marginPercent' in q) && !('margen' in q) && !Array.isArray(q['items'])) return valor;
  const factor = factorMargen(q['marginPercent']);
  const copia: Objeto = { ...q, marginPercent: null, margen: null, margenReservado: true };
  // Después del IVA el margen se sumaba al final: aquí se reparte, para que los renglones den el total.
  if (margenModoGuardado(q['marginMode']) !== 'ANTES_IVA') {
    for (const k of ['subtotal', 'discountTotal', 'taxTotal', 'iepsTotal', 'retentionTotal']) if (k in copia) copia[k] = por(copia[k], factor);
  }
  if ('marginMode' in q) copia['marginMode'] = 'ANTES_IVA';
  if (Array.isArray(q['items'])) copia['items'] = q['items'].map((p: Objeto) => partidaDelCliente(p, factor));
  if (Array.isArray(q['grupos'])) {
    copia['grupos'] = q['grupos'].map((g: Objeto) => ({
      ...g,
      subtotal: por(g['subtotal'], factor),
      ...(Array.isArray(g['partidas']) ? { partidas: g['partidas'].map((p: Objeto) => partidaDelCliente(p, factor)) } : {}),
    }));
  }
  if (q['totalesPorGrupo'] && typeof q['totalesPorGrupo'] === 'object') {
    copia['totalesPorGrupo'] = Object.fromEntries(Object.entries(q['totalesPorGrupo']).map(([k, v]) => [k, por(v, factor)]));
  }
  return copia as T;
}

/** ¿Este cambio toca partidas, precios o margen? Cambiar solo el estado o los textos no. */
export const cambiaPrecios = (cuerpo: unknown): boolean =>
  Boolean(cuerpo && typeof cuerpo === 'object' && ['items', 'marginPercent', 'marginMode', 'conIva'].some((k) => (cuerpo as Objeto)[k] !== undefined));

/** Lo ya cotizado por otros, como sugerencia: sirve el concepto y el precio al cliente, no lo que le costó ni su precio sin margen. */
export const sinCostoAjeno = <T extends { unitCost?: unknown; unitPrice?: unknown; cotizacion?: { createdById?: number | null; asignadoAId?: number | null; marginPercent?: unknown } | null }>(
  filas: T[],
  userId: number | null | undefined,
): T[] => filas.map((f) => (esSuyaLaCotizacion(f.cotizacion, userId) ? f : { ...f, unitCost: null, unitPrice: por(f.unitPrice, factorMargen(f.cotizacion?.marginPercent)) as T['unitPrice'] }));

const DINERO_DE_VENTA = /margin|margen|cost|^actual|overBudget|^orderPdfUrl$/i;

/**
 * Los proyectos comerciales traen presupuesto, costos y margen en el registro: quedan sin costos ni margen (con el
 * presupuesto a la vista, el costo es el margen) y sin el PDF de la orden, que los imprime.
 */
export function sinMargenes<T>(valor: T, nivel = 0): T {
  if (nivel > 12 || !valor || typeof valor !== 'object') return valor;
  if (Array.isArray(valor)) return valor.map((x) => sinMargenes(x, nivel + 1)) as T;
  const proto = Object.getPrototypeOf(valor);
  if (proto !== Object.prototype && proto !== null) return valor;
  const q: Objeto = 'marginPercent' in valor && 'subtotal' in valor ? (sinSuMargen(valor) as Objeto) : (valor as Objeto);
  const esObjeto = (v: unknown) => Array.isArray(v) || Object.prototype.toString.call(v) === '[object Object]' && Object.getPrototypeOf(v) === Object.prototype;
  return Object.fromEntries(
    Object.entries(q).map(([k, v]) => {
      if (k === 'marginMode' || k === 'margenReservado') return [k, v];
      if (!DINERO_DE_VENTA.test(k)) return [k, sinMargenes(v, nivel + 1)];
      // «costs» y «actual» son bloques: se conserva su forma con los importes vacíos.
      return [k, esObjeto(v) && !Array.isArray(v) ? Object.fromEntries(Object.keys(v as Objeto).map((x) => [x, null])) : null];
    }),
  ) as T;
}
