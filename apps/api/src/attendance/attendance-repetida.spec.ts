import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PETICION_APP } from './peticion-de-app.testing.js';
import { AttendanceService, ChecadaDuplicadaError } from './attendance.service.js';
import { rechazoEntradaYaRegistrada, rechazoSalidaYaRegistrada } from './mensajes-checada.js';
import { ReglasNuevasService } from '../common/reglas-nuevas/reglas-nuevas.service.js';
import { workDateColumn } from '../common/time/workday.js';

/**
 * Regla `idempotencia_checada`: el segundo toque de entrada o de salida (doble toque, o el reenvío de la cola sin
 * señal) devuelve la checada que ya estaba guardada. De aquí sale la nómina, así que lo que más se vigila es lo que NO
 * debe pasar: escribir algo, tocar los minutos de la jornada, o contestar «ya estaba» a un toque que es otro.
 *
 * Prisma es un doble en memoria que SÍ filtra por persona, empresa, tipo y hora (un doble que contesta lo mismo a todo
 * no probaría que otra persona no recibe tu checada).
 */

const AHORA = new Date('2026-12-01T21:30:00Z'); // martes 15:30 en México
const MIN = 60_000;
const hace = (min: number, desde: Date = AHORA) => new Date(desde.getTime() - min * MIN);
const FOTO = 'data:image/jpeg;base64,AAAA';
const ENTRADA = { type: 'entrada' as const, photoBase64: FOTO };
const SALIDA = { type: 'salida' as const, photoBase64: FOTO, confirmada: true };
const EMPRESA = 7;
const ANA = 3;

const P2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });

type Fila = Record<string, any>;

/** Una checada guardada con todo lo que `register` mira. */
let seq = 100;
const checada = (o: Fila): Fila => ({
  id: ++seq,
  userId: ANA,
  companyId: EMPRESA,
  type: 'entrada',
  timestamp: hace(2),
  clientCapturedAt: null,
  cierreAutomatico: false,
  photoUrl: '/uploads/attendance/previa.jpg',
  validacion: 'OK',
  ...o,
  workDate: o.workDate ?? workDateColumn(o.timestamp ?? hace(2)),
});

const jornada = (o: Fila): Fila => ({
  id: ++seq,
  userId: ANA,
  companyId: EMPRESA,
  totalMinutes: 0,
  isOpen: false,
  lastEntryAt: null,
  ...o,
});

/** ¿Esta fila cumple el `where` de Prisma? Solo lo que usa el servicio; lo demás revienta para que se note. */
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

type Modo = 'activa' | 'aprendizaje' | 'apagada';

function escenario(o: { filas?: Fila[]; dias?: Fila[]; modo?: Modo | null; reglas?: any; crea?: (data: Fila) => Fila | Promise<Fila> } = {}) {
  const filas = [...(o.filas ?? [])];
  const dias = [...(o.dias ?? [])];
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
      create: jest.fn(async (args: Fila) => {
        const fila = o.crea ? await o.crea(args.data) : checada({ ...args.data });
        filas.push(fila);
        return { ...fila, user: { id: args.data.userId, nombre: 'Ana' } };
      }),
      findFirst: jest.fn(buscar(filas)),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(async (args: Fila) => ({ ...(filas.find((f) => f.id === args.where.id) ?? {}), ...args.data, user: { id: ANA, nombre: 'Ana' } })),
      delete: jest.fn().mockResolvedValue({}),
    },
    attendanceDay: {
      findFirst: jest.fn(buscar(dias)),
      upsert: jest.fn(async (args: Fila) => jornada({ date: args.where.companyId_userId_date.date, isOpen: true, lastEntryAt: args.create?.lastEntryAt ?? hace(1), ...args.update })),
      update: jest.fn().mockResolvedValue({ id: 1, isOpen: false }),
      // Cerrar la jornada es `updateMany` con `isOpen: true` (una sola petición suma los minutos); aquí siempre gana.
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: { update: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
    notification: { create: jest.fn().mockResolvedValue({}) },
    locationTracking: { create: jest.fn().mockResolvedValue({}), updateMany: jest.fn().mockResolvedValue({}) },
  };
  const reglas =
    o.reglas ??
    (o.modo
      ? {
          decidir: jest.fn(async (_clave: string, d: { chocaria: boolean }) => ({ aplicar: o.modo === 'activa' && d.chocaria, modo: o.modo })),
        }
      : undefined);
  const avisos = { notifyAttendanceChange: jest.fn().mockResolvedValue(undefined) };
  const gateway = { emit: jest.fn(), emitToCompany: jest.fn(), server: null };
  const eventos = { publish: jest.fn() };
  const service = new AttendanceService(prisma, gateway as any, avisos as any, undefined, eventos as any, undefined, reglas);
  return { service, prisma, filas, dias, reglas, avisos, gateway, eventos };
}

