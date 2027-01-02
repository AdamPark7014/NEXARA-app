import { VehiclesService } from './vehicles.service';

/** «Mis vehículos»: la asignación viva dice a qué trabajo se carga el viaje. */
function build(controles: any[], assets: any[] = [], taller: any[] = []) {
  const prisma: any = {
    vehicleControl: { findMany: jest.fn().mockResolvedValue(controles) },
    vehicleAsset: { findMany: jest.fn().mockResolvedValue(assets) },
    vehicleIncident: { findMany: jest.fn().mockResolvedValue(taller) },
  };
  const service = new VehiclesService(prisma as any, { notifyVehicleRequested: jest.fn() } as any);
  jest.spyOn(service as any, 'incluirParaFlotilla').mockReturnValue({});
  jest.spyOn(service as any, 'filaFlotilla').mockImplementation((a: any) => ({ id: a.id, disponible: false }));
  return { service, prisma };
}

const control = (over: Record<string, unknown> = {}) => ({
  id: 61,
  estatusAprobacion: 'Aprobado',
  entregaEstatus: 'Pendiente',
  fotosSalida: { tablero: '/uploads/vehicles/t.jpg' },
  fotosDevolucion: null,
  odometroInicio: 12324,
  combustibleInicioPct: 75,
  vehiculo: { id: 11, nombre: 'Nissan Frontier', placas: 'TXA-12-34' },
  actividad: { id: 7, anNumber: 'AN-2026-0107', titulo: 'Instalación de cámaras', project: { title: 'CCTV Bodega Norte' } },
  ...over,
});

describe('misVehiculos · actividad del viaje en curso', () => {
  it('manda el título de la actividad y el nombre del proyecto', async () => {
    const { service } = build([control()]);
    const { activa } = await service.misVehiculos(5, 1);
    expect(activa).toMatchObject({
      id: 61,
      origen: 'solicitud',
      odometroInicio: 12324,
      requiereDevolucion: true,
      actividad: { id: 7, folio: 'AN-2026-0107', titulo: 'Instalación de cámaras', proyecto: 'CCTV Bodega Norte' },
    });
  });

  it('pide a la base solo esos campos de la actividad', async () => {
    const { service, prisma } = build([control()]);
    await service.misVehiculos(5, 1);
    expect(prisma.vehicleControl.findMany.mock.calls[0][0].include.actividad).toEqual({
      select: { id: true, anNumber: true, titulo: true, project: { select: { title: true } } },
    });
  });

  it('a quien lleva los vehículos le dice quién la pidió y si ya va firmada', async () => {
    const { service, prisma } = build([], [{ id: 11, nombre: 'Nissan Frontier', placas: 'TXA-12-34' }]);
    jest.spyOn(service as any, 'filaFlotilla').mockImplementation((a: any) => ({ id: a.id, disponible: true }));
    const pedida = { vehicleId: 11, fechaInicioSolicitada: new Date('2099-01-01T13:00:00Z'), fechaFinSolicitada: new Date('2099-01-01T20:00:00Z'), approvalStep: 1, solicitante: { nombre: 'Persona Uno' } };
    prisma.vehicleControl.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([pedida]);
    expect((await service.misVehiculos(5, 1, true)).disponibles[0]).toMatchObject({ pedidaPor: 'Persona Uno', pedidaFirmada: true });
    // A los demás ni se pide a la base ni se manda.
    prisma.vehicleControl.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([pedida]);
    expect((await service.misVehiculos(5, 1)).disponibles[0]).not.toHaveProperty('pedidaPor');
    expect(prisma.vehicleControl.findMany.mock.calls.at(-1)[0].select).not.toHaveProperty('solicitante');
  });

  it('avisa que otra persona ya pidió la unidad, sin decir quién', async () => {
    const libre = { id: 11, nombre: 'Nissan Frontier', placas: 'TXA-12-34' };
    const { service, prisma } = build([], [libre, { ...libre, id: 12 }]);
    jest.spyOn(service as any, 'filaFlotilla').mockImplementation((a: any) => ({ id: a.id, disponible: true }));
    prisma.vehicleControl.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { vehicleId: 11, fechaInicioSolicitada: new Date('2020-01-01T13:00:00Z'), fechaFinSolicitada: new Date('2020-01-01T20:00:00Z') },
      { vehicleId: 11, fechaInicioSolicitada: new Date('2099-01-01T13:00:00Z'), fechaFinSolicitada: new Date('2099-01-01T20:00:00Z') },
    ]);
    const { disponibles } = await service.misVehiculos(5, 1);
    expect(disponibles.map((v: any) => [v.id, v.pedidaPorOtro])).toEqual([[11, true], [12, false]]);
    // Para cuándo la pidieron; la que ya pasó no tapa a la que sigue. Quién, no.
    expect(disponibles[0]).toMatchObject({ pedidaDesde: new Date('2099-01-01T13:00:00Z'), pedidaHasta: new Date('2099-01-01T20:00:00Z') });
    expect(disponibles[1]).toMatchObject({ pedidaDesde: null, pedidaHasta: null });
    expect(prisma.vehicleControl.findMany.mock.calls[1][0].where).toMatchObject({ companyId: 1, estatusAprobacion: 'Pendiente' });
  });

  it('una actividad sin proyecto no inventa uno', async () => {
    const { service } = build([control({ actividad: { id: 8, anNumber: 'AN-1', titulo: 'Compra de material', project: null } })]);
    const { activa } = await service.misVehiculos(5, 1);
    expect((activa as any).actividad).toEqual({ id: 8, folio: 'AN-1', titulo: 'Compra de material', proyecto: null });
  });

  it('la salida directa de inventario no trae actividad', async () => {
    const asset = { id: 3, nombre: 'Camioneta 1', placas: null, assignedToId: 5, estatus: 'Asignado', assignedAt: null, salidaFotos: null };
    const { service } = build([], [asset]);
    const { activa } = await service.misVehiculos(5, 1);
    expect(activa).toMatchObject({ origen: 'inventario', actividad: null });
  });
});

