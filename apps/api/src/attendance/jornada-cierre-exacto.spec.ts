import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AttendanceService } from './attendance.service.js';
import { PETICION_APP } from './peticion-de-app.testing.js';
import { workDateColumn } from '../common/time/workday.js';

/**
 * Los minutos de la jornada (de ahí sale la nómina) cuando algo dejó la fila de `AttendanceDay` fuera de lo que dicen
 * las checadas. Cierra lo que encontraron los dos escépticos de la pieza «asistencia» (29-11):
 *
 *  1. Una salida con hora FUTURA (una corrección con el año mal puesto) ya no cuenta como salida que cerró la jornada:
 *     antes dejaba a la persona sin poder checar.
 *  2. Reabrir una jornada ya cerrada que no tiene ninguna salida desde ese día pone sus minutos en 0: los que traía eran
 *     de una salida que se borró (deshacer la de un turno de noche) y el cierre sumaba encima (1,110 en vez de 630).
 *     Un tramo cerrado de verdad NO se pierde: si hubiera salida, la jornada no se reabre.
 *  3. La salida de la mañana (fin del turno de ayer) no es la salida de la entrada de hoy.
 *  4. `recalcularJornada` (corregir, registrar por jefe, deshacer) ve la salida de un turno de noche, que cae al día
 *     siguiente. Con las checadas de un solo día de calendario el cálculo es el de siempre.
 *
 * Prisma es un doble en memoria con las reglas que importan de Postgres: un índice único por persona, tipo y día de
 * jornada, un `upsert` por fecha y un `updateMany` que compara y cambia en un solo paso. El mismo comportamiento contra
 * Postgres de verdad está en `jornada-cierre-exacto.base.spec.ts` (se salta sin `NEXARA_PRUEBAS_URL`).
 */

const EMPRESA = 7;
const ANA = 3;
const FOTO = 'data:image/jpeg;base64,AAAA';
const SALIDA = { type: 'salida' as const, photoBase64: FOTO, confirmada: true };
/** Hora de México (UTC-6, sin horario de verano) → Date. */
const mx = (y: number, m: number, d: number, hh: number, mm = 0) => new Date(Date.UTC(y, m - 1, d, hh + 6, mm));
const LUN = (hh: number, mm = 0) => mx(2026, 11, 30, hh, mm);
const MAR = (hh: number, mm = 0) => mx(2026, 12, 1, hh, mm);
const MIE = (hh: number, mm = 0) => mx(2026, 12, 2, hh, mm);
const dia = (d: Date) => workDateColumn(d);

type Fila = Record<string, any>;
const P2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });

let seq = 700;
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
const entrada = (ts: Date, o: Fila = {}) => checada({ type: 'entrada', timestamp: ts, ...o });
const salida = (ts: Date, o: Fila = {}) => checada({ type: 'salida', timestamp: ts, ...o });

