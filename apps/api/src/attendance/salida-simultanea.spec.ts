import { Prisma } from '@prisma/client';
import { AttendanceService } from './attendance.service.js';
import { PETICION_APP } from './peticion-de-app.testing.js';
import { workDateColumn } from '../common/time/workday.js';
import { runWithTenantScope } from '../prisma/prisma.service.js';

/**
 * Salida doble: dos salidas de la misma persona al mismo tiempo (doble toque, reintento de la cola, o su salida y el
 * cierre automático en el mismo instante) sumaban los minutos del día dos veces. De `AttendanceDay.totalMinutes` sale la
 * nómina. Ahora la jornada se cierra con `updateMany({ where: { id, isOpen: true } })`: solo una petición la cierra y
 * suma; la otra encuentra la jornada ya cerrada y no suma nada.
 *
 * Prisma es un doble en memoria con una jornada que de verdad se cierra una sola vez (`updateMany` compara y cambia como
 * lo hace Postgres con una sola sentencia). La carrera contra Postgres de verdad está en
 * `salida-simultanea.base.spec.ts` (se salta sin `NEXARA_PRUEBAS_URL`).
 *
 * Lo que fija, en este orden:
 *  1. UNA salida deja los minutos de siempre, al minuto, y escribe lo mismo que antes (solo cambia que cierra con
 *     `updateMany` y la condición `isOpen: true`).
 *  2. Dos salidas a la vez (cierre a medias, turno de noche, con y sin la regla `idempotencia_checada`) suman UNA vez.
 *  3. La salida de la persona y el cierre automático a la vez suman UNA vez, y el que pierde no avisa ni cierra relojes.
 */

const MIN = 60_000;
const EMPRESA = 7;
const ANA = 3;
const FOTO = 'data:image/jpeg;base64,AAAA';
const SALIDA = { type: 'salida' as const, photoBase64: FOTO, confirmada: true };
/** Martes 1-dic-2026, 15:00 en México. */
const MARTES_15H = new Date('2026-12-01T21:00:00Z');
const entradaEnMartes = (horasAntes: number) => new Date(MARTES_15H.getTime() - horasAntes * 60 * MIN);

type Fila = Record<string, any>;
const P2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });

let seq = 500;
const checada = (o: Fila): Fila => ({
  id: ++seq,
  userId: ANA,
  companyId: EMPRESA,
  type: 'entrada',
  clientCapturedAt: null,
  cierreAutomatico: false,
  photoUrl: null,
  validacion: 'OK',
  ...o,
  workDate: o.workDate ?? workDateColumn(o.timestamp),
});
const jornada = (o: Fila): Fila => ({ id: ++seq, userId: ANA, companyId: EMPRESA, totalMinutes: 0, isOpen: false, lastEntryAt: null, ...o });

/** ¿Esta fila cumple el `where`? Solo lo que usa el servicio; lo demás revienta para que se note. */
function cumple(fila: Fila, donde: Fila): boolean {
  return Object.entries(donde).every(([k, v]) => {
    if (k === 'OR') return (v as Fila[]).some((c) => cumple(fila, c));
    const x = fila[k];
    if (v instanceof Date) return x instanceof Date && x.getTime() === v.getTime();
    if (v && typeof v === 'object') {
      return Object.entries(v).every(([op, lim]) => {
        if (!(x instanceof Date) || !(lim instanceof Date)) return false;
        const a = x.getTime();
        const b = lim.getTime();
        if (op === 'gte') return a >= b;
        if (op === 'lte') return a <= b;
        if (op === 'gt') return a > b;
        if (op === 'lt') return a < b;
        throw new Error(`Operador no soportado por el doble: ${op}`);
      });
    }
    return x === v;
  });
}

