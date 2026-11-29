import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { ReglasNuevasService } from '../common/reglas-nuevas/reglas-nuevas.service.js';
import { runWithTenantAsync } from '../common/tenant/tenant-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AttendanceService } from './attendance.service.js';
import { PETICION_APP } from './peticion-de-app.testing.js';

/**
 * Salida doble contra Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`, ver `common/piloto/base-desechable.ts`).
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nexara_molde npx jest --runInBand src/attendance/salida-simultanea.base
 *
 * Dos salidas de la misma persona al mismo tiempo sumaban los minutos del día dos veces (de `AttendanceDay.totalMinutes`
 * sale la nómina). La carrera es real y se fuerza sin depender de la suerte: la prueba toma la fila de la jornada con
 * `SELECT … FOR UPDATE`, lanza las peticiones, espera a que TODAS estén detenidas en el `UPDATE` que cierra la jornada
 * (`pg_stat_activity`) y suelta el candado. A partir de ahí es Postgres quien decide: la primera cierra y suma; la
 * segunda re-evalúa su condición sobre la fila ya cerrada. Con una sola salida el resultado es el de siempre, al minuto.
 *
 * Solo se falsea la fecha: los temporizadores siguen siendo reales para que Prisma trabaje normal.
 */

const SOLO_FECHA = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

const FOTO = 'data:image/jpeg;base64,AAAA';
const MIN = 60_000;
/** Martes 1-dic-2026, 09:00 en México. */
const MARTES_9AM = new Date('2026-12-01T15:00:00Z');
const en = (base: Date, min: number) => new Date(base.getTime() + min * MIN);
const esperar = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));