/** ¿Esta fila cumple el `where`? Solo lo que usa el servicio; lo demás revienta para que se note. */
function cumple(fila: Fila, donde: Fila): boolean {
  return Object.entries(donde).every(([k, v]) => {
    if (k === 'OR') return (v as Fila[]).some((c) => cumple(fila, c));
    const x = fila[k];
    if (v instanceof Date) return x instanceof Date && x.getTime() === v.getTime();
    if (v && typeof v === 'object') {
      return Object.entries(v).every(([op, lim]) => {
        if (op === 'in') return (lim as any[]).includes(x);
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

function mundo(o: { filas: Fila[]; dias: Fila[]; conRegla?: boolean }) {
  const filas = o.filas.map((f) => ({ ...f }));
  const dias = o.dias.map((f) => ({ ...f }));
  const ordenar = (r: Fila[], orderBy: Fila | undefined) => {
    if (orderBy?.timestamp) r.sort((a, b) => (orderBy.timestamp === 'desc' ? -1 : 1) * (a.timestamp.getTime() - b.timestamp.getTime()));
    if (orderBy?.date === 'desc') r.sort((a, b) => b.date.getTime() - a.date.getTime());
    return r;
  };
  const buscar = (fuente: Fila[]) => (args: Fila) => {
    const f = ordenar(
      fuente.filter((x) => cumple(x, args.where ?? {})),
      args.orderBy,
    )[0];
    if (!f) return Promise.resolve(null);
    if (args.select) return Promise.resolve(Object.fromEntries(Object.keys(args.select).map((k) => [k, f[k]])));
    return Promise.resolve({ ...f, ...(args.include?.user ? { user: { id: f.userId, nombre: 'Ana' } } : {}) });
  };
  const aplicar = (fila: Fila, data: Fila) => {
    const { totalMinutes, ...resto } = data;
    Object.assign(fila, resto);
    if (totalMinutes?.increment != null) fila.totalMinutes = (fila.totalMinutes ?? 0) + totalMinutes.increment;
    else if (typeof totalMinutes === 'number') fila.totalMinutes = totalMinutes;
  };
  const prisma: any = {
    attendance: {
      // El índice único de la base: una entrada y una salida por persona y día de jornada.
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
      findMany: jest.fn(async (args: Fila) => ordenar(filas.filter((f) => cumple(f, args.where ?? {})), { timestamp: 'asc' })),
      update: jest.fn(async (args: Fila) => {
        const fila = filas.find((f) => f.id === args.where.id);
        if (fila) Object.assign(fila, args.data);
        return { ...fila, user: { id: ANA, nombre: 'Ana' } };
      }),
      delete: jest.fn(async (args: Fila) => {
        const i = filas.findIndex((f) => f.id === args.where.id);
        if (i >= 0) filas.splice(i, 1);
        return {};
      }),
    },
    attendanceDay: {
      findFirst: jest.fn(buscar(dias)),
      findMany: jest.fn(async (args: Fila) => dias.filter((d) => cumple(d, args.where ?? {}))),
      upsert: jest.fn(async (args: Fila) => {
        const { date } = args.where.companyId_userId_date;
        const existente = dias.find((d) => d.date instanceof Date && d.date.getTime() === date.getTime());
        if (existente) {
          aplicar(existente, args.update);
          return { ...existente };
        }
        const nueva = jornada({ date, isOpen: true, ...args.create });
        dias.push(nueva);
        return { ...nueva };
      }),
      update: jest.fn(async (args: Fila) => {
        const d = dias.find((x) => x.id === args.where.id);
        if (!d) throw new Error('P2025');
        aplicar(d, args.data);
        return { ...d };
      }),
      // Comparar y cambiar en un solo paso, como una sentencia UPDATE … WHERE de Postgres: sin `await` en medio.
      updateMany: jest.fn(async (args: Fila) => {
        const d = dias.find((x) => cumple(x, args.where ?? {}));
        if (!d) return { count: 0 };
        aplicar(d, args.data);
        return { count: 1 };
      }),
    },
    attendanceCorrection: { create: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]) },
    user: { update: jest.fn().mockResolvedValue({}), findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn().mockResolvedValue({ id: ANA, nombre: 'Ana' }) },
    notification: { create: jest.fn().mockResolvedValue({}) },
    locationTracking: { create: jest.fn().mockResolvedValue({}), updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };
  // Los modelos que ninguna de estas pruebas ejercita (sesiones de actividades, guardias…) contestan «nada».
  const conRelleno = new Proxy(prisma, {
    get(t, p: string) {
      if (p in t || typeof p !== 'string' || p.startsWith('$') || p === 'then') return t[p];
      return new Proxy({}, { get: (_m, fn: string) => async () => (fn === 'findMany' ? [] : fn === 'count' ? 0 : fn.startsWith('find') ? null : {}) });
    },
  });
  const reglas = o.conRegla
    ? { decidir: jest.fn(async (_c: string, d: { chocaria: boolean }) => ({ aplicar: d.chocaria, modo: 'activa' })) }
    : undefined;
  const avisos = { notifyAttendanceChange: jest.fn().mockResolvedValue(undefined), notifyAttendanceFlagged: jest.fn().mockResolvedValue(undefined) };
  const eventos = { publish: jest.fn() };
  const service = new AttendanceService(
    conRelleno as any,
    { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as any,
    avisos as any,
    undefined,
    eventos as any,
    undefined,
    reglas as any,
  );
  jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
  return { service, prisma, filas, dias, avisos, eventos };
}

type Mundo = ReturnType<typeof mundo>;
const salir = (m: Mundo) => m.service.register(SALIDA as any, ANA, PETICION_APP, EMPRESA) as Promise<any>;
const recalcular = (m: Mundo, at: Date) => (m.service as any).recalcularJornada(ANA, at, EMPRESA) as Promise<void>;
const rh = { id: 99, email: 'rh@nexara.com.mx', roleKey: 'rh', permissions: [] };
/** La jornada de una fecha, tal como quedó. */
const jornadaDe = (m: Mundo, d: Date) => m.dias.find((x) => x.date.getTime() === dia(d).getTime());
const deLaFila = (j: Fila | undefined) => j && { min: j.totalMinutes, abierta: j.isOpen, entrada: j.lastEntryAt };

beforeEach(() => jest.useFakeTimers().setSystemTime(MAR(9)));
afterEach(() => jest.useRealTimers());

describe('reabrir una jornada mal cerrada: valen los minutos de las checadas, no los de la fila vieja', () => {
  it.each([false, true])('Y8: salida de turno de noche deshecha, jornada cerrada con 480 min: sale a las 08:30 y suma 630 una vez, no 1,110 (conRegla=%s)', async (conRegla) => {
    jest.setSystemTime(MAR(8, 30));
    const e = entrada(LUN(22));
    const m = mundo({ filas: [e], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })], conRegla });

    const r = await salir(m);

    expect(r.message).toBe('Salida registrada exitosamente');
    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 630, abierta: false, entrada: null });
    expect(m.filas.filter((f) => f.type === 'salida')).toHaveLength(1);
  });

  it('al reabrir escribe 0 minutos (y la hora de la entrada); no toca nada más', async () => {
    jest.setSystemTime(MAR(8, 30));
    const e = entrada(LUN(22));
    const m = mundo({ filas: [e], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })] });

    await salir(m);

    expect(m.prisma.attendanceDay.upsert).toHaveBeenCalledTimes(1);
    expect(m.prisma.attendanceDay.upsert.mock.calls[0][0].update).toEqual({ totalMinutes: 0, lastEntryAt: e.timestamp, isOpen: true });
  });

  it('una jornada de día con minutos que ya no tienen respaldo (AttendanceDay 123 de producción: 316 min, sin salida) tampoco los arrastra', async () => {
    jest.setSystemTime(MAR(8, 30));
    const e = entrada(LUN(9));
    const m = mundo({ filas: [e], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 316 })] });

    await salir(m);

    // 23 h 30 min desde la entrada del lunes: 1,410. Antes: 316 + 1,410 = 1,726.
    expect(jornadaDe(m, LUN(9))).toMatchObject({ totalMinutes: 1410, isOpen: false });
  });

  it('con UNA salida normal y la jornada abierta nada de esto se ejecuta: ni se lee ni se reabre', async () => {
    jest.setSystemTime(MAR(17));
    const e = entrada(MAR(9));
    const m = mundo({ filas: [e], dias: [jornada({ date: e.workDate, isOpen: true, lastEntryAt: e.timestamp })] });

    const r = await salir(m);

    expect(r.day).toMatchObject({ totalMinutes: 480, isOpen: false });
    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
  });

  // Por qué 0 y no «recalcular los tramos cerrados»: no puede haber un tramo cerrado. El índice único de `Attendance`
  // deja UNA entrada y UNA salida por persona y día de jornada, y un segundo turno es OTRA jornada (otra fila). Y la
  // jornada solo se reabre cuando NO existe ninguna salida desde el inicio de ese día: con una salida a las 13:00 (240 min)
  // no se reabre, así que esos 240 nunca se pierden.
  it('con un tramo ya cerrado (entrada 09:00, salida 13:00, 240 min) y la fila «cerrada por error»: NO se reabre y conserva los 240', async () => {
    jest.setSystemTime(MAR(18));
    const e = entrada(MAR(9));
    const m = mundo({
      filas: [e, salida(MAR(13), { workDate: e.workDate })],
      dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 240 })],
    });

    const fallo = await salir(m).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(deLaFila(jornadaDe(m, MAR(9)))).toEqual({ min: 240, abierta: false, entrada: null });
    expect(m.filas.filter((f) => f.type === 'salida')).toHaveLength(1);
  });

  it('una segunda entrada del mismo día de calendario (segundo turno de noche) es OTRA jornada: no toca la primera', async () => {
    jest.setSystemTime(MAR(23));
    const turno1 = entrada(MAR(8));
    const fin1 = salida(MAR(17), { workDate: turno1.workDate });
    const turno2 = entrada(MAR(22, 30), { workDate: dia(MIE(0)) }); // workDate de MAÑANA: la jornada del segundo turno
    const m = mundo({ filas: [turno1, fin1, turno2], dias: [jornada({ date: turno1.workDate, isOpen: false, totalMinutes: 540 })] });

    const fallo = await salir(m).catch((x) => x);

    // La jornada del segundo turno no tiene fila (desfasada): no se reabre la del primer turno ni se pierden sus 540.
    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(deLaFila(jornadaDe(m, MAR(8)))).toEqual({ min: 540, abierta: false, entrada: null });
    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
  });
});

