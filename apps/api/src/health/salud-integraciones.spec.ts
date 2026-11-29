import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { promises as fs } from 'fs';
import { getTenantStore, runWithTenantAsync } from '../common/tenant/tenant-context';
import { EstadoController } from './estado.controller';
import { LlaveSaludGuard } from './llave-salud.guard';
import { SaludIntegracionesService } from './salud-integraciones.service';
import {
  IDS_SALUD,
  cerrar,
  estadoGeneral,
  evaluarCola,
  evaluarCt,
  evaluarDisco,
  evaluarIa,
  evaluarIntegraPush,
  evaluarIntegraSync,
  evaluarRespaldo,
  evaluarTareasSalud,
  sinDato,
} from './salud-integraciones';

const AHORA = Date.parse('2026-11-28T18:00:00Z');
const MIN = 60_000;
const HORA = 60 * MIN;
const hace = (ms: number) => AHORA - ms;

describe('LlaveSaludGuard', () => {
  const LLAVE = 'a'.repeat(64);
  const previo = process.env.HEALTH_READ_TOKEN;
  const ctx = (headers: Record<string, string>) =>
    ({ switchToHttp: () => ({ getRequest: () => ({ headers }) }) }) as never;
  const guard = new LlaveSaludGuard();

  afterAll(() => {
    if (previo === undefined) delete process.env.HEALTH_READ_TOKEN;
    else process.env.HEALTH_READ_TOKEN = previo;
  });

  it('sin llave configurada, o con una corta, la ruta no existe', () => {
    delete process.env.HEALTH_READ_TOKEN;
    expect(() => guard.canActivate(ctx({ 'x-health-token': LLAVE }))).toThrow(NotFoundException);
    process.env.HEALTH_READ_TOKEN = 'corta';
    expect(() => guard.canActivate(ctx({ 'x-health-token': 'corta' }))).toThrow(NotFoundException);
  });

  it('sin encabezado o con llave equivocada responde 401 y no repite la llave', () => {
    process.env.HEALTH_READ_TOKEN = LLAVE;
    expect(() => guard.canActivate(ctx({}))).toThrow(UnauthorizedException);
    for (const mala of ['b'.repeat(64), 'corta', `${LLAVE}x`, 'ñ'.repeat(64)]) {
      try {
        guard.canActivate(ctx({ 'x-health-token': mala }));
        throw new Error('debió rechazar');
      } catch (e) {
        expect(e).toBeInstanceOf(UnauthorizedException);
        expect(JSON.stringify((e as UnauthorizedException).getResponse())).not.toContain(LLAVE);
      }
    }
  });

  it('acepta la llave por X-Health-Token y por Bearer', () => {
    process.env.HEALTH_READ_TOKEN = LLAVE;
    expect(guard.canActivate(ctx({ 'x-health-token': LLAVE }))).toBe(true);
    expect(guard.canActivate(ctx({ authorization: `Bearer ${LLAVE}` }))).toBe(true);
  });
});

