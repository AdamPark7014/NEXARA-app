import { ProyectoPlaneacionService } from './proyecto-planeacion.service';

function armar(proyecto: Record<string, unknown>, parametros?: any) {
  const prisma: any = {
    operationalProject: {
      findFirst: jest.fn(async () => ({ id: 7, companyId: 1, foraneo: false, turno: 'DIA', horasPorDia: null, planeacion: null, ...proyecto })),
      update: jest.fn(async () => ({})),
    },
    activityAssignee: { aggregate: jest.fn(async () => ({ _sum: { horasReales: 115, horasPlan: 100 } })) },
  };
  return { s: new ProyectoPlaneacionService(prisma, parametros), prisma };
}

const DE_LA_EMPRESA = {
  planeacionProyectos: jest.fn(async () => ({
    jornadaH: 9, jornadaMaximaH: 10, diasSemana: 5, holguraPct: 20,
    rendimientos: { camara: 2, tuberiaM: 0.25, cableM: 0.06, monitor: 1.5, nvrRack: 6 },
  })),
};

describe('ProyectoPlaneacionService con Parámetros › Proyectos', () => {
  it('un proyecto sin plan nace con la jornada, los días y los rendimientos de la empresa', async () => {
    const { s } = armar({}, DE_LA_EMPRESA);
    const r = await s.leer(7, 1);
    expect(DE_LA_EMPRESA.planeacionProyectos).toHaveBeenCalledWith(1);
    expect(r.jornada).toBe(9);
    expect(r.jornadaMaxima).toBe(10);
    expect(r.diasPorSemana).toBe(5);
    expect(r.holguraPct).toBe(20);
    expect(r.sugeridas.map((p) => p.horasPorUnidad)).toEqual([2, 0.25, 0.06, 1.5, 6]);
  });

  it('mide el rendimiento con la holgura de la empresa', async () => {
    const plan = { personas: 2, partidas: [{ concepto: 'Cámaras', cantidad: 50, horasPorUnidad: 2 }] };
    expect((await armar({ planeacion: plan }, DE_LA_EMPRESA).s.leer(7, 1)).rendimiento.estado).toBe('EN_TIEMPO');
    expect((await armar({ planeacion: plan }).s.leer(7, 1)).rendimiento.estado).toBe('DEFICIENTE');
  });

  it('lo pactado en el proyecto manda, hasta el tope de la empresa', async () => {
    const { s } = armar({ horasPorDia: 12, planeacion: { personas: 1, diasPorSemana: 7, partidas: [] } }, DE_LA_EMPRESA);
    const r = await s.leer(7, 1);
    expect(r.jornada).toBe(10);
    expect(r.diasPorSemana).toBe(7);
    expect(r.jornadaNormal).toBe(9);
  });

  it('si Parámetros no se puede leer rigen las reglas de fábrica y la planeación no se cae', async () => {
    const roto = { planeacionProyectos: jest.fn(async () => { throw new Error('sin tabla'); }) };
    const r = await armar({}, roto).s.leer(7, 1);
    expect([r.jornada, r.jornadaMaxima, r.diasPorSemana, r.holguraPct]).toEqual([8, 12, 6, 10]);
    expect(r.sugeridas[0].horasPorUnidad).toBe(1.5);
  });

  it('al guardar sin días por semana toma los de la empresa y no deja pasar más horas que el tope', async () => {
    const { s, prisma } = armar({}, DE_LA_EMPRESA);
    await s.guardar(7, { foraneo: false, turno: 'DIA', horasPorDia: 12, personas: 3, partidas: [] } as any, 1);
    const data = prisma.operationalProject.update.mock.calls[0][0].data;
    expect(data.horasPorDia).toBe(10);
    expect(data.planeacion.diasPorSemana).toBe(5);
  });
});
