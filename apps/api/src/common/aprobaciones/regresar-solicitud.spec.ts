import { ForbiddenException } from '@nestjs/common';
import { motivoParaNoRegresarRh, SolicitudAprobacionService } from './solicitud-aprobacion.service';

const ahora = new Date('2026-12-20T18:00:00Z');
const base = { estado: 'APROBADA', tipo: 'PERMISO', userId: 9, solicitadoPorId: 9, decididoPorId: 4, decididoAt: new Date('2026-12-20T10:00:00Z') };

describe('regresar un permiso ya decidido', () => {
  it('reglas', () => {
    expect(motivoParaNoRegresarRh(base, { id: 2, roleKey: 'rh' }, ahora)).toBeNull();
    expect(motivoParaNoRegresarRh(base, { id: 1, roleKey: 'ceo' }, ahora)).toBeNull();
    expect(motivoParaNoRegresarRh(base, { id: 4, roleKey: 'jefe' }, ahora)).toBeNull();
    expect(motivoParaNoRegresarRh(base, { id: 4, roleKey: 'jefe' }, new Date('2026-12-21T11:00:00Z'))).toMatch(/24 horas/);
    expect(motivoParaNoRegresarRh(base, { id: 5, roleKey: 'jefe' }, ahora)).toMatch(/24 horas/);
    expect(motivoParaNoRegresarRh({ ...base, userId: 2, solicitadoPorId: 2 }, { id: 2, roleKey: 'rh' }, ahora)).toMatch(/propia/);
    expect(motivoParaNoRegresarRh({ ...base, tipo: 'AJUSTE_SUELDO' }, { id: 1, roleKey: 'ceo' }, ahora)).toMatch(/solicitud nueva/);
    expect(motivoParaNoRegresarRh({ ...base, estado: 'PENDIENTE' }, { id: 1, roleKey: 'ceo' }, ahora)).toMatch(/ya aprobada/);
  });

  it('vuelve a pendiente la solicitud y su permiso, con bitácora y aviso', async () => {
    const tx: any = {
      solicitudAprobacionRh: { updateMany: jest.fn(async () => ({ count: 1 })) },
      leaveRequest: { updateMany: jest.fn(async () => ({ count: 1 })) },
      auditLog: { create: jest.fn(async () => ({})) },
    };
    const prisma: any = {
      user: { findFirst: jest.fn(async () => ({ id: 2, roleKey: 'rh' })) },
      solicitudAprobacionRh: { findFirst: jest.fn(async () => ({ ...base, id: 3, companyId: 7, leaveRequestId: 11, aprobadorActualId: 4 })) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const svc = new SolicitudAprobacionService(prisma, {} as any, {} as any);
    const avisar = jest.spyOn(svc, 'avisar').mockResolvedValue(undefined as any);
    await svc.regresar(3, 7, 2, 'Se aprobó el día equivocado');
    expect(tx.solicitudAprobacionRh.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: 3, companyId: 7, estado: 'APROBADA' }, data: { estado: 'PENDIENTE' } });
    expect(tx.leaveRequest.updateMany.mock.calls[0][0].data).toMatchObject({ status: 'PENDING', approvedById: null });
    expect(tx.auditLog.create.mock.calls[0][0].data).toMatchObject({ source: 'correccion', action: 'decision_revertida' });
    expect(avisar.mock.calls[0][0].sort()).toEqual([4, 9]);
    await expect(svc.regresar(3, 7, 2, 'corto')).rejects.toThrow(/motivo/);
  });

  it('a quien no le toca, 403', async () => {
    const prisma: any = {
      user: { findFirst: jest.fn(async () => ({ id: 5, roleKey: 'tecnico' })) },
      solicitudAprobacionRh: { findFirst: jest.fn(async () => ({ ...base, id: 3, companyId: 7 })) },
    };
    await expect(new SolicitudAprobacionService(prisma, {} as any, {} as any).regresar(3, 7, 5, 'Motivo suficiente')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