describe('una salida con hora futura (corrección con el año mal puesto) no cierra nada', () => {
  const FUTURO = mx(2027, 11, 30, 18);

  // F1 del escéptico, Postgres real: lun entrada 09:00 y salida 18:00 (540); RH corrige esa salida a 2027 (`corregirChecada`
  // le pone el workDate del día NUEVO); mar 09:00 entra, la fila de hoy quedó cerrada sin salida; mar 18:00 sale.
  it.each([false, true])('F1: la persona entra hoy, la fila de hoy quedó cerrada y sale a las 18:00: 540 min y sale (conRegla=%s)', async (conRegla) => {
    jest.setSystemTime(MAR(18));
    const lunes = entrada(LUN(9));
    const futura = salida(FUTURO); // workDate = 2027-11-30, como lo deja `corregirChecada`
    const hoy = entrada(MAR(9));
    const m = mundo({
      filas: [lunes, futura, hoy],
      dias: [jornada({ date: lunes.workDate, isOpen: false, totalMinutes: 540 }), jornada({ date: hoy.workDate, isOpen: false, totalMinutes: 0 })],
      conRegla,
    });

    const r = await salir(m);

    expect(r.message).toBe('Salida registrada exitosamente');
    expect(jornadaDe(m, MAR(9))).toMatchObject({ totalMinutes: 540, isOpen: false });
    expect(jornadaDe(m, LUN(9))).toMatchObject({ totalMinutes: 540, isOpen: false });
    expect(m.filas.filter((f) => f.type === 'salida' && f.workDate.getTime() === dia(MAR(9)).getTime())).toHaveLength(1);
  });

  it('si la salida futura conserva el workDate de la jornada (no lo produce la app, sí un arreglo a mano) NO se reabre: se rechaza y la fila queda como estaba', async () => {
    jest.setSystemTime(MAR(8, 30));
    const lunes = entrada(LUN(9));
    const m = mundo({
      filas: [lunes, salida(FUTURO, { workDate: lunes.workDate })],
      dias: [jornada({ date: lunes.workDate, isOpen: false, totalMinutes: 540 })],
    });

    const fallo = await salir(m).catch((x) => x);

    // Reabrirla era una trampa: la salida de la persona choca con el índice único, falla y la jornada se quedaba abierta con 0.
    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(deLaFila(jornadaDe(m, LUN(9)))).toEqual({ min: 540, abierta: false, entrada: null });
  });

  it('límite conocido: sin entrada de hoy, la entrada de ayer con salida futura cuenta como sin salida (igual que un olvido de ayer)', async () => {
    jest.setSystemTime(MAR(8, 30));
    const lunes = entrada(LUN(9));
    const m = mundo({ filas: [lunes, salida(FUTURO)], dias: [jornada({ date: lunes.workDate, isOpen: false, totalMinutes: 540 })] });

    const r = await salir(m);

    expect(r.message).toBe('Salida registrada exitosamente');
    expect(jornadaDe(m, LUN(9))).toMatchObject({ totalMinutes: 1410, isOpen: false });
  });
});