describe('evaluadores de salud', () => {
  const ct = (jsonMin: number, xmlHoras: number) =>
    evaluarCt({ apagado: false, jsonUltimoOkMs: hace(jsonMin * MIN), xmlUltimoOkMs: hace(xmlHoras * HORA), errores24h: 0 }, AHORA).estado;

  it('CT: precios cada 15 min y catálogo 3 veces al día', () => {
    expect([ct(29, 1), ct(31, 1), ct(61, 1)]).toEqual(['ok', 'aviso', 'rojo']);
    expect([ct(5, 15), ct(5, 17), ct(5, 27)]).toEqual(['ok', 'aviso', 'rojo']);
    expect(evaluarCt({ apagado: false, jsonUltimoOkMs: null, xmlUltimoOkMs: hace(HORA), errores24h: 3 }, AHORA)).toMatchObject({ estado: 'rojo', errores24h: 3 });
    expect(evaluarCt({ apagado: true, jsonUltimoOkMs: null, xmlUltimoOkMs: null, errores24h: 0 }, AHORA)).toMatchObject({ estado: 'ok', detalle: 'apagado por configuración' });
  });

  it('INTEGRA lectura periódica: manda el sitio más atrasado', () => {
    expect(evaluarIntegraSync([], AHORA).estado).toBe('ok');
    expect(evaluarIntegraSync([hace(10 * MIN), hace(29 * MIN)], AHORA)).toMatchObject({ estado: 'ok', sitios: 2, atrasados: 0 });
    expect(evaluarIntegraSync([hace(10 * MIN), hace(40 * MIN)], AHORA)).toMatchObject({ estado: 'aviso', atrasados: 1 });
    expect(evaluarIntegraSync([hace(10 * MIN), null], AHORA).estado).toBe('rojo');
  });

  it('INTEGRA eventos: sin exigir se queda en aviso, exigido es rojo', () => {
    const siete = evaluarIntegraPush(hace(7 * HORA), AHORA);
    expect(siete.estado).toBe('rojo');
    expect(cerrar(siete, false)).toMatchObject({ estado: 'aviso', ok: true, exigido: false });
    expect(cerrar(siete, true)).toMatchObject({ estado: 'rojo', ok: false });
    expect(evaluarIntegraPush(hace(2 * HORA), AHORA).estado).toBe('aviso');
    expect(evaluarIntegraPush(hace(5 * MIN), AHORA).estado).toBe('ok');
    expect(evaluarIntegraPush(null, AHORA)).toMatchObject({ estado: 'rojo', ultimoMin: null });
  });

  it('IA: caída es rojo; un ok posterior la reabre; sin llamadas es ok', () => {
    const base = { configurada: true, caida: false, fallosSeguidos: 0, ultimaBuenaMs: null, ultimoFalloMs: null };
    expect(evaluarIa(base, AHORA)).toMatchObject({ estado: 'ok', detalle: 'sin llamadas desde el arranque' });
    expect(evaluarIa({ ...base, configurada: false }, AHORA).estado).toBe('aviso');
    expect(evaluarIa({ ...base, caida: true, fallosSeguidos: 3, ultimoFalloMs: hace(MIN) }, AHORA).estado).toBe('rojo');
    expect(evaluarIa({ ...base, fallosSeguidos: 3, ultimoFalloMs: hace(MIN), ultimaBuenaMs: hace(HORA) }, AHORA).estado).toBe('aviso');
    expect(evaluarIa({ ...base, fallosSeguidos: 0, ultimoFalloMs: hace(HORA), ultimaBuenaMs: hace(MIN) }, AHORA).estado).toBe('ok');
    expect(evaluarIa(null, AHORA).estado).toBe('aviso');
  });

  it('disco: 85 avisa y 90 es rojo, con umbrales ajustables', () => {
    const d = (pct: number) => evaluarDisco({ usadoPct: pct, libreGb: 10 }).estado;
    expect([d(84), d(86), d(91)]).toEqual(['ok', 'aviso', 'rojo']);
    expect(evaluarDisco({ usadoPct: 86, libreGb: 10 }, { avisoPct: 88, rojoPct: 95 }).estado).toBe('ok');
  });

  it('respaldo: sin de dónde leerlo dice «desconocido»', () => {
    expect(evaluarRespaldo(undefined, AHORA)).toMatchObject({ estado: 'aviso', detalle: 'desconocido' });
    expect([evaluarRespaldo(hace(20 * HORA), AHORA).estado, evaluarRespaldo(hace(31 * HORA), AHORA).estado, evaluarRespaldo(hace(49 * HORA), AHORA).estado]).toEqual(['ok', 'aviso', 'rojo']);
  });

  it('cola: sin trabajador es rojo; fallidos, memoria y política avisan', () => {
    const cola = (extra = {}) => ({ cola: 'x', nombreRedis: 'x', waiting: 0, active: 0, delayed: 0, failed: 0, workers: 1, ...extra });
    const redis = (extra = {}) => ({ usedMemory: 1, maxmemory: 100, maxmemoryPolicy: 'noeviction', evictedKeys: 0, usoPct: 1, ...extra });
    const stats = (colas: unknown[], r: unknown = redis(), fallosEnMemoria = 0) =>
      ({ backend: 'bullmq', generadoAt: '', colas, redis: r, fallosEnMemoria }) as never;
    expect(evaluarCola(stats([cola()]), true).estado).toBe('ok');
    expect(evaluarCola(stats([cola(), cola({ workers: 0 })]), true)).toMatchObject({ estado: 'rojo', sinTrabajador: 1 });
    expect(evaluarCola(stats([cola()], null), true)).toMatchObject({ estado: 'rojo', detalle: 'Redis no responde' });
    expect(evaluarCola(stats([cola({ failed: 2 })]), true).estado).toBe('aviso');
    expect(evaluarCola(stats([cola()], redis({ maxmemoryPolicy: 'allkeys-lru' })), true).estado).toBe('aviso');
    expect(evaluarCola(stats([cola()], redis({ usoPct: 71 })), true).estado).toBe('aviso');
    expect(evaluarCola(stats([cola({ waiting: 201 })]), true).estado).toBe('aviso');
    expect(evaluarCola({ backend: 'memory', generadoAt: '', colas: [], redis: null, fallosEnMemoria: 0 }, true).estado).toBe('aviso');
    expect(evaluarCola(null, true).estado).toBe('aviso');
  });

  it('tareas: una crítica mal es rojo, otra es aviso, sin datos no cuenta y el relevo es ok', () => {
    const t = (estado: string, critica: boolean) => ({ nombre: 'n', estado, critica, periodoMs: 1, limiteMs: 1, edadMs: 1, detalle: 'secreto@correo.com' }) as never;
    expect(evaluarTareasSalud([t('ok', true), t('sin_datos', true)], false).estado).toBe('ok');
    expect(evaluarTareasSalud([t('atrasada', false)], false).estado).toBe('aviso');
    expect(evaluarTareasSalud([t('fallando', true)], false).estado).toBe('rojo');
    expect(evaluarTareasSalud([t('fallando', true)], true)).toMatchObject({ estado: 'ok', detalle: 'relevo' });
    expect(JSON.stringify(evaluarTareasSalud([t('fallando', true)], false))).not.toContain('@');
  });

  it('el estado general es el peor, y solo un rojo exigido apaga el ok', () => {
    const aviso = cerrar({ estado: 'rojo', detalle: 'x' }, false);
    expect(estadoGeneral({ ct: cerrar({ estado: 'ok', detalle: 'x' }, true), ia: aviso })).toEqual({ estado: 'aviso', ok: true });
    expect(estadoGeneral({ ct: cerrar({ estado: 'rojo', detalle: 'x' }, true), ia: aviso })).toEqual({ estado: 'rojo', ok: false });
    expect(sinDato(true)).toMatchObject({ estado: 'aviso', ok: true });
  });
});

