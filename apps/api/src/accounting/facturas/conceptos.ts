import { BadRequestException } from '@nestjs/common';
import { cents } from '../../pac/cfdi-xml.builder.js';

export interface ConceptoCapturado {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  ivaRate?: number;
  discount?: number;
  iepsRate?: number;
  isrRetRate?: number;
  ivaRetRate?: number;
}

export type ConceptoCalculado<T> = T & {
  /** Tasa de IVA en porcentaje. */
  tasa: number;
  base: number;
  iva: number;
  ieps: number;
  isrRet: number;
  ivaRet: number;
  total: number;
};

/**
 * Importes de una factura. Cada uno se redondea a centavos ANTES de sumarse, igual que el constructor del CFDI: si se
 * sumara a plena precisión, el total guardado podría diferir del timbrado por un par de centavos.
 */
export function calcularConceptos<T extends ConceptoCapturado>(conceptos: T[]) {
  const items: Array<ConceptoCalculado<T>> = conceptos.map((item) => {
    const tasa = item.ivaRate ?? item.taxRate ?? 16;
    const base = cents(cents(item.quantity * item.unitPrice) - cents(item.discount || 0));
    const iva = cents(base * (tasa / 100));
    const ieps = cents(base * ((item.iepsRate || 0) / 100));
    const isrRet = cents(base * ((item.isrRetRate || 0) / 100));
    const ivaRet = cents(base * ((item.ivaRetRate || 0) / 100));
    return { ...item, tasa, base, iva, ieps, isrRet, ivaRet, total: cents(base + iva + ieps - isrRet - ivaRet) };
  });
  const suma = (f: (i: ConceptoCalculado<T>) => number) => cents(items.reduce((s, i) => s + f(i), 0));
  const subtotal = suma((i) => cents(i.quantity * i.unitPrice));
  const descuentos = suma((i) => cents(i.discount || 0));
  const taxAmount = suma((i) => i.iva + i.ieps);
  const retenciones = suma((i) => i.isrRet + i.ivaRet);
  return { items, subtotal, taxAmount, totalAmount: cents(subtotal - descuentos + taxAmount - retenciones) };
}

interface FacturaOriginal {
  invoiceNumber: string;
  totalAmount: unknown;
  items: Array<{
    description: string;
    quantity: unknown;
    unitPrice: unknown;
    taxRate: unknown;
    discount?: unknown;
    total: unknown;
    satProductKey?: string | null;
    satUnitKey?: string | null;
    unitName?: string | null;
    isrRetRate?: unknown;
    isrRetAmount?: unknown;
    ivaRetRate?: unknown;
    ivaRetAmount?: unknown;
    iepsAmount?: unknown;
  }>;
}

type ConceptoNota = ConceptoCapturado & {
  satProductKey?: string | null;
  satUnitKey?: string | null;
  unitName?: string | null;
};

/**
 * Conceptos de una nota de crédito: los que se indiquen, un importe (con IVA) repartido entre las tasas de la factura,
 * o la factura completa si no se dice nada y no se le ha acreditado nada antes.
 */
export function conceptosDeNotaCredito(
  original: FacturaOriginal,
  pedido: { amount?: number; items?: ConceptoCapturado[]; reason?: string },
  disponible: number,
) {
  if (pedido.items?.length) return calcularConceptos<ConceptoNota>(pedido.items);

  const total = cents(Number(original.totalAmount));
  const importe = cents(pedido.amount ?? disponible);
  if (Math.abs(importe - total) < 0.005) {
    return calcularConceptos<ConceptoNota>(
      original.items.map((it) => ({
        description: `Nota de crédito: ${it.description}`,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
        taxRate: Number(it.taxRate),
        discount: Number(it.discount ?? 0),
        isrRetRate: it.isrRetRate != null ? Number(it.isrRetRate) : undefined,
        ivaRetRate: it.ivaRetRate != null ? Number(it.ivaRetRate) : undefined,
        satProductKey: it.satProductKey,
        satUnitKey: it.satUnitKey,
        unitName: it.unitName,
      })),
    );
  }

  if (original.items.some((it) => Number(it.isrRetAmount ?? 0) > 0 || Number(it.ivaRetAmount ?? 0) > 0)) {
    throw new BadRequestException(
      'Esta factura lleva retenciones: la nota de crédito parcial tiene que indicar los conceptos, no solo un importe.',
    );
  }
  const porTasa = new Map<number, number>();
  for (const it of original.items) {
    const tasa = Number(it.taxRate);
    porTasa.set(tasa, (porTasa.get(tasa) ?? 0) + Number(it.total));
  }
  const sumaPartes = [...porTasa.values()].reduce((s, n) => s + n, 0) || 1;
  const motivo = pedido.reason?.trim() || `Bonificación sobre la factura ${original.invoiceNumber}`;
  let resto = importe;
  const partes = [...porTasa.entries()].filter(([, parte]) => parte > 0);
  return calcularConceptos<ConceptoNota>(
    partes.map(([tasa, parte], i) => {
      const conIva = i === partes.length - 1 ? cents(resto) : cents((importe * parte) / sumaPartes);
      resto -= conIva;
      return {
        description: partes.length > 1 ? `${motivo} (IVA ${tasa} %)` : motivo,
        quantity: 1,
        unitPrice: cents(conIva / (1 + tasa / 100)),
        taxRate: tasa,
        satProductKey: '84111506',
        satUnitKey: 'ACT',
        unitName: 'Actividad',
      };
    }),
  );
}
