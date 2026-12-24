import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { VehiculosEstatusService } from './vehiculos-estatus.service';

const ANA = { id: 5, nombre: 'Ana Ruiz', avatarUrl: null, perfil: { telefono: '222' } };
const LEO = { id: 6, nombre: 'Leo Paz', avatarUrl: null, perfil: null };
const en = (horas: number) => new Date(Date.now() + horas * 3_600_000);

const unidad = (o: Record<string, unknown> = {}) => ({
  id: 1, nombre: 'Camioneta 1', placas: 'TXB-07-15', activo: true, estatus: 'Disponible', assignedAt: null, assignedTo: null, ...o,
});
const control = (o: Record<string, unknown> = {}) => ({
  id: 10, vehicleId: 1, destino: 'OPERATIVO', proyectoId: null, estatusAprobacion: 'Aprobado', entregaEstatus: 'En uso',
  fechaInicio: en(-2), fechaInicioAprobada: en(-2), fechaFinAprobada: en(4), fechaFin: null, fechaSolicitud: en(-5),
  fechaInicioSolicitada: null, fechaFinSolicitada: null, renovacionEstatus: null, renovacionSolicitadaFin: null,
  approvalStep: 0, approvalTrail: [], solicitanteId: 5, encargadoId: null, odometroInicio: null, odometroFin: null, motivoUso: null,
  nombreVehiculo: 'Camioneta 1', solicitante: ANA, encargado: null, servicioCliente: null, actividad: null, vehiculo: { nombre: 'Camioneta 1' },
  ...o,
});