/** Nada se escribió, nada se avisó, ningún evento salió: el camino repetido solo lee. */
function sinEfectos(e: ReturnType<typeof escenario>) {
  expect(e.prisma.attendance.create).not.toHaveBeenCalled();
  expect(e.prisma.attendance.update).not.toHaveBeenCalled();
  expect(e.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
  expect(e.prisma.attendanceDay.update).not.toHaveBeenCalled();
  expect(e.prisma.attendanceDay.updateMany).not.toHaveBeenCalled();
  expect(e.prisma.user.update).not.toHaveBeenCalled();
  expect(e.prisma.locationTracking.create).not.toHaveBeenCalled();
  expect(e.prisma.locationTracking.updateMany).not.toHaveBeenCalled();
  expect(e.prisma.notification.create).not.toHaveBeenCalled();
  expect(e.avisos.notifyAttendanceChange).not.toHaveBeenCalled();
  expect(e.eventos.publish).not.toHaveBeenCalled();
  expect(e.gateway.emit).not.toHaveBeenCalled();
  expect(e.gateway.emitToCompany).not.toHaveBeenCalled();
}

/** La consulta que busca la checada repetida es la única que lleva `OR`. */
const busquedasDeRepetida = (e: ReturnType<typeof escenario>) =>
  e.prisma.attendance.findFirst.mock.calls.map((c: any[]) => c[0]).filter((a: Fila) => a?.where?.OR);

let raizFotos = '';
beforeAll(() => {
  raizFotos = mkdtempSync(join(tmpdir(), 'nexara-checadas-'));
  process.env.UPLOADS_ROOT = raizFotos;
});
afterAll(() => {
  rmSync(raizFotos, { recursive: true, force: true });
  delete process.env.UPLOADS_ROOT;
});
beforeEach(() => jest.useFakeTimers().setSystemTime(AHORA));
afterEach(() => jest.useRealTimers());

const fotosEnDisco = () => {
  try {
    return readdirSync(join(raizFotos, 'attendance'));
  } catch {
    return [];
  }
};
beforeEach(() => rmSync(join(raizFotos, 'attendance'), { recursive: true, force: true }));

/** Una jornada abierta con su entrada de hace `min` minutos. */
function entradaReciente(min: number, extra: Fila = {}) {
  const timestamp = hace(min);
  const entrada = checada({ type: 'entrada', timestamp, ...extra });
  const dia = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: timestamp });
  return { entrada, dia };
}

