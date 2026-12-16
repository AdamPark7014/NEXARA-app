import { ProyectoExpedienteService } from './proyecto-expediente.service.js';

/**
 * «Su entrada a trabajar, su salida de trabajar, pero al mismo tiempo su entrada y salida del proyecto»
 * (Adam, 13-12-2026, punto 3.14): el expediente dice cuándo llegó cada quien al proyecto, cuándo salió
 * y, al lado, su jornada general de ese día.
 */

const EMPRESA = 7;

function build(over: Record<string, unknown> = {}) {
  const vacio = () => ({ findMany: jest.fn().mockResolvedValue([]) });
  const prisma = {
    operationalProject: { findFirst: jest.fn().mockResolvedValue({ id: 9, companyId: EMPRESA, clientId: null, cotizacionId: null }) },
    salesClient: vacio(),
    activity: {
      findMany: jest.fn().mockResolvedValue([
        { id: 4, titulo: 'Instalación día 1', estatus: 'Finalizada', coreKind: 'obra', cotizacionId: null, responsableId: 1, tiempoEstimadoMin: 60, assignees: [] },
      ]),
    },
    cotizacion: vacio(),
    projectDocument: vacio(),
    cctvDiseno: vacio(),
    viatico: vacio(),
    vehicleControl: vacio(),
    toolRequest: vacio(),
    invoice: vacio(),
    user: { findMany: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Antonio' }]) },
    activityWorkSession: {
      findMany: jest.fn().mockResolvedValue([
        // 10:00 a 16:00 de México del 15
        { userId: 1, activityId: 4, startedAt: new Date('2026-12-15T16:00:00Z'), endedAt: new Date('2026-12-15T22:00:00Z') },
      ]),
    },
    activityTrayecto: {
      findMany: jest.fn().mockResolvedValue([
        { userId: 1, activityId: 4, tipo: 'IDA', endedAt: new Date('2026-12-15T15:40:00Z'), finMotivo: 'LLEGADA', endLat: '19.04000000', endLng: '-98.20000000' },
      ]),
    },
    attendance: {
      findMany: jest.fn().mockResolvedValue([
        { userId: 1, type: 'entrada', timestamp: new Date('2026-12-15T15:02:00Z'), workDate: new Date('2026-12-15T00:00:00Z') },
        { userId: 1, type: 'salida', timestamp: new Date('2026-12-16T00:10:00Z'), workDate: new Date('2026-12-15T00:00:00Z') },
      ]),
    },
    ...over,
  };
  return { service: new ProyectoExpedienteService(prisma as any), prisma };
}

describe('entrada y salida del proyecto en el expediente', () => {
  it('cada renglón de asistencia trae la llegada al sitio, la salida y la jornada del día', async () => {
    const { service } = build();
    const r = await service.expediente(9, EMPRESA, null);
    expect(r.asistencias).toEqual([
      expect.objectContaining({
        dia: '2026-12-15',
        nombre: 'Antonio',
        llegada: new Date('2026-12-15T15:40:00Z'),
        llegadaPor: 'trayecto',
        llegadaGps: { lat: 19.04, lng: -98.2 },
        salida: new Date('2026-12-15T22:00:00Z'),
        minutosEnSitio: 380,
        jornada: { entrada: new Date('2026-12-15T15:02:00Z'), salida: new Date('2026-12-16T00:10:00Z') },
      }),
    ]);
  });

  it('los trayectos y las checadas se piden solo de la empresa, de las actividades y de la gente del proyecto', async () => {
    const { service, prisma } = build();
    await service.expediente(9, EMPRESA, null);
    expect((prisma.activityTrayecto as any).findMany.mock.calls[0][0].where).toMatchObject({
      companyId: EMPRESA, activityId: { in: [4] }, tipo: 'IDA',
    });
    const where = (prisma.attendance as any).findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: EMPRESA, userId: { in: [1] } });
    // Solo los días en que hubo trabajo en el proyecto.
    expect(where.workDate).toEqual({ gte: new Date('2026-12-15T00:00:00Z'), lte: new Date('2026-12-15T00:00:00Z') });
  });

  it('sin sesiones de trabajo no se consultan trayectos ni checadas', async () => {
    const { service, prisma } = build({ activityWorkSession: { findMany: jest.fn().mockResolvedValue([]) } });
    const r = await service.expediente(9, EMPRESA, null);
    expect(r.asistencias).toEqual([]);
    expect((prisma.activityTrayecto as any).findMany).not.toHaveBeenCalled();
    expect((prisma.attendance as any).findMany).not.toHaveBeenCalled();
  });
});