function escenario(o: { filas: Fila[]; dias: Fila[]; conRegla?: boolean }) {
  const filas = [...o.filas];
  const dias = [...o.dias];
  const buscar = (fuente: Fila[]) => (args: Fila) => {
    const r = fuente.filter((f) => cumple(f, args.where ?? {}));
    if (args.orderBy?.timestamp) r.sort((a, b) => (args.orderBy.timestamp === 'desc' ? 1 : -1) * (b.timestamp.getTime() - a.timestamp.getTime()));
    if (args.orderBy?.date === 'desc') r.sort((a, b) => b.date.getTime() - a.date.getTime());
    const f = r[0];
    if (!f) return Promise.resolve(null);
    if (args.select) return Promise.resolve(Object.fromEntries(Object.keys(args.select).map((k) => [k, f[k]])));
    return Promise.resolve({ ...f, ...(args.include?.user ? { user: { id: f.userId, nombre: 'Ana' } } : {}) });
  };
  const prisma: any = {
    attendance: {
      // El índice único de la base: una entrada y una salida por persona y día.
      create: jest.fn(async (args: Fila) => {
        const d = args.data;
        if (filas.some((f) => f.companyId === d.companyId && f.userId === d.userId && f.type === d.type && f.workDate?.getTime() === d.workDate?.getTime())) {
          throw P2002;
        }
        const fila = checada({ ...d });
        filas.push(fila);
        return { ...fila, user: { id: d.userId, nombre: 'Ana' } };
      }),
      findFirst: jest.fn(buscar(filas)),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(async (args: Fila) => {
        const fila = filas.find((f) => f.id === args.where.id);
        if (fila) Object.assign(fila, args.data);
        return { ...fila, user: { id: ANA, nombre: 'Ana' } };
      }),
      delete: jest.fn().mockResolvedValue({}),
    },
    attendanceDay: {
      findFirst: jest.fn(buscar(dias)),
      findMany: jest.fn(async (args: Fila) => dias.filter((d) => cumple(d, args.where ?? {}))),
      // Como el de Postgres: si la jornada de esa fecha existe la cambia (`update`), si no la crea (`create`).
      upsert: jest.fn(async (args: Fila) => {
        const { date } = args.where.companyId_userId_date;
        const existente = dias.find((d) => d.date instanceof Date && d.date.getTime() === date.getTime());
        if (existente) {
          Object.assign(existente, args.update);
          return { ...existente };
        }
        const nueva = jornada({ date, isOpen: true, ...args.create });
        dias.push(nueva);
        return { ...nueva };
      }),
      update: jest.fn(),
      // Comparar y cambiar en un solo paso, como una sentencia UPDATE … WHERE de Postgres: sin `await` en medio.
      updateMany: jest.fn(async (args: Fila) => {
        const dia = dias.find((d) => cumple(d, args.where ?? {}));
        if (!dia) return { count: 0 };
        const { totalMinutes, ...resto } = args.data;
        Object.assign(dia, resto);
        if (totalMinutes?.increment != null) dia.totalMinutes = (dia.totalMinutes ?? 0) + totalMinutes.increment;
        return { count: 1 };
      }),
    },
    user: { update: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
    notification: { create: jest.fn().mockResolvedValue({}) },
    locationTracking: { create: jest.fn().mockResolvedValue({}), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
  };
  const reglas = o.conRegla
    ? { decidir: jest.fn(async (_c: string, d: { chocaria: boolean }) => ({ aplicar: d.chocaria, modo: 'activa' })) }
    : undefined;
  const avisos = { notifyAttendanceChange: jest.fn().mockResolvedValue(undefined), notifyAttendanceFlagged: jest.fn().mockResolvedValue(undefined) };
  const eventos = { publish: jest.fn() };
  const service = new AttendanceService(
    prisma,
    { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as any,
    avisos as any,
    undefined,
    eventos as any,
    undefined,
    reglas as any,
  );
  const advertencias = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
  return { service, prisma, filas, dias, avisos, eventos, advertencias };
}

const salir = (e: ReturnType<typeof escenario>) => e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA) as Promise<any>;
const SIMULTANEA = /Salida simultánea/;
const GANADORAS = (e: ReturnType<typeof escenario>) => e.prisma.attendanceDay.updateMany.mock.results;
/** Las veces que se avisó en el log que otra petición ya había cerrado la jornada (el servicio también avisa otras cosas). */
const perdidas = (e: ReturnType<typeof escenario>) => e.advertencias.mock.calls.filter((c) => SIMULTANEA.test(String(c[0]))).length;

beforeEach(() => jest.useFakeTimers().setSystemTime(MARTES_15H));
afterEach(() => jest.useRealTimers());

describe('una sola salida: los minutos de siempre, al minuto', () => {
  // [segundos entre la entrada y la salida, minutos que se suman]: el techo de siempre (`Math.ceil(ms / 60000)`).
  const casos: Array<[number, number]> = [
    [0, 0],
    [1, 1],
    [59, 1],
    [60, 1],
    [61, 2],
    [29 * 60 + 59, 30],
    [8 * 3600, 480],
    [8 * 3600 + 1, 481],
    [9 * 3600, 540],
    [9 * 3600 + 59, 541],
  ];

  it.each(casos)('%i s de jornada suman %i min, escritos como antes', async (segundos, minutos) => {
    const entrada = checada({ type: 'entrada', timestamp: new Date(MARTES_15H.getTime() - segundos * 1000) });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp, totalMinutes: 0 });
    const e = escenario({ filas: [entrada], dias: [abierta] });

    const r = await salir(e);

    expect(r.message).toBe('Salida registrada exitosamente');
    // Lo escrito es lo mismo de siempre: suma, hora de entrada en null y jornada cerrada. Solo cambia que va con la
    // condición `isOpen: true` y por `updateMany`.
    expect(e.prisma.attendanceDay.updateMany).toHaveBeenCalledTimes(1);
    expect(e.prisma.attendanceDay.updateMany).toHaveBeenCalledWith({
      where: { id: abierta.id, isOpen: true },
      data: { totalMinutes: { increment: minutos }, lastEntryAt: null, isOpen: false },
    });
    expect(e.dias[0]).toMatchObject({ totalMinutes: minutos, isOpen: false, lastEntryAt: null });
    // La respuesta trae la jornada como quedó.
    expect(r.day).toMatchObject({ id: abierta.id, totalMinutes: minutos, isOpen: false });
    expect(perdidas(e)).toBe(0);
    expect(e.eventos.publish).toHaveBeenCalledTimes(1);
    expect(e.avisos.notifyAttendanceChange).toHaveBeenCalledTimes(1);
  });

  it('una jornada que ya traía minutos (segundo turno) conserva lo anterior y suma lo nuevo', async () => {
    const entrada = checada({ type: 'entrada', timestamp: entradaEnMartes(2) });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp, totalMinutes: 300 });
    const e = escenario({ filas: [entrada], dias: [abierta] });

    await salir(e);

    expect(e.dias[0].totalMinutes).toBe(300 + 120);
  });
});