describe('entrada repetida', () => {
  it('doble toque con la regla activa: devuelve la entrada ya guardada y no escribe nada', async () => {
    const { entrada, dia } = entradaReciente(2);
    const e = escenario({ filas: [entrada], dias: [dia], modo: 'activa' });

    const r: any = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA);

    expect(r.repetida).toBe(true);
    expect(r.message).toContain('ya estaba registrada');
    expect(r.message).toMatch(/^Tu entrada/);
    expect(r.data).toMatchObject({ id: entrada.id, userId: ANA, type: 'entrada', user: { nombre: 'Ana' } });
    expect(r.day).toMatchObject({ id: dia.id, isOpen: true });
    sinEfectos(e);
    // Ni siquiera la foto de este toque llegó al disco: la regla contesta antes de guardarla.
    expect(fotosEnDisco()).toEqual([]);
  });

  it('la misma situación con la entrada de hace 11 minutos: se rechaza como hoy', async () => {
    const { entrada, dia } = entradaReciente(11);
    const e = escenario({ filas: [entrada], dias: [dia], modo: 'activa' });

    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow(/jornada abierta/);
    expect(e.prisma.attendance.create).not.toHaveBeenCalled();
    expect(e.reglas.decidir).toHaveBeenCalledTimes(1);
    expect(e.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: false });
  });

  it('entrada reciente PERO con una salida posterior (se equivocó de salida y vuelve a entrar): error como hoy', async () => {
    const entrada = checada({ type: 'entrada', timestamp: hace(6) });
    const salida = checada({ type: 'salida', timestamp: hace(3), workDate: entrada.workDate });
    const dia = jornada({ date: entrada.workDate, isOpen: false, totalMinutes: 3 });
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });

    const fallo = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(fallo.getResponse()).toEqual(rechazoEntradaYaRegistrada());
    expect(e.prisma.attendance.create).not.toHaveBeenCalled();
    expect(e.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: false });
  });

  it('en aprendizaje se rechaza como hoy y el contador cuenta un choque (servicio real de reglas)', async () => {
    const reglasReales = new ReglasNuevasService({
      systemSetting: { findMany: jest.fn().mockResolvedValue([{ key: 'reglas.idempotencia_checada.modo', value: 'aprendizaje' }]) },
    } as any);
    const { entrada, dia } = entradaReciente(2);
    const e = escenario({ filas: [entrada], dias: [dia], reglas: reglasReales });

    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow(/jornada abierta/);

    const resumen = await reglasReales.resumen();
    const regla = resumen.reglas.find((r) => r.clave === 'idempotencia_checada')!;
    expect(regla.modo).toBe('aprendizaje');
    expect(regla.total).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    sinEfectos(e);
  });

  it('con el servicio real en activa: contesta con la guardada y cuenta una aplicada', async () => {
    const reglasReales = new ReglasNuevasService({
      systemSetting: { findMany: jest.fn().mockResolvedValue([{ key: 'reglas.idempotencia_checada.modo', value: 'activa' }]) },
    } as any);
    const { entrada, dia } = entradaReciente(2);
    const e = escenario({ filas: [entrada], dias: [dia], reglas: reglasReales });

    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).resolves.toMatchObject({ repetida: true });

    const regla = (await reglasReales.resumen()).reglas.find((r) => r.clave === 'idempotencia_checada')!;
    expect(regla.total).toEqual({ evaluadas: 1, choques: 1, aplicadas: 1 });
  });

  it('una entrada normal no se cuenta: la regla solo mide lo que se iba a rechazar', async () => {
    const reglasReales = new ReglasNuevasService({
      systemSetting: { findMany: jest.fn().mockResolvedValue([{ key: 'reglas.idempotencia_checada.modo', value: 'activa' }]) },
    } as any);
    const e = escenario({ reglas: reglasReales });

    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).resolves.toMatchObject({ message: 'Entrada registrada exitosamente' });

    const regla = (await reglasReales.resumen()).reglas.find((r) => r.clave === 'idempotencia_checada')!;
    expect(regla.total).toEqual({ evaluadas: 0, choques: 0, aplicadas: 0 });
    expect(busquedasDeRepetida(e)).toHaveLength(0);
  });

  it('sin el servicio de reglas se porta como siempre: mismo error, mismo texto, y ni una consulta de más', async () => {
    const { entrada, dia } = entradaReciente(2);
    const e = escenario({ filas: [entrada], dias: [dia], modo: null });

    const fallo = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(fallo.message).toBe('Tienes una jornada abierta sin salida. Registra salida antes de una nueva entrada.');
    expect(busquedasDeRepetida(e)).toHaveLength(0);
    sinEfectos(e);
  });

  it('con la regla apagada tampoco cambia nada', async () => {
    const { entrada, dia } = entradaReciente(2);
    const e = escenario({ filas: [entrada], dias: [dia], modo: 'apagada' });
    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow(/jornada abierta/);
    sinEfectos(e);
  });

  it('si la regla falla, o la consulta falla, se rechaza como hoy', async () => {
    const { entrada, dia } = entradaReciente(2);

    const reglaRota = escenario({ filas: [entrada], dias: [dia], modo: 'activa' });
    reglaRota.reglas.decidir.mockRejectedValue(new Error('base caída'));
    await expect(reglaRota.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow(/jornada abierta/);

    const consultaRota = escenario({ filas: [entrada], dias: [dia], modo: 'activa' });
    const original = consultaRota.prisma.attendance.findFirst.getMockImplementation()!;
    consultaRota.prisma.attendance.findFirst.mockImplementation((args: Fila) => (args?.where?.OR ? Promise.reject(new Error('base caída')) : original(args)));
    await expect(consultaRota.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow(/jornada abierta/);
    sinEfectos(consultaRota);
  });

  it('el caso viejo (findFirst → {id: 9} sin hora) sigue rechazando aunque la regla esté activa', async () => {
    const e = escenario({ modo: 'activa' });
    e.prisma.attendance.findFirst.mockResolvedValue({ id: 9 });
    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow('Ya existe una entrada registrada para hoy');
  });

  it('NO recibe la checada de otra persona ni de otra empresa', async () => {
    const mia = jornada({ date: workDateColumn(AHORA), isOpen: true, lastEntryAt: hace(60) });
    const deOtraPersona = checada({ userId: 4, timestamp: hace(2) });
    const deOtraEmpresa = checada({ companyId: 8, timestamp: hace(2) });
    const e = escenario({ filas: [deOtraPersona, deOtraEmpresa], dias: [mia], modo: 'activa' });

    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow(/jornada abierta/);

    const [busqueda] = busquedasDeRepetida(e);
    expect(busqueda.where).toMatchObject({ userId: ANA, type: 'entrada', companyId: EMPRESA, cierreAutomatico: false });
    expect(e.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: false });
  });

  it('otro día de jornada: la entrada de las 23:58 y la de las 00:03 no son el mismo toque (como hoy: cierra la de ayer y abre la nueva)', async () => {
    const medianoche = new Date('2026-12-02T06:03:00Z'); // 00:03 en México, miércoles
    jest.setSystemTime(medianoche);
    const timestamp = hace(5, medianoche); // 23:58 del martes
    const entradaDeAyer = checada({ type: 'entrada', timestamp });
    const diaDeAyer = jornada({ date: entradaDeAyer.workDate, isOpen: true, lastEntryAt: timestamp });
    const e = escenario({ filas: [entradaDeAyer], dias: [diaDeAyer], modo: 'activa' });

    const r: any = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA);

    expect(r.repetida).toBeUndefined();
    expect(r.message).toBe('Entrada registrada exitosamente');
    expect(e.prisma.attendance.create).toHaveBeenCalledTimes(2); // el cierre automático de ayer y la entrada nueva
  });

  it('turno de noche que abre segunda jornada: sigue pasando como hoy, aunque haya una entrada reciente', async () => {
    const noche = new Date('2026-12-02T02:00:00Z'); // martes 20:00 en México
    jest.setSystemTime(noche);
    const manana = new Date(workDateColumn(noche).getTime() + 24 * 60 * MIN);
    // Una entrada de hace 8 minutos que ya tiene su salida (hace 5): la persona vuelve a entrar de noche.
    const entradaDeTarde = checada({ type: 'entrada', timestamp: hace(8, noche) });
    const salidaDeTarde = checada({ type: 'salida', timestamp: hace(5, noche), workDate: entradaDeTarde.workDate });
    const e = escenario({
      filas: [entradaDeTarde, salidaDeTarde],
      dias: [jornada({ date: workDateColumn(noche), isOpen: false, totalMinutes: 300 })],
      modo: 'activa',
    });

    const r: any = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA);

    expect(r.repetida).toBeUndefined();
    expect(r.message).toBe('Entrada registrada exitosamente');
    expect(e.prisma.attendance.create.mock.calls[0][0].data.workDate).toEqual(manana);
  });
});

