import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { VehiclesService } from './vehicles.service.js';

// Deshacer una salida o un regreso mal capturados (Adam, 20-12-2026).
const LIZ = { id: 7, puedeRevisar: true };
const TECNICO = { id: 30 };
const MOTIVO = 'Capturó el kilometraje de otra unidad';

function armar(control: Record<string, any>, asset: Record<string, any> | null = { estatus: 'Disponible', assignedToId: null }, enOtroUso = 0) {
  const base = { id: 5, companyId: 1, vehicleId: 3, solicitanteId: 30, encargadoId: null, fechaInicio: new Date('2026-12-19T15:00:00Z'), lecturasKm: { salida: { km: 10 }, devolucion: { km: 80 } }, ...control };
  const tx: any = {
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    vehicleControl: { update: jest.fn(({ data }: any) => Promise.resolve({ ...base, ...data })) },
    vehicleAsset: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma: any = {
    vehicleControl: { findFirst: jest.fn().mockResolvedValue(base), count: jest.fn().mockResolvedValue(enOtroUso) },
    vehicleAsset: { findFirst: jest.fn().mockResolvedValue(asset) },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  const service = new VehiclesService(prisma, {} as any, {} as any);
  return { service, tx };
}

describe('deshacer el regreso', () => {
  it('Liz lo deshace: vuelve a «En uso», se guarda la copia y la unidad vuelve a quien la pidió', async () => {
    const { service, tx } = armar({ entregaEstatus: 'Devuelto', fotosSalida: {}, fotosDevolucion: {} });
    const r = await service.deshacerCaptura(5, LIZ, { momento: 'devolucion', motivo: MOTIVO }, 1);
    expect(r.message).toContain('Regreso deshecho');
    expect(tx.auditLog.create.mock.calls[0][0].data).toMatchObject({ action: 'regreso_deshecho', source: 'correccion', userId: 7, changes: { motivo: MOTIVO } });
    const data = tx.vehicleControl.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ entregaEstatus: 'En uso', odometroFin: null, kmRecorridos: null, costoUso: null, lecturasKm: { salida: { km: 10 } } });
    expect(tx.vehicleAsset.updateMany.mock.calls[0][0].data).toMatchObject({ estatus: 'Asignado', assignedToId: 30 });
  });

  it('si la unidad ya salió con otra persona, no', async () => {
    const { service, tx } = armar({ entregaEstatus: 'Devuelto', fotosSalida: {}, fotosDevolucion: {} }, { estatus: 'Asignado', assignedToId: 99 });
    await expect(service.deshacerCaptura(5, LIZ, { momento: 'devolucion', motivo: MOTIVO }, 1)).rejects.toThrow('otra persona');
    expect(tx.vehicleControl.update).not.toHaveBeenCalled();
  });

  it('sin regreso registrado, no', async () => {
    const { service } = armar({ entregaEstatus: 'En uso', fotosSalida: {}, fotosDevolucion: null });
    await expect(service.deshacerCaptura(5, LIZ, { momento: 'devolucion', motivo: MOTIVO }, 1)).rejects.toThrow(BadRequestException);
  });
});

describe('deshacer la salida', () => {
  it('sin regreso, vuelve a «Pendiente» de entrega', async () => {
    const { service, tx } = armar({ entregaEstatus: 'En uso', fotosSalida: {}, fotosDevolucion: null, lecturasKm: { salida: { km: 10 } } });
    await service.deshacerCaptura(5, LIZ, { momento: 'salida', motivo: MOTIVO }, 1);
    expect(tx.vehicleControl.update.mock.calls[0][0].data).toMatchObject({ entregaEstatus: 'Pendiente', odometroInicio: null });
    expect(tx.vehicleAsset.updateMany).not.toHaveBeenCalled();
  });

  it('con regreso, primero el regreso', async () => {
    const { service } = armar({ entregaEstatus: 'Devuelto', fotosSalida: {}, fotosDevolucion: {} });
    await expect(service.deshacerCaptura(5, LIZ, { momento: 'salida', motivo: MOTIVO }, 1)).rejects.toThrow('Primero deshaz el regreso');
  });
});

describe('quién', () => {
  it('quien no revisa vehículos no; sin motivo tampoco', async () => {
    const { service } = armar({ entregaEstatus: 'Devuelto', fotosSalida: {}, fotosDevolucion: {} });
    await expect(service.deshacerCaptura(5, TECNICO, { momento: 'devolucion', motivo: MOTIVO }, 1)).rejects.toThrow(ForbiddenException);
    await expect(service.deshacerCaptura(5, LIZ, { momento: 'devolucion', motivo: 'corto' }, 1)).rejects.toThrow('motivo');
  });
});
