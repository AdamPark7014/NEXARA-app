import { ActivitiesService } from './activities.service.js';

/** Lo que «Asignar con IA» manda al alta: el proyecto que una app anterior quita y la jornada de quien hace el trabajo. */
function preparar({ proyecto = { id: 30 } as { id: number } | null, jornada = { entrada: '08:00', salida: '17:00' } } = {}) {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
    clienteFinal: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
    salesClient: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
    serviceClient: { findFirst: jest.fn().mockResolvedValue({ id: 10 }) },
    operationalProject: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(proyecto) },
    activity: { create: jest.fn().mockRejectedValue(new Error('alto: se iba a guardar')), findFirst: jest.fn() },
  };
  const parametros = { numero: jest.fn().mockResolvedValue(0) };
  const servicio = new ActivitiesService(prisma as any, {} as any, {} as any, undefined, undefined, undefined, undefined, undefined, undefined, parametros as any);
  (servicio as any).tiempos = { jornada: jest.fn().mockResolvedValue(jornada), completar: jest.fn(async (d: unknown) => d) };
  return { servicio: servicio as any, prisma };
}
const base = { responsableId: 8, creadoPorId: 9, anNumber: 'AN-0901', titulo: 'Instalar cámaras', fechaInicio: '2026-11-11T14:00:00.000Z' };

describe('conPropuestaDeIa', () => {
  const dto = { ...base, coreKind: 'tarea', tipoClave: 'proyectos.instalacion', clientId: 10, proyectoPropuestoId: 30 };
  it('recupera el proyecto propuesto si sigue siendo de ese cliente y de la empresa', async () => {
    const { servicio, prisma } = preparar();
    expect(await servicio.conPropuestaDeIa(dto, 7)).toMatchObject({ projectId: 30, clientId: 10 });
    expect(prisma.operationalProject.findFirst.mock.calls[0][0].where).toMatchObject({ id: 30, companyId: 7, clientId: 10 });
  });
  it('si no es suyo, o cambiaron de cliente, no liga nada y el dato no llega a la base', async () => {
    const r = await preparar({ proyecto: null }).servicio.conPropuestaDeIa(dto, 7);
    expect(r.projectId).toBeUndefined();
    expect(r).not.toHaveProperty('proyectoPropuestoId');
  });
  it('si en la tarjeta eligieron servicio, el tipo de proyectos ya no va', async () => {
    expect((await preparar().servicio.conPropuestaDeIa({ ...dto, coreKind: 'servicio' }, 7)).tipoClave).toBeUndefined();
  });
});

describe('las horas que caben en un día', () => {
  it('a la cuadrilla de 8 a 17 se le aceptan 8 h', async () => {
    await expect(preparar().servicio.create({ ...base, tiempoEstimadoMin: 480 }, 7)).rejects.toThrow('alto');
  });
  it('con jornada de 7 h se siguen rechazando, y más de la jornada también', async () => {
    await expect(preparar({ jornada: { entrada: '09:00', salida: '17:00' } }).servicio.create({ ...base, tiempoEstimadoMin: 480 }, 7)).rejects.toThrow(/más de lo que cabe/);
    await expect(preparar().servicio.create({ ...base, tiempoEstimadoMin: 540 }, 7)).rejects.toThrow(/más de lo que cabe/);
  });
});
