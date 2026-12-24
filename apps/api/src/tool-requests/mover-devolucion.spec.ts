import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ToolRequestsService } from './tool-requests.service.js';

/** 16 de diciembre, 9:00 de la mañana en México. */
const AHORA = new Date('2026-12-16T15:00:00.000Z');
const ENCARGADO = { id: 2, email: 'administracion.ventas@nexara.com.mx' };

function build(prestamo: Record<string, unknown> | null, opciones: { prorrogaPendiente?: boolean; avisadoHaceRato?: boolean } = {}) {
  const tx = {
    toolRequest: { update: jest.fn().mockResolvedValue({}) },
    toolRenewal: {
      updateMany: jest.fn().mockResolvedValue({ count: opciones.prorrogaPendiente ? 1 : 0 }),
      create: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    toolRequest: { findFirst: jest.fn().mockResolvedValue(prestamo) },
    toolRenewal: { findFirst: jest.fn().mockResolvedValue(opciones.prorrogaPendiente ? { id: 9 } : null), create: jest.fn() },
    toolRequestNotification: {
      create: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn().mockResolvedValue(opciones.avisadoHaceRato ? { id: 1 } : null),
    },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  const avisos = {
    notifyToolHolder: jest.fn().mockResolvedValue(undefined),
    notifyToolRenewalRequested: jest.fn().mockResolvedValue(undefined),
  };
  return { service: new ToolRequestsService(prisma as any, avisos as any), prisma, tx, avisos };
}

const prestamo = (over: Record<string, unknown> = {}) => ({
  id: 5,
  usuarioId: 16,
  toolName: 'Escalera de 6 m',
  status: 'IN_USE',
  startDate: new Date('2026-12-10T18:00:00.000Z'),
  expectedReturnDate: new Date('2026-12-15T18:00:00.000Z'),
  usuario: { nombre: 'Israel' },
  ...over,
});

describe('mover la devolución de una herramienta', () => {
  it('ya afuera: cuenta como renovación, queda en el historial y avisa el día nuevo', async () => {
    const { service, tx, avisos } = build(prestamo());
    await expect(service.moverDevolucion(5, '2026-12-18', ENCARGADO, 7, AHORA)).resolves.toEqual({ id: 5, vuelve: '2026-12-18' });
    expect(tx.toolRequest.update.mock.calls[0][0].data).toMatchObject({ renewalCount: { increment: 1 }, notificationSent: false });
    expect(tx.toolRenewal.create.mock.calls[0][0].data).toMatchObject({ status: 'APPROVED', approvedBy: 2, companyId: 7 });
    expect(avisos.notifyToolHolder).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 16, message: 'La herramienta «Escalera de 6 m» ahora se devuelve el 18 dic.' }),
    );
  });

  it('si la persona ya había pedido más tiempo, se contesta esa y no se duplica', async () => {
    const { service, tx } = build(prestamo(), { prorrogaPendiente: true });
    await service.moverDevolucion(5, '2026-12-18', ENCARGADO, 7, AHORA);
    expect(tx.toolRenewal.updateMany).toHaveBeenCalled();
    expect(tx.toolRenewal.create).not.toHaveBeenCalled();
  });

  it('por aprobar: solo cambia el plazo, no cuenta como renovación', async () => {
    const { service, tx } = build(prestamo({ status: 'PENDING', startDate: new Date('2026-12-17T18:00:00.000Z') }));
    await service.moverDevolucion(5, '2026-12-17', ENCARGADO, 7, AHORA);
    expect(tx.toolRequest.update.mock.calls[0][0].data.renewalCount).toBeUndefined();
    expect(tx.toolRenewal.create).not.toHaveBeenCalled();
  });

  it('no acepta un día que ya pasó, uno antes de empezar ni un préstamo cerrado', async () => {
    await expect(build(prestamo()).service.moverDevolucion(5, '2026-12-15', ENCARGADO, 7, AHORA)).rejects.toThrow(/que venga/);
    const futuro = prestamo({ status: 'PENDING', startDate: new Date('2026-12-20T18:00:00.000Z') });
    await expect(build(futuro).service.moverDevolucion(5, '2026-12-18', ENCARGADO, 7, AHORA)).rejects.toThrow(/antes del día/);
    await expect(build(prestamo({ status: 'RETURNED' })).service.moverDevolucion(5, '2026-12-18', ENCARGADO, 7, AHORA)).rejects.toThrow(BadRequestException);
    await expect(build(null).service.moverDevolucion(5, '2026-12-18', ENCARGADO, 7, AHORA)).rejects.toThrow(NotFoundException);
  });

  it('nadie se da más días a sí mismo, y quien no administra no mueve nada', async () => {
    await expect(build(prestamo({ usuarioId: 2 })).service.moverDevolucion(5, '2026-12-18', ENCARGADO, 7, AHORA)).rejects.toThrow(ForbiddenException);
    await expect(
      build(prestamo()).service.moverDevolucion(5, '2026-12-18', { id: 8, email: 'operaciones@nexara.com.mx' }, 7, AHORA),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe('recordar una devolución', () => {
  it('avisa a quien la trae y dice a quién se avisó', async () => {
    const { service, avisos } = build(prestamo());
    await expect(service.recordarDevolucion(5, ENCARGADO, 7, AHORA)).resolves.toEqual({ ok: true, avisado: 'Israel' });
    expect(avisos.notifyToolHolder.mock.calls[0][0].message).toMatch(/debía regresar el 15 dic/);
  });

  it('no repite en la misma hora ni si ya no está prestada', async () => {
    await expect(build(prestamo(), { avisadoHaceRato: true }).service.recordarDevolucion(5, ENCARGADO, 7, AHORA)).rejects.toThrow(/menos de una hora/);
    await expect(build(null).service.recordarDevolucion(5, ENCARGADO, 7, AHORA)).rejects.toThrow(NotFoundException);
  });
});

describe('pedir más tiempo', () => {
  it('no deja una segunda petición mientras la primera espera respuesta', async () => {
    const { service, prisma } = build(prestamo(), { prorrogaPendiente: true });
    (service as any).findById = jest.fn().mockResolvedValue(prestamo());
    await expect(service.requestRenewal({ toolRequestId: 5, newReturnDate: '2026-12-20' as any }, 16, 7)).rejects.toThrow(/Ya pediste/);
    expect(prisma.toolRenewal.create).not.toHaveBeenCalled();
  });
});

describe('kits: quien administra herramientas', () => {
  it('ve el kit de todo el personal aunque su puesto sea de campo', async () => {
    const { service, prisma } = build(null);
    (prisma as any).user.findUnique = jest.fn().mockResolvedValue({ roleKey: 'ing_campo', email: ENCARGADO.email });
    (prisma as any).toolKitAssignment = { findMany: jest.fn().mockResolvedValue([]) };
    await service.getUsersKit({ id: 2, email: ENCARGADO.email, permissions: ['tools.manage'] }, undefined, 7);
    const donde = (prisma as any).toolKitAssignment.findMany.mock.calls[0][0].where;
    expect(donde.user.managerId).toBeUndefined();
    expect(donde.user.roleKey).toBeUndefined();
  });

  it('elige entre el personal de campo de la empresa, no entre quienes dependen de él', async () => {
    const { service, prisma } = build(null);
    await service.personasParaKit(7);
    expect(prisma.user.findMany.mock.calls[0][0].where).toMatchObject({
      isActive: true,
      roleKey: { in: ['ing_campo', 'ing_soporte'] },
      companyMemberships: { some: { companyId: 7 } },
    });
  });
});
