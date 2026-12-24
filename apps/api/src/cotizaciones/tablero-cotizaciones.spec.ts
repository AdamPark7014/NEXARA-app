import { BadRequestException } from '@nestjs/common';
import { fijarCompartimentada } from '../common/visibilidad/visibilidad.js';
import { CotizacionesService } from './cotizaciones.service.js';
import { margenMedio, margenParaPantalla, montosPorMoneda, personasQueLaVen } from './tablero-cotizaciones.js';

const equipo = { name: 'Cámara bala 4 MP', unit: 'pza', grupo: 'EQUIPOS', qty: 10, unitPrice: 130, unitCost: 100 };
const obra = { name: 'Instalación', unit: 'servicio', grupo: 'MANO_DE_OBRA', qty: 1, unitPrice: 1000, unitCost: 1000 };

describe('margen en la pantalla de Cotizaciones', () => {
  it('dice cuánto falta para la meta y qué grupo la jala hacia abajo', () => {
    // Venta 2,300 contra costo 2,000: 15 %. Para 20 % hay que vender 2,400.
    expect(margenParaPantalla([equipo, obra], null, 10)).toEqual({
      porcentaje: 15,
      meta: 20,
      minimo: 10,
      falta: 100,
      sinCosto: 0,
      flojo: { grupo: 'MANO_DE_OBRA', etiqueta: 'Mano de obra', porcentaje: 0 },
    });
  });

  it('arriba de la meta no señala a nadie; con un solo grupo tampoco', () => {
    expect(margenParaPantalla([equipo], null, 10)).toMatchObject({ porcentaje: 30, falta: null, flojo: null });
    expect(margenParaPantalla([obra], null, 10)).toMatchObject({ porcentaje: 0, falta: 200, flojo: null });
  });

  it('sin costo no se inventa el margen: dice cuántas partidas faltan', () => {
    expect(margenParaPantalla([equipo, { ...obra, unitCost: null }], null, 10)).toMatchObject({ porcentaje: null, falta: null, sinCosto: 1, flojo: null });
    expect(margenParaPantalla([], null, undefined)).toMatchObject({ porcentaje: null, minimo: null, sinCosto: 0 });
  });

  it('el margen medio pesa por lo que cuesta cada una y se salta las que no se miden', () => {
    expect(margenMedio([{ items: [equipo] }, { items: [obra] }, { items: [{ unitPrice: 9 }] }])).toBe(15);
    expect(margenMedio([])).toBeNull();
  });

  it('no suma pesos con dólares', () => {
    expect(montosPorMoneda([{ total: 100, currency: 'MXN' }, { total: '50.5', currency: null }, { total: 900, currency: 'usd' }])).toEqual([
      { moneda: 'USD', total: 900 },
      { moneda: 'MXN', total: 150.5 },
    ]);
  });

  it('quienes la ven, sin repetir a quien la hizo y también la revisó', () => {
    const vale = { id: 40, nombre: 'Vale Soto', avatarUrl: null };
    expect(
      personasQueLaVen({ elaboro: vale, asignadoA: { id: 7, nombre: 'Luis' }, participantes: [{ userId: 40, nombre: 'Vale Soto' }, { userId: 9, nombre: 'Christian' }] }).map((p) => p.id),
    ).toEqual([40, 7, 9]);
  });
});

function armar(extra: Record<string, unknown> = {}, aprobacion: Record<string, unknown> = {}) {
  const quote = { id: 4, companyId: 1, status: 'DRAFT', total: 2668, marginPercent: null, items: [equipo, obra], ...extra };
  const prisma: any = {
    cotizacion: {
      findFirst: jest.fn(async () => quote),
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
    },
  };
  const topes = { umbrales: jest.fn(async () => ({ margenMinimoCotizacion: 10 })), pedir: jest.fn(async () => ({ motivo: 'margen', estado: 'pendiente' })), ...aprobacion };
  const service = new CotizacionesService(prisma, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, topes as any);
  return { service, prisma, topes };
}

