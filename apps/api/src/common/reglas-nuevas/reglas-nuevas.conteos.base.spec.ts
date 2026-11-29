import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { conBaseDesechable } from '../piloto/base-desechable';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { runWithTenantAsync } from '../tenant/tenant-context';
import { CLAVE_REGLAS_CONTEOS, FILAS_POR_SENTENCIA, PLAZO_CONSULTA_MS, TOPE_CANDADO_BASE_MS, TOPE_SENTENCIA_BASE_MS } from './conteos-persistentes';
import { ReglasNuevasService } from './reglas-nuevas.service';

/**
 * Conteos persistentes de las reglas contra Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`, ver
 * `common/piloto/base-desechable.ts`): el SQL crudo con sus arreglos, el `ON CONFLICT … DO UPDATE` que suma, el orden
 * que evita trabas entre dos volcados y la hora en UTC los resuelve la base, no un doble.
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nxbase npx jest --runInBand src/common/reglas-nuevas/reglas-nuevas.conteos.base
 */

const T0 = Date.parse('2026-12-01T18:00:00Z'); // 12:00 en México
const MIN = 60_000;
const DIA = (d: Date) => d.toISOString().slice(0, 10);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

conBaseDesechable('conteos de las reglas contra Postgres', (base) => {
  let avisos: jest.SpyInstance;
  const extras: PrismaClient[] = [];
  const reales: PrismaService[] = [];
  let urlPrevia: string | undefined;

  beforeEach(async () => {
    urlPrevia = process.env['DATABASE_URL'];
    reiniciarCachePiloto();
    avisos = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    while (extras.length) await extras.pop()!.$disconnect();
    // Vuelca el último lote de la bitácora de Prisma y cierra las conexiones antes de que se borre la copia.
    while (reales.length) await reales.pop()!.onModuleDestroy();
    if (urlPrevia === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = urlPrevia;
  });

  const prender = async (valor = 'activo') => {
    await base.prisma.systemSetting.create({ data: { key: CLAVE_REGLAS_CONTEOS, value: valor, category: 'piloto' } });
  };
  /**
   * Otra conexión a la misma base = otro contenedor. Llega ya conectado y con `reglas.*` leído: con la máquina saturada
   * una conexión nueva puede fallar su PRIMERA consulta, y como las pruebas usan un `ahora` fijo esa lectura se queda
   * 30 s «en caché»: el proceso contaría TODO como «apagada» y la suma saldría corta sin un solo error (pasó una vez en
   * ocho corridas: faltaban justo los 400 de un proceso). Aquí eso se reintenta, o falla fuerte y con nombre.
   */
  const nuevoProceso = async (): Promise<{ svc: ReglasNuevasService; cliente: PrismaClient }> => {
    const cliente = new PrismaClient({ datasources: { db: { url: base.url } }, log: [], errorFormat: 'minimal' });
    extras.push(cliente);
    await cliente.$connect();
    const svc = new ReglasNuevasService(cliente as never);
    for (let intento = 1; ; intento++) {
      if ((await svc.modo('idempotencia_comida', T0)) !== 'apagada') break;
      if (intento >= 5) throw new Error('la lectura de reglas.* del proceso de la prueba falló 5 veces seguidas');
      svc.reiniciar();
      await esperar(300);
    }
    return { svc, cliente };
  };
  /**
   * Otra conexión toma un candado que bloquea las escrituras de la tabla (como una migración o un `VACUUM FULL`) y lo
   * mantiene `ms`. Vuelve cuando el candado ya está tomado de verdad; `liberado` se resuelve cuando se suelta. (Va dentro
   * de un objeto a propósito: una función `async` que devolviera la promesa pelada la aplanaría y esperaría a soltarlo.)
   */
  const sostenerCandado = async (ms: number): Promise<{ liberado: Promise<void> }> => {
    const cliente = new PrismaClient({ datasources: { db: { url: base.url } }, log: [], errorFormat: 'minimal' });
    extras.push(cliente);
    const hecho = cliente.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('LOCK TABLE regla_nueva_conteos IN SHARE ROW EXCLUSIVE MODE');
        await tx.$executeRawUnsafe(`SELECT pg_sleep(${ms / 1000})`);
      },
      { timeout: ms + 30_000, maxWait: 10_000 },
    );
    hecho.catch(() => undefined);
    for (let intento = 0; intento < 100; intento++) {
      const tomado = await base.prisma.$queryRaw<Array<{ n: number }>>`
        SELECT count(*)::int AS n FROM pg_locks l JOIN pg_class c ON c.oid = l.relation
         WHERE c.relname = 'regla_nueva_conteos' AND l.mode = 'ShareRowExclusiveLock' AND l.granted`;
      if (tomado[0]!.n > 0) return { liberado: hecho };
      await esperar(100);
    }
    throw new Error('el candado de la prueba nunca se tomó');
  };
  const filas = () => base.prisma.reglaNuevaConteo.findMany({ orderBy: [{ companyId: 'asc' }, { clave: 'asc' }, { dia: 'asc' }] });
  const resumida = async () => (await filas()).map((f) => `${f.companyId}|${f.clave}|${DIA(f.dia)}|${f.evaluadas}|${f.choques}|${f.aplicadas}`);

  it('apagado (sin fila): decidir y volcar no escriben nada', async () => {
    const svc = new ReglasNuevasService(base.prisma as never);
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ modo: 'apagado', guardadas: 0, fallo: false });
    expect(await filas()).toEqual([]);
    const r: any = await svc.resumen(T0 + 2 * MIN);
    expect(r.persistido).toBeUndefined();
    expect(r.nota).toContain('se reinician en cada despliegue');
  });

  it('activo: dos volcados suman en una sola fila por empresa, regla y día, con la hora en UTC aunque la base use otra zona', async () => {
    await prender();
    // Si la sesión de la base trabajara en hora de México, un `now()` pelado quedaría 6 horas atrasado en `actualizadoAt`.
    await base.prisma.$executeRawUnsafe(`alter database "${base.nombre}" set timezone to 'America/Mexico_City'`);
    await base.prisma.$disconnect();
    await base.prisma.$connect();

    const svc = new ReglasNuevasService(base.prisma as never);
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0);
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: false }, T0 + 1000);
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ modo: 'activo', celdas: 1, guardadas: 1, fallo: false });
    await svc.decidir('idempotencia_evidencia', { companyId: 1, chocaria: true }, T0 + 2 * MIN);
    await svc.decidir('idempotencia_evidencia', { companyId: null, chocaria: true }, T0 + 2 * MIN);
    await svc.volcarABase(T0 + 3 * MIN);

    expect(await resumida()).toEqual(['0|idempotencia_evidencia|2026-12-01|1|1|0', '1|idempotencia_evidencia|2026-12-01|3|2|0']);
    for (const f of await filas()) {
      expect(Math.abs(f.actualizadoAt.getTime() - Date.now())).toBeLessThan(2 * MIN);
    }
  });

  it('un volcado grande sale en varias sentencias y llega entero', async () => {
    await prender();
    const svc = new ReglasNuevasService(base.prisma as never);
    const n = FILAS_POR_SENTENCIA * 2 + 50;
    for (let empresa = 1; empresa <= n; empresa++) await svc.decidir('idempotencia_comida', { companyId: empresa, chocaria: empresa % 2 === 0 }, T0);
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ celdas: n, guardadas: n, pendientes: 0, fallo: false });
    expect(await base.prisma.reglaNuevaConteo.count()).toBe(n);
    expect(await base.prisma.reglaNuevaConteo.aggregate({ _sum: { evaluadas: true, choques: true } })).toMatchObject({ _sum: { evaluadas: n, choques: n / 2 | 0 } });
  });

  it('el día cambia a la medianoche de México (06:00 UTC) y la fila es de ese día', async () => {
    await prender();
    const svc = new ReglasNuevasService(base.prisma as never);
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, Date.parse('2026-12-01T05:59:59Z'));
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, Date.parse('2026-12-01T06:00:00Z'));
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: false }, Date.parse('2026-12-01T06:00:01Z'));
    await svc.volcarABase(Date.parse('2026-12-01T06:01:00Z'));
    expect(await resumida()).toEqual(['1|idempotencia_checada|2026-11-30|1|1|0', '1|idempotencia_checada|2026-12-01|2|1|0']);
  });

  it('dos procesos a la vez (el viejo y el de relevo) suman sin pisarse ni contar doble', async () => {
    await prender();
    const a = (await nuevoProceso()).svc;
    const b = (await nuevoProceso()).svc;
    const c = (await nuevoProceso()).svc;
    const todos = [a, b, c];
    let esperado = 0;
    // Tres rondas: cada una cuenta, y los tres vuelcan juntos (con una repetida) sobre las MISMAS celdas.
    for (let ronda = 0; ronda < 3; ronda++) {
      for (const [i, svc] of todos.entries()) {
        for (let k = 0; k < 40; k++) {
          const regla = (['idempotencia_evidencia', 'idempotencia_comida', 'idempotencia_checada'] as const)[(k + i) % 3]!;
          await svc.decidir(regla, { companyId: (k % 4) + 1, chocaria: k % 5 === 0 }, T0 + ronda * MIN);
          esperado++;
        }
      }
      const salidas = await Promise.all([...todos, a].map((s) => s.volcarABase(T0 + (ronda + 1) * MIN)));
      for (const s of salidas) expect(s.fallo).toBe(false);
    }
    await Promise.all(todos.map((s) => s.volcarABase(T0 + 10 * MIN)));
    const suma = await base.prisma.reglaNuevaConteo.aggregate({ _sum: { evaluadas: true } });
    expect(suma._sum.evaluadas).toBe(esperado);
    expect(esperado).toBe(3 * 3 * 40);
    expect(avisos).not.toHaveBeenCalled();
    // Una fila por empresa × regla × día, nunca duplicadas.
    expect(await base.prisma.reglaNuevaConteo.count()).toBeLessThanOrEqual(4 * 3);
  });

  it('muchos volcados en paralelo con celdas en común no se traban (ocho conexiones × cuatrocientas sumas)', async () => {
    await prender();
    const procesos = (await Promise.all(Array.from({ length: 8 }, () => nuevoProceso()))).map((p) => p.svc);
    const apagadas: number[] = procesos.map(() => 0);
    await Promise.all(
      procesos.map(async (svc, i) => {
        for (let k = 0; k < 400; k++) {
          // Cada proceso recorre las celdas en un orden distinto.
          const empresa = ((k * (i + 1)) % 6) + 1;
          const r = await svc.decidir(k % 2 === 0 ? 'idempotencia_comida' : 'idempotencia_evidencia', { companyId: empresa, chocaria: true }, T0);
          if (r.modo === 'apagada') apagadas[i]!++;
          if (k % 50 === 49) {
            const r = await svc.volcarABase(T0 + MIN);
            expect(r.fallo).toBe(false);
          }
        }
        await svc.volcarABase(T0 + 2 * MIN);
      }),
    );
    // Si faltara algo, que se vea POR QUÉ: una decisión «apagada» es una lectura de reglas.* que falló, no un volcado perdido.
    expect(apagadas).toEqual(procesos.map(() => 0));
    expect((await base.prisma.reglaNuevaConteo.aggregate({ _sum: { evaluadas: true, choques: true } }))._sum).toEqual({ evaluadas: 8 * 400, choques: 8 * 400 });
    expect(avisos).not.toHaveBeenCalled();
  });

  it('el SQL se ordena por sí solo: filas en desorden desde ocho conexiones no se traban (sin ORDER BY hay interbloqueos)', async () => {
    const procesos = (await Promise.all(Array.from({ length: 8 }, () => nuevoProceso()))).map(
      (p) => (p.svc as any).persistentes as { sumarEnBase(filas: unknown[]): Promise<void> },
    );
    const barajar = <T,>(a: T[]) => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
    const errores: string[] = [];
    await Promise.all(
      procesos.map(async (p) => {
        for (let v = 0; v < 60; v++) {
          const filas = barajar(Array.from({ length: 12 }, (_, i) => ({ companyId: i + 1, clave: 'idempotencia_comida', dia: '2026-12-01', conteo: { evaluadas: 1, choques: 0, aplicadas: 0 } })));
          await p.sumarEnBase(filas).catch((e: Error) => errores.push(String(e.message)));
        }
      }),
    );
    expect(errores).toEqual([]);
    expect((await base.prisma.reglaNuevaConteo.aggregate({ _sum: { evaluadas: true } }))._sum.evaluadas).toBe(8 * 60 * 12);
  });

  it('con el PrismaService de producción (middleware de empresa, bitácora y tiempo real): una petición cuenta, el temporizador vuelca y el resumen ve todas las empresas', async () => {
    await prender();
    process.env['DATABASE_URL'] = base.url;
    const emit = jest.fn();
    const real = new PrismaService({ emit, emitToCompany: emit } as never);
    reales.push(real);
    const svc = new ReglasNuevasService(real);

    // Dentro de una petición de la empresa 7 (con autor), como las llama un servicio de actividades.
    await runWithTenantAsync({ companyId: 7, userId: 99 }, async () => {
      await svc.decidir('idempotencia_evidencia', { companyId: 7, chocaria: true }, T0);
      await svc.decidir('idempotencia_evidencia', { companyId: 8, chocaria: false }, T0);
    });
    // El temporizador corre fuera de toda petición (sin empresa).
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ modo: 'activo', guardadas: 2, fallo: false });
    expect(await resumida()).toEqual(['7|idempotencia_evidencia|2026-12-01|1|1|0', '8|idempotencia_evidencia|2026-12-01|1|0|0']);

    // El resumen lo pide un super administrador de la plataforma que está dentro de la empresa 3: ve las dos empresas de arriba.
    const r: any = await runWithTenantAsync({ companyId: 3, userId: 1 }, () => svc.resumen(T0 + 2 * MIN));
    expect(r.persistido).toBe(true);
    expect(r.reglas.find((x: any) => x.clave === 'idempotencia_evidencia').total).toEqual({ evaluadas: 2, choques: 1, aplicadas: 0 });

    // Nada de esto pasó por la bitácora ni por el tiempo real.
    await real.onModuleDestroy();
    reales.pop();
    expect(await base.prisma.auditLog.count({ where: { entityType: { in: ['ReglaNuevaConteo', 'regla_nueva_conteos'] } } })).toBe(0);
    expect(emit.mock.calls.filter((c) => JSON.stringify(c).includes('ReglaNuevaConteo'))).toEqual([]);
  });

  it('si al apagar Nest ya cerró la conexión de Prisma, el último volcado igual llega (Prisma reconecta solo)', async () => {
    await prender();
    process.env['DATABASE_URL'] = base.url;
    const real = new PrismaService({ emit: jest.fn(), emitToCompany: jest.fn() } as never);
    reales.push(real);
    const svc = new ReglasNuevasService(real);
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, Date.now());
    await real.onModuleDestroy(); // el orden malo: primero la base se cierra…
    await svc.onModuleDestroy(); // …y después el servicio intenta su último volcado.
    expect(await base.prisma.reglaNuevaConteo.count()).toBe(1);
    expect(avisos).not.toHaveBeenCalled();
  });

  it('tabla inexistente: no tumba nada, avisa una vez y al aparecer la tabla llega todo lo acumulado', async () => {
    await prender();
    await base.prisma.$executeRawUnsafe('alter table regla_nueva_conteos rename to regla_nueva_conteos_fuera');
    const svc = new ReglasNuevasService(base.prisma as never);
    expect(await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0)).toEqual({ aplicar: false, modo: 'aprendizaje' });
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ fallo: true, pendientes: 1 });
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(String(avisos.mock.calls[0]![0])).toContain('no existe todavía');
    // El resumen cae al camino de hoy.
    const r: any = await svc.resumen(T0 + 2 * MIN);
    expect(r.persistido).toBeUndefined();
    expect(r.reglas.find((x: any) => x.clave === 'idempotencia_comida').total).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });

    // Se aplica la migración: el siguiente intento (pasada la espera) lo guarda todo.
    await base.prisma.$executeRawUnsafe('alter table regla_nueva_conteos_fuera rename to regla_nueva_conteos');
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: false }, T0 + 3 * MIN);
    expect(await svc.volcarABase(T0 + 10 * MIN)).toMatchObject({ fallo: false, guardadas: 1, pendientes: 0 });
    expect(await resumida()).toEqual(['1|idempotencia_comida|2026-12-01|2|1|0']);
  });

  it('el resumen responde lo guardado más lo pendiente, sin contar dos veces', async () => {
    await prender();
    await base.prisma.systemSetting.create({ data: { key: 'reglas.idempotencia_checada.desde', value: '2026-11-24', category: 'reglas' } });
    // Siete días ya guardados (24 a 30 de noviembre) y dos empresas el 1-dic, sembrados como los dejaría otro contenedor.
    for (let d = 24; d <= 30; d++) {
      await base.prisma.$executeRawUnsafe(
        `insert into regla_nueva_conteos ("companyId", clave, dia, evaluadas, choques, aplicadas) values (1, 'idempotencia_checada', '2026-11-${d}', 10, 2, 0)`,
      );
    }
    await base.prisma.$executeRawUnsafe(
      `insert into regla_nueva_conteos ("companyId", clave, dia, evaluadas, choques, aplicadas) values (1, 'idempotencia_checada', '2026-12-01', 4, 1, 0), (2, 'idempotencia_checada', '2026-12-01', 6, 0, 0), (1, 'regla_que_ya_no_existe', '2026-11-24', 9, 9, 9)`,
    );
    const svc = new ReglasNuevasService(base.prisma as never);
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0);
    await svc.decidir('idempotencia_checada', { companyId: 1, chocaria: false }, T0 + 1);

    const antes: any = await svc.resumen(T0 + 5000);
    const c = antes.reglas.find((x: any) => x.clave === 'idempotencia_checada');
    expect(antes).toMatchObject({ persistido: true, sinGuardar: 1 });
    expect(c.hoy).toEqual({ evaluadas: 12, choques: 2, aplicadas: 0 });
    expect(c.ultimos7Dias).toEqual({ evaluadas: 6 * 10 + 12, choques: 6 * 2 + 2, aplicadas: 0 });
    expect(c.total).toEqual({ evaluadas: 7 * 10 + 12, choques: 7 * 2 + 2, aplicadas: 0 });
    expect(c).toMatchObject({ datosDesde: '2026-11-24', desde: '2026-11-24', listoParaDecidir: true });
    expect(c.porDia).toHaveLength(8);

    await svc.volcarABase(T0 + MIN);
    const despues: any = await svc.resumen(T0 + MIN + 5000);
    expect(despues.sinGuardar).toBe(0);
    expect(despues.reglas.find((x: any) => x.clave === 'idempotencia_checada')).toEqual(c);
  });

  it('un nuevo proceso (despliegue) sigue desde donde quedó el anterior', async () => {
    await prender();
    const viejo = (await nuevoProceso()).svc;
    await viejo.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0);
    await viejo.onModuleDestroy();
    const nuevo = (await nuevoProceso()).svc;
    expect(((await nuevo.resumen(T0 + MIN)) as any).reglas.find((x: any) => x.clave === 'idempotencia_checada').total).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
    await nuevo.decidir('idempotencia_checada', { companyId: 1, chocaria: true }, T0 + MIN);
    await nuevo.volcarABase(T0 + 2 * MIN);
    expect(await resumida()).toEqual(['1|idempotencia_checada|2026-12-01|2|2|0']);
  });

  // ── «Falló» tiene que querer decir «no se aplicó» (defecto del revisor: el plazo del cliente no cancelaba la sentencia) ──

  it('un candado que atora la tabla: la BASE aborta la sentencia antes que el cliente, no queda nada aplicado y el reenvío cuenta una sola vez', async () => {
    await prender();
    const svc = new ReglasNuevasService(base.prisma as never);
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);

    // El candado dura más que los dos topes de la base: sin ellos, la sentencia esperaría y confirmaría al soltarse.
    const candado = await sostenerCandado(TOPE_SENTENCIA_BASE_MS + 2_000);
    const inicio = Date.now();
    const primero = await svc.volcarABase(T0 + MIN);
    const tardo = Date.now() - inicio;
    expect(primero).toMatchObject({ modo: 'activo', celdas: 1, guardadas: 0, pendientes: 1, fallo: true });
    // Se rindió la base (lock_timeout), no el reloj del cliente.
    expect(tardo).toBeGreaterThanOrEqual(TOPE_CANDADO_BASE_MS - 500);
    expect(tardo).toBeLessThan(PLAZO_CONSULTA_MS - 5_000);
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(String(avisos.mock.calls[0]![0])).toContain('la base tardó demasiado');

    // Se suelta el candado: la sentencia abortada NO confirma después.
    await candado.liberado;
    await esperar(500);
    expect(await filas()).toEqual([]);

    // El reenvío (pasada la espera de reintento) cuenta UNA sola vez.
    expect(await svc.volcarABase(T0 + 10 * MIN)).toMatchObject({ fallo: false, guardadas: 1, pendientes: 0 });
    expect(await resumida()).toEqual(['1|idempotencia_comida|2026-12-01|1|1|0']);
    expect(avisos).toHaveBeenCalledTimes(1);
  });

  it('una sentencia lenta (no por candado): statement_timeout la aborta en la base y el reenvío cuenta una sola vez', async () => {
    await prender();
    // Cada fila que entra tarda más que el tope de la sentencia, como una base saturada.
    await base.prisma.$executeRawUnsafe(`create function lento_conteos() returns trigger language plpgsql as $$ begin perform pg_sleep(${(TOPE_SENTENCIA_BASE_MS + 4_000) / 1000}); return new; end $$`);
    await base.prisma.$executeRawUnsafe('create trigger lento_conteos before insert on regla_nueva_conteos for each row execute function lento_conteos()');
    const svc = new ReglasNuevasService(base.prisma as never);
    await svc.decidir('idempotencia_comida', { companyId: 1, chocaria: true }, T0);

    const inicio = Date.now();
    const primero = await svc.volcarABase(T0 + MIN);
    const tardo = Date.now() - inicio;
    expect(primero).toMatchObject({ fallo: true, guardadas: 0, pendientes: 1 });
    expect(tardo).toBeGreaterThanOrEqual(TOPE_SENTENCIA_BASE_MS - 500);
    expect(tardo).toBeLessThan(PLAZO_CONSULTA_MS - 5_000);
    expect(String(avisos.mock.calls[0]![0])).toContain('la base tardó demasiado');
    expect(await filas()).toEqual([]);

    // La base se recupera: llega lo acumulado, una sola vez.
    await base.prisma.$executeRawUnsafe('drop trigger lento_conteos on regla_nueva_conteos');
    expect(await svc.volcarABase(T0 + 10 * MIN)).toMatchObject({ fallo: false, guardadas: 1, pendientes: 0 });
    expect(await resumida()).toEqual(['1|idempotencia_comida|2026-12-01|1|1|0']);
  });

  it('los topes son SET LOCAL: no se quedan pegados a las conexiones del pool (el resto de la API no se entera)', async () => {
    await prender();
    const svc = new ReglasNuevasService(base.prisma as never);
    for (let empresa = 1; empresa <= 30; empresa++) await svc.decidir('idempotencia_comida', { companyId: empresa, chocaria: true }, T0);
    expect(await svc.volcarABase(T0 + MIN)).toMatchObject({ guardadas: 30, fallo: false });
    // Muchas consultas a la vez para pasar por todas las conexiones del pool.
    const vistos = await Promise.all(
      Array.from({ length: 16 }, () =>
        base.prisma.$queryRaw<Array<{ candado: string; sentencia: string }>>`
          SELECT current_setting('lock_timeout') AS candado, current_setting('statement_timeout') AS sentencia, pg_sleep(0.05)::text AS dormido`,
      ),
    );
    for (const [v] of vistos) expect(v).toMatchObject({ candado: '0', sentencia: '0' });
  });
});
