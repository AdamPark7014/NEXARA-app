import { diffSeguido } from '../common/expediente/expediente';
import { TIPOS_REGISTRO } from '../common/registros/tipos-registro';
import { ActivitiesService, CAMPOS_LEIDOS_ANTES, SELECT_ACTIVIDAD_ANTES } from './activities.service';

/**
 * Lo que `update` le entrega al expediente: el antes tiene que traer todos los campos seguidos (si no, su cambio no
 * se registra) y un mismo cambio de estatus no se cuenta dos veces cuando `update` delega en `cancel`.
 */
const JEFE = 1;
const ANA = 2;

const FILA_INICIAL = {
  id: 5,
  companyId: 1,
  estatus: 'Pendiente',
  responsableId: ANA,
  creadoPorId: JEFE,
  anNumber: 'AN-0005',
  titulo: 'Cotizar',
  prioridad: 'ALTA',
  projectId: 10,
  clientId: 20,
  fechaInicio: new Date('2026-11-30T16:00:00Z'),
  fechaMaxima: new Date('2026-11-30T17:00:00Z'),
  fechaEntregaEsperada: new Date('2026-11-30T17:00:00Z'),
  periodoInicio: null,
  periodoFin: null,
  tiempoEstimadoMin: 60,
  tiempoEstandarMin: 60,
  estandarDesglose: null,
  estandarCambiadoMotivo: null,
  complejidad: 'BASICA',
  unidades: null,
  destino: null,
  trasladoMin: null,
  trasladoModo: null,
  // Columnas que el `select` de `update` no pide: no deben llegar al antes.
  notasInternas: 'no se sigue',
  assignmentCharge: null,
};

function build() {
  // La base de mentiras recuerda lo que se le guarda, como la de verdad.
  const fila: Record<string, unknown> = { ...FILA_INICIAL };
  const findFirst = jest.fn((args: { select?: Record<string, unknown> }) => {
    if (!args.select) return Promise.resolve({ ...fila });
    // `loadActivityChain` pide además el equipo.
    if ('assignees' in args.select) return Promise.resolve({ ...fila, assignees: [] });
    // Como Prisma: solo las columnas del select.
    return Promise.resolve(Object.fromEntries(Object.keys(args.select).map((k) => [k, fila[k]])));
  });
  const update = jest.fn((args: { data: Record<string, unknown> }) => {
    Object.assign(fila, args.data);
    return Promise.resolve({ ...fila, responsable: { id: ANA, nombre: 'Ana' } });
  });
  const prisma = {
    activity: { findFirst, update },
    operationalProject: { findFirst: jest.fn().mockResolvedValue({ clientId: 21 }) },
    user: {
      findMany: jest.fn().mockResolvedValue([
        { id: JEFE, managerId: null, nombre: 'Jefe' },
        { id: ANA, managerId: JEFE, nombre: 'Ana' },
      ]),
    },
  };
  const avisos = {
    notifyActivityCancelled: jest.fn().mockResolvedValue(undefined),
    notifyActivityStarted: jest.fn().mockResolvedValue(undefined),
    notifyActivityMarkedFinished: jest.fn().mockResolvedValue(undefined),
  };
  const eventos = { publishEntityLifecycle: jest.fn() };
  const expediente = { registrar: jest.fn().mockResolvedValue(1) };
  const service = new ActivitiesService(prisma as never, avisos as never, eventos as never, undefined, undefined, undefined, undefined, expediente as never);
  /** Lo que habría quedado en el expediente en cada llamada. */
  const cambiosRegistrados = () =>
    expediente.registrar.mock.calls.map(([c]) => diffSeguido('Activity', c.antes, c.despues));
  return { service, findFirst, update, expediente, eventos, cambiosRegistrados };
}

const MOTIVO = 'El cliente ya no lo necesita';

