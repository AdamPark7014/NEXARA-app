/**
 * Apagado del API (`main.ts`, `gracefulShutdown`): el proceso espera a los ganchos de apagado de Nest (el volcado final de
 * la caja negra) antes de salir, con un tope corto, y sale igual si se pasa.
 *
 * Antes: `app.enableShutdownHooks()` corría los ganchos por su cuenta y `gracefulShutdown` hacía `process.exit(0)` en cuanto
 * el servidor cerraba, a veces antes de que terminaran. Aquí se arranca el `main.ts` de verdad con Nest, el servidor y
 * `process` simulados (las señales se capturan; nada se escucha ni se sale de verdad) y se dispara la señal.
 *
 * Vive en `attendance/` solo porque es de donde sale quien cambió `main.ts`; no tiene que ver con asistencia.
 */

jest.mock('../app.module', () => ({ AppModule: class {} }));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../common/visibilidad/visibilidad.service.js', () => ({ VisibilidadService: class {} }));
jest.mock('@nestjs/swagger', () => ({
  DocumentBuilder: class {
    private encadenar() {
      return this;
    }
    setTitle = this.encadenar;
    setDescription = this.encadenar;
    setVersion = this.encadenar;
    addBearerAuth = this.encadenar;
    addTag = this.encadenar;
    build() {
      return {};
    }
  },
  SwaggerModule: { createDocument: jest.fn(() => ({})), setup: jest.fn() },
}));
jest.mock('@nestjs/core', () => ({ ...jest.requireActual('@nestjs/core'), NestFactory: { create: jest.fn() } }));
// El arranque asegura las carpetas de `uploads`: aquí no se toca el disco.
jest.mock('fs', () => ({ ...jest.requireActual('fs'), existsSync: jest.fn(() => true), mkdirSync: jest.fn() }));

type Manejador = (...args: any[]) => void;
type Diferido = { promesa: Promise<void>; resolver: () => void; rechazar: (e: unknown) => void };