describe('entrada: reenvío de la cola sin señal', () => {
  it('la misma hora capturada que la guardada, cuatro horas después: éxito repetido', async () => {
    const capturada = hace(240);
    // El servidor la guardó al llegar la petición viva (unos segundos después de capturarla) con la hora del teléfono.
    const entrada = checada({ type: 'entrada', timestamp: new Date(capturada.getTime() + 5000), clientCapturedAt: capturada });
    const dia = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada], dias: [dia], modo: 'activa' });

    const r: any = await e.service.register(
      { ...ENTRADA, offline: true, capturedAt: new Date(capturada.getTime() + 1500).toISOString() } as any,
      ANA,
      PETICION_APP,
      EMPRESA,
    );

    expect(r).toMatchObject({ repetida: true, data: { id: entrada.id } });
    sinEfectos(e);
  });

  it('a más de 2 segundos de la hora capturada y fuera de los 10 minutos: es otro toque, se rechaza como hoy', async () => {
    const capturada = hace(240);
    const entrada = checada({ type: 'entrada', timestamp: new Date(capturada.getTime() + 5000), clientCapturedAt: capturada });
    const dia = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada], dias: [dia], modo: 'activa' });

    await expect(
      e.service.register({ ...ENTRADA, offline: true, capturedAt: new Date(capturada.getTime() + 2100).toISOString() } as any, ANA, PETICION_APP, EMPRESA),
    ).rejects.toThrow(/jornada abierta/);
    sinEfectos(e);
  });
});

