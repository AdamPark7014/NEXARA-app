import { EdicionSimultaneaError } from '../common/edicion-simultanea/edicion-simultanea';
import { ActivitiesService, SELECT_ACTIVIDAD_ANTES } from './activities.service';

/**
 * Edición simultánea de una actividad (`PATCH /activities/:id`): `versionEsperada` es el `updatedAt` que cargó quien
 * edita. Sin el campo todo es como hoy; con la regla en aprendizaje solo se cuenta; con la regla activa un choque da
 * 409 y no escribe. El campo nunca llega a la base.
 *
 * OJO: la tabla `Activity` NO tiene `updatedAt` (ni en el esquema ni en producción). Hoy `update` no lee versión y la
 * guardia no actúa (primer bloque). Los demás bloques usan una actividad que SÍ trae `updatedAt`, como será cuando la
 * tabla lo tenga: prueban que el cableado ya está listo.
 */
const JEFE = 1;
const ANA = 2;
const T0 = new Date('2026-11-29T10:00:00.000Z');
const T1 = new Date('2026-11-29T10:05:00.250Z');
const VIEJA = '2026-11-29T09:00:00.000Z';
const MOTIVO = 'El cliente ya no lo necesita';

const FILA_INICIAL: Record<string, unknown> = {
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
};

type Modo = 'apagada' | 'aprendizaje' | 'activa';

/**
 * `conVersion`: la actividad trae `updatedAt` (cuando la tabla lo tenga). La base de mentiras se porta como la de
 * verdad: un `update` con `updatedAt` en el `where` solo escribe si la fila sigue en esa versión (si no, contesta
 * `null`, como el filtro de empresa), y cada escritura sube la versión a T1.
 */
function armar(opciones: { modo?: Modo | null; conVersion?: boolean } = {}) {
  const { modo = 'aprendizaje', conVersion = true } = opciones;
  const fila: Record<string, unknown> = { ...FILA_INICIAL, ...(conVersion ? { updatedAt: T0 } : {}) };
  const findFirst = jest.fn((args: { select?: Record<string, unknown> }) => {
    if (!args.select) return Promise.resolve({ ...fila });
    if ('assignees' in args.select) return Promise.resolve({ ...fila, assignees: [] });
    // Como Prisma: solo las columnas del select. Cuando la tabla tenga `updatedAt`, el select lo pedirá.
    const columnas = [...Object.keys(args.select), ...(conVersion ? ['updatedAt'] : [])];
    return Promise.resolve(Object.fromEntries(columnas.map((k) => [k, fila[k]])));
  });
  const update = jest.fn((args: { where: { id: number; updatedAt?: Date }; data: Record<string, unknown> }) => {
    if (args.where.updatedAt && args.where.updatedAt.getTime() !== (fila['updatedAt'] as Date | undefined)?.getTime()) return Promise.resolve(null);
    Object.assign(fila, args.data, conVersion ? { updatedAt: T1 } : {});
    return Promise.resolve({ ...fila, responsable: { id: ANA, nombre: 'Ana' } });
  });
  const prisma = {
    activity: { findFirst, update },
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
  const expediente = {
    registrar: jest.fn().mockResolvedValue(1),
    historial: jest.fn().mockResolvedValue({ entradas: [] }),
  };
  const reglas =
    modo === null
      ? undefined
      : { decidir: jest.fn(async (_c: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })) };
  const service = new ActivitiesService(
    prisma as never,
    avisos as never,
    eventos as never,
    undefined,
    undefined,
    undefined,
    undefined,
    expediente as never,
    reglas as never,
  );
  return { service, prisma, update, findFirst, expediente, reglas, eventos, fila };
}