const diferido = (): Diferido => {
  let resolver!: () => void;
  let rechazar!: (e: unknown) => void;
  const promesa = new Promise<void>((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  return { promesa, resolver, rechazar };
};

/** Arranca `main.ts` con Nest simulado y devuelve lo que hace falta para disparar el apagado. */
async function arrancar(entorno: Record<string, string> = {}) {
  const manejadores: Record<string, Manejador> = {};
  const salidas: Array<number | undefined> = [];
  const servidor = { close: jest.fn(), setTimeout: jest.fn(), keepAliveTimeout: 0, headersTimeout: 0 };
  const cierre = diferido();
  const app: any = new Proxy(
    {
      getHttpAdapter: () => ({ getInstance: () => new Proxy({}, { get: (_o, nombre) => (typeof nombre === 'symbol' || nombre === 'then' ? undefined : jest.fn()) }) }),
      get: () => ({}),
      listen: jest.fn(async () => servidor),
      close: jest.fn(() => cierre.promesa),
      enableShutdownHooks: jest.fn(),
    } as Record<string, unknown>,
    // Cualquier otra llamada que haga `main.ts` (`use`, `enableCors`…) es un simulacro mudo. Ojo: `then` NO lo es, o `await`
    // creería que la app es una promesa y se quedaría esperando para siempre.
    { get: (objetivo, nombre: string | symbol) => (typeof nombre === 'symbol' || nombre === 'then' ? undefined : nombre in objetivo ? objetivo[nombre] : jest.fn()) },
  );
  // Registro de módulos nuevo en cada arranque: `main.ts` corre su `bootstrap()` al cargarse, y debe ver el mismo
  // `NestFactory` simulado que se configura aquí.
  jest.resetModules();
  const { NestFactory } = require('@nestjs/core');
  (NestFactory.create as jest.Mock).mockResolvedValue(app);

  const previas: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries({ PORT: '0', ...entorno })) {
    previas[k] = process.env[k];
    process.env[k] = v;
  }
  jest.spyOn(process, 'on').mockImplementation(((evento: string, fn: Manejador) => {
    manejadores[evento] = fn;
    return process;
  }) as never);
  jest.spyOn(process, 'exit').mockImplementation(((codigo?: number) => {
    salidas.push(codigo);
  }) as never);
  const errores = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  require('../main');
  for (let i = 0; i < 200 && !manejadores['SIGTERM']; i += 1) await new Promise((r) => setImmediate(r));
  // Si el arranque simulado falla, `main.ts` lo cuenta con console.error y sale con 1: que se vea aquí.
  if (!manejadores['SIGTERM'] || salidas.length) {
    throw new Error(
      `El arranque simulado de main.ts no llegó a registrar las señales: ${JSON.stringify({ salidas, errores: errores.mock.calls.map((c) => c.map(String).join(' ')) })}`,
    );
  }

  for (const [k, v] of Object.entries(previas)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  jest.useFakeTimers();
  return {
    app,
    servidor,
    manejadores,
    salidas,
    cierre,
    errores: () => errores.mock.calls.map((c) => c.map(String).join(' ')).join('\n'),
    /** Simula que el servidor terminó de cerrar (o falló al cerrar). */
    servidorCerrado: async (error?: Error) => {
      // Node no espera lo que devuelve este callback (aquí tampoco: puede quedarse esperando a los ganchos).
      void servidor.close.mock.calls[0][0](error);
      await jest.advanceTimersByTimeAsync(0);
    },
  };
}

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

// Cada prueba vuelve a cargar `main.ts` (y con él el AppModule entero): sola tarda 2 s, pero con la suite completa
// ocupando todos los núcleos pasó de los 5 s de fábrica y falló por tiempo, no por lógica (29-11-2026).
jest.setTimeout(120_000);

describe('apagado del API: espera a los ganchos de Nest con un tope', () => {
  it('no deja el oyente propio de Nest (correría los ganchos dos veces) y arranca el cierre una sola vez', async () => {
    const e = await arrancar();
    expect(e.app.enableShutdownHooks).not.toHaveBeenCalled();

    e.manejadores['SIGTERM']();
    e.manejadores['SIGTERM'](); // una segunda señal se ignora
    e.manejadores['SIGINT']();
    await jest.advanceTimersByTimeAsync(0);

    expect(e.app.close).toHaveBeenCalledTimes(1);
    expect(e.servidor.close).toHaveBeenCalledTimes(1);
  });

  it('el servidor cierra primero: NO sale hasta que terminan los ganchos', async () => {
    const e = await arrancar();
    e.manejadores['SIGTERM']();

    await e.servidorCerrado();
    await jest.advanceTimersByTimeAsync(1000);
    expect(e.salidas).toEqual([]); // antes salía aquí, con los ganchos a medias

    e.cierre.resolver();
    await jest.advanceTimersByTimeAsync(0);
    expect(e.salidas).toEqual([0]);
  });

  it('los ganchos terminan antes que el servidor: sale con 0 en cuanto el servidor cierra', async () => {
    const e = await arrancar();
    e.manejadores['SIGTERM']();
    e.cierre.resolver();
    await jest.advanceTimersByTimeAsync(0);
    expect(e.salidas).toEqual([]);

    await e.servidorCerrado();
    expect(e.salidas).toEqual([0]);
  });

  it('un gancho que no termina no cuelga el apagado: a los 5 s del cierre sale igual y lo dice', async () => {
    const e = await arrancar();
    e.manejadores['SIGTERM']();
    await e.servidorCerrado();

    await jest.advanceTimersByTimeAsync(4_999);
    expect(e.salidas).toEqual([]);
    await jest.advanceTimersByTimeAsync(1);

    expect(e.salidas).toEqual([0]);
    expect(e.errores()).toMatch(/app\.close\(\) did not finish within 5000 ms/);
  });

  it('el tope se cuenta desde que el servidor cerró, no desde la señal (un servidor lento no se lo come)', async () => {
    const e = await arrancar();
    e.manejadores['SIGTERM']();
    await jest.advanceTimersByTimeAsync(9_000); // el servidor sigue atendiendo a quien estaba en vuelo
    expect(e.salidas).toEqual([]);

    await e.servidorCerrado();
    await jest.advanceTimersByTimeAsync(4_999);
    expect(e.salidas).toEqual([]);
    await jest.advanceTimersByTimeAsync(1);
    expect(e.salidas).toEqual([0]);
  });

  it('SHUTDOWN_HOOKS_MS cambia el tope', async () => {
    const e = await arrancar({ SHUTDOWN_HOOKS_MS: '1200' });
    e.manejadores['SIGTERM']();
    await e.servidorCerrado();

    await jest.advanceTimersByTimeAsync(1_199);
    expect(e.salidas).toEqual([]);
    await jest.advanceTimersByTimeAsync(1);
    expect(e.salidas).toEqual([0]);
  });

  it('si app.close() falla, lo registra, no se cae y sale con 1 cuando el servidor cierra', async () => {
    const e = await arrancar();
    e.manejadores['SIGTERM']();
    e.cierre.rechazar(new Error('la base no contesta'));
    await jest.advanceTimersByTimeAsync(0);
    expect(e.salidas).toEqual([]);

    await e.servidorCerrado();
    expect(e.salidas).toEqual([1]);
    expect(e.errores()).toMatch(/app\.close\(\) failed/);
  });

  it('si el servidor falla al cerrar sale con 1 enseguida, como siempre, sin esperar a los ganchos', async () => {
    const e = await arrancar();
    e.manejadores['SIGTERM']();

    await e.servidorCerrado(new Error('no se pudo cerrar'));

    expect(e.salidas).toEqual([1]);
  });

  it('si el servidor no cierra en 15 s la salida forzada de siempre sigue ahí (1)', async () => {
    const e = await arrancar();
    e.manejadores['SIGTERM']();

    await jest.advanceTimersByTimeAsync(14_999);
    expect(e.salidas).toEqual([]);
    await jest.advanceTimersByTimeAsync(1);

    expect(e.salidas).toEqual([1]);
    expect(e.errores()).toMatch(/force exit after timeout/);
  });

  it('una excepción sin atrapar también espera a los ganchos', async () => {
    const e = await arrancar();
    e.manejadores['uncaughtException'](new Error('boom'));
    await jest.advanceTimersByTimeAsync(0);

    expect(e.app.close).toHaveBeenCalledTimes(1);
    await e.servidorCerrado();
    expect(e.salidas).toEqual([]);
    e.cierre.resolver();
    await jest.advanceTimersByTimeAsync(0);
    expect(e.salidas).toEqual([0]);
  });
});