describe('la salida de la mañana (fin del turno de ayer) no es la salida de la entrada de hoy', () => {
  /** Anoche 22:00 → hoy 06:00 (480 min, workDate de ayer). Hoy 09:00 entró de día, pero su fila quedó desfasada. */
  function nocheYDia(filaDeHoy: Fila | null) {
    const anoche = entrada(LUN(22));
    const alba = salida(MAR(6), { workDate: anoche.workDate });
    const hoy = entrada(MAR(9));
    return mundo({
      filas: [anoche, alba, hoy],
      dias: [jornada({ date: anoche.workDate, isOpen: false, totalMinutes: 480 }), ...(filaDeHoy ? [{ ...filaDeHoy, date: hoy.workDate }] : [])],
    });
  }

  it.each([
    ['cerrada con 0', { isOpen: false, totalMinutes: 0 }],
    ['abierta sin la hora de entrada', { isOpen: true, lastEntryAt: null }],
    ['sin fila', null],
  ])('Y2 x T3: la fila de hoy %s y sale a las 10:00: 60 min, y lo de anoche intacto', async (_c, fila) => {
    jest.setSystemTime(MAR(10));
    const m = nocheYDia(fila ? jornada(fila) : null);

    const r = await salir(m);

    expect(r.message).toBe('Salida registrada exitosamente');
    expect(jornadaDe(m, MAR(9))).toMatchObject({ totalMinutes: 60, isOpen: false });
    expect(jornadaDe(m, LUN(22))).toMatchObject({ totalMinutes: 480, isOpen: false });
    // Su salida es de hoy; la de anoche conserva su jornada.
    expect(m.filas.filter((f) => f.type === 'salida').map((f) => f.workDate.getTime()).sort()).toEqual([dia(LUN(22)).getTime(), dia(MAR(9)).getTime()]);
  });

  // Límite conocido: la salida de un turno de noche que registró el JEFE nace con el workDate del día de calendario de
  // su hora (hoy), y choca con la que la persona va a checar hoy. En ese caso se deja como estaba: se rechaza sin tocar
  // nada y RH lo arregla a mano.
  it('límite conocido: si la salida de la mañana la registró el jefe (workDate de hoy) se rechaza sin reabrir ni tocar nada', async () => {
    jest.setSystemTime(MAR(10));
    const anoche = entrada(LUN(22));
    const hoy = entrada(MAR(9));
    const m = mundo({
      filas: [anoche, salida(MAR(6, 30), { workDate: dia(MAR(6)) }), hoy],
      dias: [jornada({ date: anoche.workDate, isOpen: false, totalMinutes: 510 }), jornada({ date: hoy.workDate, isOpen: false, totalMinutes: 0 })],
    });

    const fallo = await salir(m).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(m.dias.map((d) => d.totalMinutes).sort()).toEqual([0, 510]);
  });

  // Mutante del revisor (29-11): sin `entry.workDate === dia` en `esDeEstaJornada` ninguna prueba fallaba, porque la del
  // segundo turno la salvaba la guarda de «esa jornada ya tiene su salida». Aquí NO hay salida con el workDate del martes
  // (la de las 06:00 es de la jornada del lunes) y la entrada de las 22:30 es de la jornada del miércoles: reabrir «el
  // martes» inventaría una jornada que no existe y cerraría la salida del miércoles en ella.
  it('una entrada que es de OTRA jornada (la del miércoles) con una salida anterior de la jornada del lunes: no se reabre «el martes»', async () => {
    jest.setSystemTime(MIE(6, 10));
    const lunes = entrada(LUN(22));
    const alba = salida(MAR(6), { workDate: lunes.workDate }); // fin del turno del lunes
    const segundoTurno = entrada(MAR(22, 30), { workDate: dia(MIE(0)) }); // jornada del miércoles, sin fila
    const m = mundo({ filas: [lunes, alba, segundoTurno], dias: [jornada({ date: lunes.workDate, isOpen: false, totalMinutes: 480 })] });

    const fallo = await salir(m).catch((x) => x);

    // Como en 472d15552: se rechaza y no se escribe nada (la fila desfasada de la jornada del miércoles la arregla RH).
    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(m.dias.map((d) => d.date.getTime())).toEqual([lunes.workDate.getTime()]);
    expect(m.filas.filter((f) => f.type === 'salida')).toHaveLength(1);
  });
});

