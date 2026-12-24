/** Reglas para deshacer un cobro o pago registrado por error. Sin base, para probarlas solas. */

/** Nota con la que «Cuadrar banco» registra el pago que crea al conciliar contra una factura. */
export const NOTA_DE_CONCILIACION = 'Conciliado contra el estado de cuenta';

/** Cómo queda la factura al quitarle un pago. Cancelada o con nota de crédito, conserva su estado. */
export function facturaSinElPago(f: { status: string; isCancelled: boolean; paidAmount: number }, importe: number): { paidAmount: number; status: string } {
  const paidAmount = Math.max(0, Math.round((f.paidAmount - importe) * 100) / 100);
  if (f.isCancelled || ['CANCELLED', 'CREDITED'].includes(f.status)) return { paidAmount, status: f.status };
  return { paidAmount, status: paidAmount > 0.01 ? 'PARTIALLY_PAID' : 'SENT' };
}

/**
 * ¿El movimiento de banco lo inventó el propio registro del pago? Al registrar con cuenta se crea uno para que el saldo
 * cuadre; el que viene del estado de cuenta ya existía antes que el pago. Ese no se borra: el banco dice que pasó.
 */
export function movimientoCreadoPorElPago(
  m: { importedAt: Date; description: string; conciliado: boolean },
  pago: { createdAt: Date },
): boolean {
  return !m.conciliado && m.importedAt.getTime() >= pago.createdAt.getTime() && m.description.startsWith('Pago factura ');
}
