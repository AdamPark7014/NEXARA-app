import { etapaDeSeguimiento, reglasSeguimientoDesde, SEGUIMIENTO_FABRICA, textoBorradores, textoSeguimiento } from './seguimiento-cotizacion.js';
import { SeguimientoCotizacionService } from './seguimiento-cotizacion.service.js';

const AHORA = new Date('2026-11-05T16:00:00Z');
const hace = (dias: number) => new Date(AHORA.getTime() - dias * 24 * 60 * 60 * 1000);

describe('etapaDeSeguimiento', () => {
  it('a los 3 y a los 7 días, una vez cada una', () => {
    expect(etapaDeSeguimiento({ sentAt: hace(2), etapaActual: 0, ahora: AHORA })).toBeNull();
    expect(etapaDeSeguimiento({ sentAt: hace(3), etapaActual: 0, ahora: AHORA })).toBe(1);
    expect(etapaDeSeguimiento({ sentAt: hace(5), etapaActual: 1, ahora: AHORA })).toBeNull();
    expect(etapaDeSeguimiento({ sentAt: hace(7), etapaActual: 1, ahora: AHORA })).toBe(2);
    expect(etapaDeSeguimiento({ sentAt: hace(30), etapaActual: 2, ahora: AHORA })).toBeNull();
  });
  it('si se pasó de las dos, manda una sola', () => {
    expect(etapaDeSeguimiento({ sentAt: hace(20), etapaActual: 0, ahora: AHORA })).toBe(2);
  });
});

describe('reglas de seguimiento de la empresa', () => {
  it('con otros días, pregunta en esos días', () => {
    const reglas = reglasSeguimientoDesde({ seguimiento1Dias: 2, seguimiento2Dias: 5 });
    expect(etapaDeSeguimiento({ sentAt: hace(2), etapaActual: 0, ahora: AHORA }, reglas)).toBe(1);
    expect(etapaDeSeguimiento({ sentAt: hace(4), etapaActual: 1, ahora: AHORA }, reglas)).toBeNull();
    expect(etapaDeSeguimiento({ sentAt: hace(5), etapaActual: 1, ahora: AHORA }, reglas)).toBe(2);
  });
  it('sin nada guardado rigen las de fábrica: 48 horas, 3 y 7 días', () => {
    expect(reglasSeguimientoDesde(null)).toEqual({ horasBorrador: 48, diasSeguimiento: [3, 7] });
    expect(reglasSeguimientoDesde({})).toEqual(SEGUIMIENTO_FABRICA);
  });
  it('acota lo que llega fuera de rango o mal escrito', () => {
    expect(reglasSeguimientoDesde({ borradorAvisoH: 1, seguimiento1Dias: 0, seguimiento2Dias: 900 })).toEqual({ horasBorrador: 12, diasSeguimiento: [1, 60] });
    expect(reglasSeguimientoDesde({ borradorAvisoH: Number.NaN, seguimiento1Dias: Number.NaN, seguimiento2Dias: Number.NaN })).toEqual(SEGUIMIENTO_FABRICA);
  });
  it('el segundo seguimiento nunca cae antes ni el mismo día que el primero', () => {
    expect(reglasSeguimientoDesde({ seguimiento1Dias: 10, seguimiento2Dias: 7 }).diasSeguimiento).toEqual([10, 11]);
    expect(reglasSeguimientoDesde({ seguimiento1Dias: 7, seguimiento2Dias: 7 }).diasSeguimiento).toEqual([7, 8]);
  });
});

describe('textos', () => {
  it('nombran a la empresa y cuántos días lleva', () => {
    const t = textoSeguimiento({ quoteNumber: 'NEX-1', clientCompany: 'Hotel Sol', clientName: 'Eva', sentAt: hace(3), ahora: AHORA });
    expect(t.title).toBe('¿Ya hubo respuesta de Hotel Sol?');
    expect(t.message).toContain('NEX-1 salió hace 3 días');
  });
  it('sin empresa usa a la persona y singular', () => {
    expect(textoSeguimiento({ quoteNumber: 'N', clientName: 'Eva', sentAt: hace(1), ahora: AHORA }).message).toContain('hace 1 día.');
    expect(textoSeguimiento({ quoteNumber: 'N', clientName: 'Eva', sentAt: hace(1), ahora: AHORA }).title).toContain('Eva');
  });
  it('borradores en singular y plural', () => {
    expect(textoBorradores(1).title).toBe('¿Ya mandaste tu cotización?');
    expect(textoBorradores(18).title).toBe('¿Ya mandaste tus 18 cotizaciones?');
  });
});

