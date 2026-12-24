import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ProyectoProgramacionService } from './proyecto-programacion.service';

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

// Lunes 14-09-2026, mediodía en México: todas las fechas de estas pruebas (desde el 21-09) son futuras.
const HOY_BASE = '2026-09-14T18:00:00Z';
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(HOY_BASE));
});
afterEach(() => {
  jest.useRealTimers();
});

function proyecto(over: Record<string, unknown> = {}) {
  return {
    id: 7,
    title: 'CCTV Plaza Norte',
    description: null,
    scopeSummary: 'Instalación de 40 cámaras',
    status: 'ACTIVE',
    startDate: d('2026-09-21'),
    endDate: d('2026-10-30'),
    siteCount: null,
    responsableId: 3,
    clientId: 11,
    companyId: 1,
    milestones: [
      { id: 101, name: 'Levantamiento', description: null, plannedDate: d('2026-09-25'), status: 'PENDIENTE', responsableId: 4 },
      { id: 102, name: 'Instalación', description: 'Cableado y equipos', plannedDate: d('2026-10-16'), status: 'PENDIENTE', responsableId: null },
      { id: 103, name: 'Entrega', description: null, plannedDate: d('2026-10-30'), status: 'PENDIENTE', responsableId: null },
    ],
    activities: [] as unknown[],
    ...over,
  };
}

function build(p = proyecto(), activos = [3, 4, 5, 6]) {
  let folio = 40;
  const prisma = {
    operationalProject: { findFirst: jest.fn().mockResolvedValue(p) },
    user: {
      findMany: jest.fn(({ where }: { where: { id: { in: number[] } } }) =>
        Promise.resolve(where.id.in.filter((id) => activos.includes(id)).map((id) => ({ id }))),
      ),
    },
  };
  const activities = {
    create: jest.fn((dto: Record<string, unknown>) => {
      folio += 1;
      return Promise.resolve({
        id: folio,
        anNumber: `AN-00${folio}`,
        titulo: dto.titulo,
        estatus: 'Pendiente',
        responsableId: dto.responsableId,
        periodoInicio: d(String(dto.periodoInicio)),
        periodoFin: d(String(dto.periodoFin)),
      });
    }),
  };
  const team = { addMember: jest.fn().mockResolvedValue({}) };
  const proyectos = {
    assertAlcanzaA: jest.fn().mockResolvedValue(undefined),
    detalle: jest.fn().mockResolvedValue({ id: 7 }),
  };
  const notifications = { createNotification: jest.fn().mockResolvedValue({}) };
  const service = new ProyectoProgramacionService(
    prisma as never,
    activities as never,
    team as never,
    proyectos as never,
    notifications as never,
  );
  return { service, prisma, activities, team, proyectos, notifications };
}

describe('propuesta de programación', () => {
  it('encadena las etapas desde el inicio del proyecto y toma su responsable', async () => {
    const { service } = build();
    const r = await service.propuesta(7, 1);
    expect(r.proyecto).toMatchObject({ inicio: '2026-09-21', fin: '2026-10-30', hoy: '2026-09-14' });
    expect(r.etapas.map((e) => [e.hitoId, e.inicio, e.fin, e.dias])).toEqual([
      [101, '2026-09-21', '2026-09-25', 5],
      [102, '2026-09-26', '2026-10-16', 21],
      [103, '2026-10-17', '2026-10-30', 14],
    ]);
    // La etapa sin responsable cae en el del proyecto.
    expect(r.etapas.map((e) => e.responsableId)).toEqual([4, 3, 3]);
    expect(r.etapas.every((e) => e.sugerida)).toBe(true);
  });

  it('no sugiere lo cumplido ni lo que ya tiene actividad', async () => {
    const p = proyecto({
      activities: [
        {
          id: 9,
          anNumber: 'AN-0009',
          titulo: 'Levantamiento',
          estatus: 'En Proceso',
          branchNumber: null,
          responsableId: 4,
          projectMilestoneId: 101,
          periodoInicio: d('2026-09-21'),
          periodoFin: d('2026-09-25'),
        },
        // Cancelada: no cuenta, la etapa se puede volver a programar.
        {
          id: 10,
          anNumber: 'AN-0010',
          titulo: 'Entrega',
          estatus: 'Cancelada',
          branchNumber: null,
          responsableId: 3,
          projectMilestoneId: 103,
          periodoInicio: null,
          periodoFin: null,
        },
      ],
    });
    p.milestones[1].status = 'CUMPLIDO';
    const { service } = build(p);
    const r = await service.propuesta(7, 1);
    expect(r.etapas.map((e) => e.sugerida)).toEqual([false, false, true]);
    expect(r.etapas[0].programadas[0]).toMatchObject({ anNumber: 'AN-0009', periodo: { inicio: '2026-09-21', dias: 5 } });
    expect(r.etapas[2].programadas).toEqual([]);
  });

  it('no sugiere una etapa cuyos días ya pasaron todos, y dice qué día es hoy (día de México)', async () => {
    // 01-10 a las 20:00 en México = 02-10 02:00 UTC: el día de México sigue siendo el 01.
    jest.setSystemTime(new Date('2026-10-02T02:00:00Z'));
    const { service } = build();
    const r = await service.propuesta(7, 1);
    expect(r.proyecto.hoy).toBe('2026-10-01');
    // Levantamiento 21-25/09: pasó entero. Instalación 26/09-16/10: le quedan días. Entrega: futura.
    expect(r.etapas.map((e) => e.sugerida)).toEqual([false, true, true]);
  });
});

