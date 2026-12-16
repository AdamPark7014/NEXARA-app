import { DOMAIN_EVENTS } from '../domain-events/domain-event.types.js';
import { GpsService } from './gps.service.js';

/**
 * Cada ubicación «de ahora» que manda el teléfono se publica (se guarde o no como punto del recorrido), para
 * que el trayecto abierto la mida contra su ruta y avise el desvío (Adam, 16-12-2026: «y que si se desvía te diga»).
 */
function armar(cercanos: Array<{ ultimaActualizacion: Date }> = []) {
  const prisma: any = {
    locationTracking: {
      create: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 1, ...data })),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue(cercanos),
      updateMany: jest.fn().mockResolvedValue({}),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ locationConsent: true }), findMany: jest.fn().mockResolvedValue([]) },
    attendanceDay: { findFirst: jest.fn().mockResolvedValue({ isOpen: true }) },
    companyProfile: { findFirst: jest.fn().mockResolvedValue({ id: 7 }) },
    ubicacionEstado: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn(), updateMany: jest.fn() },
  };
  const bus = { publish: jest.fn() };
  return { service: new GpsService(prisma, undefined, undefined, bus as any), bus };
}

describe('GPS · cada punto de ahora se publica', () => {
  it('un punto reciente y real se publica con su hora', async () => {
    const { service, bus } = armar();
    const ahora = new Date();
    await service.create({ usuarioId: 3, latitud: 19.0414, longitud: -98.2063, ultimaActualizacion: ahora.toISOString() } as any, 7);
    expect(bus.publish).toHaveBeenCalledWith(DOMAIN_EVENTS.GPS_PUNTO, expect.objectContaining({ userId: 3, companyId: 7, lat: 19.0414, lng: -98.2063 }));
  });

  it('también el que no se guarda por caer cerca de otro', async () => {
    const { service, bus } = armar([{ ultimaActualizacion: new Date() }]);
    const r = await service.create({ usuarioId: 3, latitud: 19.0414, longitud: -98.2063 } as any, 7);
    expect(r).toMatchObject({ skipped: true });
    expect(bus.publish).toHaveBeenCalledTimes(1);
  });

  it('un punto viejo (cola sin conexión) o simulado no se publica', async () => {
    const viejo = armar();
    await viejo.service.create({ usuarioId: 3, latitud: 19.0414, longitud: -98.2063, ultimaActualizacion: new Date(Date.now() - 3 * 3600_000).toISOString() } as any, 7);
    expect(viejo.bus.publish).not.toHaveBeenCalled();
    const simulado = armar();
    await simulado.service.create({ usuarioId: 3, latitud: 19.0414, longitud: -98.2063, mockLocation: true } as any, 7);
    expect(simulado.bus.publish).not.toHaveBeenCalled();
  });

  it('un (0,0) no se publica', async () => {
    const { service, bus } = armar();
    await service.create({ usuarioId: 3, latitud: 0, longitud: 0 } as any, 7);
    expect(bus.publish).not.toHaveBeenCalled();
  });
});