describe('SeguimientoCotizacionService', () => {
  function armar(opts: { enviadas?: unknown[]; borradores?: unknown[]; marcadas?: number; parametros?: unknown } = {}) {
    const prisma: any = {
      cotizacion: {
        findMany: jest.fn(async ({ where }: any) => (where.status === 'SENT' ? (opts.enviadas ?? []) : (opts.borradores ?? []))),
        updateMany: jest.fn(async ({ where }: any) => ({
          count: opts.marcadas ?? (where.id?.in ? where.id.in.length : 1),
        })),
      },
    };
    const notifications = { createNotification: jest.fn().mockResolvedValue({ id: 1 }) };
    return { service: new SeguimientoCotizacionService(prisma, notifications as never, opts.parametros as never), prisma, notifications };
  }
  const enviada = (extra = {}) => ({
    id: 4,
    quoteNumber: 'NEX-4',
    clientCompany: 'Hotel Sol',
    clientName: null,
    sentAt: hace(3),
    seguimientoEtapa: 0,
    createdById: 9,
    companyId: 1,
    ...extra,
  });

  it('pregunta a quien la hizo y avanza la etapa', async () => {
    const { service, prisma, notifications } = armar({ enviadas: [enviada()] });
    expect(await service.revisar(AHORA)).toEqual({ seguimientos: 1, borradores: 0 });
    expect(prisma.cotizacion.updateMany).toHaveBeenCalledWith({
      where: { id: 4, seguimientoEtapa: 0 },
      data: { seguimientoEtapa: 1 },
    });
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 9, entrega: 'siempre', title: '¿Ya hubo respuesta de Hotel Sol?' }),
    );
  });

  it('si otra instancia ya la marcó, no repite', async () => {
    const { service, notifications } = armar({ enviadas: [enviada()], marcadas: 0 });
    expect((await service.revisar(AHORA)).seguimientos).toBe(0);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('los borradores viejos: una sola tarjeta por autor', async () => {
    const { service, notifications } = armar({
      borradores: [
        { id: 1, createdById: 9, companyId: 1, createdAt: hace(3) },
        { id: 2, createdById: 9, companyId: 1, createdAt: hace(3) },
        { id: 3, createdById: 8, companyId: 1, createdAt: hace(3) },
      ],
    });
    expect((await service.revisar(AHORA)).borradores).toBe(2);
    expect(notifications.createNotification).toHaveBeenCalledTimes(2);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 9, title: '¿Ya mandaste tus 2 cotizaciones?', relatedUrl: '/erp/cotizaciones' }),
    );
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 8, title: '¿Ya mandaste tu cotización?' }),
    );
  });

  it('a la semana se pregunta otra vez (la última) lo que sigue en borrador', async () => {
    const avisado = hace(5);
    const { service, notifications, prisma } = armar({
      borradores: [
        { id: 1, createdById: 9, companyId: 1, createdAt: hace(8), borradorAvisadoAt: avisado },
        // Ya se le preguntó la segunda vez (después del día 7): no se vuelve a preguntar.
        { id: 2, createdById: 9, companyId: 1, createdAt: hace(20), borradorAvisadoAt: hace(1) },
      ],
    });
    expect((await service.revisar(AHORA)).borradores).toBe(1);
    expect(prisma.cotizacion.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 1, borradorAvisadoAt: avisado }) }),
    );
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 9, title: 'Tu cotización lleva una semana en borrador' }),
    );
  });

  it('avisar de un borrador no mueve su versión: cada fila conserva su updatedAt', async () => {
    const v1 = new Date('2026-11-05T15:55:00Z');
    const v2 = new Date('2026-11-05T15:56:00Z');
    const { service, prisma } = armar({
      borradores: [
        { id: 1, createdById: 9, companyId: 1, createdAt: hace(3), updatedAt: v1 },
        { id: 2, createdById: 9, companyId: 1, createdAt: hace(3), updatedAt: v2 },
      ],
    });
    await service.revisar(AHORA);
    expect(prisma.cotizacion.updateMany).toHaveBeenCalledWith({
      where: { id: 1, borradorAvisadoAt: null, updatedAt: v1 },
      data: { borradorAvisadoAt: AHORA, updatedAt: v1 },
    });
    expect(prisma.cotizacion.updateMany).toHaveBeenCalledWith({
      where: { id: 2, borradorAvisadoAt: null, updatedAt: v2 },
      data: { borradorAvisadoAt: AHORA, updatedAt: v2 },
    });
  });

  it('si una persona guardó el borrador entre la lectura y la marca, esa fila no se marca ni cuenta en la tarjeta', async () => {
    const { service, prisma, notifications } = armar({
      borradores: [
        { id: 1, createdById: 9, companyId: 1, createdAt: hace(3), updatedAt: new Date('2026-11-05T15:55:00Z') },
        { id: 2, createdById: 9, companyId: 1, createdAt: hace(3), updatedAt: new Date('2026-11-05T15:56:00Z') },
      ],
    });
    prisma.cotizacion.updateMany.mockImplementation(async ({ where }: any) => ({ count: where.id === 2 ? 0 : 1 }));
    expect((await service.revisar(AHORA)).borradores).toBe(1);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ title: '¿Ya mandaste tu cotización?', relatedUrl: '/erp/cotizaciones/1' }),
    );
  });

  it('si ninguna fila se pudo marcar, no hay tarjeta', async () => {
    const { service, notifications } = armar({
      borradores: [{ id: 1, createdById: 9, companyId: 1, createdAt: hace(3), updatedAt: new Date('2026-11-05T15:55:00Z') }],
      marcadas: 0,
    });
    expect((await service.revisar(AHORA)).borradores).toBe(0);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  describe('con las reglas de cada empresa (Parámetros › Cotizaciones)', () => {
    const parametros = (porEmpresa: Record<number, object>) => ({
      cotizaciones: jest.fn(async (companyId: number | null) => ({ borradorAvisoH: 48, seguimiento1Dias: 3, seguimiento2Dias: 7, alertaCostoPct: 3, ...(porEmpresa[companyId ?? 0] ?? {}) })),
    });

    it('la empresa que pide seguimiento a los 2 días lo recibe a los 2; la otra sigue en 3', async () => {
      const { service, notifications } = armar({
        enviadas: [enviada({ id: 4, sentAt: hace(2), companyId: 1 }), enviada({ id: 5, sentAt: hace(2), companyId: 2 })],
        parametros: parametros({ 1: { seguimiento1Dias: 2 } }),
      });
      expect((await service.revisar(AHORA)).seguimientos).toBe(1);
      expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ relatedEntityId: 4, companyId: 1 }));
    });

    it('el borrador se pregunta a las horas que diga su empresa', async () => {
      const haceHoras = (h: number) => new Date(AHORA.getTime() - h * 60 * 60 * 1000);
      const { service, notifications, prisma } = armar({
        borradores: [
          { id: 1, createdById: 9, companyId: 1, createdAt: haceHoras(30), updatedAt: haceHoras(30) },
          { id: 2, createdById: 8, companyId: 2, createdAt: haceHoras(30), updatedAt: haceHoras(30) },
        ],
        parametros: parametros({ 1: { borradorAvisoH: 24 } }),
      });
      expect((await service.revisar(AHORA)).borradores).toBe(1);
      expect(notifications.createNotification).toHaveBeenCalledTimes(1);
      expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 9 }));
      // La consulta trae desde el mínimo que una empresa puede elegir (12 h) y cada fila se decide con su regla.
      const consulta = prisma.cotizacion.findMany.mock.calls.find(([a]: any) => a.where.status === 'DRAFT')[0];
      expect(consulta.where.OR[0].createdAt.lte).toEqual(haceHoras(12));
      expect(consulta.where.OR[1].createdAt.lte).toEqual(haceHoras(7 * 24));
      expect(consulta.orderBy).toEqual({ createdAt: 'asc' });
    });

    it('si Parámetros falla, rigen las de fábrica y el aviso sale igual', async () => {
      const { service } = armar({
        enviadas: [enviada()],
        parametros: { cotizaciones: jest.fn(async () => { throw new Error('sin base'); }) },
      });
      expect((await service.revisar(AHORA)).seguimientos).toBe(1);
    });
  });
});
