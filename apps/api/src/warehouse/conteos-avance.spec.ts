import { WarehouseService } from './warehouse.service.js';

describe('lista de conteos físicos', () => {
  it('cada conteo dice cuántos artículos van contados, sin mandar los renglones', async () => {
    const prisma = {
      cycleCount: {
        findMany: jest.fn(async () => [
          { id: 1, countNumber: 'CC-1', _count: { items: 3 } },
          { id: 2, countNumber: 'CC-2', _count: { items: 5 } },
        ]),
      },
      cycleCountItem: { groupBy: jest.fn(async () => [{ cycleCountId: 2, _count: { _all: 4 } }]) },
    };
    const service = Object.assign(Object.create(WarehouseService.prototype), { prisma }) as WarehouseService;
    const r = await service.listCycleCounts({ companyId: 2 });
    expect(r.map((c: any) => [c.countNumber, c.contados, c._count.items])).toEqual([
      ['CC-1', 0, 3],
      ['CC-2', 4, 5],
    ]);
  });
});
