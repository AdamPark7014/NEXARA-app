import { ToolRequestsService } from './tool-requests.service.js';

/** Parámetros › Herramientas: cuántas horas vale el código para recoger la herramienta. De fábrica, 48. */
describe('vigencia del código de recogida por empresa', () => {
  const AHORA = new Date('2026-12-15T16:00:00Z');
  const IVAN = 'administracion.ventas@nexara.com.mx';

  function armar(parametros?: unknown) {
    const prisma = { toolRequest: { updateMany: jest.fn(async (_: any) => ({ count: 1 })), findUniqueOrThrow: jest.fn(async () => ({ id: 1, status: 'APPROVED' })) } };
    const jerarquia = { notifyToolReview: jest.fn(), notifyToolPickupReady: jest.fn() };
    const service = new ToolRequestsService(prisma as any, jerarquia as any, parametros as any);
    (service as any).findById = jest.fn().mockResolvedValue({ id: 1, usuarioId: 3, toolName: 'Taladro' });
    return { service, prisma };
  }
  const venceEn = (prisma: any) => (prisma.toolRequest.updateMany.mock.calls[0][0].data.pickupExpiresAt.getTime() - AHORA.getTime()) / 3600_000;

  beforeEach(() => jest.useFakeTimers({ now: AHORA }));
  afterEach(() => jest.useRealTimers());

  it('con 24 horas guardadas, el código caduca a las 24', async () => {
    const parametros = { numero: jest.fn(async () => 24) };
    const { service, prisma } = armar(parametros);
    await service.approve(1, 2, 7, IVAN);
    expect(parametros.numero).toHaveBeenCalledWith('herramientas.codigo_vigencia_h', 7);
    expect(venceEn(prisma)).toBe(24);
  });

  it('sin Parámetros, o si falla, caduca a las 48 de fábrica', async () => {
    const sin = armar();
    await sin.service.approve(1, 2, 7, IVAN);
    expect(venceEn(sin.prisma)).toBe(48);

    const falla = armar({ numero: jest.fn(async () => { throw new Error('sin base'); }) });
    await falla.service.approve(1, 2, 7, IVAN);
    expect(venceEn(falla.prisma)).toBe(48);
  });
});