describe('corregir la hora de una checada no puede ser a futuro', () => {
  const fila = () => entrada(MAR(8, 30));

  it('rechaza una hora futura con un mensaje claro y no toca nada', async () => {
    jest.setSystemTime(MAR(9));
    const f = fila();
    const m = mundo({ filas: [f], dias: [] });

    const fallo = await m.service.corregirChecada(rh as any, f.id, { timestamp: mx(2027, 12, 1, 9).toISOString(), motivo: 'Corrección de la hora real' }, EMPRESA).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(String(fallo.getResponse().message)).toMatch(/no puede estar en el futuro/);
    expect(m.prisma.attendance.update).not.toHaveBeenCalled();
    expect(m.prisma.attendanceCorrection.create).not.toHaveBeenCalled();
  });

  it('un minuto de margen (reloj del servidor contra el de quien corrige) sí pasa; dos minutos no', async () => {
    jest.setSystemTime(MAR(9));
    const ok = mundo({ filas: [fila()], dias: [] });
    await expect(
      ok.service.corregirChecada(rh as any, ok.filas[0].id, { timestamp: new Date(MAR(9).getTime() + 59_000).toISOString(), motivo: 'Corrección de la hora real' }, EMPRESA),
    ).resolves.toMatchObject({ message: 'Checada corregida' });

    const mal = mundo({ filas: [fila()], dias: [] });
    await expect(
      mal.service.corregirChecada(rh as any, mal.filas[0].id, { timestamp: new Date(MAR(9).getTime() + 120_000).toISOString(), motivo: 'Corrección de la hora real' }, EMPRESA),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('una hora pasada (lo de siempre) se corrige y queda el antes y el después', async () => {
    jest.setSystemTime(MAR(18));
    const f = fila();
    const m = mundo({ filas: [f], dias: [] });

    await m.service.corregirChecada(rh as any, f.id, { timestamp: MAR(8).toISOString(), motivo: 'Entró a planta sin señal' }, EMPRESA);

    expect(m.prisma.attendanceCorrection.create).toHaveBeenCalledWith({ data: expect.objectContaining({ antes: f.timestamp, despues: MAR(8) }) });
  });
});

describe('recalcularJornada: con las checadas de un solo día es el cálculo de siempre', () => {
  it('entrada y salida del mismo día: minutos = salida − entrada (techo) y la jornada cerrada', async () => {
    const e = entrada(MAR(9));
    const m = mundo({ filas: [e, salida(MAR(17, 1), { workDate: e.workDate })], dias: [jornada({ date: e.workDate, isOpen: true, lastEntryAt: e.timestamp, totalMinutes: 77 })] });

    await recalcular(m, MAR(17, 1));

    expect(deLaFila(jornadaDe(m, MAR(9)))).toEqual({ min: 481, abierta: false, entrada: null });
  });

  it('entrada sin salida ese día y sin salida después: jornada abierta con 0', async () => {
    const e = entrada(MAR(9));
    const m = mundo({ filas: [e], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })] });

    await recalcular(m, MAR(17));

    expect(deLaFila(jornadaDe(m, MAR(9)))).toEqual({ min: 0, abierta: true, entrada: e.timestamp });
  });

  it('un día sin entrada y sin entrada de la víspera: no escribe nada', async () => {
    const m = mundo({ filas: [], dias: [] });

    await recalcular(m, MAR(17));

    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
  });

  it('con varias entradas en el día usa la primera y la última salida de ese día (como siempre)', async () => {
    const primera = entrada(MAR(8));
    const m = mundo({
      filas: [primera, salida(MAR(17), { workDate: primera.workDate }), entrada(MAR(22, 30), { workDate: dia(MIE(0)) })],
      dias: [jornada({ date: primera.workDate, isOpen: false, totalMinutes: 540 })],
    });

    await recalcular(m, MAR(17));

    expect(deLaFila(jornadaDe(m, MAR(8)))).toEqual({ min: 540, abierta: false, entrada: null });
  });
});