describe('el cierre de la jornada y el aislamiento por empresa', () => {
  it('con contexto de empresa, el middleware le suma la empresa al where y sigue siendo UN solo UPDATE condicionado', async () => {
    const entrada = checada({ type: 'entrada', timestamp: entradaEnMartes(2) });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada], dias: [abierta] });
    await salir(e);

    const args = e.prisma.attendanceDay.updateMany.mock.calls[0][0];
    const siguiente = jest.fn(async () => ({ count: 1 }));
    await runWithTenantScope({ model: 'AttendanceDay', action: 'updateMany', args }, EMPRESA, siguiente);

    // Una jornada de otra empresa no se puede cerrar por su id, y la condición `isOpen: true` viaja intacta.
    expect(siguiente).toHaveBeenCalledTimes(1);
    expect(siguiente).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'updateMany',
        args: { where: { AND: [{ id: abierta.id, isOpen: true }, { companyId: EMPRESA }] }, data: args.data },
      }),
    );
  });
});

describe('dos salidas a la vez de la misma persona: los minutos se suman una sola vez', () => {
  /** Un cierre a medias: la salida ya está guardada y la jornada sigue abierta, así que las dos peticiones la «reparan». */
  function cierreAMedias(conRegla = false) {
    const entrada = checada({ type: 'entrada', timestamp: entradaEnMartes(7.5) }); // 07:30 h antes: 450 min
    const previa = checada({ type: 'salida', timestamp: new Date(MARTES_15H.getTime() - 3 * MIN), workDate: entrada.workDate });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    return escenario({ filas: [entrada, previa], dias: [abierta], conRegla });
  }

  it.each([false, true])('con la salida ya guardada (conRegla=%s): 450 min, no 900', async (conRegla) => {
    const e = cierreAMedias(conRegla);

    const [a, b] = await Promise.all([salir(e), salir(e)]);

    expect(a.message).toBe('Salida registrada exitosamente');
    expect(b.message).toBe('Salida registrada exitosamente');
    // Las dos llegaron a cerrar la jornada y solo una la cerró.
    const resultados = await Promise.all(GANADORAS(e).map((r: any) => r.value));
    expect(resultados.map((r: { count: number }) => r.count).sort()).toEqual([0, 1]);
    expect(e.dias[0]).toMatchObject({ totalMinutes: 450, isOpen: false, lastEntryAt: null });
    // Y la que perdió lo dice en el log, sin cambiar lo que contesta.
    expect(perdidas(e)).toBe(1);
    // La respuesta de las dos trae la jornada ya cerrada con los minutos buenos.
    expect(a.day).toMatchObject({ totalMinutes: 450, isOpen: false });
    expect(b.day).toMatchObject({ totalMinutes: 450, isOpen: false });
  });

  it('turno de noche: entró anoche a las 22:00 y sale a las 08:00; dos toques a la vez suman 600 min una vez', async () => {
    jest.setSystemTime(new Date('2026-12-01T14:00:00Z')); // martes 08:00 en México
    const entrada = checada({ type: 'entrada', timestamp: new Date('2026-12-01T04:00:00Z') }); // lunes 22:00
    const previa = checada({ type: 'salida', timestamp: new Date('2026-12-01T13:57:00Z'), workDate: entrada.workDate });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada, previa], dias: [abierta] });

    await Promise.all([salir(e), salir(e)]);

    expect(e.dias[0]).toMatchObject({ totalMinutes: 600, isOpen: false });
    // La jornada es la de ayer (la fecha no cambió): la compuerta va por el id de la jornada, no por el día de hoy.
    expect(e.dias[0].date).toEqual(entrada.workDate);
    expect(perdidas(e)).toBe(1);
  });

  // El hueco que el cierre atómico solo no cubría: la segunda petición lee DESPUÉS de que la primera cerró. La salida de
  // un turno de noche cae al día siguiente de su jornada; `reconcileOpenDay` buscaba la salida de ayer solo dentro del día
  // de calendario de ayer, no la veía, reabría la jornada ya cerrada y la volvía a cerrar sumando otra vez (1,200).
  it.each([false, true])('turno de noche: un segundo toque DESPUÉS de que el primero cerró no reabre la jornada ni suma otra vez (conRegla=%s)', async (conRegla) => {
    jest.setSystemTime(new Date('2026-12-01T14:00:00Z')); // martes 08:00 en México
    const entrada = checada({ type: 'entrada', timestamp: new Date('2026-12-01T04:00:00Z') }); // lunes 22:00
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada], dias: [abierta], conRegla });

    const primera = await salir(e);
    expect(primera.day).toMatchObject({ totalMinutes: 600, isOpen: false });
    jest.setSystemTime(new Date('2026-12-01T14:00:00.005Z')); // 5 ms después
    const segunda = await salir(e).catch((x) => x);

    // Sin la regla es el rechazo de siempre de una segunda salida; con ella, la respuesta de la primera. Nunca otra suma.
    if (conRegla) expect(segunda).toMatchObject({ repetida: true });
    else expect(segunda.getResponse?.()).toBeDefined();
    expect(e.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(e.prisma.attendanceDay.updateMany).toHaveBeenCalledTimes(1);
    expect(e.dias[0]).toMatchObject({ totalMinutes: 600, isOpen: false, lastEntryAt: null });
    expect(e.filas.filter((f) => f.type === 'salida')).toHaveLength(1);
  });

  it('turno de noche: una entrada SIN ninguna salida y la jornada mal cerrada se reabre y suma 600 una vez (lo que reconcileOpenDay sí debe hacer)', async () => {
    jest.setSystemTime(new Date('2026-12-01T14:00:00Z'));
    const entrada = checada({ type: 'entrada', timestamp: new Date('2026-12-01T04:00:00Z') });
    const cerradaPorError = jornada({ date: entrada.workDate, isOpen: false, lastEntryAt: null, totalMinutes: 0 });
    const e = escenario({ filas: [entrada], dias: [cerradaPorError] });

    const r = await salir(e);

    expect(r.message).toBe('Salida registrada exitosamente');
    expect(e.prisma.attendanceDay.upsert).toHaveBeenCalledTimes(1);
    expect(e.dias[0]).toMatchObject({ totalMinutes: 600, isOpen: false });
  });

  it('tres toques a la vez tampoco suman de más', async () => {
    const e = cierreAMedias();

    await Promise.all([salir(e), salir(e), salir(e)]);

    expect(e.dias[0]).toMatchObject({ totalMinutes: 450, isOpen: false });
    expect(perdidas(e)).toBe(2);
  });

  it('el segundo toque, ya con la jornada cerrada, sigue siendo el rechazo de siempre y no suma', async () => {
    const e = cierreAMedias();
    await salir(e);
    expect(e.dias[0].totalMinutes).toBe(450);

    const fallo = await salir(e).catch((x) => x);

    expect(fallo.getResponse?.()).toBeDefined();
    expect(e.dias[0].totalMinutes).toBe(450);
  });
});