describe('misVehiculos · cuál manda', () => {
  it('la que ya salió gana a otra aprobada para después', async () => {
    const { service } = build([control({ id: 70, fotosSalida: null }), control({ id: 61, entregaEstatus: 'En uso' })]);
    const { activa } = await service.misVehiculos(5, 1);
    expect(activa).toMatchObject({ id: 61, requiereDevolucion: true });
  });

  it('también ve lo que trae a su cargo aunque lo pidiera otra persona, sin contarlo como solicitud suya', async () => {
    const { service, prisma } = build([control({ id: 61, entregaEstatus: 'En uso', solicitanteId: 9, encargadoId: 5 })]);
    const r = await service.misVehiculos(5, 1);
    expect(prisma.vehicleControl.findMany.mock.calls[0][0].where.OR).toEqual([{ solicitanteId: 5 }, { encargadoId: 5 }]);
    expect(r.activa).toMatchObject({ id: 61 });
    expect(r.solicitudes).toEqual([]);
  });

  it('dice si ya pidió más tiempo', async () => {
    const { service } = build([control({ entregaEstatus: 'En uso', renovacionEstatus: 'Pendiente', renovacionSolicitadaFin: '2026-12-24T23:00:00Z' })]);
    expect(((await service.misVehiculos(5, 1)).activa as any).extension).toEqual({ hasta: '2026-12-24T23:00:00Z' });
  });
});