describe('pedir la aprobación sin enviarla', () => {
  it('manda a dirección el monto y el margen, con quien la pide', async () => {
    const { service, topes } = armar();
    await expect(service.pedirAprobacion(4, 15, 1)).resolves.toEqual({ motivo: 'margen', estado: 'pendiente' });
    expect(topes.pedir).toHaveBeenCalledWith({ tipo: 'COTIZACION', entityId: 4, monto: 2668, actorId: 15, companyId: 1, margen: 15 });
  });

  it('una enviada o sin partidas no la pide', async () => {
    await expect(armar({ status: 'SENT' }).service.pedirAprobacion(4, 15, 1)).rejects.toThrow('Solo un borrador');
    await expect(armar({ items: [] }).service.pedirAprobacion(4, 15, 1)).rejects.toThrow(BadRequestException);
  });
});

describe('las listas y las cuatro cifras', () => {
  afterEach(() => fijarCompartimentada(false));
  const yo = { id: 15, roleKey: 'ventas' };

  it('«Mandadas» trae solo lo que ya tiene destino, y dice a dónde', async () => {
    const { service, prisma } = armar();
    prisma.cotizacion.findMany.mockResolvedValue([
      { id: 9, quoteNumber: 'NEX-1', status: 'SENT', total: 2668, marginPercent: null, items: [equipo, obra], participantes: [], proyectos: [{ id: 3, title: 'IPADE' }] },
      { id: 8, quoteNumber: 'NEX-2', status: 'SENT', total: 1, marginPercent: null, items: [], participantes: [], proyectos: [], clienteFinal: { id: 5, nombre: 'Hotel Sol' } },
    ]);
    const filas: any[] = await service.listaCore(undefined, 1, yo, 'mandadas');
    expect(prisma.cotizacion.findMany.mock.calls[0][0].where).toMatchObject({ archivadaAt: null, AND: [{}, { NOT: { destino: null } }] });
    expect(prisma.cotizacion.findMany.mock.calls[0][0].where.destino).toBeUndefined();
    expect(filas.map((f) => [f.margen, f.mandadaA])).toEqual([
      [15, { tipo: 'PROYECTO', id: 3, nombre: 'IPADE' }],
      [null, { tipo: 'OPERATIVO', id: 5, nombre: 'Hotel Sol' }],
    ]);
  });

  it('la lista de trabajo sigue sin lo mandado', async () => {
    const { service, prisma } = armar();
    await service.listaCore(undefined, 1, yo);
    expect(prisma.cotizacion.findMany.mock.calls[0][0].where).toMatchObject({ destino: null, archivadaAt: null });
  });

  it('el resumen cuenta el mes de México y separa lo que espera en cada lista', async () => {
    const { service, prisma } = armar();
    prisma.cotizacion.findMany.mockResolvedValue([{ total: 2668, currency: 'MXN', marginPercent: null, items: [equipo, obra] }]);
    prisma.cotizacion.count.mockResolvedValueOnce(6).mockResolvedValueOnce(1).mockResolvedValueOnce(4);
    // 30-11 a las 20:00 en México: en UTC ya es diciembre.
    const r = await service.resumenCore(1, yo, new Date('2026-12-01T02:00:00Z'));
    expect(prisma.cotizacion.findMany.mock.calls[0][0].where.createdAt.gte.toISOString()).toBe('2026-11-01T06:00:00.000Z');
    expect(r).toMatchObject({
      mes: { cuantas: 1, montos: [{ moneda: 'MXN', total: 2668 }] },
      margenMedio: 15,
      meta: 20,
      minimo: 10,
      borradoresViejos: 6,
      esperanSeguimiento: { trabajo: 1, mandadas: 3 },
      diasSeguimiento: 3,
      soloMias: false,
    });
  });

  it('con la visibilidad prendida cuenta solo lo suyo y lo dice', async () => {
    fijarCompartimentada(true);
    const { service, prisma } = armar();
    const r = await service.resumenCore(1, yo);
    expect(r.soloMias).toBe(true);
    expect(JSON.stringify(prisma.cotizacion.count.mock.calls[0][0].where)).toContain('"asignadoAId":15');
    expect((await service.resumenCore(1, { ...yo, isSuperAdmin: true })).soloMias).toBe(false);
  });
});
