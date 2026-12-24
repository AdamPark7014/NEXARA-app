import { DeshacerPagoService } from './deshacer-pago.service.js';
import { NOTA_DE_CONCILIACION, facturaSinElPago, movimientoCreadoPorElPago } from './deshacer-pago.js';

const EMPRESA = 7;
const creado = new Date('2026-12-20T18:00:00Z');

function build(o: { pago?: Record<string, unknown> | null; factura?: Record<string, unknown>; mov?: Record<string, unknown> | null; borrados?: number; poliza?: { id: number } | null; conciliado?: Record<string, unknown> | null } = {}) {
  const pago = o.pago === null ? null : {
    id: 77, invoiceId: 100, amount: 5800, paymentDate: new Date('2026-12-20T00:00:00Z'), method: 'SPEI', reference: 'R1', bankAccountId: 10, notes: null,
    createdById: 4, createdAt: creado, cfdiPaymentUuid: null, invoice: { id: 100, invoiceNumber: 'F-1', type: 'ACCOUNTS_RECEIVABLE', currency: 'MXN' }, ...o.pago,
  };
  const tx = {
    $executeRaw: jest.fn(),
    payment: { deleteMany: jest.fn().mockResolvedValue({ count: o.borrados ?? 1 }) },
    invoice: { findUniqueOrThrow: jest.fn().mockResolvedValue({ status: 'PAID', isCancelled: false, paidAmount: 5800, ...o.factura }), update: jest.fn() },
    movimientoVinculo: { findMany: jest.fn().mockResolvedValue(o.mov ? [{ bankTransaction: o.mov }] : []), deleteMany: jest.fn() },
    bankTransaction: { delete: jest.fn() },
    bankAccount: { update: jest.fn() },
    bankReconciliation: { delete: jest.fn() },
  };
  const prisma = {
    payment: { findFirst: jest.fn().mockResolvedValue(pago) },
    journalEntry: { findFirst: jest.fn().mockResolvedValue(o.poliza === undefined ? { id: 55 } : o.poliza) },
    bankTransaction: { findFirst: jest.fn().mockResolvedValue({ id: 500, transactionDate: new Date('2026-12-20T00:00:00Z'), reconciliation: o.conciliado === undefined ? { id: 9, notes: 'Factura F-1', matchedAmount: 5800, reconciledById: 4 } : o.conciliado }) },
    movimientoVinculo: { findMany: jest.fn().mockResolvedValue(o.mov ? [{ origenId: 77 }] : []) },
    bankReconciliation: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    $transaction: jest.fn((f: (t: typeof tx) => unknown) => f(tx)),
  };
  const accounting = { exigirPeriodoAbierto: jest.fn().mockResolvedValue(undefined), reverseJournalEntry: jest.fn().mockResolvedValue({ id: 99 }) };
  const bitacora = { log: jest.fn().mockResolvedValue({}) };
  const avisos = { notifyPaymentUndone: jest.fn().mockResolvedValue(undefined) };
  return { service: new DeshacerPagoService(prisma as never, accounting as never, bitacora as never, avisos as never), prisma, tx, accounting, bitacora, avisos };
}

describe('Deshacer un cobro o pago · reglas', () => {
  it('la factura vuelve a deber lo que ese pago cubría', () => {
    expect(facturaSinElPago({ status: 'PAID', isCancelled: false, paidAmount: 5800 }, 5800)).toEqual({ paidAmount: 0, status: 'SENT' });
    expect(facturaSinElPago({ status: 'PAID', isCancelled: false, paidAmount: 5800 }, 800)).toEqual({ paidAmount: 5000, status: 'PARTIALLY_PAID' });
    expect(facturaSinElPago({ status: 'CREDITED', isCancelled: false, paidAmount: 10 }, 10)).toEqual({ paidAmount: 0, status: 'CREDITED' });
  });

  it('distingue el movimiento que creó el registro del que mandó el banco', () => {
    const m = { importedAt: new Date(creado.getTime() + 20), description: 'Pago factura F-1', conciliado: false };
    expect(movimientoCreadoPorElPago(m, { createdAt: creado })).toBe(true);
    expect(movimientoCreadoPorElPago({ ...m, importedAt: new Date(creado.getTime() - 1000) }, { createdAt: creado })).toBe(false);
    expect(movimientoCreadoPorElPago({ ...m, conciliado: true }, { createdAt: creado })).toBe(false);
    expect(movimientoCreadoPorElPago({ ...m, description: 'SPEI ACME' }, { createdAt: creado })).toBe(false);
  });
});