describe('recalcularJornada con un turno de noche (la salida cae al día siguiente)', () => {
  /** Lunes 22:00 → martes 06:00, jornada del lunes cerrada con 480. */
  const noche = (extra: Fila[] = [], minutos = 480) => {
    const e = entrada(LUN(22));
    const s = salida(MAR(6), { workDate: e.workDate });
    return { e, s, m: mundo({ filas: [e, s, ...extra], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: minutos })] }) };
  };

  it('C: corregir la hora de la SALIDA (06:00 → 06:30) llega a la nómina: 510', async () => {
    const { s, m } = noche();
    m.filas.find((f) => f.id === s.id)!.timestamp = MAR(6, 30);

    await recalcular(m, MAR(6, 30));

    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 510, abierta: false, entrada: null });
    // La fila del martes no se inventa: la jornada es la de la entrada.
    expect(jornadaDe(m, MAR(6))).toBeUndefined();
  });

  it('B: corregir la hora de la ENTRADA (22:00 → 21:30) ya no reabre la jornada con 0: 510 cerrada', async () => {
    const { m } = noche();
    m.filas.find((f) => f.type === 'entrada')!.timestamp = LUN(21, 30);

    await recalcular(m, LUN(21, 30));

    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 510, abierta: false, entrada: null });
  });

  it('A: la salida de la mañana se borró (deshacer): la jornada de anoche vuelve a quedar abierta con 0 y su hora de entrada', async () => {
    const { e, s, m } = noche();
    m.filas.splice(m.filas.findIndex((f) => f.id === s.id), 1);

    await recalcular(m, s.timestamp);

    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 0, abierta: true, entrada: e.timestamp });
  });

  it('JEFE: el jefe registra la salida de las 06:00 de un turno de noche: se cierra la jornada de anoche con 480', async () => {
    jest.setSystemTime(MAR(8, 30));
    const e = entrada(LUN(22));
    const m = mundo({ filas: [e], dias: [jornada({ date: e.workDate, isOpen: true, lastEntryAt: e.timestamp })] });

    const r: any = await m.service.registrarPorJefe(rh as any, { userId: ANA, type: 'salida', timestamp: MAR(6).toISOString(), motivo: 'Se le olvidó checar su salida' }, EMPRESA);

    expect(r.message).toBe('Salida registrada');
    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 480, abierta: false, entrada: null });
  });

  it('corregir la salida de un turno de noche por la ruta de corregirChecada llega a los minutos', async () => {
    jest.setSystemTime(MAR(9));
    const { s, m } = noche();

    await m.service.corregirChecada(rh as any, s.id, { timestamp: MAR(6, 45).toISOString(), motivo: 'Salió 45 minutos después de las seis' }, EMPRESA);

    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 525, abierta: false, entrada: null });
  });

  it('la salida de la mañana ANTERIOR a la entrada de hoy no cierra la jornada de hoy: corregir la entrada de hoy la deja abierta (antes: cerrada con 0)', async () => {
    const { m } = noche();
    const hoy = entrada(MAR(9, 5));
    m.filas.push(hoy);
    m.dias.push(jornada({ date: hoy.workDate, isOpen: true, lastEntryAt: MAR(9), totalMinutes: 0 }));

    await recalcular(m, MAR(9, 5));

    expect(deLaFila(jornadaDe(m, MAR(9)))).toEqual({ min: 0, abierta: true, entrada: hoy.timestamp });
    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 480, abierta: false, entrada: null });
  });

  it('una salida que cae después de una entrada NUEVA es de la jornada siguiente: la de anoche sigue abierta', async () => {
    const e = entrada(LUN(22));
    const siguiente = entrada(MAR(22), { workDate: dia(MAR(22)) });
    const m = mundo({
      filas: [e, siguiente, salida(MIE(6), { workDate: siguiente.workDate })],
      dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })],
    });

    await recalcular(m, LUN(22));

    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 0, abierta: true, entrada: e.timestamp });
  });

  it('una salida a más de 24 h de la entrada no es de esa jornada', async () => {
    const e = entrada(LUN(9));
    const m = mundo({ filas: [e, salida(MIE(10), { workDate: dia(MIE(10)) })], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })] });

    await recalcular(m, LUN(9));

    expect(deLaFila(jornadaDe(m, LUN(9)))).toEqual({ min: 0, abierta: true, entrada: e.timestamp });
  });

  it('la víspera ya cerrada con su salida: recalcular otro día sin entrada solo repite lo que ya decían las checadas (480)', async () => {
    const { m } = noche();

    await recalcular(m, MAR(3));

    expect(deLaFila(jornadaDe(m, LUN(22)))).toEqual({ min: 480, abierta: false, entrada: null });
  });

  // Mutante del revisor (29-11): sin la comprobación «hay una entrada nueva en medio» de `salidaDeLaJornada`, ninguna prueba
  // fallaba, porque la de arriba usa una salida a 32 h de la entrada y ya la descarta el tope de 24 h.
  it('una salida A MENOS de 24 h pero después de una entrada NUEVA del mismo día es del segundo turno: la primera jornada sigue abierta con 0', async () => {
    const primera = entrada(LUN(9));
    const segunda = entrada(LUN(22, 30), { workDate: dia(MAR(0)) }); // segundo turno de noche: jornada de mañana
    const m = mundo({
      filas: [primera, segunda, salida(MAR(6, 10), { workDate: segunda.workDate })], // 21 h 10 min después de la primera entrada
      dias: [jornada({ date: primera.workDate, isOpen: false, totalMinutes: 480 })],
    });

    await recalcular(m, LUN(9));

    expect(deLaFila(jornadaDe(m, LUN(9)))).toEqual({ min: 0, abierta: true, entrada: primera.timestamp });
  });
});