describe('SaludIntegracionesService + EstadoController', () => {
  // Estas pruebas no pueden depender de la máquina que las corre: ni del disco real ni de lo que haya en el entorno.
  const VARIABLES = ['CT_FTP_USER', 'CT_FTP_PASSWORD', 'CT_SYNC_ENABLED', 'INTEGRA_SYNC_CRON'] as const;
  const previas = Object.fromEntries(VARIABLES.map((v) => [v, process.env[v]])) as Record<(typeof VARIABLES)[number], string | undefined>;
  /** Un disco con la mitad usada: lejos de los umbrales de aviso (85 %) y rojo (90 %). */
  const disco = (usadoPct = 50) => ({
    blocks: 1000, bfree: 1000 - usadoPct * 10, bavail: 1000 - usadoPct * 10, bsize: 4096,
  });
  let statfs: jest.SpyInstance;

  beforeEach(() => {
    delete process.env.CT_FTP_USER;
    delete process.env.CT_FTP_PASSWORD;
    process.env.CT_SYNC_ENABLED = '0';
    delete process.env.INTEGRA_SYNC_CRON;
    statfs = jest.spyOn(fs, 'statfs').mockResolvedValue(disco() as never);
  });
  afterEach(() => statfs.mockRestore());
  afterAll(() => {
    for (const v of VARIABLES) {
      if (previas[v] === undefined) delete process.env[v];
      else process.env[v] = previas[v];
    }
  });

  const armar = (opciones: { pushMs?: number | null; exigirPush?: boolean; falla?: boolean; sinCorridas?: boolean } = {}) => {
    const prisma = {
      systemSetting: {
        findFirst: jest.fn(async ({ where }: { where: { key: string } }) =>
          where.key === 'salud.integra-push.exigido' && opciones.exigirPush ? { value: 'true' } : null),
      },
      supplierCatalogSyncRun: { groupBy: jest.fn(async () => []), count: jest.fn(async () => 0) },
      integraSite: { findMany: jest.fn(async () => [{ id: 1 }]) },
      integraSyncRun: {
        groupBy: jest.fn(async () =>
          opciones.sinCorridas ? [] : [{ siteId: 1, _max: { startedAt: new Date(Date.now() - 5 * MIN) } }]),
      },
      integraPushEvent: {
        findFirst: jest.fn(async () => {
          if (opciones.falla) throw new Error('la base de Sitio Secreto falló para juan@correo.com');
          return opciones.pushMs === null ? null : { receivedAt: new Date(opciones.pushMs ?? Date.now()) };
        }),
      },
    };
    const colas = { getStatsDetallado: jest.fn(async () => ({ backend: 'memory', generadoAt: '', colas: [], redis: null, fallosEnMemoria: 0 })) };
    const modulos = { get: jest.fn(() => { throw new Error('sin IA'); }) };
    const svc = new SaludIntegracionesService(prisma as never, colas as never, modulos as never);
    const res = { status: jest.fn() };
    return { svc, ctl: new EstadoController(svc), prisma, res };
  };

  it('resumen: los ocho checks, 200 sin rojo exigido y sin textos sensibles', async () => {
    const { ctl, res } = armar({ falla: true });
    const cuerpo = await ctl.resumen(res as never);
    expect(Object.keys(cuerpo.checks).sort()).toEqual([...IDS_SALUD].sort());
    expect(cuerpo.checks['integra-push']).toMatchObject({ estado: 'aviso', detalle: 'sin dato' });
    expect(res.status).not.toHaveBeenCalled();
    const texto = JSON.stringify(cuerpo);
    expect(texto).not.toMatch(/@|Sitio Secreto|juan/);
    expect(typeof cuerpo.version.sha).toBe('string');
  });

  it('eventos de INTEGRA viejos: aviso mientras no se exija, 503 cuando se exige', async () => {
    const viejo = Date.now() - 7 * HORA;
    const suelto = armar({ pushMs: viejo });
    expect(await suelto.ctl.uno('integra-push', suelto.res as never)).toMatchObject({ id: 'integra-push', estado: 'aviso', ok: true });
    expect(suelto.res.status).not.toHaveBeenCalled();

    const exigido = armar({ pushMs: viejo, exigirPush: true });
    expect(await exigido.ctl.uno('integra-push', exigido.res as never)).toMatchObject({ estado: 'rojo', ok: false, exigido: true });
    expect(exigido.res.status).toHaveBeenCalledWith(503);
    await exigido.ctl.resumen(exigido.res as never);
    expect(exigido.res.status).toHaveBeenCalledTimes(2);
  });

  it('un id desconocido es 404 y la segunda consulta en 30 s sale de la memoria', async () => {
    const { ctl, res, prisma } = armar();
    await expect(ctl.uno('contrasenas', res as never)).rejects.toBeInstanceOf(NotFoundException);
    await ctl.uno('integra-push', res as never);
    await ctl.uno('integra-push', res as never);
    expect(prisma.integraPushEvent.findFirst).toHaveBeenCalledTimes(1);
  });

  it('con el disco lleno el resumen da 503: la prueba manda sobre el disco, no el de la máquina', async () => {
    statfs.mockResolvedValue(disco(95) as never);
    const { ctl, res } = armar();
    const cuerpo = await ctl.resumen(res as never);
    expect(cuerpo.checks.disco).toMatchObject({ estado: 'rojo', ok: false, exigido: true });
    expect(res.status).toHaveBeenCalledWith(503);
  });

  it('con INTEGRA_SYNC_CRON apagado, la lectura periódica es ok «apagado por configuración» aunque no haya corridas', async () => {
    for (const valor of ['0', 'false', 'off']) {
      process.env.INTEGRA_SYNC_CRON = valor;
      const { ctl, res, prisma } = armar({ sinCorridas: true });
      expect(await ctl.uno('integra-sync', res as never)).toMatchObject({
        id: 'integra-sync', estado: 'ok', ok: true, exigido: true, detalle: 'apagado por configuración',
      });
      expect(res.status).not.toHaveBeenCalled();
      // Apagada a propósito: ni siquiera se consulta la tabla de corridas.
      expect(prisma.integraSyncRun.groupBy).not.toHaveBeenCalled();
    }
  });

  it('con la lectura periódica encendida, un sitio sin corrida OK sigue siendo rojo exigido (503)', async () => {
    const encendida = armar({ sinCorridas: true });
    expect(await encendida.ctl.uno('integra-sync', encendida.res as never)).toMatchObject({ estado: 'rojo', ok: false, exigido: true });
    expect(encendida.res.status).toHaveBeenCalledWith(503);

    // Y con corridas recientes, ok.
    const sana = armar();
    expect(await sana.ctl.uno('integra-sync', sana.res as never)).toMatchObject({ estado: 'ok', ok: true });
    expect(sana.res.status).not.toHaveBeenCalled();
  });

  it('todas las lecturas corren con bypass aunque la petición traiga la empresa de otro (consultas perezosas)', async () => {
    // Con CT encendido, para que también se midan sus dos consultas.
    process.env.CT_SYNC_ENABLED = '1';
    process.env.CT_FTP_USER = 'usuario-de-prueba';
    process.env.CT_FTP_PASSWORD = 'clave-de-prueba';
    const vistas: { consulta: string; contexto: unknown }[] = [];
    // Como Prisma: la consulta corre cuando alguien la espera, y entonces anota con qué contexto corrió.
    const perezosa = <T>(consulta: string, valor: T) => ({
      then(resolver: (v: T) => unknown, rechazo?: (e: unknown) => unknown) {
        vistas.push({ consulta, contexto: getTenantStore() });
        return Promise.resolve(valor).then(resolver, rechazo);
      },
    });
    const prisma = {
      systemSetting: { findFirst: jest.fn(() => perezosa('systemSetting.findFirst', null)) },
      supplierCatalogSyncRun: {
        groupBy: jest.fn(() => perezosa('supplierCatalogSyncRun.groupBy', [])),
        count: jest.fn(() => perezosa('supplierCatalogSyncRun.count', 0)),
      },
      integraSite: { findMany: jest.fn(() => perezosa('integraSite.findMany', [{ id: 1 }])) },
      integraSyncRun: { groupBy: jest.fn(() => perezosa('integraSyncRun.groupBy', [])) },
      integraPushEvent: { findFirst: jest.fn(() => perezosa('integraPushEvent.findFirst', null)) },
    };
    const colas = { getStatsDetallado: jest.fn(async () => ({ backend: 'memory', generadoAt: '', colas: [], redis: null, fallosEnMemoria: 0 })) };
    const modulos = { get: jest.fn(() => { throw new Error('sin IA'); }) };
    const svc = new SaludIntegracionesService(prisma as never, colas as never, modulos as never);

    await runWithTenantAsync({ companyId: 2, bypass: false }, () => svc.todos());

    expect([...new Set(vistas.map((v) => v.consulta))].sort()).toEqual([
      'integraPushEvent.findFirst',
      'integraSite.findMany',
      'integraSyncRun.groupBy',
      'supplierCatalogSyncRun.count',
      'supplierCatalogSyncRun.groupBy',
      'systemSetting.findFirst',
    ]);
    const sinBypass = vistas.filter((v) => !(v.contexto as { bypass?: boolean } | undefined)?.bypass).map((v) => v.consulta);
    expect(sinBypass).toEqual([]);
  });
});
