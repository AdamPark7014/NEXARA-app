import type { ImpuestoDocumentoPagado } from '../../pac/pac.types.js';

interface ConceptoPagado {
  quantity: unknown;
  unitPrice: unknown;
  discount?: unknown;
  taxRate?: unknown;
  taxBase?: unknown;
  ivaRetAmount?: unknown;
  isrRetAmount?: unknown;
}

const seis = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * Impuestos que corresponden a un pago de una factura que mezcla tasas de IVA o lleva retenciones (Pagos 2.0).
 * Cada base va en proporción a lo pagado sobre el total de la factura, con seis decimales.
 */
export function impuestosDelPago(conceptos: ConceptoPagado[], pagado: number, total: number): ImpuestoDocumentoPagado[] {
  const proporcion = total > 0 ? pagado / total : 0;
  const traslados = new Map<number, number>();
  const retenciones = { IVA: { base: 0, importe: 0 }, ISR: { base: 0, importe: 0 } };
  for (const c of conceptos) {
    const base = c.taxBase != null ? Number(c.taxBase) : Number(c.quantity) * Number(c.unitPrice) - Number(c.discount ?? 0);
    const tasa = Number(c.taxRate ?? 16);
    traslados.set(tasa, (traslados.get(tasa) ?? 0) + base);
    for (const [nombre, monto] of [
      ['IVA', c.ivaRetAmount],
      ['ISR', c.isrRetAmount],
    ] as const) {
      if (Number(monto ?? 0) <= 0) continue;
      retenciones[nombre].base += base;
      retenciones[nombre].importe += Number(monto);
    }
  }
  const salida: ImpuestoDocumentoPagado[] = [...traslados.entries()].map(([tasa, base]) => {
    const parte = seis(base * proporcion);
    return { nombre: 'IVA', tasa: tasa / 100, base: parte, importe: seis(parte * (tasa / 100)), retencion: false };
  });
  for (const nombre of ['IVA', 'ISR'] as const) {
    const { base, importe } = retenciones[nombre];
    if (importe <= 0 || base <= 0) continue;
    const tasa = seis(importe / base);
    const parte = seis(base * proporcion);
    salida.push({ nombre, tasa, base: parte, importe: seis(parte * tasa), retencion: true });
  }
  return salida;
}
