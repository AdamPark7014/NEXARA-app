import { EdicionSimultaneaError } from '../common/edicion-simultanea/edicion-simultanea';
import { CotizacionesService } from './cotizaciones.service';

/**
 * Edición simultánea de una cotización (`PUT /cotizaciones/:id`): `versionEsperada` es el `updatedAt` que cargó quien
 * edita. Sin el campo todo es como hoy; con la regla en aprendizaje solo se cuenta; con la regla activa un choque da
 * 409 y no escribe (ni la versión enviada, ni las partidas). El campo nunca llega a la base.
 */
const T0 = new Date('2026-11-29T10:00:00.000Z');
const T1 = new Date('2026-11-29T10:05:00.250Z');
const VIEJA = '2026-11-29T09:00:00.000Z';
const ACTOR = { id: 15, email: 'daniela@nexara.com.mx', roleKey: 'administrativo', nombre: 'Daniela' };
const ITEM = { name: 'Cámara IP', qty: 2, unitPrice: 1000 };

const EXISTENTE = {
  id: 50,
  companyId: 7,
  status: 'DRAFT',
  salesClientId: 3,
  clientName: 'BUAP',
  createdById: 15,
  marginPercent: null,
  conIva: true,
  planos: [],
  opciones: null,
  folioNomenclatura: null,
  items: [] as unknown[],
  updatedAt: T0,
};

type Modo = 'apagada' | 'aprendizaje' | 'activa';

function armar(opciones: { modo?: Modo | null; existente?: Record<string, unknown>; escribe?: unknown; relectura?: unknown } = {}) {
  const { modo = 'aprendizaje' } = opciones;
  const existente = { ...EXISTENTE, ...(opciones.existente ?? {}) };
  const cambiada = () => ({ ...existente, updatedAt: T1, total: 0, items: [], createdBy: null });
  const escribe = 'escribe' in opciones ? opciones.escribe : cambiada();
  const tx = {
    cotizacion: {
      update: jest.fn().mockResolvedValue(escribe),
      findFirstOrThrow: jest.fn().mockResolvedValue(cambiada()),
    },
    cotizacionItem: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }), createMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma = {
    cotizacion: {
      // La lectura con `select` es la relectura tras perder la versión.
      findFirst: jest.fn((args: { select?: unknown }) =>
        Promise.resolve(args.select ? ('relectura' in opciones ? opciones.relectura : { updatedAt: T1 }) : { ...existente }),
      ),
      update: jest.fn().mockResolvedValue(escribe),
    },
    cotizacionVersion: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const expediente = {
    registrar: jest.fn().mockResolvedValue(1),
    historial: jest.fn().mockResolvedValue({ entradas: [] }),
  };
  const reglas =
    modo === null
      ? undefined
      : { decidir: jest.fn(async (_c: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })) };
  const domainEvents = { requestAutoApproval: jest.fn(), publishEntityLifecycle: jest.fn() };
  const service = new CotizacionesService(
    prisma as never,
    domainEvents as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    undefined,
    expediente as never,
    reglas as never,
  );
  const guardarVersion = jest.spyOn(service as never, 'guardarVersion').mockResolvedValue(undefined as never);
  return { service, prisma, tx, expediente, reglas, guardarVersion };
}

const orden = (m: jest.Mock) => m.mock.invocationCallOrder[0]!;