function armar(d: { vehiculos?: any[]; controles?: any[]; reparaciones?: any[]; papeles?: any[]; uno?: any } = {}) {
  const prisma: any = {
    vehicleAsset: {
      findMany: jest.fn().mockResolvedValue(d.vehiculos ?? [unidad()]),
      findFirst: jest.fn().mockResolvedValue((d.vehiculos ?? [unidad()])[0]),
    },
    vehicleControl: {
      findMany: jest.fn().mockResolvedValue(d.controles ?? []),
      findFirst: jest.fn().mockResolvedValue(d.uno ?? null),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    vehiculoCarga: { findMany: jest.fn().mockResolvedValue([]) },
    vehiculoEspecificacion: { findMany: jest.fn().mockResolvedValue([{ vehicleId: 1, odometroAlta: 100, createdAt: en(-900), marca: 'Toyota', modelo: 'Hilux', anio: 2022 }]) },
    vehicleIncident: { findMany: jest.fn().mockResolvedValue(d.reparaciones ?? []), count: jest.fn().mockResolvedValue(2) },
    vehicleDamageFinding: { count: jest.fn().mockResolvedValue(1) },
    vehiculoDocumento: { findMany: jest.fn().mockResolvedValue(d.papeles ?? []) },
    operationalProject: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const avisos = { createNotification: jest.fn().mockResolvedValue({}) };
  const danos = { gestoras: jest.fn().mockResolvedValue([{ id: 40 }]) };
  return { s: new VehiculosEstatusService(prisma, avisos as any, danos as any), prisma, avisos };
}
const GESTORA = { id: 40, roleKey: 'coord_admin', isSuperAdmin: false, gestiona: true };
const TECNICO = { id: 5, roleKey: 'ing_campo', isSuperAdmin: false, gestiona: false };

describe('estatus: dónde está cada vehículo', () => {
  it('una salida directa de inventario ya no sale «Disponible»', async () => {
    const { s } = armar({ vehiculos: [unidad({ estatus: 'Asignado', assignedTo: LEO, assignedAt: en(-1) })] });
    const { vehiculos } = await s.estatus(2, false, GESTORA);
    expect(vehiculos[0]).toMatchObject({ estado: 'PRESTADO', conQuien: { id: 6, nombre: 'Leo Paz' }, prestamoId: null, modelo: 'Toyota Hilux 2022' });
  });

  it('el teléfono de quien lo trae solo le llega a quien gestiona', async () => {
    const { s } = armar({ controles: [control()] });
    expect((await s.estatus(2, false, GESTORA)).vehiculos[0].conQuien?.telefono).toBe('222');
    const ajeno = await s.estatus(2, false, TECNICO);
    expect(ajeno.vehiculos[0].conQuien?.telefono).toBeNull();
    expect(ajeno.porRevisar).toBeNull();
  });

  it('el préstamo en uso manda sobre uno aprobado para después', async () => {
    const { s } = armar({ controles: [control({ id: 30, entregaEstatus: 'Pendiente', fechaInicio: null, fechaInicioAprobada: en(48), solicitante: LEO }), control()] });
    expect((await s.estatus(2, false, GESTORA)).vehiculos[0]).toMatchObject({ estado: 'PRESTADO', prestamoId: 10, conQuien: { nombre: 'Ana Ruiz' } });
  });

  it('marca «en revisión» con la reparación abierta y dice si pidieron más tiempo', async () => {
    const { s } = armar({
      controles: [control({ renovacionEstatus: 'Pendiente', renovacionSolicitadaFin: en(9), approvalTrail: [{ action: 'PIDE_EXTENSION', note: 'Falta cablear' }] })],
      reparaciones: [{ id: 77, vehicleAssetId: 1, descripcion: 'Frenos' }],
    });
    const { vehiculos, porRevisar } = await s.estatus(2, false, GESTORA);
    expect(vehiculos[0].revision).toEqual({ motivo: 'Frenos', incidenciaId: 77 });
    expect(vehiculos[0].extension?.motivo).toBe('Falta cablear');
    expect(porRevisar).toEqual({ danos: 1, incidencias: 2, cobros: 2 });
  });
});

describe('estatus: lo que piden', () => {
  const pide = (o: Record<string, unknown> = {}) =>
    control({ id: 20, estatusAprobacion: 'Pendiente', entregaEstatus: 'Pendiente', fechaInicio: null, fechaInicioAprobada: null, fechaFinAprobada: null, fechaInicioSolicitada: en(1), fechaFinSolicitada: en(3), solicitante: LEO, solicitanteId: 6, ...o });

  it('trae las fechas pedidas, no las aprobadas, y avisa si ya lo tiene otra persona', async () => {
    const { s } = armar({ controles: [pide(), control()] });
    const [x] = (await s.estatus(2, false, GESTORA)).solicitudes;
    expect(x.desde).not.toBeNull();
    expect(x.hasta).not.toBeNull();
    expect(x.puedeDecidir).toBe(true);
    expect(x.despues).toBe('dirección');
    expect(x.lectura).toMatchObject({ tono: 'aviso' });
    expect(x.lectura.texto).toContain('Ana Ruiz');
  });

  it('ya firmada por la gestora, ella la ve sin botones', async () => {
    const { s } = armar({ controles: [pide({ approvalStep: 1 })] });
    const [x] = (await s.estatus(2, false, GESTORA)).solicitudes;
    expect(x).toMatchObject({ puedeDecidir: false, faltaDe: 'dirección' });
  });

  it('un seguro que vence antes del regreso se dice; el renovado manda sobre el viejo', async () => {
    const viejo = { vehicleId: 1, tipo: 'POLIZA', venceEl: en(-24 * 30) };
    const uno = armar({ controles: [pide()], papeles: [viejo] });
    expect((await uno.s.estatus(2, false, GESTORA)).solicitudes[0].lectura.texto).toContain('el seguro vence');
    const dos = armar({ controles: [pide()], papeles: [{ ...viejo, venceEl: en(24 * 200) }, viejo] });
    expect((await dos.s.estatus(2, false, GESTORA)).solicitudes[0].lectura.tono).toBe('ok');
  });
});

describe('más tiempo con el vehículo', () => {
  it('quien lo trae lo pide y le llega a quien gestiona', async () => {
    const { s, prisma, avisos } = armar({ uno: control() });
    await s.pedirExtension(2, 10, { id: 5, nombre: 'Ana Ruiz' }, { hasta: en(8).toISOString(), motivo: 'Falta cablear' });
    expect(prisma.vehicleControl.update.mock.calls[0][0].data).toMatchObject({ renovacionEstatus: 'Pendiente' });
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({ userId: 40, type: 'VEHICLE_RENEWAL_REQUESTED' });
  });

  it('otra persona no lo pide por ella', async () => {
    const { s } = armar({ uno: control() });
    await expect(s.pedirExtension(2, 10, { id: 99, nombre: null }, { hasta: en(8).toISOString() })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('quien gestiona extiende: mueve el regreso, reinicia los avisos de retraso y avisa', async () => {
    const { s, prisma, avisos } = armar({ uno: control() });
    const hasta = en(9);
    await s.resolverExtension(2, 10, { id: 40, nombre: 'Gestora' }, { hasta: hasta.toISOString() });
    expect(prisma.vehicleControl.update.mock.calls[0][0].data).toMatchObject({ fechaFinAprobada: hasta, fechaFin: hasta, avisosRetraso: 0 });
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({ userId: 5, type: 'VEHICLE_RENEWAL_APPROVED' });
  });

  it('si otra persona ya lo apartó contesta con quién, y solo pasa a propósito', async () => {
    const otro = { fechaInicio: null, fechaInicioAprobada: en(6), fechaFinAprobada: en(12), solicitante: LEO, encargado: null };
    const { s, prisma } = armar({ uno: control(), controles: [otro] });
    const pedido = { hasta: en(9).toISOString() };
    await expect(s.resolverExtension(2, 10, { id: 40, nombre: null }, pedido)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.vehicleControl.update).not.toHaveBeenCalled();
    await s.resolverExtension(2, 10, { id: 40, nombre: null }, { ...pedido, aunqueChoque: true });
    expect(prisma.vehicleControl.update).toHaveBeenCalledTimes(1);
  });

  it('decir que no guarda el motivo y se lo cuenta; sin solicitud no hay nada que negar', async () => {
    const { s, avisos } = armar({ uno: control({ renovacionEstatus: 'Pendiente', renovacionSolicitadaFin: en(9) }) });
    await s.resolverExtension(2, 10, { id: 40, nombre: null }, { accion: 'rechazar', nota: 'Lo ocupa otra obra' });
    expect(avisos.createNotification.mock.calls[0][0].message).toContain('Lo ocupa otra obra');
    const sin = armar({ uno: control() });
    await expect(sin.s.resolverExtension(2, 10, { id: 40, nombre: null }, { accion: 'rechazar' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('un préstamo ya devuelto no se extiende', async () => {
    const { s } = armar({ uno: control({ entregaEstatus: 'Devuelto' }) });
    await expect(s.resolverExtension(2, 10, { id: 40, nombre: null }, { hasta: en(9).toISOString() })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('prestar y soltar', () => {
  it('no se presta lo que alguien trae, ni con préstamo ni sacado directo del inventario', async () => {
    await expect(armar({ controles: [control()] }).s.exigirLibre(2, 1, en(3))).rejects.toThrow('Ana Ruiz trae Camioneta 1');
    await expect(armar({ vehiculos: [unidad({ estatus: 'Asignado', assignedTo: LEO })] }).s.exigirLibre(2, 1, en(3))).rejects.toThrow('Leo Paz trae');
  });

  it('apartado para después: se presta si regresa antes, y si no dice quién lo apartó', async () => {
    const despues = control({ entregaEstatus: 'Pendiente', fechaInicio: null, fechaInicioAprobada: en(24), fechaFinAprobada: en(30) });
    await expect(armar({ controles: [despues] }).s.exigirLibre(2, 1, en(3))).resolves.toMatchObject({ nombre: 'Camioneta 1' });
    await expect(armar({ controles: [despues] }).s.exigirLibre(2, 1, en(26))).rejects.toThrow('Ana Ruiz ya lo tiene apartado');
  });

  it('un préstamo que nadie recogió se suelta y se le avisa a quien lo pidió', async () => {
    const { s, prisma, avisos } = armar({ uno: control({ entregaEstatus: 'Pendiente' }) });
    await s.liberar(2, 10, { id: 40, nombre: 'Gestora', gestiona: true }, { nota: 'No pasó por él' });
    expect(prisma.vehicleControl.updateMany.mock.calls[0][0].data.estatusAprobacion).toBe('Cancelado');
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({ userId: 5 });
    expect(avisos.createNotification.mock.calls[0][0].message).toContain('No pasó por él');
  });

  it('si ya salió no se cancela, y lo ajeno tampoco', async () => {
    await expect(armar({ uno: control() }).s.liberar(2, 10, { id: 40, nombre: null, gestiona: true }, {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(armar({ uno: control({ entregaEstatus: 'Pendiente' }) }).s.liberar(2, 10, { id: 99, nombre: null, gestiona: false }, {})).rejects.toBeInstanceOf(ForbiddenException);
  });
});
