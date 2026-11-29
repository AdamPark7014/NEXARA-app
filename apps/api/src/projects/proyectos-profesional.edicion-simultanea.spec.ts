import { EdicionSimultaneaError } from '../common/edicion-simultanea/edicion-simultanea';
import { ProyectosProfesionalService } from './proyectos-profesional.service';

/**
 * Edición simultánea de un proyecto (`PATCH /proyectos/:id`): `versionEsperada` es el `updatedAt` que cargó quien
 * edita. Sin el campo todo es como hoy; con la regla en aprendizaje solo se cuenta; con la regla activa un choque da
 * 409 y no escribe. El campo nunca llega a la base.
 */
const T0 = new Date('2026-11-29T10:00:00.000Z');
const T1 = new Date('2026-11-29T10:05:00.250Z');
const VIEJA = '2026-11-29T09:00:00.000Z';
const PROYECTO = { id: 9, companyId: 7, title: 'Proyecto Norte', startDate: null, endDate: null, responsableId: 4, updatedAt: T0 };
const ACTOR = { id: 44 };

type Modo = 'apagada' | 'aprendizaje' | 'activa';

function armar(opciones: { modo?: Modo | null; actualizado?: unknown; relectura?: unknown } = {}) {
  const { modo = 'aprendizaje' } = opciones;
  const prisma = {
    operationalProject: {
      // La lectura con `select` es la relectura tras perder la versión.
      findFirst: jest.fn((args: { select?: unknown }) =>
        Promise.resolve(args.select ? ('relectura' in opciones ? opciones.relectura : { updatedAt: T1 }) : { ...PROYECTO }),
      ),
      update: jest.fn().mockResolvedValue('actualizado' in opciones ? opciones.actualizado : { ...PROYECTO, updatedAt: T1 }),
    },
    projectMember: { upsert: jest.fn().mockResolvedValue({}) },
  };
  const expediente = {
    registrar: jest.fn().mockResolvedValue(1),
    historial: jest.fn().mockResolvedValue({ entradas: [] }),
  };
  const reglas =
    modo === null
      ? undefined
      : { decidir: jest.fn(async (_c: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })) };
  const service = new ProyectosProfesionalService(prisma as never, undefined, expediente as never, reglas as never);
  // El detalle que se devuelve es otra historia (facturas, salud, actividades): aquí solo importa lo que se escribe.
  const detalle = jest.spyOn(service, 'detalle').mockResolvedValue({ id: 9, updatedAt: T1 } as never);
  // Quién alcanza a quién tiene sus propias pruebas: aquí el actor siempre alcanza al responsable.
  jest.spyOn(service as never, 'assertAlcanzaA').mockResolvedValue(undefined as never);
  return { service, prisma, expediente, reglas, detalle };
}