describe('una corrección que manda la salida a más de 24 h de su entrada no reabre una jornada que SÍ tiene su salida', () => {
  // El tope de 24 h de `salidaDeLaJornada` solo dice «esa salida no es de esa entrada»; no prueba que la jornada no tenga
  // salida. La salida corregida SIGUE existiendo (solo cambió de día de calendario): reabrir la jornada con 0 minutos
  // sacaba los minutos de la nómina y el siguiente toque de salida pisaba la que corrigió RH. 472d15552 no escribía nada.
  const rhCorrige = (m: Mundo, id: number, a: Date) =>
    m.service.corregirChecada(rh as any, id, { timestamp: a.toISOString(), motivo: 'Corrección de la hora real de la salida' }, EMPRESA);

  it.each([
    ['lun 09:00 → 17:00 (480) y RH la mueve al mar 09:30, a 24 h 30 min de la entrada', LUN(9), LUN(17), MAR(9, 30), 480],
    ['turno de 24 h: lun 08:00 → mar 08:00 (1,440) y RH la mueve al mar 08:40', LUN(8), MAR(8), MAR(8, 40), 1440],
    ['olvido cerrado al otro día: lun 09:00 → mar 10:00 (1,500) y RH la mueve al mar 09:30', LUN(9), MAR(10), MAR(9, 30), 1500],
  ])('%s: la jornada conserva sus minutos y sigue cerrada (como en 472d15552)', async (_c, e0, s0, nueva, minutosAntes) => {
    jest.setSystemTime(MAR(12));
    const e = entrada(e0);
    const s = salida(s0, { workDate: e.workDate });
    const m = mundo({ filas: [e, s], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: minutosAntes })] });

    await rhCorrige(m, s.id, nueva);

    expect(m.prisma.attendanceDay.upsert).not.toHaveBeenCalled();
    expect(deLaFila(jornadaDe(m, e0))).toEqual({ min: minutosAntes, abierta: false, entrada: null });
    // La salida corregida sigue ahí, con su hora nueva: nada la borró ni la desvinculó.
    expect(m.filas.find((f) => f.id === s.id)!.timestamp).toEqual(nueva);
  });

  it('a 24 h 30 min la jornada NO se vuelve a abrir y el toque de salida de la tarde se rechaza sin pisar la salida corregida', async () => {
    jest.setSystemTime(MAR(12));
    const e = entrada(LUN(9));
    const s = salida(LUN(17), { workDate: e.workDate });
    const m = mundo({ filas: [e, s], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })] });
    await rhCorrige(m, s.id, MAR(9, 30));
    jest.setSystemTime(MAR(18));

    const fallo = await salir(m).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(deLaFila(jornadaDe(m, LUN(9)))).toEqual({ min: 480, abierta: false, entrada: null });
    expect(m.filas.filter((f) => f.type === 'salida').map((f) => f.timestamp.getTime())).toEqual([MAR(9, 30).getTime()]);
  });

  it('a 23 h 30 min SÍ es de esa jornada (el tope no cambia): la corrección llega a los minutos', async () => {
    jest.setSystemTime(MAR(12));
    const e = entrada(LUN(9));
    const s = salida(LUN(17), { workDate: e.workDate });
    const m = mundo({ filas: [e, s], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })] });

    await rhCorrige(m, s.id, MAR(8, 30));

    expect(deLaFila(jornadaDe(m, LUN(9)))).toEqual({ min: 1410, abierta: false, entrada: null });
  });

  it('si el día tocado ya no tiene NINGUNA salida (deshacer) sí se reabre con 0, como siempre', async () => {
    const e = entrada(LUN(9));
    const m = mundo({ filas: [e], dias: [jornada({ date: e.workDate, isOpen: false, totalMinutes: 480 })] });

    await recalcular(m, MAR(10)); // se acaba de borrar la salida del martes 10:00; el martes no tiene entrada

    expect(deLaFila(jornadaDe(m, LUN(9)))).toEqual({ min: 0, abierta: true, entrada: e.timestamp });
  });
});
