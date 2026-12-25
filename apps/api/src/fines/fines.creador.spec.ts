import { ForbiddenException } from '@nestjs/common';
import { FinesService } from './fines.service';
import { buildApprovalChain, stepRoleAt } from '../common/rbac/hierarchical-approval';

/** Quien puso la multa no la aprueba (auditoría 19-12-2026); sí puede retirarla rechazándola. */
describe('multas: quien la puso no la aprueba', () => {
  const EMPRESA = 7;
  const rolPaso0 = stepRoleAt(buildApprovalChain('multas', 500), 0);

  function crear(creadoPorId: number | null) {
    const fine = {
      id: 1, usuarioId: 20, monto: 500, companyId: EMPRESA, estatusAprobacion: 'Pendiente', approvalStep: 0,
      approvalTrail: [], razon: 'Retardo', tipo: 'asistencia', creadoPorId,
    };
    const prisma: any = {
      fine: {
        findFirst: jest.fn(async () => fine),
        updateMany: jest.fn(async ({ data }: any) => {
          Object.assign(fine, data);
          return { count: 1 };
        }),
        findUniqueOrThrow: jest.fn(async () => fine),
      },
    };
    const servicio = new FinesService(prisma, { notifyFineCreated: jest.fn() } as any);
    return { servicio, prisma };
  }
  const actor = { id: 5, nombre: 'Jefe', roleKey: rolPaso0 };

  it('quien la puso no la aprueba y no se guarda nada', async () => {
    const { servicio, prisma } = crear(5);
    await expect(servicio.approveOrReject(1, actor, 'approve', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.fine.updateMany).not.toHaveBeenCalled();
  });

  it('pero sí la puede retirar (rechazar)', async () => {
    const { servicio } = crear(5);
    await expect(servicio.approveOrReject(1, actor, 'reject', 'Me equivoqué', EMPRESA)).resolves.toMatchObject({ estatusAprobacion: 'Rechazado' });
  });

  it('una multa de antes (sin quién la puso) se decide como siempre', async () => {
    const { servicio } = crear(null);
    await expect(servicio.approveOrReject(1, actor, 'approve', undefined, EMPRESA)).resolves.toBeTruthy();
  });

  it('decidida dos veces: contesta que ya estaba; al revés, quién la decidió', async () => {
    const { servicio, prisma } = crear(null);
    await servicio.approveOrReject(1, actor, 'reject', 'No procede', EMPRESA);
    await expect(servicio.approveOrReject(1, actor, 'reject', 'No procede', EMPRESA)).resolves.toMatchObject({ avisoDecision: 'Ya estaba rechazada.' });
    await expect(servicio.approveOrReject(1, { ...actor, id: 6 }, 'approve', undefined, EMPRESA)).rejects.toThrow('Ya la había rechazado Jefe.');
    expect(prisma.fine.updateMany).toHaveBeenCalledTimes(1);
  });

  it('si otra persona la decide en el mismo instante, no se pisa su decisión', async () => {
    const { servicio, prisma } = crear(null);
    prisma.fine.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(servicio.approveOrReject(1, actor, 'reject', 'No procede', EMPRESA)).rejects.toThrow('Alguien más');
  });
});
