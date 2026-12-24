import 'reflect-metadata';
import { CotizacionesService } from './cotizaciones.service.js';
import { faltaDestinoPara, tieneDestino } from './destino-cotizacion.js';
import { CATALOGO_PARAMETROS } from '../parametros/catalogo.js';

/**
 * «Si quieren cotizar algo, tienen que a fuerzas generar su flujo para cotizarlo para un proyecto o un servicio,
 * o un cliente final» (Adam, 13-12-2026; lista del 14-12, punto 8.2). El borrador sigue libre en Cotizaciones
 * («solo es como para cotizaciones de borrador»); lo que no puede es salir al cliente ni aprobarse sin destino.
 */
function armar(quote: Record<string, unknown>, opciones: { parametros?: unknown; proyectosNacidos?: number; cliente?: unknown; final?: unknown } = {}) {
  const update = jest.fn(async ({ data }: any) => ({ id: 4, ...quote, ...data, items: quote.items }));
  const prisma: any = {
    cotizacion: { findFirst: jest.fn(async () => quote), update },
    salesOpportunityQuote: { findMany: jest.fn(async () => []) },
    activity: { findMany: jest.fn(async () => []), updateMany: jest.fn(async () => ({ count: 0 })) },
    salesClient: { findFirst: jest.fn(async () => opciones.cliente ?? null) },
    clienteFinal: { findFirst: jest.fn(async () => opciones.final ?? null), create: jest.fn(async () => ({ id: 31, archivadoAt: null })), update: jest.fn() },
    operationalProject: { count: jest.fn(async () => opciones.proyectosNacidos ?? 0) },
  };
  const core = {
    registrarParticipante: jest.fn().mockResolvedValue(undefined),
    folioParaEnvio: jest.fn().mockResolvedValue('NEX-LJ-0007-LJ-R1'),
    avisar: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CotizacionesService(
    prisma,
    { requestAutoApproval: jest.fn(), publishEntityLifecycle: jest.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    core as any,
    { exigir: jest.fn().mockResolvedValue(undefined), umbrales: jest.fn().mockResolvedValue({}) } as any,
    undefined,
    undefined,
    opciones.parametros as any,
  );
  return { service, update, prisma };
}

const borrador = (extra: Record<string, unknown> = {}) => ({
  id: 4, companyId: 1, status: 'DRAFT', quoteNumber: 'NEX-LJ-0007', folioNomenclatura: 'LJ', sentAt: null, revision: 1,
  publicToken: null, salesClientId: 8, total: 1000, createdById: 15, clientCompany: 'Hotel Sol', items: [{ id: 1 }],
  destino: null, proyectoId: null, servicioClienteId: null, clienteFinalId: null,
  ...extra,
});

const reglas = (exigirDestino: number) => ({
  cotizaciones: jest.fn().mockResolvedValue({ borradorAvisoH: 48, seguimiento1Dias: 3, seguimiento2Dias: 7, alertaCostoPct: 3, exigirDestino }),
});

describe('una cotización tiene destino cuando…', () => {
  it('se mandó a un proyecto, a un cliente de servicio o a un cliente final', () => {
    expect(tieneDestino({ destino: 'PROYECTO' })).toBe(true);
    expect(tieneDestino({ destino: 'SERVICIO' })).toBe(true);
    expect(tieneDestino({ destino: 'OPERATIVO' })).toBe(true);
    expect(tieneDestino({ destino: null })).toBe(false);
    expect(tieneDestino({})).toBe(false);
  });
});

describe('no sale al cliente sin decir para qué es', () => {
  it('sin destino, «Ya la envié» se detiene y dice qué hacer; no cambia nada', async () => {
    const { service, update } = armar(borrador());
    await expect(service.marcarEnviada(4, { medio: 'WHATSAPP' }, 15, 1)).rejects.toThrow(
      /di para qué es: un proyecto, un cliente de servicio o un cliente final.*«Mandar a…»/,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('con destino sale como siempre', async () => {
    const { service, update } = armar(borrador({ destino: 'OPERATIVO', clienteFinalId: 3 }));
    await service.marcarEnviada(4, { medio: 'WHATSAPP' }, 15, 1);
    expect(update.mock.calls[0][0].data).toMatchObject({ status: 'SENT' });
  });

  it('la que dio origen a un proyecto ya tiene destino aunque no lo lleve escrito', async () => {
    const { service, update, prisma } = armar(borrador(), { proyectosNacidos: 1 });
    await service.marcarEnviada(4, { medio: 'WHATSAPP' }, 15, 1);
    expect(prisma.operationalProject.count).toHaveBeenCalledWith({ where: { cotizacionId: 4, deletedAt: null } });
    expect(update).toHaveBeenCalled();
  });

  it('un cliente nuevo, solo comercial, sale sin pedir nada y queda en su propio cliente final', async () => {
    const cliente = { id: 8, name: 'Hotel Sol', tipo: 'COMERCIAL', serviceClientId: null, sectors: [{ sector: 'COMERCIAL' }] };
    const { service, update, prisma } = armar(borrador(), { cliente });
    await service.marcarEnviada(4, { medio: 'WHATSAPP' }, 15, 1);
    expect(prisma.clienteFinal.create.mock.calls[0][0].data).toMatchObject({ nombre: 'Hotel Sol', origenSalesClientId: 8 });
    expect((update.mock.calls as any[]).map((c) => c[0].data)).toContainEqual(expect.objectContaining({ destino: 'OPERATIVO', clienteFinalId: 31 }));
  });

  it('si ya tenía su cliente final usa ese, no crea otro', async () => {
    const cliente = { id: 8, name: 'Hotel Sol', tipo: 'COMERCIAL', serviceClientId: null, sectors: [] };
    const { service, update, prisma } = armar(borrador(), { cliente, final: { id: 12, archivadoAt: null } });
    await service.marcarEnviada(4, { medio: 'WHATSAPP' }, 15, 1);
    expect(prisma.clienteFinal.create).not.toHaveBeenCalled();
    expect((update.mock.calls as any[]).map((c) => c[0].data)).toContainEqual(expect.objectContaining({ clienteFinalId: 12 }));
  });

  it('un cliente que también es de proyecto sigue teniendo que decir para qué es', async () => {
    const cliente = { id: 8, name: 'Hotel Sol', tipo: 'COMERCIAL', serviceClientId: null, sectors: [{ sector: 'PROYECTO' }] };
    const { service, update } = armar(borrador(), { cliente });
    await expect(service.marcarEnviada(4, { medio: 'WHATSAPP' }, 15, 1)).rejects.toThrow(/para qué es/);
    expect(update).not.toHaveBeenCalled();
  });

  it('la regla se puede apagar en Parámetros › Cotizaciones', async () => {
    const { service, update } = armar(borrador(), { parametros: reglas(0) });
    await service.marcarEnviada(4, { medio: 'WHATSAPP' }, 15, 1);
    expect(update).toHaveBeenCalled();
  });

  it('con la regla prendida, o si Parámetros falla, se exige (fábrica)', async () => {
    await expect(armar(borrador(), { parametros: reglas(1) }).service.marcarEnviada(4, { medio: 'OTRO' }, 15, 1)).rejects.toThrow(/para qué es/);
    const falla = { cotizaciones: jest.fn().mockRejectedValue(new Error('x')) };
    await expect(armar(borrador(), { parametros: falla }).service.marcarEnviada(4, { medio: 'OTRO' }, 15, 1)).rejects.toThrow(/para qué es/);
  });

  it('tampoco se aprueba sin destino', async () => {
    const { service, update } = armar(borrador({ status: 'SENT' }));
    jest.spyOn(service, 'findOne').mockResolvedValue(borrador({ status: 'SENT' }) as any);
    await expect(service.aprobar(4, 15, 1)).rejects.toThrow(/para qué es/);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('tampoco por la puerta de guardar', () => {
  it('guardar la cotización con estado «Enviada» o «Aprobada» también exige el destino', async () => {
    for (const status of ['ENVIADA', 'APROBADA']) {
      const { service, update } = armar(borrador({ status: status === 'APROBADA' ? 'SENT' : 'DRAFT' }));
      await expect(service.update(4, { status } as any, 15, 1)).rejects.toThrow(/para qué es/);
      expect(update).not.toHaveBeenCalled();
    }
  });
});

describe('es una regla de la empresa', () => {
  it('está en Parámetros › Cotizaciones, activa, prendida de fábrica y llega a web y apps', () => {
    const p = CATALOGO_PARAMETROS.find((x) => x.clave === 'cotizaciones.exigir_destino');
    expect(p).toMatchObject({ activo: true, grupo: 'Cotizaciones', tipo: 'entero', porOmision: 1, min: 0, max: 1, publico: true });
  });

  it('la cotización le dice a la pantalla si la empresa exige destino', async () => {
    const { service } = armar(borrador());
    expect(await (service as any).exigeDestino(1)).toBe(true);
    expect(await (armar(borrador(), { parametros: reglas(0) }).service as any).exigeDestino(1)).toBe(false);
  });
});

describe('lo que la pantalla necesita saber antes de ofrecer «Ya la envié»', () => {
  it('le falta destino si la empresa lo exige, no lo tiene y no dio origen a un proyecto', () => {
    expect(faltaDestinoPara({ destino: null }, true, false)).toBe(true);
    expect(faltaDestinoPara({ destino: 'SERVICIO' }, true, false)).toBe(false);
    expect(faltaDestinoPara({ destino: null }, true, true)).toBe(false);
    expect(faltaDestinoPara({ destino: null }, false, false)).toBe(false);
  });
});
