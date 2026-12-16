import { TeamBoardService } from './team-board.service';

/**
 * Puntos 6.2 y 6.3 (Adam, 13-12-2026): «así como son las actividades de tipo de campo… pues están las comerciales o
 * las que son de oficina. Hay que separar esto, pero por proyecto, por servicio». El tablero dice de cada actividad
 * si es de campo o administrativa y en qué vertiente vive; la pantalla solo filtra.
 */
const AHORA = new Date('2026-12-16T18:00:00.000Z');

const LUIS = { id: 7, nombre: 'Luis', email: 'direccion.operaciones@nexara.com.mx', avatarUrl: null, puesto: 'Supervisor', managerId: 1 };
const DANIELA = { id: 13, nombre: 'Daniela', email: 'daniela@nexara.com.mx', avatarUrl: null, puesto: 'Administración', managerId: 7 };

function actividad(over: Record<string, unknown> = {}) {
  return {
    id: 1,
    anNumber: 'AN-0001',
    titulo: 'Instalar cámaras',
    estatus: 'Pendiente',
    prioridad: 'MEDIA',
    fechaMaxima: new Date('2026-12-17T18:00:00.000Z'),
    projectId: null,
    clientId: null,
    cotizacionId: null,
    cctvDisenoId: null,
    project: null,
    client: null,
    responsableId: 13,
    fechaAsignacion: new Date('2026-12-16T15:00:00.000Z'),
    fechaInicio: new Date('2026-12-16T15:00:00.000Z'),
    fechaFinalizacion: null,
    periodoInicio: null,
    periodoFin: null,
    coreKind: 'obra',
    assignmentCharge: 'ejecucion',
    deletedAt: null,
    cancelledAt: null,
    tiempoEstimadoMin: null,
    assignees: [],
    activityEvidences: [],
    ...over,
  };
}

const fila = (act: ReturnType<typeof actividad>, over: Record<string, unknown> = {}) => ({
  userId: 13, rol: 'LEAD', retiradoAt: null, horasPlan: null, indicaciones: null, inicioRealAt: null, finRealAt: null,
  asignadoPor: { id: 7, nombre: 'Luis' }, activity: act, ...over,
});

function build(filas: unknown[]) {
  const prisma = {
    user: { findMany: jest.fn().mockResolvedValue([LUIS, DANIELA]) },
    activityAssignee: { findMany: jest.fn().mockResolvedValue(filas) },
    activity: { findMany: jest.fn().mockResolvedValue([]) },
    attendance: { findMany: jest.fn().mockResolvedValue([]) },
    lunchBreak: { findMany: jest.fn().mockResolvedValue([]) },
    locationTracking: { findMany: jest.fn().mockResolvedValue([]) },
    activityPeerRequest: { count: jest.fn().mockResolvedValue(0) },
  };
  return { service: new TeamBoardService(prisma as never), prisma };
}

const VIEWER = { id: 7, email: LUIS.email, roleKey: 'coord_operaciones' };

describe('el tablero dice clase y vertiente de cada actividad (6.2, 6.3)', () => {
  beforeEach(() => jest.useFakeTimers({ now: AHORA }));
  afterEach(() => jest.useRealTimers());

  it('cada actividad abierta trae si es de campo o administrativa, su vertiente y su lugar', async () => {
    const { service } = build([
      fila(actividad({ id: 1, anNumber: 'AN-0001', projectId: 3, project: { title: 'IPADE' } })),
      fila(actividad({ id: 2, anNumber: 'AN-0002', titulo: 'Cotizar CCTV', projectId: 3, project: { title: 'IPADE' }, cotizacionId: 9 })),
      fila(actividad({ id: 3, anNumber: 'AN-0003', titulo: 'Preventivo', coreKind: 'servicio', clientId: 5, client: { name: 'TaskUs' } })),
      fila(actividad({ id: 4, anNumber: 'AN-0004', titulo: 'Buscar licitaciones', coreKind: 'comercial' })),
      fila(actividad({ id: 5, anNumber: 'AN-0005', titulo: 'Armar planos', projectId: 3, project: { title: 'IPADE' }, cctvDisenoId: 40 })),
    ]);

    const board = await service.getBoard(VIEWER, 1);
    const abiertas = board.users.find((u) => u.id === 13)!.openActivities;
    const de = (folio: string) => {
      const a = abiertas.find((x) => x.anNumber === folio)!;
      return { clase: a.clase, vertiente: a.vertiente, lugar: a.lugar };
    };

    expect(de('AN-0001')).toEqual({ clase: 'campo', vertiente: 'PROYECTO', lugar: 'Proyecto IPADE' });
    expect(de('AN-0002')).toEqual({ clase: 'administrativa', vertiente: 'PROYECTO', lugar: 'Proyecto IPADE' });
    expect(de('AN-0003')).toEqual({ clase: 'campo', vertiente: 'SERVICIO', lugar: 'Servicio de TaskUs' });
    expect(de('AN-0004')).toEqual({ clase: 'administrativa', vertiente: 'OPERATIVO', lugar: 'Operativo' });
    expect(de('AN-0005')).toEqual({ clase: 'administrativa', vertiente: 'PROYECTO', lugar: 'Proyecto IPADE' });
  });

  it('pide a la base el proyecto, el cliente, la cotización y el plano de cada actividad', async () => {
    const { service, prisma } = build([fila(actividad())]);
    await service.getBoard(VIEWER, 1);

    const pedidos = (prisma.activityAssignee.findMany as jest.Mock).mock.calls.map((c) => c[0]?.include?.activity?.select).filter(Boolean);
    expect(pedidos.length).toBeGreaterThan(0);
    expect(pedidos[0]).toMatchObject({
      cotizacionId: true, cctvDisenoId: true, project: { select: { title: true } }, client: { select: { name: true } },
    });
  });

  it('las terminadas del periodo también dicen clase, vertiente y lugar', async () => {
    const cerrada = actividad({
      id: 6, anNumber: 'AN-0006', titulo: 'Cotizar acceso', estatus: 'Finalizada', cotizacionId: 4, clientId: 5, client: { name: 'TaskUs' },
      fechaFinalizacion: new Date('2026-12-16T17:00:00.000Z'),
    });
    const { service } = build([fila(cerrada, { finRealAt: new Date('2026-12-16T17:00:00.000Z') })]);

    const r = await service.getWorkflowActivities(VIEWER, 1, 'closed');

    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ clase: 'administrativa', vertiente: 'SERVICIO', lugar: 'Servicio de TaskUs' });
  });
});
