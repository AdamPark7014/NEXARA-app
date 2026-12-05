import { EmployeePaymentsService } from './employee-payments.service';

/** FIN-06: la prenómina no genera otro pago para una semana que ya tiene uno. */
describe('prenómina sin periodos encimados (FIN-06)', () => {
  function armar(existentes: Array<{ userId: number; periodFrom: Date; periodTo: Date }>) {
    const prisma: any = {
      employeePayment: { findMany: jest.fn().mockResolvedValue(existentes) },
    };
    const service = new EmployeePaymentsService(prisma, {} as any, { log: jest.fn() } as any, {} as any) as any;
    service.previewPeriod = jest.fn().mockResolvedValue({
      from: '2026-11-30',
      to: '2026-12-06',
      rows: [
        { userId: 5, suggestedAmount: 2500, totalMinutes: 2400, approvedOvertimeMinutes: 0 },
        { userId: 6, suggestedAmount: 2600, totalMinutes: 2400, approvedOvertimeMinutes: 0 },
      ],
    });
    service.create = jest.fn().mockImplementation(async (_u: unknown, dto: any) => ({ id: dto.userId * 10 }));
    return service;
  }

  it('salta a quien ya tiene un pago que se encima y crea los demás', async () => {
    const service = armar([{ userId: 5, periodFrom: new Date('2026-12-01T00:00:00Z'), periodTo: new Date('2026-12-07T00:00:00Z') }]);
    const r = await service.createBorradorBatch({ id: 1 }, '2026-11-30', '2026-12-06', 1);
    expect(r.created).toBe(1);
    expect(r.skipped[0]).toMatchObject({ userId: 5 });
    expect(r.skipped[0].reason).toMatch(/ya tiene un pago/);
    expect(service.create).toHaveBeenCalledTimes(1);
  });

  it('sin pagos previos crea todos', async () => {
    const service = armar([]);
    const r = await service.createBorradorBatch({ id: 1 }, '2026-11-30', '2026-12-06', 1);
    expect(r.created).toBe(2);
  });
});