describe('entrada: carrera de dos peticiones (el índice único)', () => {
  it('el choque del índice sigue siendo el mismo 400 con el mismo cuerpo (subclase de BadRequestException)', async () => {
    const e = escenario({ modo: null });
    e.prisma.attendance.create.mockRejectedValue(P2002);

    const fallo = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(fallo).toBeInstanceOf(ChecadaDuplicadaError);
    expect(fallo.getStatus()).toBe(400);
    expect(fallo.getResponse()).toEqual(rechazoEntradaYaRegistrada());
  });

  it('un choque de un tipo que no es entrada ni salida sale como siempre, sin la subclase, y otros códigos de Prisma no se tocan', async () => {
    const e = escenario({ modo: 'activa' });
    e.prisma.attendance.create.mockRejectedValue(P2002);
    const raro = await (e.service as any).createAttendanceRecord({ data: { type: 'otro' } }).catch((x: unknown) => x);
    expect(raro).toBeInstanceOf(BadRequestException);
    expect(raro).not.toBeInstanceOf(ChecadaDuplicadaError);
    expect(raro.getResponse()).toEqual(rechazoSalidaYaRegistrada());

    const P2003 = new Prisma.PrismaClientKnownRequestError('Foreign key', { code: 'P2003', clientVersion: 'test' });
    e.prisma.attendance.create.mockRejectedValue(P2003);
    await expect((e.service as any).createAttendanceRecord({ data: { type: 'entrada' } })).rejects.toBe(P2003);
  });

  it('otros errores de la base no se disfrazan de duplicado', async () => {
    const e = escenario({ modo: 'activa' });
    e.prisma.attendance.create.mockRejectedValue(new Error('base caída'));
    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow('base caída');
  });

  it('con la regla activa y la ganadora siendo este mismo toque: éxito repetido y sin foto huérfana', async () => {
    const e = escenario({ modo: 'activa' });
    e.prisma.attendance.create.mockImplementation(async (args: Fila) => {
      // Mientras esta petición creaba, la otra ya había guardado la entrada.
      e.filas.push(checada({ type: 'entrada', timestamp: hace(0), workDate: args.data.workDate, photoUrl: '/uploads/attendance/la-ganadora.jpg' }));
      throw P2002;
    });

    const r: any = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA);

    expect(r).toMatchObject({ repetida: true, data: { photoUrl: '/uploads/attendance/la-ganadora.jpg' } });
    expect(e.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(e.avisos.notifyAttendanceChange).not.toHaveBeenCalled();
    expect(fotosEnDisco()).toEqual([]);
  });

  it('si la relectura no encuentra la ganadora: el 400 de siempre (y la foto queda como hoy)', async () => {
    const e = escenario({ modo: 'activa' });
    e.prisma.attendance.create.mockRejectedValue(P2002);

    const fallo = await e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);

    expect(fallo.getResponse()).toEqual(rechazoEntradaYaRegistrada());
    expect(fotosEnDisco()).toHaveLength(1);
  });

  it('en aprendizaje la carrera sigue dando el 400 y la foto no se borra', async () => {
    const e = escenario({ modo: 'aprendizaje' });
    e.prisma.attendance.create.mockImplementation(async (args: Fila) => {
      e.filas.push(checada({ type: 'entrada', timestamp: hace(0), workDate: args.data.workDate }));
      throw P2002;
    });

    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow('Ya existe una entrada registrada para hoy');
    expect(fotosEnDisco()).toHaveLength(1);
    expect(e.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: true });
  });

  it('la ganadora de OTRA persona no cuenta', async () => {
    const e = escenario({ modo: 'activa' });
    e.prisma.attendance.create.mockImplementation(async (args: Fila) => {
      e.filas.push(checada({ userId: 4, type: 'entrada', timestamp: hace(0), workDate: args.data.workDate }));
      throw P2002;
    });
    await expect(e.service.register(ENTRADA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow('Ya existe una entrada registrada para hoy');
  });
});