describe('actividades · lo que se lee antes de editar cubre los campos seguidos', () => {
  it('todo campo seguido de Activity está en el select del antes', () => {
    const faltan = TIPOS_REGISTRO.Activity.camposSeguidos.filter((c) => !CAMPOS_LEIDOS_ANTES.includes(c));
    expect(faltan).toEqual([]);
  });

  it('`update` lee de verdad ese select', async () => {
    const { service, findFirst } = build();
    await service.update(5, { titulo: 'Nuevo' } as never, { id: JEFE }, 1);
    expect(findFirst.mock.calls[0][0].select).toBe(SELECT_ACTIVIDAD_ANTES);
  });

  it('un cambio de prioridad, de proyecto o de cliente queda en el expediente', async () => {
    const { service, cambiosRegistrados } = build();
    await service.update(5, { prioridad: 'BAJA', projectId: 11, clientId: 21 } as never, { id: JEFE }, 1);
    expect(cambiosRegistrados()).toEqual([
      {
        prioridad: { antes: 'ALTA', despues: 'BAJA' },
        projectId: { antes: 10, despues: 11 },
        clientId: { antes: 20, despues: 21 },
      },
    ]);
  });

  it('una columna que no se sigue no llega al expediente aunque se lea', async () => {
    const { service, expediente } = build();
    await service.update(5, { titulo: 'Nuevo' } as never, { id: JEFE }, 1);
    const antes = expediente.registrar.mock.calls[0][0].antes;
    expect(antes).not.toHaveProperty('notasInternas');
    expect(antes).toMatchObject({ titulo: 'Cotizar', prioridad: 'ALTA' });
  });
});

describe('actividades · cancelar editando el estatus no cuenta el cambio dos veces', () => {
  it('Cancelada más otro campo: el estatus se registra una vez (el de cancel) y el título en la edición', async () => {
    const { service, cambiosRegistrados, eventos } = build();
    await service.update(5, { estatus: 'Cancelada', cancelReason: MOTIVO, titulo: 'Nuevo' } as never, { id: JEFE }, 1);
    expect(cambiosRegistrados()).toEqual([
      { estatus: { antes: 'Pendiente', despues: 'Cancelada' } },
      { titulo: { antes: 'Cotizar', despues: 'Nuevo' } },
    ]);
    // La lógica de negocio no cambia: el evento de la edición sigue contando con el estatus que tenía antes de todo.
    const ultimo = eventos.publishEntityLifecycle.mock.calls.at(-1)![1];
    expect(ultimo.payload).toMatchObject({ estatus: 'Cancelada', prevEstatus: 'Pendiente', titulo: 'Nuevo' });
  });

  it('solo Cancelada: una sola fila, la de cancel', async () => {
    const { service, cambiosRegistrados } = build();
    await service.update(5, { estatus: 'Cancelada', cancelReason: MOTIVO } as never, { id: JEFE }, 1);
    expect(cambiosRegistrados()).toEqual([{ estatus: { antes: 'Pendiente', despues: 'Cancelada' } }]);
  });

  it('Cancelada más otro campo sobre una actividad que ya estaba cancelada: no hay cambio de estatus', async () => {
    const { service, update, cambiosRegistrados } = build();
    await service.cancel(5, MOTIVO, { id: JEFE }, 1);
    update.mockClear();
    await service.update(5, { estatus: 'Cancelada', titulo: 'Nuevo' } as never, { id: JEFE }, 1);
    // Fila 1: la cancelación directa. Fila 2: solo el título.
    expect(cambiosRegistrados()).toEqual([
      { estatus: { antes: 'Pendiente', despues: 'Cancelada' } },
      { titulo: { antes: 'Cotizar', despues: 'Nuevo' } },
    ]);
  });

  it('un cambio de estatus normal, sin cancelar, sí se registra', async () => {
    const { service, cambiosRegistrados } = build();
    await service.update(5, { estatus: 'En Proceso' } as never, { id: JEFE }, 1);
    expect(cambiosRegistrados()).toEqual([{ estatus: { antes: 'Pendiente', despues: 'En Proceso' } }]);
  });
});
