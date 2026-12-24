import { OperativoService } from './operativo.service.js';

describe('OperativoService.resumen', () => {
  it('cuenta también los prospectos que siguen esperando', async () => {
    const prisma = {
      activity: { count: jest.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(2) },
      clienteFinal: { count: jest.fn().mockResolvedValue(9) },
      salesLead: { count: jest.fn().mockResolvedValue(4) },
    };
    const r = await new OperativoService(prisma as never).resumen(1);
    expect(r).toEqual({ comercialAbiertas: 3, tareasAbiertas: 2, clientesFinales: 9, clientesArchivados: 9, prospectos: 4 });
    expect(prisma.salesLead.count).toHaveBeenCalledWith({ where: { companyId: 1, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] } } });
  });
});
