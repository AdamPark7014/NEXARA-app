import { ForbiddenException, HttpException } from '@nestjs/common';
import { AllExceptionsFilter } from '../errors/all-exception.filter';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { getTenantStore, runWithTenantAsync, withTenantBypassAsync } from '../tenant/tenant-context';
import {
  AcumuladorHora,
  HUELLAS_RESERVADAS_5XX,
  HUELLA_DESBORDE,
  MAX_HUELLAS_POR_HORA,
  MAX_PERSONAS,
  MENSAJE_SIN_RUTA,
  RUTA_SIN_RUTA,
  inicioDeHora,
  resumirRenglones,
} from './acumulador-hora';
import { CajaNegraController } from './caja-negra.module';
import { CajaNegraService, ENTIDAD_CAJA_NEGRA, PLAZO_VOLCADO_FINAL_MS } from './caja-negra.service';

const T0 = Date.parse('2026-11-28T18:05:00Z');
const ev = (extra: Record<string, unknown> = {}) => ({
  metodo: 'post',
  ruta: '/api/attendance/check-in',
  estado: 422,
  codigo: 'UBICACION_OBLIGATORIA',
  mensaje: 'Falta la ubicación del empleado 4821',
  usuarioId: 7,
  ...extra,
});

describe('AcumuladorHora', () => {
  it('el mismo error con números distintos es un solo renglón, con veces y personas', () => {
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    a.registrar(ev({ mensaje: 'Falta la ubicación del empleado 99', usuarioId: 8 }), T0 + 60_000);
    a.registrar(ev({ usuarioId: 7 }), T0 + 120_000);
    a.registrar(ev({ usuarioId: null }), T0 + 180_000);
    const [r, ...resto] = a.vaciar(T0 + 200_000);
    expect(resto).toHaveLength(0);
    expect(r).toMatchObject({ v: 1, hora: '2026-11-28T18:00:00.000Z', metodo: 'POST', estado: 422, n: 4, personas: 2, anonimos: 1 });
    expect(r!.mensaje).not.toMatch(/4821|99/);
    expect(r!.primera < r!.ultima).toBe(true);
    expect(JSON.stringify(r)).not.toContain('quienes');
    expect(a.pendientes).toBe(0);
  });

  it('otra hora, otro estado u otra ruta son renglones distintos', () => {
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    a.registrar(ev(), T0 + 3_600_000);
    a.registrar(ev({ estado: 500 }), T0);
    a.registrar(ev({ ruta: '/api/otra' }), T0);
    expect(a.vaciar(T0)).toHaveLength(4);
  });

  it('una avalancha de errores distintos no pasa del tope: lo demás va al renglón desbordado', () => {
    const a = new AcumuladorHora();
    // Los rechazos 4xx solo llegan hasta donde empieza el cupo reservado a las fallas del servidor.
    const tope4xx = MAX_HUELLAS_POR_HORA - HUELLAS_RESERVADAS_5XX;
    for (let i = 0; i < MAX_HUELLAS_POR_HORA + 50; i += 1) a.registrar(ev({ ruta: `/api/r${'x'.repeat(i % 7)}/${'abc'[i % 3]}${i}z` , codigo: `C${i}` }), T0);
    const renglones = a.vaciar(T0);
    expect(renglones.length).toBe(tope4xx + 1);
    expect(renglones.find((r) => r.huella === HUELLA_DESBORDE)?.n).toBe(MAX_HUELLAS_POR_HORA + 50 - tope4xx);
    // En la misma hora el cupo sigue gastado aunque ya se haya vaciado.
    a.registrar(ev({ codigo: 'NUEVO' }), T0 + 1000);
    expect(a.vaciar(T0 + 1000)[0]!.huella).toBe(HUELLA_DESBORDE);
    // En la hora siguiente hay cupo otra vez.
    a.registrar(ev({ codigo: 'NUEVO' }), T0 + 3_600_000);
    expect(a.vaciar(T0 + 3_600_000)[0]!.huella).not.toBe(HUELLA_DESBORDE);
  });

  it('los últimos lugares de la hora son solo para fallas del servidor (5xx)', () => {
    const a = new AcumuladorHora();
    const tope4xx = MAX_HUELLAS_POR_HORA - HUELLAS_RESERVADAS_5XX;
    // Una avalancha de rechazos distintos llena los lugares de los 4xx...
    for (let i = 0; i < MAX_HUELLAS_POR_HORA; i += 1) a.registrar(ev({ ruta: `/api/escaner/${i}`, codigo: `C${i}` }), T0);
    // ...y aun así cada falla distinta del servidor conserva su propia huella, hasta llenar el cupo reservado.
    for (let i = 0; i < HUELLAS_RESERVADAS_5XX; i += 1) {
      a.registrar(ev({ estado: 500, ruta: '/api/attendance/check-in', codigo: `FALLA_${i}` }), T0);
    }
    // La siguiente ya no cabe: esa sí cae en el renglón desbordado.
    a.registrar(ev({ estado: 503, codigo: 'OTRA_FALLA' }), T0);

    const renglones = a.vaciar(T0);
    expect(renglones.filter((r) => r.estado === 500)).toHaveLength(HUELLAS_RESERVADAS_5XX);
    expect(renglones.filter((r) => r.estado === 422)).toHaveLength(tope4xx);
    expect(renglones).toHaveLength(MAX_HUELLAS_POR_HORA + 1);
    const desbordado = renglones.find((r) => r.huella === HUELLA_DESBORDE);
    expect(desbordado?.n).toBe(MAX_HUELLAS_POR_HORA - tope4xx + 1);
    expect(renglones.some((r) => r.estado === 503)).toBe(false);
  });

  it('los 404 de URLs que ninguna ruta atiende se juntan en un solo renglón y no gastan huellas', () => {
    const a = new AcumuladorHora();
    for (let i = 0; i < 1000; i += 1) {
      a.registrar(
        ev({ metodo: 'get', ruta: `/api/x${i}`, estado: 404, codigo: 'NOT_FOUND', mensaje: `Cannot GET /api/x${i}`, usuarioId: null, sinRuta: true }),
        T0,
      );
    }
    // Un 500 real de la misma hora sigue teniendo su identidad.
    a.registrar(ev({ estado: 500, codigo: 'INTERNAL_ERROR' }), T0);
    const renglones = a.vaciar(T0);
    expect(renglones).toHaveLength(2);
    expect(renglones.find((r) => r.estado === 404)).toMatchObject({
      metodo: 'GET', ruta: RUTA_SIN_RUTA, mensaje: MENSAJE_SIN_RUTA, n: 1000, anonimos: 1000,
    });
    expect(renglones.find((r) => r.estado === 500)).toMatchObject({ ruta: '/api/attendance/check-in', n: 1 });
    expect(renglones.some((r) => r.huella === HUELLA_DESBORDE)).toBe(false);
    expect(JSON.stringify(renglones)).not.toMatch(/x999/);
  });

  it('un 404 de una ruta que sí existe, o `sinRuta` con otro estado, conserva su ruta', () => {
    const a = new AcumuladorHora();
    a.registrar(ev({ estado: 404, ruta: '/api/cosas/:id', codigo: 'COSA_NO_EXISTE', mensaje: 'No existe la cosa' }), T0);
    a.registrar(ev({ estado: 404, ruta: '/api/cosas/:id', codigo: 'COSA_NO_EXISTE', mensaje: 'No existe la cosa', sinRuta: false }), T0);
    a.registrar(ev({ estado: 401, ruta: '/api/otra', codigo: 'SIN_SESION', sinRuta: true }), T0);
    const renglones = a.vaciar(T0);
    expect(renglones).toHaveLength(2);
    expect(renglones.find((r) => r.estado === 404)).toMatchObject({ ruta: '/api/cosas/:id', n: 2 });
    expect(renglones.find((r) => r.estado === 401)).toMatchObject({ ruta: '/api/otra', n: 1 });
  });

  it('el mensaje largo se corta sin partir un emoji ni dejar mitades sueltas', () => {
    const sustitutoSuelto = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
    const a = new AcumuladorHora();
    // Un emoji justo en el límite de 200: con `slice(0, 200)` quedaba la mitad alta del par.
    a.registrar(ev({ mensaje: `${'a'.repeat(199)}😀${'b'.repeat(40)}` }), T0);
    // Una mitad suelta que ya venía en el texto de quien llama tampoco debe llegar al JSON de la base.
    a.registrar(ev({ codigo: 'OTRA', mensaje: 'hola \ud83d mundo' }), T0);
    const [largo, suelto] = a.vaciar(T0);
    expect(largo!.mensaje).toBe(`${'a'.repeat(199)}😀`);
    expect(suelto!.mensaje).not.toMatch(sustitutoSuelto);
    for (const r of [largo!, suelto!]) {
      // JSON.stringify escribe `\ud83d` solo cuando la mitad está suelta: un par completo sale como el emoji.
      expect(JSON.stringify(r)).not.toMatch(/\\ud[89a-f][0-9a-f]{2}/i);
      expect(Array.from(r.mensaje).length).toBeLessThanOrEqual(200);
    }
  });

  it('las personas se cuentan hasta el tope y entradas raras no rompen', () => {
    const a = new AcumuladorHora();
    for (let i = 1; i <= MAX_PERSONAS + 30; i += 1) a.registrar(ev({ usuarioId: i }), T0);
    a.registrar({ metodo: undefined as any, ruta: null as any, estado: NaN, mensaje: { a: 1 } }, T0);
    const renglones = a.vaciar(T0);
    expect(renglones.find((r) => r.estado === 422)).toMatchObject({ n: MAX_PERSONAS + 30, personas: MAX_PERSONAS });
    expect(renglones.find((r) => r.estado === 500)).toMatchObject({ n: 1, anonimos: 1 });
  });

  it('inicioDeHora redondea hacia abajo', () => {
    expect(inicioDeHora(T0)).toBe('2026-11-28T18:00:00.000Z');
  });
});

