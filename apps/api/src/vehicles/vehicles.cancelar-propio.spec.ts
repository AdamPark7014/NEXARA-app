import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ROLES } from '../common/rbac/roles.v2';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

/**
 * Quien pidió un vehículo cancela su solicitud mientras siga pendiente, en el primer paso y sin una sola firma.
 * No se borra: queda con estado «Cancelado» y una marca `cancel` (quién, cuándo y por qué) en el rastro.
 */
const EMPRESA = 1;
const SOLICITANTE = 5;
const OTRA_PERSONA = 6;

function armar(inicial: Record<string, unknown> = {}) {
  const fila: Record<string, unknown> = {
    id: 9,
    companyId: EMPRESA,
    solicitanteId: SOLICITANTE,
    estatusAprobacion: 'Pendiente',
    approvalStep: 0,
    approvalTrail: [],
    nombreVehiculo: 'Nissan Frontier',
    ...inicial,
  };
  const vehicleControl = {
    findFirst: jest.fn(async ({ where }: { where?: { companyId?: number } } = {}) =>
      where?.companyId !== undefined && where.companyId !== fila['companyId'] ? null : { ...fila }),
    updateMany: jest.fn(async ({ where, data }: { where?: { estatusAprobacion?: string; approvalStep?: number }; data: Record<string, unknown> }) => {
      if (where?.estatusAprobacion !== undefined && where.estatusAprobacion !== fila['estatusAprobacion']) return { count: 0 };
      if (where?.approvalStep !== undefined && where.approvalStep !== fila['approvalStep']) return { count: 0 };
      Object.assign(fila, data);
      return { count: 1 };
    }),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const hierarchy = { notifyVehicleApproved: jest.fn(), notifyVehicleRejected: jest.fn(), notifyVehicleNextStep: jest.fn() };
  const svc = new VehiclesService({ vehicleControl } as any, hierarchy as any);
  return { svc, vehicleControl, hierarchy, fila };
}

const yo = { id: SOLICITANTE, nombre: 'Ana', roleKey: ROLES.ING_CAMPO };

describe('vehículos · cambiar la hora de la solicitud propia', () => {
  const en = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

  it('mueve salida y regreso, sin tocar el estado ni el rastro', async () => {
    const { svc, fila } = armar();
    await svc.cambiarHoraPropia(9, yo, EMPRESA, { desde: en(1), hasta: en(4) });
    expect((fila['fechaFinSolicitada'] as Date).getTime() - (fila['fechaInicioSolicitada'] as Date).getTime()).toBeGreaterThan(2.9 * 3_600_000);
    expect(fila).toMatchObject({ estatusAprobacion: 'Pendiente', approvalTrail: [] });
  });

  it('no la mueve otra persona, ni con una firma, ni a una hora que ya pasó o al revés', async () => {
    const { svc, vehicleControl } = armar();
    await expect(svc.cambiarHoraPropia(9, { id: OTRA_PERSONA }, EMPRESA, { desde: en(1), hasta: en(4) })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.cambiarHoraPropia(9, yo, EMPRESA, { desde: en(-1), hasta: en(4) })).rejects.toThrow('ya pasó');
    await expect(svc.cambiarHoraPropia(9, yo, EMPRESA, { desde: en(4), hasta: en(1) })).rejects.toThrow('después de la salida');
    await expect(svc.cambiarHoraPropia(9, yo, EMPRESA, {})).rejects.toThrow('Di cuándo sales');
    expect(vehicleControl.updateMany).not.toHaveBeenCalled();
    const firmada = armar({ approvalStep: 1, approvalTrail: [{ action: 'approve' }] });
    await expect(firmada.svc.cambiarHoraPropia(9, yo, EMPRESA, { desde: en(1), hasta: en(4) })).rejects.toThrow('ya avanzó');
  });
});

describe('vehículos · cancelar la solicitud propia', () => {
  it('quien la pidió la cancela: queda «Cancelado» con la marca `cancel` en el rastro, sin borrarla', async () => {
    const { svc, vehicleControl, fila } = armar();
    await svc.cancelarPropio(9, yo, EMPRESA, 'Cambió el plan');

    expect(fila['estatusAprobacion']).toBe('Cancelado');
    const rastro = fila['approvalTrail'] as Array<Record<string, unknown>>;
    expect(rastro).toHaveLength(1);
    expect(rastro[0]).toMatchObject({ userId: SOLICITANTE, userName: 'Ana', action: 'cancel', note: 'Cambió el plan' });
    expect(typeof rastro[0]!['at']).toBe('string');
    expect(vehicleControl.delete).not.toHaveBeenCalled();
  });

  it('el reclamo va condicionado a «Pendiente», paso 0 y la empresa: no pisa una autorización simultánea', async () => {
    const { svc, vehicleControl } = armar();
    await svc.cancelarPropio(9, yo, EMPRESA);
    expect(vehicleControl.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 9, estatusAprobacion: 'Pendiente', approvalStep: 0, companyId: EMPRESA }) }),
    );
  });

  it('no avisa de «rechazada»: cancelar no es un rechazo ni toca a quien aprueba', async () => {
    const { svc, hierarchy } = armar();
    await svc.cancelarPropio(9, yo, EMPRESA);
    expect(hierarchy.notifyVehicleRejected).not.toHaveBeenCalled();
    expect(hierarchy.notifyVehicleApproved).not.toHaveBeenCalled();
  });

  it('otra persona no la cancela (403), ni siquiera dirección: lo suyo es lo suyo', async () => {
    const { svc, vehicleControl } = armar();
    await expect(svc.cancelarPropio(9, { id: OTRA_PERSONA, roleKey: ROLES.CEO }, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(vehicleControl.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['aprobada', { estatusAprobacion: 'Aprobado', approvalStep: 2 }],
    ['rechazada', { estatusAprobacion: 'Rechazado' }],
    ['en el segundo paso', { approvalStep: 1 }],
    ['con una firma en el rastro', { approvalTrail: [{ role: 'coord_admin', userId: 3, action: 'approve', at: 'z' }] }],
    ['ya cancelada', { estatusAprobacion: 'Cancelado' }],
  ])('si ya está %s, ya no se cancela (400)', async (_nombre, cambio) => {
    const { svc, vehicleControl } = armar(cambio as Record<string, unknown>);
    await expect(svc.cancelarPropio(9, yo, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(vehicleControl.updateMany).not.toHaveBeenCalled();
  });

  it('si la autorizan justo entre leer y escribir, no se pisa (400)', async () => {
    const { svc, vehicleControl } = armar();
    vehicleControl.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(svc.cancelarPropio(9, yo, EMPRESA)).rejects.toThrow('ya avanzó');
  });

  it('una solicitud de otra empresa no existe (404)', async () => {
    const { svc, vehicleControl } = armar();
    await expect(svc.cancelarPropio(9, yo, 99)).rejects.toBeInstanceOf(NotFoundException);
    expect(vehicleControl.updateMany).not.toHaveBeenCalled();
  });

  it('una solicitud cancelada ya no se puede autorizar ni rechazar: «ya fue cerrada»', async () => {
    const { svc } = armar({ estatusAprobacion: 'Cancelado' });
    await expect(svc.approveOrReject(9, { id: 3, nombre: 'Liz', roleKey: ROLES.COORD_ADMIN }, 'approve', {}, EMPRESA)).rejects.toThrow('ya fue cerrada');
    await expect(svc.approveOrReject(9, { id: 3, nombre: 'Liz', roleKey: ROLES.COORD_ADMIN }, 'reject', {}, EMPRESA)).rejects.toThrow('ya fue cerrada');
  });
});

describe('vehículos · autorizar o rechazar no pisa una cancelación hecha entre leer y escribir', () => {
  const liz = { id: 3, nombre: 'Liz', roleKey: ROLES.COORD_ADMIN };
  const ceo = { id: 1, nombre: 'Director', roleKey: ROLES.CEO };

  it.each([
    ['autorizar', liz, 'approve'],
    ['rechazar', liz, 'reject'],
    ['la autorización final del CEO', ceo, 'approve'],
  ] as const)('%s: la escritura va condicionada a «Pendiente», al paso leído y a la empresa', async (_n, quien, accion) => {
    const { svc, vehicleControl } = armar(quien === ceo ? { approvalStep: 1 } : {});
    await svc.approveOrReject(9, quien, accion, {}, EMPRESA);
    expect(vehicleControl.update).not.toHaveBeenCalled();
    expect(vehicleControl.updateMany).toHaveBeenCalledTimes(1);
    expect(vehicleControl.updateMany.mock.calls[0]![0].where).toEqual({
      id: 9,
      estatusAprobacion: 'Pendiente',
      approvalStep: quien === ceo ? 1 : 0,
      companyId: EMPRESA,
    });
  });

  it.each([
    ['autorizar', 'approve'],
    ['rechazar', 'reject'],
  ] as const)('si la cancelan justo antes de %s, 409 y la cancelación se queda; nadie recibe aviso', async (_n, accion) => {
    const { svc, vehicleControl, hierarchy, fila } = armar();
    // El solicitante cancela entre la lectura de quien autoriza y su escritura.
    const leer = vehicleControl.findFirst.getMockImplementation()!;
    let primera = true;
    vehicleControl.findFirst.mockImplementation(async (args: never) => {
      const vista = await leer(args);
      if (primera) {
        primera = false;
        await svc.cancelarPropio(9, yo, EMPRESA, 'Ya no la necesito');
      }
      return vista;
    });
    await expect(svc.approveOrReject(9, liz, accion, {}, EMPRESA)).rejects.toBeInstanceOf(ConflictException);
    expect(fila['estatusAprobacion']).toBe('Cancelado');
    expect(fila['approvalStep']).toBe(0);
    expect(hierarchy.notifyVehicleApproved).not.toHaveBeenCalled();
    expect(hierarchy.notifyVehicleRejected).not.toHaveBeenCalled();
    expect(hierarchy.notifyVehicleNextStep).not.toHaveBeenCalled();
  });

  it('si dos personas autorizan el mismo paso a la vez, solo la primera avanza; la otra recibe 409', async () => {
    const { svc, fila, hierarchy } = armar();
    const leer = (svc as any).prisma.vehicleControl.findFirst.getMockImplementation()!;
    let primera = true;
    (svc as any).prisma.vehicleControl.findFirst.mockImplementation(async (args: never) => {
      const vista = await leer(args);
      if (primera) {
        primera = false;
        await svc.approveOrReject(9, liz, 'approve', {}, EMPRESA);
      }
      return vista;
    });
    await expect(svc.approveOrReject(9, liz, 'approve', {}, EMPRESA)).rejects.toBeInstanceOf(ConflictException);
    expect(fila['approvalStep']).toBe(1);
    expect(hierarchy.notifyVehicleNextStep).toHaveBeenCalledTimes(1);
  });

  it('de quien pidió el vehículo solo devuelve su nombre y foto, no su fila de usuario', async () => {
    const { svc, vehicleControl } = armar();
    await svc.approveOrReject(9, liz, 'approve', {}, EMPRESA);
    const ultima = vehicleControl.findFirst.mock.calls.at(-1)![0] as { include: unknown };
    expect(ultima.include).toEqual({ solicitante: { select: { id: true, nombre: true, avatarUrl: true } } });
  });
});

describe('vehículos · controlador', () => {
  it('POST :id/cancelar pasa la persona de la sesión, la empresa y el motivo', () => {
    const cancelarPropio = jest.fn().mockResolvedValue({ id: 9 });
    const controlador = new VehiclesController({ cancelarPropio } as never, {} as never, {} as never, {} as never, {} as never);
    controlador.cancelar('9', yo, { motivo: 'Cambió el plan' }, EMPRESA);
    expect(cancelarPropio).toHaveBeenCalledWith(9, yo, EMPRESA, 'Cambió el plan');
    controlador.cancelar('9', yo, undefined, EMPRESA);
    expect(cancelarPropio).toHaveBeenLastCalledWith(9, yo, EMPRESA, undefined);
  });
});
