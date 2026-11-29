import { EdicionSimultaneaError } from '../common/edicion-simultanea/edicion-simultanea';
import { VehiclesService } from './vehicles.service';

/**
 * Edición simultánea de un vehículo (`PATCH /vehicles/inventory/:id`): `versionEsperada` es el `updatedAt` que cargó
 * quien edita. Sin el campo todo es como hoy; con la regla en aprendizaje solo se cuenta; con la regla activa un
 * choque da 409 y no escribe. El campo nunca llega a la base.
 */
const T0 = new Date('2026-11-29T10:00:00.000Z');
const T1 = new Date('2026-11-29T10:05:00.250Z');
const UNIDAD = { id: 3, companyId: 7, nombre: 'Camioneta 1', placas: 'TXA-12-34', estatus: 'Disponible', activo: true, assignedToId: null, updatedAt: T0 };

type Modo = 'apagada' | 'aprendizaje' | 'activa';

function armar(opciones: { modo?: Modo | null; despues?: unknown; relectura?: unknown } = {}) {
  const { modo = 'aprendizaje' } = opciones;
  const despues = 'despues' in opciones ? opciones.despues : { ...UNIDAD, assignedToId: 12, updatedAt: T1 };
  const prisma = {
    vehicleAsset: {
      // La primera lectura es la de `getAsset`; la segunda (con `select`) es la de la relectura tras perder la versión.
      findFirst: jest.fn((args: { select?: unknown }) =>
        Promise.resolve(args.select ? ('relectura' in opciones ? opciones.relectura : { updatedAt: T1 }) : { ...UNIDAD }),
      ),
      update: jest.fn().mockResolvedValue(despues),
    },
  };
  const expediente = {
    registrar: jest.fn().mockResolvedValue(1),
    historial: jest.fn().mockResolvedValue({ entradas: [] }),
  };
  const reglas =
    modo === null
      ? undefined
      : {
          decidir: jest.fn(async (_clave: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })),
        };
  const service = new VehiclesService(prisma as never, { notifyVehicleRequested: jest.fn() } as never, undefined, expediente as never, reglas as never);
  return { service, prisma, expediente, reglas };
}

