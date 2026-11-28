import { HealthController } from './health.controller';

type Indicador = () => unknown | Promise<unknown>;

function armar() {
  const corridos: Indicador[] = [];
  const health = {
    check: jest.fn(async (indicadores: Indicador[]) => {
      corridos.push(...indicadores);
      return { status: 'ok' };
    }),
  };
  const arriba = (clave: string) => async () => ({ [clave]: { status: 'up' } });
  const controller = new HealthController(
    health as never,
    { isHealthy: (k: string) => arriba(k)() } as never,
    { checkHeap: (k: string) => arriba(k)() } as never,
    { checkStorage: (k: string) => arriba(k)() } as never,
    { checkRedis: (k: string) => arriba(k)(), checkGo2rtc: (k: string) => arriba(k)() } as never,
  );
  return { controller, corridos };
}

describe('HealthController · versión visible', () => {
  const previo = { sha: process.env.GIT_SHA, hora: process.env.BUILD_TIME };

  beforeEach(() => {
    process.env.GIT_SHA = '5694cfcdf0a1b2c3d4e5f60718293a4b5c6d7e8f';
    process.env.BUILD_TIME = '2026-11-28T18:05:00Z';
  });

  afterAll(() => {
    if (previo.sha === undefined) delete process.env.GIT_SHA;
    else process.env.GIT_SHA = previo.sha;
    if (previo.hora === undefined) delete process.env.BUILD_TIME;
    else process.env.BUILD_TIME = previo.hora;
  });

  it('/health/live dice qué commit corre, solo el corto, y conserva status y uptime', () => {
    const { controller } = armar();
    const res = controller.liveness();
    expect(res.status).toBe('ok');
    expect(typeof res.uptime).toBe('number');
    expect(res.version).toBe('5694cfcd');
    expect(res.construidoAt).toBe('2026-11-28T18:05:00Z');
    expect(JSON.stringify(res)).not.toContain('5694cfcdf0a1');
  });

  it('/health incluye un indicador de versión que siempre está arriba', async () => {
    const { controller, corridos } = armar();
    await controller.check();
    const detalles = await Promise.all(corridos.map((indicador) => indicador()));
    const version = detalles.map((d) => (d as { version?: Record<string, unknown> }).version).find(Boolean);
    expect(version).toMatchObject({ status: 'up', sha: '5694cfcd', construidoAt: '2026-11-28T18:05:00Z' });
    expect(typeof version?.arranqueAt).toBe('string');
  });

  it('sin variables no rompe: responde «desarrollo»', () => {
    delete process.env.GIT_SHA;
    delete process.env.BUILD_TIME;
    const { controller } = armar();
    expect(controller.liveness()).toMatchObject({ status: 'ok', version: 'desarrollo', construidoAt: null });
  });
});