describe('cotizaciones · edición simultánea', () => {
  it('sin versionEsperada (apps viejas): la escritura es la de hoy y la regla ni se consulta', async () => {
    for (const modo of ['aprendizaje', 'activa'] as const) {
      const { service, prisma, reglas } = armar({ modo });
      await service.update(50, { note: 'nota' } as never, 15, 7, ACTOR);
      expect(prisma.cotizacion.update).toHaveBeenCalledTimes(1);
      expect(prisma.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50 });
      expect(prisma.cotizacion.update.mock.calls[0][0].data).toEqual({ note: 'nota' });
      expect(reglas!.decidir).not.toHaveBeenCalled();
    }
  });

  it('sin la regla inyectada tampoco comprueba, aunque llegue el campo', async () => {
    const { service, prisma } = armar({ modo: null });
    await service.update(50, { note: 'nota', versionEsperada: VIEJA } as never, 15, 7, ACTOR);
    expect(prisma.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50 });
  });

  it('versión igual: pasa; en aprendizaje la escritura no cambia y se cuenta «sin choque»', async () => {
    const { service, prisma, reglas } = armar({ modo: 'aprendizaje' });
    await service.update(50, { note: 'nota', versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR);
    expect(prisma.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50 });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 7, chocaria: false });
  });

  it('versión igual con la regla activa: pasa, y la escritura exige la versión que se leyó', async () => {
    const { service, prisma } = armar({ modo: 'activa' });
    const respuesta = await service.update(50, { note: 'nota', versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR);
    expect(prisma.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50, updatedAt: T0 });
    expect(respuesta).toMatchObject({ updatedAt: T1 });
  });

  it('versión distinta en aprendizaje: la edición pasa igual que hoy y el choque se cuenta', async () => {
    const { service, prisma, reglas } = armar({ modo: 'aprendizaje' });
    await service.update(50, { note: 'nota', versionEsperada: VIEJA } as never, 15, 7, ACTOR);
    expect(prisma.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50 });
    expect(reglas!.decidir).toHaveBeenCalledWith('edicion_simultanea', { companyId: 7, chocaria: true });
  });

  it('versión distinta con la regla activa: 409 con el cuerpo del contrato, y no se escribe nada', async () => {
    const { service, prisma, tx, expediente } = armar({ modo: 'activa' });
    expediente.historial.mockResolvedValue({ entradas: [{ at: new Date(T0.getTime() + 300).toISOString(), clase: 'cambio', autor: { id: 2, nombre: 'Ana' } }] });
    const falla = await service.update(50, { note: 'nota', items: [ITEM], versionEsperada: VIEJA } as never, 15, 7, ACTOR).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.getStatus()).toBe(409);
    expect(falla.cuerpo).toEqual({
      statusCode: 409,
      codigo: 'EDICION_SIMULTANEA',
      message: 'Alguien más cambió este registro mientras lo editabas. Recárgalo para ver lo nuevo.',
      actual: { updatedAt: T0.toISOString(), cambiadoPor: { id: 2, nombre: 'Ana' } },
    });
    expect(expediente.historial).toHaveBeenCalledWith('Cotizacion', 50, 7, 20);
    expect(prisma.cotizacion.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.cotizacionItem.deleteMany).not.toHaveBeenCalled();
    expect(expediente.registrar).not.toHaveBeenCalled();
  });

  it('el choque se avisa ANTES de guardar la versión enviada de una cotización bloqueada', async () => {
    const { service, guardarVersion } = armar({ modo: 'activa', existente: { status: 'SENT' } });
    await expect(service.update(50, { note: 'nota', versionEsperada: VIEJA } as never, 15, 7, ACTOR)).rejects.toBeInstanceOf(EdicionSimultaneaError);
    expect(guardarVersion).not.toHaveBeenCalled();
  });

  it('una cotización final (aprobada) sigue dando su 400 de siempre, no un 409', async () => {
    const { service } = armar({ modo: 'activa', existente: { status: 'APPROVED' } });
    await expect(service.update(50, { note: 'nota', versionEsperada: VIEJA } as never, 15, 7, ACTOR)).rejects.toMatchObject({ status: 400 });
  });

  it('con la regla activa, si alguien guardó entre la lectura y la escritura: 409', async () => {
    const { service, prisma } = armar({ modo: 'activa', escribe: null, relectura: { updatedAt: T1 } });
    const falla = await service.update(50, { note: 'nota', versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR).catch((e) => e);
    expect(falla).toBeInstanceOf(EdicionSimultaneaError);
    expect(falla.cuerpo.actual.updatedAt).toBe(T1.toISOString());
    expect(prisma.cotizacion.update).toHaveBeenCalledTimes(1);
  });

  it('lo mismo si Prisma contesta P2025; y 404 si la cotización ya no está', async () => {
    const a = armar({ modo: 'activa' });
    a.prisma.cotizacion.update.mockRejectedValue(Object.assign(new Error('not found'), { code: 'P2025' }));
    await expect(a.service.update(50, { note: 'n', versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR)).rejects.toBeInstanceOf(EdicionSimultaneaError);
    const b = armar({ modo: 'activa', escribe: null, relectura: null });
    await expect(b.service.update(50, { note: 'n', versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR)).rejects.toMatchObject({ status: 404 });
  });

  describe('al guardar con partidas (transacción)', () => {
    it('sin protección el orden es el de siempre: partidas primero, la cotización después', async () => {
      const { service, tx } = armar({ modo: 'aprendizaje' });
      await service.update(50, { items: [ITEM], versionEsperada: VIEJA } as never, 15, 7, ACTOR);
      expect(orden(tx.cotizacionItem.deleteMany)).toBeLessThan(orden(tx.cotizacion.update));
      expect(tx.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50 });
    });

    it('con la regla activa y versión igual: la cotización va primero con su versión, y luego las partidas', async () => {
      const { service, tx } = armar({ modo: 'activa' });
      const respuesta = await service.update(50, { items: [ITEM], versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR);
      expect(tx.cotizacion.update).toHaveBeenCalledTimes(1);
      expect(tx.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50, updatedAt: T0 });
      expect(orden(tx.cotizacion.update)).toBeLessThan(orden(tx.cotizacionItem.deleteMany));
      expect(tx.cotizacionItem.createMany).toHaveBeenCalledTimes(1);
      expect(respuesta).toMatchObject({ updatedAt: T1 });
    });

    it('con la regla activa, si alguien guardó en medio: 409 y NO se toca ni una partida', async () => {
      const { service, tx } = armar({ modo: 'activa', escribe: null, relectura: { updatedAt: T1 } });
      const falla = await service.update(50, { items: [ITEM], versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR).catch((e) => e);
      expect(falla).toBeInstanceOf(EdicionSimultaneaError);
      expect(falla.cuerpo.actual.updatedAt).toBe(T1.toISOString());
      expect(tx.cotizacionItem.deleteMany).not.toHaveBeenCalled();
      expect(tx.cotizacionItem.createMany).not.toHaveBeenCalled();
    });

    it('lo mismo con el P2025 de Prisma', async () => {
      const { service, tx } = armar({ modo: 'activa', relectura: { updatedAt: T1 } });
      tx.cotizacion.update.mockRejectedValue(Object.assign(new Error('not found'), { code: 'P2025' }));
      await expect(service.update(50, { items: [ITEM], versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR)).rejects.toBeInstanceOf(EdicionSimultaneaError);
      expect(tx.cotizacionItem.deleteMany).not.toHaveBeenCalled();
    });

    it('un error de la base que no es de versión se deja pasar tal cual', async () => {
      const { service, tx } = armar({ modo: 'activa' });
      const otro = Object.assign(new Error('timeout'), { code: 'P1008' });
      tx.cotizacion.update.mockRejectedValue(otro);
      await expect(service.update(50, { items: [ITEM], versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR)).rejects.toBe(otro);
    });
  });

  it('al cambiar solo el IVA o el margen (sin partidas en el cuerpo) la escritura también se protege', async () => {
    const { service, prisma } = armar({ modo: 'activa', existente: { items: [{ id: 1, name: 'Cámara IP', qty: 2, unitPrice: 1000, discount: 0, tax: 16 }] } });
    await service.update(50, { conIva: false, versionEsperada: T0.toISOString() } as never, 15, 7, ACTOR);
    expect(prisma.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50, updatedAt: T0 });
    const sinCampo = armar({ modo: 'activa', existente: { items: [{ id: 1, name: 'Cámara IP', qty: 2, unitPrice: 1000, discount: 0, tax: 16 }] } });
    await sinCampo.service.update(50, { conIva: false } as never, 15, 7, ACTOR);
    expect(sinCampo.prisma.cotizacion.update.mock.calls[0][0].where).toEqual({ id: 50 });
  });

  it('`versionEsperada` nunca llega a la base, con o sin choque, en cualquier modo y por cualquier camino', async () => {
    for (const modo of ['apagada', 'aprendizaje', 'activa'] as const) {
      for (const version of [T0.toISOString(), VIEJA, 'basura', null]) {
        for (const cuerpo of [{ note: 'x' }, { items: [ITEM] }]) {
          const { service, prisma, tx } = armar({ modo });
          await service.update(50, { ...cuerpo, versionEsperada: version } as never, 15, 7, ACTOR).catch(() => undefined);
          for (const [args] of [...prisma.cotizacion.update.mock.calls, ...tx.cotizacion.update.mock.calls]) {
            expect(args.data).not.toHaveProperty('versionEsperada');
          }
        }
      }
    }
  });

  it('el detalle de la cotización trae `updatedAt` (presentar lo conserva)', async () => {
    const { service } = armar();
    const core = { participantesParaApi: jest.fn().mockResolvedValue([]), cadenaDeParticipantes: jest.fn().mockResolvedValue([]), claveDePersona: jest.fn().mockResolvedValue(null) };
    (service as unknown as { core: unknown }).core = core;
    jest.spyOn(service as never, 'actividadesLigadas').mockResolvedValue([] as never);
    jest.spyOn(service as never, 'planosDePropuesta').mockResolvedValue([] as never);
    jest.spyOn(service as never, 'hiloDe').mockResolvedValue({ proyecto: null } as never);
    const presentada = await service.presentar({ ...EXISTENTE, items: [], total: 0, subtotal: 0, status: 'DRAFT' });
    expect(presentada.updatedAt).toEqual(T0);
  });
});
