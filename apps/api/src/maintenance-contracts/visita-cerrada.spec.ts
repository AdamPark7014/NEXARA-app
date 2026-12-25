import { MaintenanceContractsService } from './maintenance-contracts.service';

describe('cerrar una visita de mantenimiento', () => {
  it('ya cerrada, no programa otra visita ni mueve su fecha', async () => {
    const visita = { id: 4, companyId: 2, status: 'COMPLETED', activityId: 8, contract: { id: 1, companyId: 2 } };
    const prisma = { maintenanceContractVisit: { findFirst: jest.fn(async () => visita), update: jest.fn(), upsert: jest.fn() } };
    const s = Object.create(MaintenanceContractsService.prototype) as MaintenanceContractsService;
    Object.assign(s, { prisma });
    await expect(s.markVisitCompleted(4, 2)).resolves.toBe(visita);
    expect(prisma.maintenanceContractVisit.update).not.toHaveBeenCalled();
    expect(prisma.maintenanceContractVisit.upsert).not.toHaveBeenCalled();
  });
});