describe('salida repetida', () => {
  /** Jornada cerrada de hoy: entrada a las 8:00 y salida hace `min` minutos. */
  function jornadaCerrada(min: number, extraSalida: Fila = {}) {
    const entrada = checada({ type: 'entrada', timestamp: new Date('2026-12-01T14:00:00Z') });
    const salida = checada({ type: 'salida', timestamp: hace(min), workDate: entrada.workDate, ...extraSalida });
    const dia = jornada({ date: entrada.workDate, isOpen: false, lastEntryAt: null, totalMinutes: 450 });
    return { entrada, salida, dia };
  }

  it('la salida de hace 3 minutos con la jornada cerrada: éxito repetido sin recalcular ni cerrar nada', async () => {
    const { entrada, salida, dia } = jornadaCerrada(3);
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });

    const r: any = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA);

    expect(r.repetida).toBe(true);
    expect(r.message).toMatch(/^Tu salida ya estaba registrada/);
    expect(r.data).toMatchObject({ id: salida.id, type: 'salida', user: { nombre: 'Ana' } });
    expect(r.day).toMatchObject({ id: dia.id, isOpen: false, totalMinutes: 450 });
    sinEfectos(e);
  });

  it('si la otra petición guardó su salida entre la primera mirada y el rechazo, el rechazo se cambia por la salida guardada', async () => {
    const { entrada, salida, dia } = jornadaCerrada(1);
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });
    const original = e.prisma.attendance.findFirst.getMockImplementation()!;
    let primeraMirada = true;
    e.prisma.attendance.findFirst.mockImplementation((args: Fila) => {
      if (args?.where?.OR && primeraMirada) {
        primeraMirada = false;
        return Promise.resolve(null); // todavía no estaba
      }
      return original(args);
    });

    const r: any = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA);

    expect(r).toMatchObject({ repetida: true, data: { id: salida.id } });
    expect(e.reglas.decidir).toHaveBeenCalledTimes(1);
    expect(e.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: true });
    sinEfectos(e);
  });

  it('la otra petición guardó Y cerró mientras esta leía (la jornada se leyó abierta): no actualiza la salida ni suma los minutos otra vez', async () => {
    const { entrada, salida, dia } = jornadaCerrada(1);
    const abiertaVieja = jornada({ id: dia.id, date: dia.date, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });
    const filasOriginal = e.prisma.attendance.findFirst.getMockImplementation()!;
    const diasOriginal = e.prisma.attendanceDay.findFirst.getMockImplementation()!;
    let primeraMirada = true;
    e.prisma.attendance.findFirst.mockImplementation((args: Fila) => {
      if (args?.where?.OR && primeraMirada) {
        primeraMirada = false;
        return Promise.resolve(null); // al principio todavía no estaba
      }
      return filasOriginal(args);
    });
    // La búsqueda de «jornada abierta» ve la lectura vieja; las demás ven la jornada ya cerrada.
    e.prisma.attendanceDay.findFirst.mockImplementation((args: Fila) =>
      args?.where?.isOpen === true ? Promise.resolve(abiertaVieja) : diasOriginal(args),
    );

    const r: any = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA);

    expect(r).toMatchObject({ repetida: true, data: { id: salida.id }, day: { isOpen: false, totalMinutes: 450 } });
    sinEfectos(e);
    expect(fotosEnDisco()).toEqual([]);
  });

  it('la salida de hace 3 horas: se rechaza como hoy', async () => {
    const { entrada, salida, dia } = jornadaCerrada(180);
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });

    const fallo = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(fallo.getResponse()).toEqual(rechazoSalidaYaRegistrada());
    // Una sola vez, y como «no coincide»: la medición no se cuenta doble.
    expect(e.reglas.decidir).toHaveBeenCalledTimes(1);
    expect(e.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: false });
    sinEfectos(e);
  });

  it('en aprendizaje se rechaza como hoy y cuenta el choque UNA vez', async () => {
    const { entrada, salida, dia } = jornadaCerrada(3);
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'aprendizaje' });

    await expect(e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow('Ya existe una salida registrada para hoy');

    expect(e.reglas.decidir).toHaveBeenCalledTimes(1);
    expect(e.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: true });
    sinEfectos(e);
  });

  it('sin el servicio de reglas: el mismo rechazo y ninguna consulta de más', async () => {
    const { entrada, salida, dia } = jornadaCerrada(3);
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: null });

    const fallo = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);

    expect(fallo.getResponse()).toEqual(rechazoSalidaYaRegistrada());
    expect(busquedasDeRepetida(e)).toHaveLength(0);
  });

  it('una salida con la jornada todavía abierta (cierre a medias) NO se da por repetida: se repara como hoy', async () => {
    const entrada = checada({ type: 'entrada', timestamp: new Date('2026-12-01T14:00:00Z') });
    const salida = checada({ type: 'salida', timestamp: hace(3), workDate: entrada.workDate });
    const abierta = jornada({ date: entrada.workDate, isOpen: true, lastEntryAt: entrada.timestamp });
    const e = escenario({ filas: [entrada, salida], dias: [abierta], modo: 'activa' });

    const r: any = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA);

    expect(r.repetida).toBeUndefined();
    expect(r.message).toBe('Salida registrada exitosamente');
    expect(e.prisma.attendance.update).toHaveBeenCalledTimes(1); // la salida previa se reutiliza
    expect(e.prisma.attendanceDay.updateMany).toHaveBeenCalledTimes(1); // y la jornada se cierra
  });

  it('una salida nueva con la jornada abierta se registra como siempre, aunque haya una salida reciente de otra persona', async () => {
    const abierta = jornada({ date: workDateColumn(AHORA), isOpen: true, lastEntryAt: hace(300) });
    const deOtro = checada({ userId: 4, type: 'salida', timestamp: hace(2) });
    const e = escenario({ filas: [deOtro], dias: [abierta], modo: 'activa' });

    await expect(e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA)).resolves.toMatchObject({ message: 'Salida registrada exitosamente' });
    expect(e.prisma.attendance.create).toHaveBeenCalledTimes(1);
  });

  it('NO recibe la salida de otra persona ni de otra empresa', async () => {
    const entrada = checada({ type: 'entrada', timestamp: new Date('2026-12-01T14:00:00Z') });
    const deOtraPersona = checada({ userId: 4, type: 'salida', timestamp: hace(2) });
    const deOtraEmpresa = checada({ companyId: 8, type: 'salida', timestamp: hace(2) });
    const dia = jornada({ date: entrada.workDate, isOpen: false });
    const e = escenario({ filas: [entrada, deOtraPersona, deOtraEmpresa], dias: [dia], modo: 'activa' });

    // Ana sí tiene su entrada de hoy y ninguna salida propia: se registra la suya, no la de otro.
    const r: any = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA);
    expect(r.repetida).toBeUndefined();
    expect(r.message).toBe('Salida registrada exitosamente');
    expect(e.prisma.attendance.create).toHaveBeenCalledTimes(1);
    const [busqueda] = busquedasDeRepetida(e);
    expect(busqueda.where).toMatchObject({ userId: ANA, type: 'salida', companyId: EMPRESA });
  });

  it('una salida que inventó el cierre automático no es el toque de la persona', async () => {
    const { entrada, salida, dia } = jornadaCerrada(3, { cierreAutomatico: true });
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });
    await expect(e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow('Ya existe una salida registrada para hoy');
  });

  it('una entrada posterior a esa salida (volvió a entrar) la deja atrás: no es repetida', async () => {
    const { entrada, salida, dia } = jornadaCerrada(4);
    const reentrada = checada({ type: 'entrada', timestamp: hace(2), workDate: workDateColumn(new Date('2026-12-02T06:00:00Z')) });
    const e = escenario({ filas: [entrada, salida, reentrada], dias: [dia], modo: 'activa' });

    await expect(e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA)).rejects.toBeInstanceOf(BadRequestException);
    expect(e.prisma.attendance.create).not.toHaveBeenCalled();
  });

  it('reenvío de la cola: la misma hora capturada que la guardada, cuatro horas después, es éxito repetido', async () => {
    const capturada = hace(240);
    const entrada = checada({ type: 'entrada', timestamp: hace(500) });
    const salida = checada({ type: 'salida', timestamp: new Date(capturada.getTime() + 5000), clientCapturedAt: capturada, workDate: entrada.workDate });
    const dia = jornada({ date: entrada.workDate, isOpen: false });
    const e = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });

    const r: any = await e.service.register(
      { ...SALIDA, offline: true, capturedAt: new Date(capturada.getTime() - 1900).toISOString() } as any,
      ANA,
      PETICION_APP,
      EMPRESA,
    );

    expect(r).toMatchObject({ repetida: true, data: { id: salida.id } });
    sinEfectos(e);
  });

  it('turno de noche: el segundo toque no reabre la jornada de ayer ni vuelve a sumar sus minutos', async () => {
    const hoy6am = new Date('2026-12-01T12:03:00Z'); // 06:03 en México
    jest.setSystemTime(hoy6am);
    const entrada = checada({ type: 'entrada', timestamp: new Date('2026-12-01T04:00:00Z') }); // lunes 22:00 en México
    const salida = checada({ type: 'salida', timestamp: hace(3, hoy6am), workDate: entrada.workDate });
    const dia = jornada({ date: entrada.workDate, isOpen: false, totalMinutes: 480 });

    // Con la regla activa: contesta con la salida guardada, sin reabrir nada.
    const activa = escenario({ filas: [entrada, salida], dias: [dia], modo: 'activa' });
    const r: any = await activa.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA);
    expect(r).toMatchObject({ repetida: true, data: { id: salida.id }, day: { totalMinutes: 480, isOpen: false } });
    sinEfectos(activa);

    // En aprendizaje la respuesta sigue siendo el rechazo de siempre de una segunda salida, pero YA NO reabre la jornada
    // de ayer ni suma otra vez sus minutos. Antes sí: `reconcileOpenDay` no veía la salida del turno de noche (cae al día
    // siguiente), reabría la jornada y la salida atómica la cerraba sumando 480 + 480. Eso era la salida doble en la
    // nómina, no un comportamiento que haya que conservar «hasta activar la regla». La regla sigue contando lo que habría
    // contestado. (Un turno de día ya se rechazaba así.)
    const aprendiendo = escenario({ filas: [entrada, salida], dias: [dia], modo: 'aprendizaje' });
    await expect(aprendiendo.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA)).rejects.toThrow('Ya existe una salida registrada para hoy');
    expect(aprendiendo.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(aprendiendo.prisma.attendanceDay.update).not.toHaveBeenCalled();
    expect(aprendiendo.prisma.attendanceDay.updateMany).not.toHaveBeenCalled();
    expect(aprendiendo.prisma.attendance.create).not.toHaveBeenCalled();
    expect(aprendiendo.reglas.decidir).toHaveBeenCalledTimes(1);
    expect(aprendiendo.reglas.decidir).toHaveBeenCalledWith('idempotencia_checada', { companyId: EMPRESA, chocaria: true });
  });
});