describe('la salida de la persona y el cierre automático a la vez', () => {
  /** 09:00 en México de ese martes; la persona sale a las 23:30 (14.5 h = 870 min) y el cierre automático pone las 18:00 (540). */
  const ENTRADA = new Date('2026-12-01T15:00:00Z');
  const A_LAS_2330 = new Date('2026-12-02T05:30:00Z');

  function jornadaOlvidada() {
    const entrada = checada({ type: 'entrada', timestamp: ENTRADA });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    return escenario({ filas: [entrada], dias: [abierta] });
  }

  it('suma una sola vez: los 540 del cierre automático o los 870 de la persona, nunca los dos', async () => {
    jest.setSystemTime(A_LAS_2330);
    const e = jornadaOlvidada();

    // Si el cierre automático gana por completo, la salida de la persona se rechaza como siempre («ya existe una salida»).
    await Promise.allSettled([e.service.cerrarJornadasOlvidadas(A_LAS_2330), salir(e)]);

    expect([540, 870]).toContain(e.dias[0].totalMinutes);
    expect(e.dias[0]).toMatchObject({ isOpen: false, lastEntryAt: null });
    expect(e.filas.filter((f) => f.type === 'salida')).toHaveLength(1);
  });

  // Limitación aceptada y por escrito (ver el comentario en `register`): si el cierre automático cierra primero, quedan
  // SUS minutos aunque la fila de salida tenga la hora real de la persona. Esta prueba la fija para que no se vuelva a
  // sumar (1,410) por accidente y para que el aviso del log lleve las dos cifras que necesita quien lo revise.
  it('si el cierre automático cerró primero quedan sus 540 min (no 1,410) y el aviso dice cuánto quedó', async () => {
    jest.setSystemTime(A_LAS_2330);
    const entrada = checada({ type: 'entrada', timestamp: ENTRADA });
    // La fila de salida que el cierre automático ya había creado (18:00 en México), con la jornada todavía abierta.
    const delCierre = checada({ type: 'salida', timestamp: new Date('2026-12-02T00:00:00Z'), workDate: entrada.workDate, cierreAutomatico: true });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada, delCierre], dias: [abierta] });
    // Entre las lecturas de la persona y su cierre, el cierre automático cierra la jornada con sus 540 min.
    const cerrar = e.prisma.attendanceDay.updateMany.getMockImplementation()!;
    e.prisma.attendanceDay.updateMany.mockImplementationOnce(async (args: Fila) => {
      Object.assign(e.dias[0], { isOpen: false, lastEntryAt: null, totalMinutes: 540 });
      return cerrar(args);
    });

    const r = await salir(e);

    expect(r.message).toBe('Salida registrada exitosamente');
    expect(e.dias[0]).toMatchObject({ totalMinutes: 540, isOpen: false, lastEntryAt: null });
    expect(r.day).toMatchObject({ totalMinutes: 540, isOpen: false });
    expect(perdidas(e)).toBe(1);
    expect(e.advertencias.mock.calls.map((c) => c[0]).join('\n')).toMatch(/no se suman otra vez los 870 min \(la jornada quedó en 540 min\)/);
  });

  it('dos cierres automáticos a la vez (la tarea y la entrada del día siguiente): 540 una vez', async () => {
    jest.setSystemTime(A_LAS_2330);
    const e = jornadaOlvidada();

    await Promise.all([e.service.cerrarJornadasOlvidadas(A_LAS_2330), e.service.cerrarJornadasOlvidadas(A_LAS_2330)]);

    expect(e.dias[0]).toMatchObject({ totalMinutes: 540, isOpen: false });
    // El que perdió no avisa «cerrada automáticamente», ni cierra relojes, ni publica el evento de salida.
    expect(e.avisos.notifyAttendanceFlagged).toHaveBeenCalledTimes(1);
    expect(e.eventos.publish).toHaveBeenCalledTimes(1);
    expect(e.advertencias.mock.calls.map((c) => c[0]).join('\n')).toMatch(/ya estaba cerrada/);
  });

  it('el cierre automático que encuentra la jornada ya cerrada no suma, no avisa y no publica', async () => {
    jest.setSystemTime(A_LAS_2330);
    const e = jornadaOlvidada();
    // Entre que la tarea leyó la lista y llegó a cerrar, la persona ya había cerrado su jornada con 870 min.
    const dia = e.dias[0];
    const lista = [{ id: dia.id, userId: ANA, lastEntryAt: dia.lastEntryAt, companyId: EMPRESA, date: dia.date }];
    e.prisma.attendanceDay.findMany.mockResolvedValue(lista);
    Object.assign(dia, { isOpen: false, lastEntryAt: null, totalMinutes: 870 });

    await e.service.cerrarJornadasOlvidadas(A_LAS_2330);

    expect(e.dias[0].totalMinutes).toBe(870);
    expect(e.avisos.notifyAttendanceFlagged).not.toHaveBeenCalled();
    expect(e.eventos.publish).not.toHaveBeenCalled();
  });
});
