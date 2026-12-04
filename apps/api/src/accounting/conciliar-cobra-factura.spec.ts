import { ReconciliationMatchService } from './reconciliation-match.service';

/** FIN-05: conciliar contra una factura la cobra con el movimiento real del estado de cuenta. */
const EMPRESA = 7;

function build(factura: Record<string, unknown> | null, movimiento: Record<string, unknown> = {}) {
  const prisma: any = {
    bankTransaction: {
      findFirst: jest.fn().mockResolvedValue({
        id: 500,
        amount: 5800,
        companyId: EMPRESA,
        description: 'SPEI ACME',
        transactionDate: new Date('2026-12-02T12:00:00Z'),
        bankAccountId: 10,
        externalRef: 'R1',
        speiTrackingKey: null,
        reconciliation: null,
        ...movimiento,
      }),
    },
    invoice: { findFirst: jest.fn().mockResolvedValue(factura) },
    bankAccount: { findFirst: jest.fn().mockResolvedValue({ currency: 'MXN' }) },
    movimientoVinculo: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const accounting: any = {
    registerPayment: jest.fn().mockResolvedValue({ id: 77 }),
    reconcileTransaction: jest.fn().mockResolvedValue({ id: 999 }),
  };
  return { service: new ReconciliationMatchService(prisma, accounting), accounting, prisma };
}

describe('conciliar contra factura (FIN-05)', () => {
  it('registra el cobro ligado al movimiento real y luego concilia', async () => {
    const { service, accounting } = build({ id: 100, companyId: EMPRESA, invoiceNumber: 'F-1', totalAmount: 5800, paidAmount: 0, isCancelled: false });
    const r: any = await service.applyMatch({ transactionId: 500, candidateKind: 'INVOICE', candidateId: 100 }, 42, EMPRESA);
    expect(accounting.registerPayment).toHaveBeenCalledWith(
      expect.objectContaining({ invoiceId: 100, amount: 5800, paymentDate: '2026-12-02', bankAccountId: 10, movimientoExistenteId: 500 }),
      42,
      EMPRESA,
    );
    expect(accounting.reconcileTransaction).toHaveBeenCalled();
    expect(r.pagoId).toBe(77);
  });

  it('solo cobra lo que falta de la factura', async () => {
    const { service, accounting } = build({ id: 100, companyId: EMPRESA, invoiceNumber: 'F-1', totalAmount: 5800, paidAmount: 5000, isCancelled: false });
    await service.applyMatch({ transactionId: 500, candidateKind: 'INVOICE', candidateId: 100 }, 42, EMPRESA);
    expect(accounting.registerPayment.mock.calls[0][0].amount).toBe(800);
  });

  it('una factura ya pagada solo se concilia', async () => {
    const { service, accounting } = build({ id: 100, companyId: EMPRESA, invoiceNumber: 'F-1', totalAmount: 5800, paidAmount: 5800, isCancelled: false });
    await service.applyMatch({ transactionId: 500, candidateKind: 'INVOICE', candidateId: 100 }, 42, EMPRESA);
    expect(accounting.registerPayment).not.toHaveBeenCalled();
    expect(accounting.reconcileTransaction).toHaveBeenCalled();
  });

  it('un movimiento que ya respalda un pago no se cobra otra vez (reintento)', async () => {
    const { service, accounting, prisma } = build({ id: 100, companyId: EMPRESA, invoiceNumber: 'F-1', totalAmount: 5800, paidAmount: 0, isCancelled: false });
    prisma.movimientoVinculo.findFirst.mockResolvedValue({ id: 3 });
    await service.applyMatch({ transactionId: 500, candidateKind: 'INVOICE', candidateId: 100 }, 42, EMPRESA);
    expect(accounting.registerPayment).not.toHaveBeenCalled();
    expect(accounting.reconcileTransaction).toHaveBeenCalled();
  });

  it('factura en otra moneda pide registrarlo a mano', async () => {
    const { service, accounting } = build({ id: 100, companyId: EMPRESA, invoiceNumber: 'F-1', totalAmount: 1000, paidAmount: 0, isCancelled: false, currency: 'USD' });
    await expect(service.applyMatch({ transactionId: 500, candidateKind: 'INVOICE', candidateId: 100 }, 42, EMPRESA)).rejects.toThrow(/tipo de cambio/);
    expect(accounting.registerPayment).not.toHaveBeenCalled();
  });

  it('factura cancelada solo se concilia', async () => {
    const { service, accounting } = build({ id: 100, companyId: EMPRESA, invoiceNumber: 'F-1', totalAmount: 5800, paidAmount: 0, isCancelled: true });
    await service.applyMatch({ transactionId: 500, candidateKind: 'INVOICE', candidateId: 100 }, 42, EMPRESA);
    expect(accounting.registerPayment).not.toHaveBeenCalled();
  });
});