describe('Deshacer un cobro o pago · servicio', () => {
  it('devuelve el saldo, revierte la póliza, lo deja en la bitácora y avisa', async () => {
    const { service, tx, accounting, bitacora, avisos } = build();
    const r = await service.pago(77, ' Era de otra factura ', 8, EMPRESA);
    expect(r).toEqual({ pagoId: 77, facturaId: 100, folio: 'F-1', importe: 5800, esCobro: true });
    expect(tx.invoice.update.mock.calls[0][0].data.status).toBe('SENT');
    expect(Number(tx.invoice.update.mock.calls[0][0].data.paidAmount)).toBe(0);
    expect(accounting.reverseJournalEntry).toHaveBeenCalledWith(55, 8, EMPRESA);
    expect(bitacora.log.mock.calls[0][0]).toMatchObject({ action: 'pago_deshecho', changes: { motivo: 'Era de otra factura' }, previousData: { amount: 5800, createdById: 4 } });
    expect(avisos.notifyPaymentUndone.mock.calls[0][1]).toMatchObject({ registradoPorId: 4, motivo: 'Era de otra factura' });
  });

  it('quita del banco el movimiento que él mismo creó y regresa el saldo de la cuenta', async () => {
    const mov = { id: 500, bankAccountId: 10, importedAt: new Date(creado.getTime() + 5), description: 'Pago factura F-1', isDebit: false, amount: 5800, reconciliation: null };
    const { service, tx } = build({ mov });
    await service.pago(77, null, 8, EMPRESA);
    expect(tx.bankTransaction.delete).toHaveBeenCalledWith({ where: { id: 500 } });
    expect(tx.bankAccount.update.mock.calls[0][0].data).toEqual({ currentBalance: { decrement: 5800 } });
  });

  it('el movimiento del estado de cuenta se queda y vuelve a estar sin cuadrar', async () => {
    const mov = { id: 500, bankAccountId: 10, importedAt: new Date(creado.getTime() - 86_400_000), description: 'SPEI ACME', isDebit: false, amount: 5800, reconciliation: { id: 9 } };
    const { service, tx } = build({ mov });
    await service.pago(77, null, 8, EMPRESA);
    expect(tx.bankTransaction.delete).not.toHaveBeenCalled();
    expect(tx.bankAccount.update).not.toHaveBeenCalled();
    expect(tx.bankReconciliation.delete).toHaveBeenCalledWith({ where: { id: 9 } });
  });

  it('con complemento timbrado no se toca y dice qué hacer', async () => {
    const { service, prisma } = build({ pago: { cfdiPaymentUuid: 'UUID' } });
    await expect(service.pago(77, null, 8, EMPRESA)).rejects.toThrow('Cancela primero el complemento');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('un mes cerrado no se mueve', async () => {
    const { service, prisma, accounting } = build();
    accounting.exigirPeriodoAbierto.mockRejectedValueOnce(new Error('Periodo fiscal cerrado'));
    await expect(service.pago(77, null, 8, EMPRESA)).rejects.toThrow('cerrado');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('el segundo toque no resta dos veces', async () => {
    const { service, tx, accounting } = build({ borrados: 0 });
    await expect(service.pago(77, null, 8, EMPRESA)).rejects.toThrow('ya se había deshecho');
    expect(tx.invoice.update).not.toHaveBeenCalled();
    expect(accounting.reverseJournalEntry).not.toHaveBeenCalled();
  });

  it('busca solo en la empresa de quien lo pide', async () => {
    const { service, prisma } = build({ pago: null });
    await expect(service.pago(77, null, 8, EMPRESA)).rejects.toThrow('ya no existe');
    expect(prisma.payment.findFirst.mock.calls[0][0].where).toMatchObject({ companyId: EMPRESA, invoice: { companyId: EMPRESA } });
  });
});

describe('Quitar el cuadre de un movimiento', () => {
  it('si al cuadrarlo se registró el cobro, también lo deshace', async () => {
    const mov = { id: 500, bankAccountId: 10, importedAt: new Date(creado.getTime() - 1000), description: 'SPEI', isDebit: false, amount: 5800, reconciliation: { id: 9 } };
    const { service, prisma, tx } = build({ mov, pago: { notes: NOTA_DE_CONCILIACION } });
    const r = await service.conciliacion(500, 8, EMPRESA);
    expect(prisma.payment.findFirst.mock.calls[0][0].where).toMatchObject({ notes: NOTA_DE_CONCILIACION, id: { in: [77] } });
    expect(r.pago).toMatchObject({ folio: 'F-1', importe: 5800 });
    expect(tx.bankReconciliation.delete).toHaveBeenCalled();
    expect(prisma.bankReconciliation.deleteMany).not.toHaveBeenCalled();
  });

  it('si solo se cuadró contra un pago que ya existía, el pago se queda', async () => {
    const { service, prisma, bitacora } = build();
    expect(await service.conciliacion(500, 8, EMPRESA)).toEqual({ movimientoId: 500, pago: null });
    expect(prisma.bankReconciliation.deleteMany).toHaveBeenCalledWith({ where: { id: 9, companyId: EMPRESA } });
    expect(bitacora.log.mock.calls[0][0].action).toBe('cuadre_deshecho');
  });

  it('uno sin cuadrar lo dice', async () => {
    const { service } = build({ conciliado: null });
    await expect(service.conciliacion(500, 8, EMPRESA)).rejects.toThrow('ya está sin cuadrar');
  });
});