describe('actividades · edición simultánea con la tabla de hoy (sin updatedAt)', () => {
  it('versionEsperada se ignora: no se consulta la regla y la escritura es la de siempre', async () => {
    const { service, update, reglas } = armar({ modo: 'activa', conVersion: false });
    await service.update(5, { titulo: 'Nuevo', versionEsperada: VIEJA } as never, { id: JEFE }, 1);
    expect(reglas!.decidir).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0].where).toEqual({ id: 5 });
    // Sin tipo guardado, al editar se le pone el suyo (modelo único, 19-12-2026); lo demás, igual que siempre.
    expect(update.mock.calls[0][0].data).toEqual({ titulo: 'Nuevo', tipoClave: expect.any(String) });
  });

  it('el select de lo que se lee antes de editar sigue siendo el de siempre', async () => {
    const { service, findFirst } = armar({ modo: 'activa', conVersion: false });
    await service.update(5, { titulo: 'Nuevo' } as never, { id: JEFE }, 1);
    expect(findFirst.mock.calls[0][0].select).toBe(SELECT_ACTIVIDAD_ANTES);
    expect(SELECT_ACTIVIDAD_ANTES).not.toHaveProperty('updatedAt');
  });
});

describe('actividades · edición simultánea (cuando la actividad trae updatedAt)', () => {
  it('sin versionEsperada (apps viejas): la escritura es la de hoy y la regla ni se consulta', async () => {
    for (const modo of ['aprendizaje', 'activa'] as const) {
      const { service, update, reglas } = armar({ modo });
      await service.update(5, { titulo: 'Nuevo' } as never, { id: JEFE }, 1);
      expect(update.mock.calls[0][0].where).toEqual({ id: 5 });
      expect(reglas!.decidir).not.toHaveBeenCalled();
    }
  });

  it('sin la regla inyectada tampoco comprueba, aunque llegue el campo', async () => {
    const { service, update } = armar({ modo: null });
    await service.update(5, { titulo: 'Nuevo', versionEsperada: VIEJA } as never, { id: JEFE }, 1);
    expect(update.mock.calls[0][0].where).toEqual({ id: 5 });
  });

  it('versión igual: pasa; en aprendizaje la escritura no cambia y se cuenta «sin choque»', async () => {
    const { service, update, reglas } = armar({ modo: 'aprendizaje' });
    await service.update(5, { titulo: 'Nuevo', versionEsperada: T0.toISOString() } as never, { id: JEFE }, 1);
    expect(update.mock.calls[0][0].where).toEqual({ id: 5 });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 1, chocaria: false });
  });

  it('versión igual con la regla activa: pasa, y la escritura exige la versión que se leyó', async () => {
    const { service, update } = armar({ modo: 'activa' });
    const actividad = await service.update(5, { titulo: 'Nuevo', versionEsperada: T0.toISOString() } as never, { id: JEFE }, 1);
    expect(update.mock.calls[0][0].where).toEqual({ id: 5, updatedAt: T0 });
    expect(actividad).toMatchObject({ titulo: 'Nuevo', updatedAt: T1 });
  });

  it('versión distinta en aprendizaje: la edición pasa igual que hoy y el choque se cuenta', async () => {
    const { service, update, reglas } = armar({ modo: 'aprendizaje' });
    await service.update(5, { titulo: 'Nuevo', versionEsperada: VIEJA } as never, { id: JEFE }, 1);
    expect(update.mock.calls[0][0].where).toEqual({ id: 5 });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 1, chocaria: true });
  });

  it('versión distinta con la regla activa: 409 con el cuerpo del contrato, y no se escribe ni se avisa nada', async () => {
    const { service, update, expediente, eventos } = armar({ modo: 'activa' });
    expediente.historial.mockResolvedValue({ entradas: [{ at: new Date(T0.getTime() + 400).toISOString(), clase: 'cambio', autor: { id: 7, nombre: 'Luis' } }] });
    const falla = await service.update(5, { titulo: 'Nuevo', versionEsperada: VIEJA } as never, { id: JEFE }, 1).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.getStatus()).toBe(409);
    expect(falla.cuerpo).toEqual({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      actual: { updatedAt: T0.toISOString(), cambiadoPor: { id: 7, nombre: 'Luis' } },
    });
    expect(expediente.historial).toHaveBeenCalledWith('Activity', 5, 1, 20);
    expect(update).not.toHaveBeenCalled();
    expect(eventos.publishEntityLifecycle).not.toHaveBeenCalled();
    expect(expediente.registrar).not.toHaveBeenCalled();
  });

  it('el choque se avisa ANTES de cancelar: editar a «Cancelada» sobre una versión vieja no cancela nada', async () => {
    const { service, update, fila } = armar({ modo: 'activa' });
    const cancelar = jest.spyOn(service, 'cancel');
    await expect(
      service.update(5, { estatus: 'Cancelada', cancelReason: MOTIVO, versionEsperada: VIEJA } as never, { id: JEFE }, 1),
    ).rejects.toBeInstanceOf(EdicionSimultaneaError);
    expect(cancelar).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(fila['estatus']).toBe('Pendiente');
  });

  it('cancelar y editar otro campo con la regla activa: cancelar ya cambió la fila, así que la escritura final no exige la versión de antes', async () => {
    const { service, update } = armar({ modo: 'activa' });
    // El `cancel` de verdad escribe y sube la versión; el `update` final no puede exigir T0.
    await service.update(5, { estatus: 'Cancelada', cancelReason: MOTIVO, titulo: 'Nuevo', versionEsperada: T0.toISOString() } as never, { id: JEFE }, 1);
    const escrituras = update.mock.calls.map(([a]) => a.where);
    expect(escrituras.length).toBe(2);
    expect(escrituras.at(-1)).toEqual({ id: 5 });
  });

  it('un 403 manda sobre el 409: quien no puede cambiar el tiempo no se entera de que alguien más lo cambió', async () => {
    const { service, update } = armar({ modo: 'activa' });
    await expect(
      service.update(5, { tiempoEstimadoMin: 120, estandarCambiadoMotivo: 'más largo', versionEsperada: VIEJA } as never, { id: ANA }, 1),
    ).rejects.toMatchObject({ status: 403 });
    expect(update).not.toHaveBeenCalled();
  });

  it('con la regla activa, si alguien guardó entre la lectura y la escritura (la escritura no encuentra la versión): 409', async () => {
    const { service, update, fila } = armar({ modo: 'activa' });
    // Entre la lectura y la escritura otra persona guarda: la fila ya está en T1 cuando llega el `where` con T0.
    update.mockImplementationOnce(() => {
      fila['updatedAt'] = T1;
      return Promise.resolve(null);
    });
    const falla = await service.update(5, { titulo: 'Nuevo', versionEsperada: T0.toISOString() } as never, { id: JEFE }, 1).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.cuerpo.actual.updatedAt).toBe(T1.toISOString());
  });

  it('`versionEsperada` nunca llega a la base, con o sin choque, en cualquier modo', async () => {
    for (const modo of ['apagada', 'aprendizaje', 'activa'] as const) {
      for (const conVersion of [true, false]) {
        for (const version of [T0.toISOString(), VIEJA, 'basura', null]) {
          const { service, update } = armar({ modo, conVersion });
          await service.update(5, { titulo: 'Nuevo', versionEsperada: version } as never, { id: JEFE }, 1).catch(() => undefined);
          for (const [args] of update.mock.calls) expect(args.data).not.toHaveProperty('versionEsperada');
        }
      }
    }
  });

  it('el campo no cuenta como un cambio de tiempo o de entrega (no pide ser superior)', async () => {
    const { service, update } = armar({ modo: 'aprendizaje' });
    await service.update(5, { prioridad: 'BAJA', versionEsperada: T0.toISOString() } as never, { id: ANA }, 1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0].data).toEqual({ prioridad: 'BAJA' });
  });
});