describe('programar actividades', () => {
  it('crea una por día de trabajo de cada etapa, reusando la creación normal, y suma el apoyo', async () => {
    const { service, activities, team, proyectos, notifications } = build();
    const r = await service.programar(
      7,
      {
        etapas: [
          { hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 },
          { hitoId: 102, inicio: '2026-09-26', fin: '2026-10-16', responsableId: 5, apoyoIds: [6, 5, 6] },
        ],
      },
      { id: 3 },
      1,
    );
    // Lunes a viernes: 5 días de la primera etapa y 15 de la segunda (del sábado 26-09 al viernes 16-10).
    expect(activities.create).toHaveBeenCalledTimes(20);
    expect(activities.create.mock.calls[0][0]).toMatchObject({
      titulo: 'CCTV Plaza Norte — Levantamiento · día 1 de 5',
      projectId: 7,
      clientId: 11,
      coreKind: 'proyecto',
      creadoPorId: 3,
      responsableId: 4,
      periodoInicio: '2026-09-21',
      periodoFin: '2026-09-21',
      serieClave: 'proy-7-e101',
      serieDia: 1,
      serieTotal: 5,
      tiempoEstimadoMin: 420,
      projectMilestoneId: 101,
    });
    expect(activities.create.mock.calls[0][1]).toBe(1);
    // Sin aviso por actividad y con el tiempo fijo: ni 20 notificaciones ni 20 llamadas a la IA.
    expect(activities.create.mock.calls[0][2]).toEqual({ sinAviso: true, tiempoFijoMin: 420 });
    // Cada actividad es de un solo día.
    expect(activities.create.mock.calls.every((c) => c[0].periodoInicio === c[0].periodoFin)).toBe(true);
    expect(activities.create.mock.calls.slice(5).map((c) => c[0].periodoInicio)).toEqual([
      '2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02',
      '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09',
      '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16',
    ]);
    // El responsable no se suma dos veces como apoyo, ni el apoyo repetido: una vez por día de su etapa.
    expect(team.addMember).toHaveBeenCalledTimes(15);
    expect(team.addMember).toHaveBeenCalledWith(46, { userId: 6, rol: 'TECNICO' }, 1, 3, { sinAviso: true });
    expect(proyectos.assertAlcanzaA).toHaveBeenCalledWith({ id: 3 }, [4, 5, 6]);
    expect(r.creadas.map((c) => c.hitoId)).toEqual([...Array(5).fill(101), ...Array(15).fill(102)]);
    expect(r.creadas.every((c) => c.periodo?.dias === 1)).toBe(true);
    expect(r.omitidas).toEqual([]);
    expect(r.fallidas).toEqual([]);
    // Un solo aviso por persona, con su cuenta.
    expect(notifications.createNotification.mock.calls.map((c) => [c[0].userId, c[0].title])).toEqual([
      [4, 'Te programaron 5 actividades del proyecto «CCTV Plaza Norte»'],
      [5, 'Te programaron 15 actividades del proyecto «CCTV Plaza Norte»'],
      [6, 'Te programaron 15 actividades del proyecto «CCTV Plaza Norte»'],
    ]);
  });

  it('una etapa de un día no lleva serie ni sufijo, y quien programa no se avisa a sí mismo', async () => {
    const { service, activities, notifications } = build();
    await service.programar(7, { etapas: [{ hitoId: 103, inicio: '2026-10-30', fin: '2026-10-30', responsableId: 3 }] }, { id: 3 }, 1);
    expect(activities.create).toHaveBeenCalledTimes(1);
    expect(activities.create.mock.calls[0][0].titulo).toBe('CCTV Plaza Norte — Entrega');
    expect(activities.create.mock.calls[0][0].serieClave).toBeUndefined();
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('si un día falla, los demás se crean y el reintento completa solo lo que faltó', async () => {
    const primera = build();
    primera.activities.create.mockImplementationOnce(() => Promise.reject(new BadRequestException('El técnico ya tiene el día lleno')));
    const etapas = [{ hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 }];
    const r = await primera.service.programar(7, { etapas }, { id: 3 }, 1);
    expect(r.creadas).toHaveLength(4);
    expect(r.fallidas).toEqual([{ hitoId: 101, sitio: null, dia: '2026-09-21', motivo: 'El técnico ya tiene el día lleno' }]);

    // Segunda vuelta: ya existen los cuatro días que sí se crearon.
    const yaHechas = primera.activities.create.mock.calls.slice(1).map((c, i) => ({
      id: 50 + i, anNumber: `AN-005${i}`, titulo: c[0].titulo, estatus: 'Pendiente', branchNumber: null, responsableId: 4,
      projectMilestoneId: 101, periodoInicio: d(c[0].periodoInicio as string), periodoFin: d(c[0].periodoFin as string),
    }));
    const segunda = build(proyecto({ activities: yaHechas }));
    const r2 = await segunda.service.programar(7, { etapas }, { id: 3 }, 1);
    expect(segunda.activities.create).toHaveBeenCalledTimes(1);
    expect(segunda.activities.create.mock.calls[0][0]).toMatchObject({ periodoInicio: '2026-09-21', serieDia: 1, serieTotal: 5 });
    expect(r2.omitidas).toEqual([{ hitoId: 101, sitio: null, motivo: 'Ya tenía 4 de 5 días', activityId: 50 }]);

    // Un error que no es de validación no enseña su texto.
    const rota = build();
    rota.activities.create.mockImplementationOnce(() => Promise.reject(new Error('connection refused 10.0.0.5')));
    const r3 = await rota.service.programar(7, { etapas }, { id: 3 }, 1);
    expect(r3.fallidas[0].motivo).toBe('No se pudo crear');
  });

  it('el tope de 200 se cuenta por día y antes de crear nada', async () => {
    const { service, activities } = build(proyecto({ siteCount: 20 }));
    await expect(
      service.programar(7, { porSitio: true, etapas: [{ hitoId: 102, inicio: '2026-09-26', fin: '2026-10-16', responsableId: 5 }] }, { id: 3 }, 1),
    ).rejects.toThrow('Serían 300 actividades (15 días × 20 sitios en 1 etapa); el tope por programación es 200. Programa por tramos.');
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('por sitio: una por día × sucursal', async () => {
    const { service, activities } = build(proyecto({ siteCount: 3 }));
    const r = await service.programar(
      7,
      { porSitio: true, etapas: [{ hitoId: 102, inicio: '2026-10-15', fin: '2026-10-16', responsableId: 5 }] },
      { id: 3 },
      1,
    );
    expect(r.creadas).toHaveLength(6);
    expect(activities.create.mock.calls.map((c) => [c[0].branchNumber, c[0].titulo, c[0].serieClave])).toEqual([
      ['1', 'CCTV Plaza Norte — Instalación · Sucursal 1 · día 1 de 2', 'proy-7-e102-s1'],
      ['1', 'CCTV Plaza Norte — Instalación · Sucursal 1 · día 2 de 2', 'proy-7-e102-s1'],
      ['2', 'CCTV Plaza Norte — Instalación · Sucursal 2 · día 1 de 2', 'proy-7-e102-s2'],
      ['2', 'CCTV Plaza Norte — Instalación · Sucursal 2 · día 2 de 2', 'proy-7-e102-s2'],
      ['3', 'CCTV Plaza Norte — Instalación · Sucursal 3 · día 1 de 2', 'proy-7-e102-s3'],
      ['3', 'CCTV Plaza Norte — Instalación · Sucursal 3 · día 2 de 2', 'proy-7-e102-s3'],
    ]);
  });

  it('no duplica lo que ya está programado', async () => {
    const p = proyecto({
      activities: [
        {
          id: 9,
          anNumber: 'AN-0009',
          titulo: 'Levantamiento',
          estatus: 'Pendiente',
          branchNumber: null,
          responsableId: 4,
          projectMilestoneId: 101,
          periodoInicio: d('2026-09-21'),
          periodoFin: d('2026-09-25'),
        },
      ],
    });
    const { service, activities } = build(p);
    const r = await service.programar(
      7,
      { etapas: [{ hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 }] },
      { id: 3 },
      1,
    );
    expect(activities.create).not.toHaveBeenCalled();
    expect(r.omitidas).toEqual([
      { hitoId: 101, sitio: null, motivo: 'Ya tiene la actividad AN-0009', activityId: 9 },
    ]);
  });

  it('valida todo antes de crear la primera', async () => {
    const { service, activities } = build();
    await expect(
      service.programar(
        7,
        {
          etapas: [
            { hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 },
            { hitoId: 102, inicio: '2026-10-16', fin: '2026-09-26', responsableId: 5 },
          ],
        },
        { id: 3 },
        1,
      ),
    ).rejects.toThrow('Etapa «Instalación»: El día de fin no puede ser anterior al día de inicio');
    await expect(
      service.programar(7, { etapas: [{ hitoId: 999, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 }] }, { id: 3 }, 1),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.programar(
        7,
        {
          etapas: [
            { hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 },
            { hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 },
          ],
        },
        { id: 3 },
        1,
      ),
    ).rejects.toThrow('viene dos veces');
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('rechaza personas inactivas y proyectos cancelados', async () => {
    const { service, activities } = build(proyecto(), [3, 4]);
    await expect(
      service.programar(7, { etapas: [{ hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 99 }] }, { id: 3 }, 1),
    ).rejects.toThrow('ya no está activa');

    const cancelado = build(proyecto({ status: 'CANCELLED' }));
    await expect(
      cancelado.service.programar(
        7,
        { etapas: [{ hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 }] },
        { id: 3 },
        1,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(activities.create).not.toHaveBeenCalled();
  });
});

describe('programar actividades · días que ya pasaron', () => {
  const etapa101 = [{ hitoId: 101, inicio: '2026-09-21', fin: '2026-09-25', responsableId: 4 }];

  it.each([
    ['mediodía del miércoles 23-09', '2026-09-23T18:00:00Z'],
    // 21:00 del 23 en México ya es 24 en UTC: «hoy» es el día de México, no el del servidor.
    ['21:00 del 23-09 en México (ya es 24 en UTC)', '2026-09-24T03:00:00Z'],
  ])('no crea los días anteriores a hoy y los informa: %s', async (_caso, ahora) => {
    jest.setSystemTime(new Date(ahora));
    const { service, activities } = build();
    const r = await service.programar(7, { etapas: etapa101 }, { id: 3 }, 1);
    // Hoy cuenta: del 23 al 25 son 3 de los 5 días; el 21 y el 22 ya pasaron.
    expect(activities.create.mock.calls.map((c) => c[0].periodoInicio)).toEqual(['2026-09-23', '2026-09-24', '2026-09-25']);
    // El título y la serie siguen contando la etapa completa («día 3 de 5»), igual que en una corrida anterior.
    expect(activities.create.mock.calls[0][0]).toMatchObject({ titulo: 'CCTV Plaza Norte — Levantamiento · día 3 de 5', serieDia: 3, serieTotal: 5 });
    expect(r.creadas).toHaveLength(3);
    expect(r.omitidas).toEqual([{ hitoId: 101, sitio: null, motivo: '2 días ya pasaron', activityId: null }]);
    expect(r.fallidas).toEqual([]);
  });

  it('un solo día pasado se dice en singular y va una entrada por etapa y sitio', async () => {
    jest.setSystemTime(new Date('2026-09-23T18:00:00Z'));
    const { service, activities } = build(proyecto({ siteCount: 2 }));
    const r = await service.programar(
      7,
      { porSitio: true, etapas: [{ hitoId: 101, inicio: '2026-09-22', fin: '2026-09-23', responsableId: 4 }] },
      { id: 3 },
      1,
    );
    expect(activities.create).toHaveBeenCalledTimes(2);
    expect(r.omitidas).toEqual([
      { hitoId: 101, sitio: '1', motivo: '1 día ya pasó', activityId: null },
      { hitoId: 101, sitio: '2', motivo: '1 día ya pasó', activityId: null },
    ]);
  });

  it('si todo lo elegido ya pasó, responde 400 con qué hacer y no crea nada', async () => {
    jest.setSystemTime(new Date('2026-10-01T18:00:00Z'));
    const { service, activities } = build();
    const intento = service.programar(7, { etapas: etapa101 }, { id: 3 }, 1);
    await expect(intento).rejects.toBeInstanceOf(BadRequestException);
    await expect(intento).rejects.toThrow('Mueve las fechas: todo lo elegido ya pasó');
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('si solo una etapa ya pasó, las demás se crean y la pasada se informa', async () => {
    jest.setSystemTime(new Date('2026-09-28T18:00:00Z'));
    const { service, activities } = build();
    const r = await service.programar(
      7,
      {
        etapas: [
          etapa101[0],
          { hitoId: 103, inicio: '2026-10-29', fin: '2026-10-30', responsableId: 3 },
        ],
      },
      { id: 3 },
      1,
    );
    expect(activities.create.mock.calls.map((c) => [c[0].projectMilestoneId, c[0].periodoInicio])).toEqual([
      [103, '2026-10-29'],
      [103, '2026-10-30'],
    ]);
    expect(r.omitidas).toEqual([{ hitoId: 101, sitio: null, motivo: '5 días ya pasaron', activityId: null }]);
  });

  it('el tope de 200 se cuenta después de quitar los pasados', async () => {
    // Del 26-09 al 16-10 son 15 días de trabajo; con 20 sitios serían 300.
    const etapas = [{ hitoId: 102, inicio: '2026-09-26', fin: '2026-10-16', responsableId: 5 }];
    // Desde el lunes 05-10 quedan 10 días × 20 sitios = 200: cabe justo.
    jest.setSystemTime(new Date('2026-10-05T18:00:00Z'));
    const cabe = build(proyecto({ siteCount: 20 }));
    const r = await cabe.service.programar(7, { porSitio: true, etapas }, { id: 3 }, 1);
    expect(cabe.activities.create).toHaveBeenCalledTimes(200);
    expect(r.omitidas.filter((o) => o.motivo === '5 días ya pasaron')).toHaveLength(20);

    // Desde el viernes 02-10 quedan 11 días × 20 = 220: se pasa.
    jest.setSystemTime(new Date('2026-10-02T18:00:00Z'));
    const noCabe = build(proyecto({ siteCount: 20 }));
    await expect(noCabe.service.programar(7, { porSitio: true, etapas }, { id: 3 }, 1)).rejects.toThrow(
      'Serían 220 actividades (11 días × 20 sitios en 1 etapa)',
    );
    expect(noCabe.activities.create).not.toHaveBeenCalled();
  });

  it('un día que ya pasó no se cuenta como cubierto ni como ya programado', async () => {
    // La actividad vieja cubre del 21 al 25; hoy es el 23: solo se reporta lo que pasó, no «ya tenía».
    jest.setSystemTime(new Date('2026-09-23T18:00:00Z'));
    const p = proyecto({
      activities: [
        {
          id: 9, anNumber: 'AN-0009', titulo: 'Levantamiento', estatus: 'Pendiente', branchNumber: null, responsableId: 4,
          projectMilestoneId: 101, periodoInicio: d('2026-09-21'), periodoFin: d('2026-09-25'),
        },
      ],
    });
    const { service, activities } = build(p);
    const r = await service.programar(7, { etapas: etapa101 }, { id: 3 }, 1);
    expect(activities.create).not.toHaveBeenCalled();
    expect(r.omitidas).toEqual([
      { hitoId: 101, sitio: null, motivo: '2 días ya pasaron', activityId: null },
      { hitoId: 101, sitio: null, motivo: 'Ya tiene la actividad AN-0009', activityId: 9 },
    ]);
  });
});

describe('programar actividades · dos peticiones a la vez', () => {
  const etapa = [{ hitoId: 103, inicio: '2026-10-30', fin: '2026-10-30', responsableId: 3 }];

  it('la segunda recibe 409 mientras corre la primera, y el candado se libera al terminar', async () => {
    const { service, activities } = build();
    const original = activities.create.getMockImplementation() as (dto: Record<string, unknown>) => Promise<any>;
    let soltar!: () => void;
    const detenida = new Promise<void>((resolver) => {
      soltar = resolver;
    });
    activities.create.mockImplementationOnce(async (dto: Record<string, unknown>) => {
      await detenida;
      return original(dto);
    });

    const primera = service.programar(7, { etapas: etapa }, { id: 3 }, 1);
    const segunda = service.programar(7, { etapas: etapa }, { id: 3 }, 1);
    await expect(segunda).rejects.toBeInstanceOf(ConflictException);
    await expect(segunda).rejects.toThrow('Ya se están programando las actividades de este proyecto');

    soltar();
    await expect(primera).resolves.toMatchObject({ creadas: [expect.objectContaining({ hitoId: 103 })] });
    // Ya terminó: otra programación puede entrar.
    await expect(service.programar(7, { etapas: etapa }, { id: 3 }, 1)).resolves.toBeDefined();
    expect(activities.create).toHaveBeenCalledTimes(2);
  });

  it('el candado también se libera cuando la programación falla antes de crear', async () => {
    const { service, activities } = build();
    await expect(
      service.programar(7, { etapas: [{ hitoId: 999, inicio: '2026-10-30', fin: '2026-10-30', responsableId: 3 }] }, { id: 3 }, 1),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.programar(7, { etapas: etapa }, { id: 3 }, 1)).resolves.toBeDefined();
    expect(activities.create).toHaveBeenCalledTimes(1);
  });
});

describe('programar actividades · fallas al sumar el apoyo', () => {
  const etapa = [{ hitoId: 103, inicio: '2026-10-30', fin: '2026-10-30', responsableId: 4, apoyoIds: [5, 6] }];

  it('la actividad ya existe: va en creadas, no en fallidas, y el apoyo que falló se lista aparte', async () => {
    const { service, team, notifications } = build();
    team.addMember.mockRejectedValueOnce(new NotFoundException('El usuario ya no está activo'));
    const r = await service.programar(7, { etapas: etapa }, { id: 3 }, 1);
    expect(r.creadas.map((c) => c.id)).toEqual([41]);
    expect(r.fallidas).toEqual([]);
    expect(r.apoyosFallidos).toEqual([{ activityId: 41, userId: 5, motivo: 'El usuario ya no está activo' }]);
    // El segundo apoyo sí se sumó (un fallo no corta a los demás) y el aviso solo llega a quien quedó en la actividad.
    expect(team.addMember).toHaveBeenCalledTimes(2);
    expect(notifications.createNotification.mock.calls.map((c) => c[0].userId).sort()).toEqual([4, 6]);
  });

  it('un error que no es de validación no enseña su texto', async () => {
    const { service, team } = build();
    team.addMember.mockRejectedValueOnce(new Error('connection refused 10.0.0.5'));
    const r = await service.programar(7, { etapas: etapa }, { id: 3 }, 1);
    expect(r.apoyosFallidos).toEqual([{ activityId: 41, userId: 5, motivo: 'No se pudo sumar' }]);
    expect(r.creadas).toHaveLength(1);
  });

  it('sin fallos, apoyosFallidos viene vacío', async () => {
    const { service } = build();
    const r = await service.programar(7, { etapas: etapa }, { id: 3 }, 1);
    expect(r.apoyosFallidos).toEqual([]);
  });

  it('un festivo de ley no genera actividad y se dice cuál fue', async () => {
    const { service, activities } = build();
    // El 16-11-2026 (tercer lunes) es descanso obligatorio.
    const r = await service.programar(7, { etapas: [{ hitoId: 101, inicio: '2026-11-16', fin: '2026-11-17', responsableId: 4 }] }, { id: 3 }, 1);
    expect(activities.create).toHaveBeenCalledTimes(1);
    expect(activities.create.mock.calls[0][0]).toMatchObject({ periodoInicio: '2026-11-17' });
    expect(r.omitidas).toEqual([expect.objectContaining({ hitoId: 101, motivo: expect.stringMatching(/^No se labora: .*\(16\/11\)$/) })]);
  });
});