describe('proyectos · edición simultánea', () => {
  it('sin versionEsperada (apps viejas): la escritura es la de hoy y la regla ni se consulta', async () => {
    for (const modo of ['aprendizaje', 'activa'] as const) {
      const { service, prisma, reglas } = armar({ modo });
      await service.actualizar(9, { title: 'Proyecto Sur' } as never, ACTOR, 7);
      expect(prisma.operationalProject.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { title: 'Proyecto Sur' } });
      expect(reglas!.decidir).not.toHaveBeenCalled();
    }
  });

  it('sin la regla inyectada tampoco comprueba, aunque llegue el campo', async () => {
    const { service, prisma } = armar({ modo: null });
    await service.actualizar(9, { title: 'Proyecto Sur', versionEsperada: VIEJA } as never, ACTOR, 7);
    expect(prisma.operationalProject.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { title: 'Proyecto Sur' } });
  });

  it('versión igual: pasa; en aprendizaje la escritura no cambia y se cuenta «sin choque»', async () => {
    const { service, prisma, reglas } = armar({ modo: 'aprendizaje' });
    await service.actualizar(9, { title: 'Proyecto Sur', versionEsperada: T0.toISOString() } as never, ACTOR, 7);
    expect(prisma.operationalProject.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { title: 'Proyecto Sur' } });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 7, chocaria: false });
  });

  it('versión igual con la regla activa: pasa, y la escritura exige la versión que se leyó', async () => {
    const { service, prisma, detalle } = armar({ modo: 'activa' });
    const respuesta = await service.actualizar(9, { title: 'Proyecto Sur', versionEsperada: T0.toISOString() } as never, ACTOR, 7);
    expect(prisma.operationalProject.update).toHaveBeenCalledWith({ where: { id: 9, updatedAt: T0 }, data: { title: 'Proyecto Sur' } });
    expect(detalle).toHaveBeenCalledWith(9, 7);
    expect(respuesta).toMatchObject({ id: 9 });
  });

  it('versión distinta en aprendizaje: la edición pasa igual que hoy y el choque se cuenta', async () => {
    const { service, prisma, reglas, expediente } = armar({ modo: 'aprendizaje' });
    await service.actualizar(9, { title: 'Proyecto Sur', versionEsperada: VIEJA } as never, ACTOR, 7);
    expect(prisma.operationalProject.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { title: 'Proyecto Sur' } });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 7, chocaria: true });
    await new Promise((r) => setImmediate(r));
    expect(expediente.registrar).toHaveBeenCalledTimes(1);
  });

  it('versión distinta con la regla activa: 409 con el cuerpo del contrato, sin escribir ni tocar al equipo', async () => {
    const { service, prisma, expediente } = armar({ modo: 'activa' });
    expediente.historial.mockResolvedValue({ entradas: [{ at: new Date(T0.getTime() + 500).toISOString(), clase: 'cambio', autor: { id: 2, nombre: 'Ana' } }] });
    const falla = await service.actualizar(9, { title: 'Proyecto Sur', responsableId: 4, versionEsperada: VIEJA } as never, ACTOR, 7).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.getStatus()).toBe(409);
    expect(falla.cuerpo).toEqual({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      actual: { updatedAt: T0.toISOString(), cambiadoPor: { id: 2, nombre: 'Ana' } },
    });
    expect(expediente.historial).toHaveBeenCalledWith('OperationalProject', 9, 7, 20);
    expect(prisma.operationalProject.update).not.toHaveBeenCalled();
    expect(prisma.projectMember.upsert).not.toHaveBeenCalled();
    await new Promise((r) => setImmediate(r));
    expect(expediente.registrar).not.toHaveBeenCalled();
  });

  it('un 400 de validación manda sobre el 409: no se avisa de un choque de una edición que de todos modos no vale', async () => {
    const { service } = armar({ modo: 'activa' });
    await expect(
      service.actualizar(9, { startDate: '2026-12-10', endDate: '2026-12-01', versionEsperada: VIEJA } as never, ACTOR, 7),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('con la regla activa, si alguien guardó entre la lectura y la escritura: 409 y sin tocar al equipo', async () => {
    const { service, prisma } = armar({ modo: 'activa', actualizado: null, relectura: { updatedAt: T1 } });
    const falla = await service.actualizar(9, { responsableId: 4, versionEsperada: T0.toISOString() } as never, ACTOR, 7).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.cuerpo.actual.updatedAt).toBe(T1.toISOString());
    expect(prisma.projectMember.upsert).not.toHaveBeenCalled();
  });

  it('lo mismo si Prisma contesta P2025 en vez de null; y 404 si el proyecto ya no está', async () => {
    const a = armar({ modo: 'activa' });
    a.prisma.operationalProject.update.mockRejectedValue(Object.assign(new Error('not found'), { code: 'P2025' }));
    await expect(a.service.actualizar(9, { title: 'X1X', versionEsperada: T0.toISOString() } as never, ACTOR, 7)).rejects.toBeInstanceOf(EdicionSimultaneaError);
    const b = armar({ modo: 'activa', actualizado: null, relectura: null });
    await expect(b.service.actualizar(9, { title: 'X1X', versionEsperada: T0.toISOString() } as never, ACTOR, 7)).rejects.toMatchObject({ status: 404 });
  });

  it('`versionEsperada` nunca llega a la base, con o sin choque, en cualquier modo', async () => {
    for (const modo of ['apagada', 'aprendizaje', 'activa'] as const) {
      for (const version of [T0.toISOString(), VIEJA, 'basura', null]) {
        const { service, prisma } = armar({ modo });
        await service.actualizar(9, { title: 'Proyecto Sur', versionEsperada: version } as never, ACTOR, 7).catch(() => undefined);
        for (const [args] of prisma.operationalProject.update.mock.calls) expect(args.data).not.toHaveProperty('versionEsperada');
      }
    }
  });

  it('la regla activa pero el campo ausente: ni se consulta ni se protege (idéntico a hoy)', async () => {
    const { service, prisma, reglas } = armar({ modo: 'activa' });
    await service.actualizar(9, { description: 'nueva' } as never, ACTOR, 7);
    expect(reglas!.decidir).not.toHaveBeenCalled();
    expect(prisma.operationalProject.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { description: 'nueva' } });
  });
});
