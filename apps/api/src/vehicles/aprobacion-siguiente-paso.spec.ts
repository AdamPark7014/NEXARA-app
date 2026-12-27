import { VehiclesService } from './vehicles.service';
import { buildApprovalChain, stepRoleAt } from '../common/rbac/hierarchical-approval';
import { ROLES } from '../common/rbac/roles.v2';
import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service';

/**
 * Autos: Liz (coord_admin) aprueba y la solicitud pasa al CEO. Antes ese paso intermedio solo
 * cambiaba `approvalStep` y nadie se enteraba: la solicitud se quedaba esperando.
 */
describe('solicitud de vehículo · aviso al siguiente aprobador', () => {
  function build(record: Record<string, unknown>) {
    // La resolución se escribe condicionada al estado leído (`updateMany`) y se vuelve a leer: la fila de prueba la guarda.
    const fila: Record<string, unknown> = { id: 9, companyId: 1, solicitanteId: 5, estatusAprobacion: 'Pendiente', approvalStep: 0, approvalTrail: [], nombreVehiculo: 'Nissan Frontier', ...record };
    const prisma: any = {
      vehicleControl: {
        findFirst: jest.fn().mockImplementation(() => Promise.resolve({ ...fila })),
        updateMany: jest.fn().mockImplementation(({ where, data }: any) => {
          if (where.estatusAprobacion !== fila['estatusAprobacion'] || where.approvalStep !== fila['approvalStep']) return Promise.resolve({ count: 0 });
          Object.assign(fila, data);
          return Promise.resolve({ count: 1 });
        }),
      },
    };
    const hierarchy = {
      notifyVehicleNextStep: jest.fn().mockResolvedValue(undefined),
      notifyVehicleApproved: jest.fn().mockResolvedValue(undefined),
      notifyVehicleRejected: jest.fn().mockResolvedValue(undefined),
    };
    const service = new VehiclesService(prisma, hierarchy as any);
    return { service, prisma, hierarchy };
  }

  it('la cadena real de autos es Liz y luego CEO', () => {
    const chain = buildApprovalChain('vehicles', 0);
    expect(chain.map((s) => s.role)).toEqual([ROLES.COORD_ADMIN, ROLES.CEO]);
    expect(stepRoleAt(chain, 1)).toBe(ROLES.CEO);
  });

  it('cuando Liz aprueba, avisa al CEO con su nombre y su nota', async () => {
    const { service, hierarchy } = build({});
    const liz = { id: 3, nombre: 'Liz', roleKey: ROLES.COORD_ADMIN };
    const res: any = await service.approveOrReject(9, liz, 'approve', { note: 'va a Puebla centro' }, 1);

    expect(res.estatusAprobacion).toBe('Pendiente');
    expect(res.avisoDecision).toBe('Tu firma quedó registrada. Falta la de dirección.');
    expect(res.approvalStep).toBe(1);
    expect(hierarchy.notifyVehicleNextStep).toHaveBeenCalledWith(9, ROLES.CEO, 'Liz', 'Nissan Frontier', 'va a Puebla centro');
    expect(hierarchy.notifyVehicleApproved).not.toHaveBeenCalled();
  });

  it('cuando el CEO da la autorización final no hay paso siguiente: avisa al solicitante', async () => {
    const { service, hierarchy } = build({ approvalStep: 1 });
    const ceo = { id: 1, nombre: 'Director', roleKey: ROLES.CEO };
    await service.approveOrReject(9, ceo, 'approve', {}, 1);

    expect(hierarchy.notifyVehicleNextStep).not.toHaveBeenCalled();
    expect(hierarchy.notifyVehicleApproved).toHaveBeenCalledWith(5, 9, 'Nissan Frontier');
  });

  it('si dirección guardó otra cadena (tabla reglas_aprobacion), firma ese rol y no la gestora', async () => {
    const { prisma, hierarchy } = build({ fechaSolicitud: new Date('2026-12-07T10:00:00Z') });
    prisma.reglaAprobacion = {
      findMany: jest.fn().mockResolvedValue([
        { id: 1, companyId: 1, flujo: 'vehicles', paso: 1, etiqueta: 'Operaciones revisa', tipoAprobador: 'ROL', rolKey: ROLES.COORD_OPERACIONES, montoDesde: null, vigenteDesde: new Date('2026-12-06T00:00:00Z'), vigenteHasta: null },
      ]),
    };
    const service = new VehiclesService(prisma, hierarchy as any, undefined, undefined, undefined, new ReglasAprobacionService(prisma));
    const liz = { id: 3, nombre: 'Liz', roleKey: ROLES.COORD_ADMIN };
    await expect(service.approveOrReject(9, liz, 'approve', {}, 1)).rejects.toThrow('No tienes permisos');
    const ops = { id: 4, nombre: 'Luis', roleKey: ROLES.COORD_OPERACIONES };
    const res: any = await service.approveOrReject(9, ops, 'approve', {}, 1);
    expect(res.estatusAprobacion).toBe('Aprobado');
    expect(hierarchy.notifyVehicleApproved).toHaveBeenCalled();
  });

  it('una solicitud levantada antes de la regla sigue con la cadena de fábrica', async () => {
    const { prisma, hierarchy } = build({ fechaSolicitud: new Date('2026-12-05T10:00:00Z') });
    prisma.reglaAprobacion = {
      findMany: jest.fn().mockResolvedValue([
        { id: 1, companyId: 1, flujo: 'vehicles', paso: 1, etiqueta: 'Operaciones revisa', tipoAprobador: 'ROL', rolKey: ROLES.COORD_OPERACIONES, montoDesde: null, vigenteDesde: new Date('2026-12-06T00:00:00Z'), vigenteHasta: null },
      ]),
    };
    const service = new VehiclesService(prisma, hierarchy as any, undefined, undefined, undefined, new ReglasAprobacionService(prisma));
    const res: any = await service.approveOrReject(9, { id: 3, nombre: 'Liz', roleKey: ROLES.COORD_ADMIN }, 'approve', {}, 1);
    expect(res.approvalStep).toBe(1);
    expect(hierarchy.notifyVehicleNextStep).toHaveBeenCalledWith(9, ROLES.CEO, 'Liz', 'Nissan Frontier', undefined);
  });
});