describe('resumirRenglones', () => {
  it('suma los tramos del mismo error, ordena por veces e ignora basura', () => {
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    const t1 = a.vaciar(T0).map((r) => ({ ...r, version: 'aaaaaaaa' }));
    a.registrar(ev(), T0 + 600_000);
    a.registrar(ev(), T0 + 4_000_000);
    a.registrar(ev({ estado: 500, codigo: 'INTERNAL_ERROR' }), T0 + 4_000_000);
    const t2 = a.vaciar(T0 + 4_000_000).map((r) => ({ ...r, version: 'bbbbbbbb' }));
    const res = resumirRenglones([...t1, ...t2, null, 'x', { v: 2 }, { v: 1, huella: 'h', n: -1 }]);
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({ estado: 422, veces: 3, horas: 2, versiones: ['aaaaaaaa', 'bbbbbbbb'] });
    expect(res[1]).toMatchObject({ estado: 500, veces: 1 });
  });
});

describe('CajaNegraService', () => {
  const armar = (valor: string | null) => {
    const createMany = jest.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
    const findMany = jest.fn(async () => [] as { changes: unknown }[]);
    const prisma = {
      systemSetting: { findFirst: jest.fn(async () => (valor === null ? null : { value: valor })) },
      auditLog: { createMany, findMany },
    };
    return { svc: new CajaNegraService(prisma as never), createMany, findMany, prisma };
  };
  const previo = process.env.CAJA_NEGRA;

  beforeEach(() => {
    reiniciarCachePiloto();
    delete process.env.CAJA_NEGRA;
  });
  afterAll(() => {
    if (previo === undefined) delete process.env.CAJA_NEGRA;
    else process.env.CAJA_NEGRA = previo;
  });

  it('sin fila queda en observar: no escribe en la base', async () => {
    const { svc, createMany } = armar(null);
    svc.registrar(ev(), T0);
    expect(await svc.bajar(T0)).toEqual({ modo: 'observar', renglones: 1, guardados: 0 });
    expect(createMany).not.toHaveBeenCalled();
  });

  it('apagado tira lo acumulado; un valor ilegible también es apagado', async () => {
    for (const valor of ['apagado', '???']) {
      reiniciarCachePiloto();
      const { svc, createMany } = armar(valor);
      svc.registrar(ev(), T0);
      expect((await svc.bajar(T0)).guardados).toBe(0);
      expect(createMany).not.toHaveBeenCalled();
      expect((await svc.bajar(T0)).renglones).toBe(0);
    }
  });

  it('activo guarda un renglón por error, sin empresa ni usuario, con la versión', async () => {
    const { svc, createMany } = armar('activo');
    svc.registrar(ev(), T0);
    svc.registrar(ev({ usuarioId: 9 }), T0);
    svc.registrar(ev({ estado: 500 }), T0);
    expect(await svc.bajar(T0)).toEqual({ modo: 'activo', renglones: 2, guardados: 2 });
    const data = createMany.mock.calls[0]![0].data as any[];
    expect(data[0]).toMatchObject({ entityType: ENTIDAD_CAJA_NEGRA, entityId: 0, action: 'ERR_HORA', source: 'caja-negra', companyId: null, userId: null });
    expect(data[0].changes).toMatchObject({ v: 1, n: 2, personas: 2 });
    expect(typeof data[0].changes.version).toBe('string');
    expect(JSON.stringify(data)).not.toMatch(/4821/);
  });

  it('CAJA_NEGRA=0 no acumula; y si la base falla no lanza', async () => {
    process.env.CAJA_NEGRA = '0';
    const apagada = armar('activo');
    apagada.svc.registrar(ev(), T0);
    expect((await apagada.svc.bajar(T0)).renglones).toBe(0);
    delete process.env.CAJA_NEGRA;

    const rota = armar('activo');
    rota.createMany.mockRejectedValueOnce(new Error('base caída'));
    rota.svc.registrar(ev(), T0);
    await expect(rota.svc.bajar(T0)).resolves.toMatchObject({ guardados: 0 });
    rota.svc.registrar(null as never, T0);
  });

  it('el resumen pide solo sus renglones y acota las horas', async () => {
    const { svc, findMany } = armar('activo');
    const a = new AcumuladorHora();
    a.registrar(ev(), T0);
    findMany.mockResolvedValueOnce(a.vaciar(T0).map((changes) => ({ changes })));
    const res = await svc.resumen(99_999, T0);
    expect(res).toMatchObject({ horas: 720, modo: 'activo', total: 1, tipos: 1, cortado: false });
    expect((findMany.mock.calls[0] as any)[0].where).toMatchObject({ entityType: ENTIDAD_CAJA_NEGRA });
  });

  describe('con consultas perezosas, como las de Prisma (corren al esperarlas, no al crearlas)', () => {
    /** Guarda con qué contexto de empresa corrió cuando alguien la esperó. */
    const perezosa = <T>(contextos: unknown[], valor: T) => ({
      then(resolver: (v: T) => unknown, rechazo?: (e: unknown) => unknown) {
        contextos.push(getTenantStore());
        return Promise.resolve(valor).then(resolver, rechazo);
      },
    });
    const armarPerezoso = (valor: string) => {
      const contextos: unknown[] = [];
      const renglones = new AcumuladorHora();
      renglones.registrar(ev(), T0);
      const guardados = renglones.vaciar(T0).map((changes) => ({ changes }));
      const prisma = {
        systemSetting: { findFirst: jest.fn(async () => ({ value: valor })) },
        auditLog: {
          createMany: jest.fn(({ data }: { data: unknown[] }) => perezosa(contextos, { count: data.length })),
          findMany: jest.fn(() => perezosa(contextos, guardados)),
        },
      };
      return { svc: new CajaNegraService(prisma as never), contextos };
    };
    /** Lo que pone `TenantInterceptor` en una petición HTTP de una empresa. */
    const comoEmpresa2 = <T>(fn: () => Promise<T>) => runWithTenantAsync({ companyId: 2, bypass: false }, fn);

    it('el simulacro es perezoso: con la forma vieja de llamar, la consulta ve el filtro de la petición', async () => {
      const contextos: unknown[] = [];
      await comoEmpresa2(() => withTenantBypassAsync(() => perezosa(contextos, 'fila') as unknown as Promise<string>));
      expect(contextos[0]).toMatchObject({ companyId: 2, bypass: false });
    });

    it('el resumen lee con bypass aunque la petición traiga la empresa de quien pregunta', async () => {
      const { svc, contextos } = armarPerezoso('activo');
      const res = await comoEmpresa2(() => svc.resumen(24, T0));
      expect(contextos).toHaveLength(1);
      expect(contextos[0]).toMatchObject({ bypass: true });
      expect(res).toMatchObject({ total: 1, tipos: 1 });
    });

    it('bajar guarda con bypass y sin empresa aunque lo llamen desde una petición', async () => {
      const { svc, contextos } = armarPerezoso('activo');
      svc.registrar(ev(), T0);
      const r = await comoEmpresa2(() => svc.bajar(T0));
      expect(r).toEqual({ modo: 'activo', renglones: 1, guardados: 1 });
      expect(contextos).toHaveLength(1);
      expect(contextos[0]).toMatchObject({ bypass: true });
    });
  });

  describe('al apagarse', () => {
    afterEach(() => jest.useRealTimers());

    it('espera a lo más el plazo a una base que no contesta, y no se queda colgado', async () => {
      jest.useFakeTimers();
      const prisma = {
        systemSetting: { findFirst: jest.fn(() => new Promise(() => undefined)) },
        auditLog: { createMany: jest.fn(), findMany: jest.fn() },
      };
      const svc = new CajaNegraService(prisma as never);
      svc.registrar(ev(), T0);
      let terminado = false;
      const apagado = svc.onModuleDestroy().then(() => { terminado = true; });

      await jest.advanceTimersByTimeAsync(PLAZO_VOLCADO_FINAL_MS - 1);
      expect(terminado).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await apagado;
      expect(terminado).toBe(true);
      expect(prisma.auditLog.createMany).not.toHaveBeenCalled();
    });

    it('si la base contesta a tiempo guarda el último tramo y no deja el reloj del plazo pendiente', async () => {
      jest.useFakeTimers();
      const { svc, createMany } = armar('activo');
      svc.registrar(ev(), T0);
      await svc.onModuleDestroy();
      expect(createMany).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});

describe('CajaNegraController', () => {
  const armarControlador = () => {
    const caja = { resumen: jest.fn(async () => ({ total: 0 })) };
    return { caja, ctl: new CajaNegraController(caja as never) };
  };

  it('quien administra solo su empresa (CONSOLE_ADMIN sin ser super admin) recibe 403 y no se lee nada', () => {
    const { caja, ctl } = armarControlador();
    for (const usuario of [{ id: 3, roleKey: 'admin', isSuperAdmin: false }, { id: 4 }, null, undefined]) {
      expect(() => ctl.resumen(usuario, '24')).toThrow(ForbiddenException);
    }
    expect(() => ctl.resumen({ id: 3, isSuperAdmin: false }, '24')).toThrow(/plataforma/);
    expect(caja.resumen).not.toHaveBeenCalled();
  });

  it('la plataforma sí lo ve, con 24 horas si no pide otras', async () => {
    const { caja, ctl } = armarControlador();
    for (const usuario of [{ id: 1, isSuperAdmin: true }, { id: 2, superadmin: true }, { id: 3, roleKey: 'super_admin' }]) {
      await expect(ctl.resumen(usuario, '48')).resolves.toEqual({ total: 0 });
    }
    expect(caja.resumen).toHaveBeenLastCalledWith(48);
    await ctl.resumen({ id: 1, isSuperAdmin: true });
    expect(caja.resumen).toHaveBeenLastCalledWith(24);
  });
});

describe('AllExceptionsFilter + caja negra', () => {
  const host = (url: string, user?: unknown) => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const req = { url, originalUrl: url, method: 'POST', route: { path: '/api/cosas/:id' }, user, body: {}, query: {}, params: {} };
    return { h: { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as never, res };
  };
  const logger = () => ({ warn: jest.fn(), error: jest.fn(), log: jest.fn() });

  it('cada rechazo llega a la caja con el patrón de la ruta y sin cambiar la respuesta', () => {
    const registrar = jest.fn();
    const { h, res } = host('/api/cosas/55?x=1', { id: 12 });
    new AllExceptionsFilter(logger(), { registrar }).catch(new HttpException('No se puede con 55', 409), h);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({ metodo: 'POST', ruta: '/api/cosas/:id', estado: 409, usuarioId: 12 }),
    );
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('si la caja falla, la respuesta sale igual', () => {
    const { h, res } = host('/api/cosas/55');
    const caja = { registrar: jest.fn(() => { throw new Error('rota'); }) };
    new AllExceptionsFilter(logger(), caja).catch(new Error('boom'), h);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(caja.registrar).toHaveBeenCalledWith(expect.objectContaining({ usuarioId: null }));
  });
});

describe('AllExceptionsFilter marca los 404 sin ruta', () => {
  const host = (route: unknown) => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const req = { url: '/api/inventada-9', originalUrl: '/api/inventada-9', method: 'GET', route, body: {}, query: {}, params: {} };
    return { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as never;
  };
  const logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };

  it('una URL que ningún controlador atiende va con sinRuta; un 404 de un controlador, no', () => {
    const registrar = jest.fn();
    const filtro = new AllExceptionsFilter(logger, { registrar });
    filtro.catch(new HttpException('Cannot GET /api/inventada-9', 404), host(undefined));
    filtro.catch(new HttpException('No existe esa actividad', 404), host({ path: '/api/activities/:id' }));
    filtro.catch(new HttpException('Sin permiso', 403), host(undefined));
    expect(registrar.mock.calls.map((c) => c[0].sinRuta)).toEqual([true, false, false]);
  });
});