describe('vehículos · edición simultánea', () => {
  it('sin versionEsperada (apps viejas): la escritura es la de hoy y la regla ni se consulta', async () => {
    for (const modo of ['aprendizaje', 'activa'] as const) {
      const { service, prisma, reglas } = armar({ modo });
      await service.updateAsset(3, { assignedToId: 12 }, 7, 44);
      expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { assignedToId: 12 } });
      expect(reglas!.decidir).not.toHaveBeenCalled();
    }
  });

  it('sin la regla inyectada (como en las pruebas viejas) tampoco comprueba, aunque llegue el campo', async () => {
    const { service, prisma } = armar({ modo: null });
    await service.updateAsset(3, { assignedToId: 12, versionEsperada: T1.toISOString() }, 7, 44);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { assignedToId: 12 } });
  });

  it('versión igual: pasa; en aprendizaje la escritura no cambia y se cuenta «sin choque»', async () => {
    const { service, prisma, reglas } = armar({ modo: 'aprendizaje' });
    await service.updateAsset(3, { assignedToId: 12, versionEsperada: T0.toISOString() }, 7, 44);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { assignedToId: 12 } });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 7, chocaria: false });
  });

  it('versión igual con la regla activa: pasa, y la escritura exige la versión que se leyó', async () => {
    const { service, prisma } = armar({ modo: 'activa' });
    const despues = await service.updateAsset(3, { assignedToId: 12, versionEsperada: T0.toISOString() }, 7, 44);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 3, updatedAt: T0 }, data: { assignedToId: 12 } });
    expect(despues).toMatchObject({ assignedToId: 12 });
  });

  it('versión distinta en aprendizaje: la edición pasa igual que hoy y el choque se cuenta', async () => {
    const { service, prisma, reglas, expediente } = armar({ modo: 'aprendizaje' });
    await service.updateAsset(3, { assignedToId: 12, versionEsperada: new Date('2026-11-29T09:00:00.000Z').toISOString() }, 7, 44);
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { assignedToId: 12 } });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 7, chocaria: true });
    expect(expediente.registrar).toHaveBeenCalledTimes(1);
  });

  it('versión distinta con la regla activa: 409 con quién cambió, y no se escribe ni se registra nada', async () => {
    const { service, prisma, expediente } = armar({ modo: 'activa' });
    const falla = await service
      .updateAsset(3, { assignedToId: 12, versionEsperada: new Date('2026-11-29T09:00:00.000Z').toISOString() }, 7, 44)
      .catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.getStatus()).toBe(409);
    expect(falla.cuerpo).toEqual({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      // La hora actual es la que tiene la unidad en la base (T0), no la que traía quien editaba.
      actual: { updatedAt: T0.toISOString(), cambiadoPor: null },
    });
    expect(prisma.vehicleAsset.update).not.toHaveBeenCalled();
    expect(expediente.registrar).not.toHaveBeenCalled();
  });

  it('el 409 dice quién cambió cuando la última entrada del expediente es de ese cambio', async () => {
    const { service, expediente } = armar({ modo: 'activa' });
    expediente.historial.mockResolvedValue({ entradas: [{ at: new Date(T0.getTime() + 800).toISOString(), clase: 'cambio', autor: { id: 2, nombre: 'Ana' } }] });
    const falla = await service.updateAsset(3, { activo: false, versionEsperada: T1.toISOString() }, 7, 44).catch((e) => e);
    expect(falla.cuerpo.actual.cambiadoPor).toEqual({ id: 2, nombre: 'Ana' });
    expect(expediente.historial).toHaveBeenCalledWith('VehicleAsset', 3, 7, 20);
  });

  it('con la regla activa, si alguien guardó entre la lectura y la escritura (la escritura no encuentra la versión): 409', async () => {
    const { service, prisma } = armar({ modo: 'activa', despues: null, relectura: { updatedAt: T1 } });
    const falla = await service.updateAsset(3, { activo: false, versionEsperada: T0.toISOString() }, 7, 44).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.cuerpo.actual.updatedAt).toBe(T1.toISOString());
    expect(prisma.vehicleAsset.update).toHaveBeenCalledTimes(1);
  });

  it('lo mismo si Prisma contesta P2025 en vez de null', async () => {
    const { service, prisma } = armar({ modo: 'activa', relectura: { updatedAt: T1 } });
    prisma.vehicleAsset.update.mockRejectedValue(Object.assign(new Error('Record to update not found.'), { code: 'P2025' }));
    const falla = await service.updateAsset(3, { activo: false, versionEsperada: T0.toISOString() }, 7, 44).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
  });

  it('con la regla activa y la unidad borrada entre la lectura y la escritura: 404, no 409', async () => {
    const { service } = armar({ modo: 'activa', despues: null, relectura: null });
    await expect(service.updateAsset(3, { activo: false, versionEsperada: T0.toISOString() }, 7, 44)).rejects.toMatchObject({ status: 404 });
  });

  it('`versionEsperada` nunca llega a la base, con o sin choque, en cualquier modo', async () => {
    for (const modo of ['apagada', 'aprendizaje', 'activa'] as const) {
      for (const version of [T0.toISOString(), T1.toISOString(), 'basura', null]) {
        const { service, prisma } = armar({ modo });
        await service.updateAsset(3, { activo: false, versionEsperada: version }, 7, 44).catch(() => undefined);
        for (const [args] of prisma.vehicleAsset.update.mock.calls) expect(args.data).not.toHaveProperty('versionEsperada');
      }
    }
  });

  it('una versión que no es fecha se trata como si no llegara', async () => {
    const { service, prisma, reglas } = armar({ modo: 'activa' });
    await service.updateAsset(3, { activo: false, versionEsperada: 'ayer' }, 7, 44);
    expect(reglas!.decidir).not.toHaveBeenCalled();
    expect(prisma.vehicleAsset.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { activo: false } });
  });

  it('la ficha del vehículo trae `updatedAt` para que quien edita lo mande de vuelta', async () => {
    const { service, prisma } = armar();
    prisma.vehicleAsset.findFirst.mockResolvedValue({ ...UNIDAD, controles: [], assignedTo: null, salidaFotos: null, devolucionFotos: null });
    const detalle = await service.detalleFlotilla(3, 7);
    expect(detalle.vehiculo.updatedAt).toEqual(T0);
  });
});
