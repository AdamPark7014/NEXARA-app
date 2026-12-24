import { AccountingService } from './accounting.service.js';

/** FIN-09: cancelar una factura timbrada revierte su póliza `INV-STAMP-<id>`. */
const EMPRESA = 7;

function build(poliza: { id: number } | null) {
  const prisma: any = {
    fiscalPeriod: { findFirst: jest.fn().mockResolvedValue(null) },
    invoice: {
      findFirst: jest.fn().mockResolvedValue({
        id: 10,
        issueDate: new Date('2026-12-02T12:00:00.000Z'),
        companyId: EMPRESA,
        isCancelled: false,
        cfdiUuid: '11111111-2222-3333-4444-555555555555',
        emisorRfc: 'AAA010101AAA',
      }),
      update: jest.fn(async ({ data }: any) => ({ id: 10, ...data })),
      findMany: jest.fn().mockResolvedValue([]),
    },
    payment: { count: jest.fn().mockResolvedValue(0) },
    journalEntry: { findFirst: jest.fn().mockResolvedValue(poliza) },
    companyProfile: { findFirst: jest.fn().mockResolvedValue({ id: EMPRESA }) },
  };
  const pac: any = { cancel: jest.fn().mockResolvedValue({ cancelledAt: new Date() }) };
  const service = new AccountingService(prisma, {} as any, pac, {} as any, { next: jest.fn() } as any, {} as any);
  const reverse = jest.spyOn(service, 'reverseJournalEntry').mockResolvedValue({ id: 99 } as any);
  return { service, prisma, reverse };
}

describe('cancelar factura (FIN-09)', () => {
  it('revierte la póliza de timbrado con quien canceló', async () => {
    const { service, prisma, reverse } = build({ id: 55 });
    await service.cancelInvoice(10, { cancelReason: '02' }, 4, EMPRESA);
    expect(prisma.journalEntry.findFirst.mock.calls[0][0].where).toMatchObject({ reference: 'INV-STAMP-10', status: 'POSTED' });
    expect(reverse).toHaveBeenCalledWith(55, 4, EMPRESA);
  });

  it('sin póliza cancela igual', async () => {
    const { service, reverse } = build(null);
    const r: any = await service.cancelInvoice(10, { cancelReason: '02' }, 4, EMPRESA);
    expect(r.status).toBe('CANCELLED');
    expect(reverse).not.toHaveBeenCalled();
  });

  it('si la reversa falla, la cancelación ante el SAT se queda', async () => {
    const { service, reverse } = build({ id: 55 });
    reverse.mockRejectedValueOnce(new Error('Periodo cerrado'));
    const r: any = await service.cancelInvoice(10, { cancelReason: '02' }, 4, EMPRESA);
    expect(r.isCancelled).toBe(true);
  });
});