conBaseDesechable('salida doble contra Postgres', (base) => {
  let n = 0;
  let raizFotos = '';

  beforeAll(() => {
    raizFotos = mkdtempSync(join(tmpdir(), 'nexara-salida-base-'));
    process.env.UPLOADS_ROOT = raizFotos;
  });
  afterAll(() => {
    rmSync(raizFotos, { recursive: true, force: true });
    delete process.env.UPLOADS_ROOT;
  });
  beforeEach(() => {
    jest.useFakeTimers({ now: MARTES_9AM, doNotFake: [...SOLO_FECHA] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const checadas = (userId: number) => base.prisma.attendance.findMany({ where: { userId }, orderBy: { id: 'asc' } });
  const jornadas = (userId: number) => base.prisma.attendanceDay.findMany({ where: { userId }, orderBy: { date: 'asc' } });

  /**
   * Lanza las peticiones con la fila de la jornada tomada: todas pasan sus lecturas con la jornada ABIERTA y se detienen
   * en el `UPDATE` que la cierra. Cuando `bloqueadas` llega a lo esperado se suelta el candado. `bloqueadas` dice cuántas
   * llegaron de verdad al `UPDATE` (una prueba que no prueba la carrera tiene que poder decirlo).
   */
  async function conLaJornadaTomada<T>(userId: number, lanzar: () => Array<Promise<T>>, esperadas: number, plazoMs = 8000) {
    const [dia] = await jornadas(userId);
    let promesas: Array<Promise<T>> = [];
    let bloqueadas = 0;
    await base.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "AttendanceDay" WHERE id = ${dia.id} FOR UPDATE`;
        promesas = lanzar();
        promesas.forEach((p) => p.catch(() => undefined)); // un rechazo antes del `UPDATE` no debe tumbar la prueba
        // Se cuenta por vueltas y no por reloj: `Date` está congelado en estas pruebas.
        for (let vuelta = 0; vuelta < plazoMs / 25; vuelta += 1) {
          const [{ n: cuantas }] = await base.prisma.$queryRaw<Array<{ n: number }>>`
            SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%UPDATE%AttendanceDay%'`;
          bloqueadas = cuantas;
          if (bloqueadas >= esperadas) break;
          await esperar(25);
        }
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
    return { resultados: await Promise.allSettled(promesas), bloqueadas };
  }
  const exitosas = <T>(r: Array<PromiseSettledResult<T>>) =>
    r.map((x) => {
      if (x.status === 'rejected') throw x.reason;
      return x.value;
    });

  async function sembrar(opciones: { regla?: boolean } = {}) {
    n += 1;
    const empresa = await base.prisma.companyProfile.create({ data: { legalName: `Empresa ${n}`, rfc: `CCC0101${String(n).padStart(2, '0')}CCC` } });
    const rol = await base.prisma.role.create({ data: { nombre: `Rol de prueba ${n}` } });
    const dep = await base.prisma.department.create({ data: { nombre: 'General', companyId: empresa.id } });
    const persona = (email: string) =>
      base.prisma.user.create({
        data: { nombre: email.split('@')[0], email, passwordHash: 'no-es-una-contrasena', roleId: rol.id, roleKey: 'COLABORADOR', departmentId: dep.id },
      });
    const ana = await persona(`ana${n}@prueba-salidas.mx`);
    let reglas: ReglasNuevasService | undefined;
    if (opciones.regla) {
      await base.prisma.systemSetting.create({ data: { key: 'reglas.idempotencia_checada.modo', value: 'activa', category: 'reglas' } });
      reglas = new ReglasNuevasService(base.prisma as never);
    }
    const avisos = { notifyAttendanceChange: jest.fn().mockResolvedValue(undefined), notifyAttendanceFlagged: jest.fn().mockResolvedValue(undefined) };
    const eventos = { publish: jest.fn() };
    const service = new AttendanceService(
      base.prisma as never,
      { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as never,
      avisos as never,
      undefined,
      eventos as never,
      undefined,
      reglas,
    );
    const entrada = () => service.register({ type: 'entrada', photoBase64: FOTO } as never, ana.id, PETICION_APP, empresa.id) as Promise<any>;
    const salida = () => service.register({ type: 'salida', photoBase64: FOTO, confirmada: true } as never, ana.id, PETICION_APP, empresa.id) as Promise<any>;
    /** Un cierre a medias: la salida ya está guardada pero la jornada sigue abierta (las dos peticiones la «reparan»). */
    const salidaPrevia = async (minutosDespuesDeLaEntrada: number) => {
      const [fila] = await checadas(ana.id);
      return base.prisma.attendance.create({
        data: {
          userId: ana.id,
          companyId: empresa.id,
          type: 'salida',
          timestamp: en(fila.timestamp, minutosDespuesDeLaEntrada),
          workDate: fila.workDate,
          deviceInfo: 'cierre a medias',
        },
      });
    };
    return { empresa, ana, service, avisos, eventos, entrada, salida, salidaPrevia };
  }

  describe('una sola salida: los minutos de siempre, al minuto', () => {
    // [segundos entre la entrada y la salida, minutos que se suman]: el techo de siempre.
    it.each([
      [61, 2],
      [60, 1],
      [8 * 3600, 480],
      [8 * 3600 + 1, 481],
    ])('%i s de jornada suman %i min y la jornada queda cerrada con la hora de entrada en null', async (segundos, minutos) => {
      const { ana, empresa, entrada, salida } = await sembrar();
      await entrada();
      jest.setSystemTime(new Date(MARTES_9AM.getTime() + segundos * 1000));

      const r = await salida();

      expect(r.message).toBe('Salida registrada exitosamente');
      const [dia] = await jornadas(ana.id);
      expect(dia).toMatchObject({ isOpen: false, lastEntryAt: null, totalMinutes: minutos, companyId: empresa.id });
      // La respuesta trae la jornada tal como quedó en la base.
      expect(r.day).toEqual(dia);
      expect((await checadas(ana.id)).map((f) => f.type)).toEqual(['entrada', 'salida']);
    });

    it('un segundo turno el mismo día conserva los minutos anteriores y suma los nuevos', async () => {
      const { ana, entrada, salida } = await sembrar();
      await entrada();
      jest.setSystemTime(en(MARTES_9AM, 60));
      await salida();
      // La jornada de la mañana queda en 60; se reabre a mano como lo haría un segundo turno de la misma jornada.
      await base.prisma.attendanceDay.updateMany({ where: { userId: ana.id }, data: { isOpen: true, lastEntryAt: en(MARTES_9AM, 90) } });
      await base.prisma.attendance.deleteMany({ where: { userId: ana.id, type: 'salida' } });
      jest.setSystemTime(en(MARTES_9AM, 150));

      await salida();

      const [dia] = await jornadas(ana.id);
      expect(dia).toMatchObject({ isOpen: false, totalMinutes: 60 + 60 });
    });

    it('la comida no cambia nada: la jornada suma el bruto y el registro de la comida queda intacto', async () => {
      const { ana, empresa, entrada, salida } = await sembrar();
      await entrada();
      const comida = await base.prisma.lunchBreak.create({
        data: {
          userId: ana.id,
          companyId: empresa.id,
          date: (await jornadas(ana.id))[0].date,
          checkinTime: en(MARTES_9AM, 360),
          checkoutTime: en(MARTES_9AM, 420),
          checkinPhotoUrl: '/uploads/lunch/a.jpg',
          status: 'COMPLETED',
        },
      });
      jest.setSystemTime(en(MARTES_9AM, 540));

      await salida();

      // La comida se descuenta después, al leer la jornada (nómina): `totalMinutes` es entrada → salida en bruto.
      const [dia] = await jornadas(ana.id);
      expect(dia).toMatchObject({ isOpen: false, totalMinutes: 540 });
      expect(await base.prisma.lunchBreak.findUnique({ where: { id: comida.id } })).toEqual(comida);
    });
  });

  describe('dos salidas a la vez de la misma persona: los minutos se suman una sola vez', () => {
    it('sin salida previa: queda una salida y 120 min (el índice único ya paraba a la segunda)', async () => {
      const { ana, entrada, salida } = await sembrar();
      await entrada();
      jest.setSystemTime(en(MARTES_9AM, 120));

      await Promise.allSettled([salida(), salida()]);

      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
      expect((await jornadas(ana.id))[0]).toMatchObject({ isOpen: false, totalMinutes: 120 });
    });

    it.each([false, true])('con la salida ya guardada (cierre a medias, regla activa=%s): 450 min, no 900', async (regla) => {
      const { ana, entrada, salida, salidaPrevia } = await sembrar({ regla });
      await entrada();
      await salidaPrevia(447);
      jest.setSystemTime(en(MARTES_9AM, 450));

      const { resultados, bloqueadas } = await conLaJornadaTomada(ana.id, () => [salida(), salida()], 2);

      // Las dos llegaron al UPDATE con la jornada abierta: la carrera es la real.
      expect(bloqueadas).toBe(2);
      const respuestas = exitosas(resultados);
      for (const r of respuestas) expect(r.message).toBe('Salida registrada exitosamente');
      const [dia] = await jornadas(ana.id);
      expect(dia).toMatchObject({ isOpen: false, lastEntryAt: null, totalMinutes: 450 });
      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
      // Las dos contestan con la jornada ya cerrada y con los minutos buenos.
      for (const r of respuestas) expect(r.day).toMatchObject({ totalMinutes: 450, isOpen: false });
    });

    it('cinco a la vez tampoco suman de más', async () => {
      const { ana, entrada, salida, salidaPrevia } = await sembrar();
      await entrada();
      await salidaPrevia(447);
      jest.setSystemTime(en(MARTES_9AM, 450));

      const { resultados, bloqueadas } = await conLaJornadaTomada(ana.id, () => [salida(), salida(), salida(), salida(), salida()], 5, 15_000);

      expect(bloqueadas).toBe(5);
      exitosas(resultados);
      expect((await jornadas(ana.id))[0]).toMatchObject({ isOpen: false, totalMinutes: 450 });
    });

    it('turno de noche: entró a las 22:00 y sale a las 08:00; dos toques a la vez suman 600 min una vez', async () => {
      const { ana, entrada, salida, salidaPrevia } = await sembrar();
      jest.setSystemTime(new Date('2026-12-01T04:00:00Z')); // lunes 22:00 en México
      await entrada();
      await salidaPrevia(597);
      jest.setSystemTime(new Date('2026-12-01T14:00:00Z')); // martes 08:00

      const { resultados, bloqueadas } = await conLaJornadaTomada(ana.id, () => [salida(), salida()], 2);

      expect(bloqueadas).toBe(2);
      exitosas(resultados);
      const dias = await jornadas(ana.id);
      expect(dias).toHaveLength(1);
      expect(dias[0]).toMatchObject({ isOpen: false, totalMinutes: 600 });
      expect(dias[0].date.toISOString().slice(0, 10)).toBe('2026-11-30');
    });
  });

  describe('turno de noche: la segunda salida llega cuando la primera YA cerró la jornada', () => {
    const LUNES_22 = new Date('2026-12-01T04:00:00Z'); // lunes 30-nov, 22:00 en México
    const MARTES_8 = new Date('2026-12-01T14:00:00Z'); // martes 1-dic, 08:00

    /** Entra el lunes a las 22:00. La entrada ya no se vuelve a pedir: cada prueba pone la hora de su salida. */
    async function turnoDeNoche(opciones: { regla?: boolean } = {}) {
      const s = await sembrar(opciones);
      jest.setSystemTime(LUNES_22);
      await s.entrada();
      return s;
    }
    const una = (r: PromiseSettledResult<any>) => (r.status === 'fulfilled' ? r.value : r.reason);

    // El caso que el cierre atómico solo NO cubría: la segunda petición lee DESPUÉS de que la primera cerró. La salida
    // de un turno de noche cae al día siguiente de su jornada: `resolveOpenDay` buscaba la salida de ayer solo dentro
    // del día de calendario de ayer, no la veía, y REABRÍA la jornada ya cerrada; el cierre atómico la volvía a cerrar
    // sumando otra vez (1,200 min en vez de 600, y la nómina paga el doble).
    it.each([false, true])('un reintento tardío no reabre la jornada ni suma otra vez: 600 min (regla activa=%s)', async (regla) => {
      const { ana, salida } = await turnoDeNoche({ regla });
      jest.setSystemTime(MARTES_8);
      const primera = await salida();
      expect(primera.message).toBe('Salida registrada exitosamente');
      expect(primera.day).toMatchObject({ isOpen: false, totalMinutes: 600 });

      jest.setSystemTime(new Date(MARTES_8.getTime() + 5)); // 5 ms después
      const [segunda] = await Promise.allSettled([salida()]);

      // Sin la regla se rechaza como cualquier segunda salida; con ella se contesta con la primera sin escribir nada.
      if (regla) expect(una(segunda)).toMatchObject({ repetida: true });
      else expect(segunda.status).toBe('rejected');
      const dias = await jornadas(ana.id);
      expect(dias).toHaveLength(1);
      expect(dias[0]).toMatchObject({ isOpen: false, lastEntryAt: null, totalMinutes: 600 });
      expect(dias[0].date.toISOString().slice(0, 10)).toBe('2026-11-30');
      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
    });

    // La carrera real, sin candado: la segunda sale con unos milisegundos de diferencia. Como sea que se intercalen,
    // los minutos son los de UNA salida. (Antes, con 3 a 200 ms de diferencia salían 1,200.)
    it.each([0, 3, 8, 30, 120])('dos toques con %i ms de diferencia, sin candado: 600 min una vez', async (ms) => {
      const { ana, salida } = await turnoDeNoche();
      jest.setSystemTime(MARTES_8);

      await Promise.allSettled([salida(), esperar(ms).then(() => salida())]);

      const dias = await jornadas(ana.id);
      expect(dias).toHaveLength(1);
      expect(dias[0]).toMatchObject({ isOpen: false, lastEntryAt: null, totalMinutes: 600 });
      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
    });

    it('un turno de día sigue igual: la segunda salida se rechaza y quedan 480 min', async () => {
      const { ana, entrada, salida } = await sembrar();
      await entrada();
      jest.setSystemTime(en(MARTES_9AM, 480));
      await salida();
      jest.setSystemTime(en(MARTES_9AM, 481));

      const [segunda] = await Promise.allSettled([salida()]);

      expect(segunda.status).toBe('rejected');
      expect((await jornadas(ana.id))[0]).toMatchObject({ isOpen: false, totalMinutes: 480 });
    });

    // Lo que `reconcileOpenDay` sí debe seguir haciendo: una entrada SIN ninguna salida y con la jornada mal cerrada se
    // reabre y se cierra con sus minutos de siempre, también en un turno de noche.
    it('entrada sin ninguna salida y jornada cerrada por error: se reabre y suma 600 una vez', async () => {
      const { ana, salida } = await turnoDeNoche();
      await base.prisma.attendanceDay.updateMany({ where: { userId: ana.id }, data: { isOpen: false, lastEntryAt: null } });
      jest.setSystemTime(MARTES_8);

      const r = await salida();

      expect(r.message).toBe('Salida registrada exitosamente');
      expect((await jornadas(ana.id))[0]).toMatchObject({ isOpen: false, lastEntryAt: null, totalMinutes: 600 });
      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
    });
  });

  describe('por el PrismaService de verdad (aislamiento por empresa y auditoría activos)', () => {
    /** El mismo servicio de producción: `register` pasa por el middleware de empresa, el de auditoría y el de tiempo real. */
    async function conPrismaReal<T>(
      empresaId: number,
      userId: number,
      usar: (servicio: AttendanceService, enEmpresa: <R>(fn: () => Promise<R>) => Promise<R>, real: PrismaService) => Promise<T>,
    ) {
      const urlPrevia = process.env.DATABASE_URL;
      process.env.DATABASE_URL = base.url;
      // Prisma lee `DATABASE_URL` en la primera consulta, no al construir: se deja puesta mientras dura la prueba.
      const real = new PrismaService({ emit: jest.fn(), emitToCompany: jest.fn() } as never);
      const servicio = new AttendanceService(
        real as never,
        { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as never,
        { notifyAttendanceChange: jest.fn().mockResolvedValue(undefined), notifyAttendanceFlagged: jest.fn().mockResolvedValue(undefined) } as never,
        undefined,
        { publish: jest.fn() } as never,
      );
      try {
        return await usar(servicio, (fn) => runWithTenantAsync({ companyId: empresaId, userId }, fn), real);
      } finally {
        await real.onModuleDestroy();
        if (urlPrevia === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = urlPrevia;
      }
    }
    const salidaDe = (servicio: AttendanceService, userId: number, empresaId: number) =>
      servicio.register({ type: 'salida', photoBase64: FOTO, confirmada: true } as never, userId, PETICION_APP, empresaId) as Promise<any>;

    it('una sola salida: lo mismo de siempre (480 min, jornada cerrada, `day` como quedó en la base)', async () => {
      const { ana, empresa, entrada } = await sembrar();
      await entrada();
      jest.setSystemTime(en(MARTES_9AM, 480));

      const r = await conPrismaReal(empresa.id, ana.id, (servicio, enEmpresa) => enEmpresa(() => salidaDe(servicio, ana.id, empresa.id)));

      const [dia] = await jornadas(ana.id);
      expect(dia).toMatchObject({ isOpen: false, lastEntryAt: null, totalMinutes: 480 });
      expect(r.message).toBe('Salida registrada exitosamente');
      expect(r.day).toEqual(dia);
    });

    it('dos salidas a la vez con la salida ya guardada: 450 min una vez, también con el middleware de empresa', async () => {
      const { ana, empresa, entrada, salidaPrevia } = await sembrar();
      await entrada();
      await salidaPrevia(447);
      jest.setSystemTime(en(MARTES_9AM, 450));

      const { resultados, bloqueadas } = await conPrismaReal(empresa.id, ana.id, (servicio, enEmpresa) =>
        conLaJornadaTomada(ana.id, () => [enEmpresa(() => salidaDe(servicio, ana.id, empresa.id)), enEmpresa(() => salidaDe(servicio, ana.id, empresa.id))], 2),
      );

      expect(bloqueadas).toBe(2);
      const respuestas = exitosas(resultados);
      expect((await jornadas(ana.id))[0]).toMatchObject({ isOpen: false, lastEntryAt: null, totalMinutes: 450 });
      for (const r of respuestas) expect(r.day).toMatchObject({ totalMinutes: 450, isOpen: false });
    });

    it('el UPDATE que cierra la jornada no alcanza la jornada de otra empresa, ni siquiera sabiendo su id', async () => {
      const a = await sembrar();
      const b = await sembrar();
      await b.entrada();
      const [diaDeB] = await jornadas(b.ana.id);
      jest.setSystemTime(en(MARTES_9AM, 60));

      // La misma sentencia que usa el servicio, dentro del contexto de la empresa de A y con el id de la jornada de B.
      // Ojo: una consulta de Prisma corre al esperarla; por eso va con `async` y `await` DENTRO del contexto de empresa.
      const cierre = (real: PrismaService) => async () => {
        return await real.attendanceDay.updateMany({
          where: { id: diaDeB.id, isOpen: true },
          data: { totalMinutes: { increment: 60 }, lastEntryAt: null, isOpen: false },
        });
      };
      const { count: ajena } = await conPrismaReal(a.empresa.id, a.ana.id, (_servicio, enEmpresa, real) => enEmpresa(cierre(real)));
      expect(ajena).toBe(0);
      expect((await jornadas(b.ana.id))[0]).toMatchObject({ id: diaDeB.id, isOpen: true, totalMinutes: 0 });

      // En la empresa de B sí cierra, una sola vez.
      const dePropia = await conPrismaReal(b.empresa.id, b.ana.id, async (_servicio, enEmpresa, real) => {
        return [await enEmpresa(cierre(real)), await enEmpresa(cierre(real))];
      });
      expect(dePropia.map((r) => r.count)).toEqual([1, 0]);
      expect((await jornadas(b.ana.id))[0]).toMatchObject({ isOpen: false, totalMinutes: 60 });
    });
  });

  describe('la salida de la persona y el cierre automático a la vez', () => {
    const A_LAS_2330 = new Date('2026-12-02T05:30:00Z'); // martes 23:30 en México

    it('suman una sola vez: los 540 min del cierre automático o los 870 de la persona, nunca los dos', async () => {
      const { ana, entrada, salida, service } = await sembrar();
      await entrada();
      jest.setSystemTime(A_LAS_2330);

      // La persona puede perder por completo (su salida choca con la fila del cierre y se rechaza como siempre): por eso
      // se espera a una sola detenida en el UPDATE y se mira solo lo que importa, los minutos.
      const { resultados } = await conLaJornadaTomada(ana.id, () => [service.cerrarJornadasOlvidadas(A_LAS_2330), salida()], 1, 3000);
      expect(resultados.some((r) => r.status === 'fulfilled')).toBe(true);

      const [dia] = await jornadas(ana.id);
      expect([540, 870]).toContain(dia.totalMinutes);
      expect(dia).toMatchObject({ isOpen: false, lastEntryAt: null });
      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
    });

    it('con la salida ya guardada las dos llegan al UPDATE: 540 o 870 min, nunca los 1,410 de sumar las dos', async () => {
      const { ana, entrada, salida, salidaPrevia, service } = await sembrar();
      await entrada();
      await salidaPrevia(5);
      jest.setSystemTime(A_LAS_2330);

      const { resultados, bloqueadas } = await conLaJornadaTomada(ana.id, () => [service.cerrarJornadasOlvidadas(A_LAS_2330), salida()], 2);

      expect(bloqueadas).toBe(2);
      exitosas(resultados);
      const [dia] = await jornadas(ana.id);
      expect([540, 870]).toContain(dia.totalMinutes);
      expect(dia).toMatchObject({ isOpen: false, lastEntryAt: null });
      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
    });

    it('dos cierres automáticos a la vez (la tarea y la entrada del día siguiente): 540 min una vez, un solo aviso', async () => {
      const { ana, entrada, service, avisos, eventos } = await sembrar();
      await entrada();
      jest.setSystemTime(A_LAS_2330);
      // La entrada también pudo avisar o publicar: lo que se cuenta es solo lo que hacen los dos cierres.
      avisos.notifyAttendanceFlagged.mockClear();
      eventos.publish.mockClear();

      const { resultados, bloqueadas } = await conLaJornadaTomada(
        ana.id,
        () => [service.cerrarJornadasOlvidadas(A_LAS_2330), service.cerrarJornadasOlvidadas(A_LAS_2330)],
        2,
      );

      expect(bloqueadas).toBe(2);
      exitosas(resultados);
      expect((await jornadas(ana.id))[0]).toMatchObject({ isOpen: false, totalMinutes: 540 });
      expect((await checadas(ana.id)).filter((f) => f.type === 'salida')).toHaveLength(1);
      // El que perdió no avisa «cerrada automáticamente» ni publica la salida.
      expect(avisos.notifyAttendanceFlagged).toHaveBeenCalledTimes(1);
      expect(eventos.publish).toHaveBeenCalledTimes(1);
    });
  });
});