describe('misVehiculos · qué se puede tomar o pedir', () => {
  const unidad = (id: number, over: Record<string, unknown> = {}) => ({ id, nombre: `Unidad ${id}`, estatus: 'Disponible', activo: true, controles: [], ...over });
  const armar = (assets: any[], taller: any[] = []) => {
    const x = build([], assets, taller);
    (x.service as any).filaFlotilla.mockImplementation((a: any) => ({ id: a.id, nombre: a.nombre, placas: null, activo: a.activo, disponible: true, conductor: null, proximaDevolucion: null }));
    return x.service.misVehiculos(5, 1);
  };
  const enHoras = (n: number) => new Date(Date.now() + n * 3_600_000);
  const apartado = (solicitanteId: number, desde: Date) => ({ solicitanteId, encargadoId: null, estatusAprobacion: 'Aprobado', entregaEstatus: 'Pendiente', fechaInicioAprobada: desde, fechaFinAprobada: enHoras(90) });

  it('no ofrece tomar la que otra persona tiene apartada para hoy ni la que está en el taller', async () => {
    const r = await armar(
      [unidad(1), unidad(2, { controles: [apartado(9, enHoras(3))] }), unidad(3), unidad(4, { controles: [apartado(9, enHoras(48))] }), unidad(6, { controles: [apartado(5, enHoras(3))] })],
      [{ vehicleAssetId: 3, descripcion: 'Balatas' }],
    );
    expect(r.disponibles.map((x: any) => x.id)).toEqual([1, 4, 6]);
  });

  it('no vuelve a ofrecer la que esa persona ya tiene arriba', async () => {
    const x = build([control({ id: 61, vehiculo: { id: 1, nombre: 'Unidad 1', placas: null } })], [unidad(1), unidad(2)]);
    (x.service as any).filaFlotilla.mockImplementation((a: any) => ({ id: a.id, nombre: a.nombre, placas: null, activo: a.activo, disponible: true, conductor: null, proximaDevolucion: null }));
    const r = await x.service.misVehiculos(5, 1);
    expect(r.activa).toMatchObject({ vehiculo: { id: 1 } });
    expect(r.disponibles.map((v: any) => v.id)).toEqual([2]);
  });

  it('para pedir con fecha manda todas las activas, sin decir quién las trae', async () => {
    const r = await armar([unidad(1), unidad(2, { activo: false }), unidad(3)], [{ vehicleAssetId: 3, descripcion: 'Balatas' }]);
    expect(r.flotilla).toEqual([
      { id: 1, nombre: 'Unidad 1', placas: null, disponible: true, enRevision: false, ocupadoHasta: null, apartadoDesde: null, apartadoHasta: null },
      { id: 3, nombre: 'Unidad 3', placas: null, disponible: false, enRevision: true, ocupadoHasta: null, apartadoDesde: null, apartadoHasta: null },
    ]);
  });
});

describe('misVehiculos · cómo va lo que pedí', () => {
  const pedida = (over: Record<string, unknown>) => control({ solicitanteId: 5, estatusAprobacion: 'Pendiente', approvalStep: 0, approvalTrail: [], motivoUso: 'Ir por material', ...over });

  it('dice de quién espera firma y si todavía la puede cancelar', async () => {
    const { service } = build([pedida({ id: 1 }), pedida({ id: 2, approvalStep: 1, approvalTrail: [{ action: 'approve' }] })]);
    const { solicitudes } = await service.misVehiculos(5, 1);
    expect(solicitudes).toMatchObject([
      { id: 1, motivo: 'Ir por material', espera: 'la gestora de vehículos', puedeCancelar: true },
      { id: 2, espera: 'dirección', puedeCancelar: false },
    ]);
  });

  it('una rechazada trae el motivo que le escribieron', async () => {
    const { service } = build([pedida({ estatusAprobacion: 'Rechazado', approvalTrail: [{ action: 'reject', note: 'Ese día va a servicio' }] })]);
    expect((await service.misVehiculos(5, 1)).solicitudes[0]).toMatchObject({ respuesta: 'Ese día va a servicio', espera: null, puedeCancelar: false });
  });
});

describe('listarFlotilla · la unidad que alguien pidió', () => {
  it('dice quién la pidió y para cuándo; la que nadie pidió va sin nada', async () => {
    const solicitud = {
      estatusAprobacion: 'Pendiente',
      fechaInicioSolicitada: new Date('2099-01-01T13:00:00Z'),
      fechaFinSolicitada: new Date('2099-01-01T20:00:00Z'),
      solicitante: { nombre: 'Persona Uno' },
    };
    const { service } = build([], [{ id: 11, controles: [solicitud] }, { id: 12, controles: [] }]);
    const { vehiculos } = await service.listarFlotilla(1);
    expect(vehiculos[0]).toMatchObject({ pedidaPor: 'Persona Uno', pedidaDesde: solicitud.fechaInicioSolicitada, pedidaHasta: solicitud.fechaFinSolicitada });
    expect(vehiculos[1]).toMatchObject({ pedidaPor: null, pedidaDesde: null, pedidaHasta: null });
  });
});
