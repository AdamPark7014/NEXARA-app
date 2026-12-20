import { EmployeePaymentsService } from './employee-payments.service';

/** FIN-09: anular o borrar un pago contabilizado revierte su póliza; uno sin póliza pasa igual. */
function armar(pago: Record<string, unknown>, polizaStatus: string | null = 'POSTED') {
  const base: any = { id: 9, userId: 5, companyId: 1, status: 'Pagado', amount: 2540, deletedAt: null, evidenceUrls: [], createdById: 3, ...pago };
  const prisma: any = {
    employeePayment: {
      findFirst: jest.fn(async () => ({ ...base })),
      update: jest.fn(async ({ data }: any) => ({ ...base, ...data })),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    journalEntry: { findFirst: jest.fn(async () => (polizaStatus ? { id: 77, status: polizaStatus } : null)) },
    nominaRecibo: { updateMany: jest.fn(async () => ({ count: 1 })) },
  };
  const accounting: any = { reverseJournalEntry: jest.fn(async () => ({ id: 78 })) };
  const audit: any = { log: jest.fn(async () => undefined) };
  return { service: new EmployeePaymentsService(prisma, accounting, audit, {} as any), prisma, accounting };
}

describe('anular un pago revierte su póliza (FIN-09)', () => {
  it('borrar un pago contabilizado revierte la póliza antes de anularlo', async () => {
    const { service, prisma, accounting } = armar({ journalEntryId: 77 });
    await service.remove(9, 4, 1);
    expect(accounting.reverseJournalEntry).toHaveBeenCalledWith(77, 4, 1);
    // Su recibo de nómina queda anulado con motivo (docs/RECIBOS-NOMINA.md).
    expect(prisma.nominaRecibo.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ companyId: 1, employeePaymentId: 9 }), data: expect.objectContaining({ estado: 'ANULADO' }) }),
    );
    expect(prisma.employeePayment.updateMany.mock.invocationCallOrder[0]).toBeLessThan(accounting.reverseJournalEntry.mock.invocationCallOrder[0]);
  });

  it('si la reversa falla, el pago regresa a como estaba', async () => {
    const { service, prisma, accounting } = armar({ journalEntryId: 77, paidAt: null });
    accounting.reverseJournalEntry.mockRejectedValueOnce(new Error('Periodo cerrado'));
    await expect(service.remove(9, 4, 1)).rejects.toThrow('Periodo cerrado');
    expect(prisma.employeePayment.update).not.toHaveBeenCalled();
    const ultima = prisma.employeePayment.updateMany.mock.calls.at(-1)[0];
    expect(ultima.data).toMatchObject({ status: 'Pagado' });
  });

  it('si el pago cambió mientras tanto (p. ej. lo estaban contabilizando), no se anula', async () => {
    const { service, prisma, accounting } = armar({ journalEntryId: null });
    prisma.employeePayment.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.remove(9, 4, 1)).rejects.toThrow('acaba de cambiar');
    expect(accounting.reverseJournalEntry).not.toHaveBeenCalled();
  });

  it('anular por la edición también revierte la póliza', async () => {
    const { service, accounting } = armar({ journalEntryId: 77, concepto: 'Semana 48', periodFrom: new Date(), periodTo: new Date() });
    await service.update(9, { status: 'Anulado' } as any, undefined, 4, 1);
    expect(accounting.reverseJournalEntry).toHaveBeenCalledWith(77, 4, 1);
  });

  it('un pago sin póliza se anula sin tocar contabilidad', async () => {
    const { service, accounting } = armar({ journalEntryId: null, status: 'Borrador' });
    await service.remove(9, 4, 1);
    expect(accounting.reverseJournalEntry).not.toHaveBeenCalled();
  });

  it('una póliza ya revertida no se revierte otra vez', async () => {
    const { service, accounting } = armar({ journalEntryId: 77 }, 'REVERSED');
    await service.remove(9, 4, 1);
    expect(accounting.reverseJournalEntry).not.toHaveBeenCalled();
  });
});
