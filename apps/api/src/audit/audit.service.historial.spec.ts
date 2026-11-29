import { AuditService } from './audit.service';

/**
 * La bitácora general y el historial de un registro comparten tabla (`audit_logs`), pero no puerta: las filas `EXP`
 * llevan el antes y el después de viáticos, gastos y cotizaciones, y solo salen por `GET /api/expediente/:tipo/:id`,
 * que decide el permiso registro por registro. Quien tiene permiso de bitácora no debe poder leerlas por aquí.
 */
describe('la bitácora general no entrega el historial de los registros', () => {
  function armar() {
    const prisma = {
      auditLog: {
        findMany: jest.fn(async (_args: { where: Record<string, unknown> }) => []),
        count: jest.fn(async () => 0),
      },
    };
    return { service: new AuditService(prisma as never), prisma };
  }
  const whereDe = (prisma: ReturnType<typeof armar>['prisma']) => prisma.auditLog.findMany.mock.calls[0]![0].where;

  it('sin filtro de acción, las filas EXP quedan fuera', async () => {
    const { service, prisma } = armar();
    await service.query({});
    expect(whereDe(prisma).action).toEqual({ not: 'EXP' });
  });

  it('pedirlas por su acción tampoco las entrega', async () => {
    const { service, prisma } = armar();
    await service.query({ action: 'EXP' });
    expect(whereDe(prisma).action).toEqual({ not: 'EXP' });
  });

  it('cualquier otra acción se filtra como siempre', async () => {
    const { service, prisma } = armar();
    await service.query({ action: 'UPDATE' });
    expect(whereDe(prisma).action).toBe('UPDATE');
  });

  it('el CSV tampoco las entrega, ni pidiéndolas', async () => {
    const { service, prisma } = armar();
    await service.exportCsv({ action: 'EXP' });
    expect(whereDe(prisma).action).toEqual({ not: 'EXP' });
  });

  it('la historia de una entidad las deja fuera', async () => {
    const { service, prisma } = armar();
    await service.getEntityHistory('Viatico', 7);
    expect(whereDe(prisma)).toEqual({ entityType: 'Viatico', entityId: 7, action: { not: 'EXP' } });
  });
});