describe('salida: carrera de dos peticiones (el índice único)', () => {
  const abierta = () => jornada({ date: workDateColumn(AHORA), isOpen: true, lastEntryAt: hace(300) });

  it('sin la regla es el mismo 400 de siempre', async () => {
    const e = escenario({ dias: [abierta()], modo: null });
    e.prisma.attendance.create.mockRejectedValue(P2002);
    const fallo = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);
    expect(fallo).toBeInstanceOf(ChecadaDuplicadaError);
    expect(fallo.getResponse()).toEqual(rechazoSalidaYaRegistrada());
    expect(e.prisma.attendanceDay.update).not.toHaveBeenCalled();
    expect(e.prisma.attendanceDay.updateMany).not.toHaveBeenCalled();
  });

  it('con la regla activa y la ganadora siendo este mismo toque: éxito repetido, sin cerrar de nuevo y sin foto huérfana', async () => {
    const e = escenario({ dias: [abierta()], modo: 'activa' });
    e.prisma.attendance.create.mockImplementation(async (args: Fila) => {
      e.filas.push(checada({ type: 'salida', timestamp: hace(0), workDate: args.data.workDate, photoUrl: '/uploads/attendance/la-ganadora.jpg' }));
      throw P2002;
    });

    const r: any = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA);

    expect(r).toMatchObject({ repetida: true, data: { type: 'salida', photoUrl: '/uploads/attendance/la-ganadora.jpg' } });
    expect(e.prisma.attendanceDay.update).not.toHaveBeenCalled();
    expect(e.prisma.attendanceDay.updateMany).not.toHaveBeenCalled();
    expect(e.prisma.user.update).not.toHaveBeenCalled();
    expect(e.prisma.locationTracking.updateMany).not.toHaveBeenCalled();
    expect(e.eventos.publish).not.toHaveBeenCalled();
    expect(e.avisos.notifyAttendanceChange).not.toHaveBeenCalled();
    expect(fotosEnDisco()).toEqual([]);
  });

  it('si la relectura no encuentra la ganadora: el 400 de siempre', async () => {
    const e = escenario({ dias: [abierta()], modo: 'activa' });
    e.prisma.attendance.create.mockRejectedValue(P2002);
    const fallo = await e.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA).catch((x) => x);
    expect(fallo.getResponse()).toEqual(rechazoSalidaYaRegistrada());
    expect(e.prisma.attendanceDay.update).not.toHaveBeenCalled();
    expect(e.prisma.attendanceDay.updateMany).not.toHaveBeenCalled();
  });
});
