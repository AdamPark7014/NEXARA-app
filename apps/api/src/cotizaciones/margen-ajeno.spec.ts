import { ConflictException } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { MargenAjenoInterceptor } from './margen-ajeno.interceptor';
import { cambiaPrecios, sinCostoAjeno, sinMargenes, sinSuMargen } from './margen-ajeno';

const partida = { id: 1, name: 'Cámara', qty: 2, unitPrice: 100, unitCost: 80, marginPercent: 25, laborRate: 0, lineTotal: 232 };
const base = { id: 9, items: [partida], marginPercent: 20, margen: { porcentaje: 50 }, total: 278.4, grupos: [{ grupo: 'EQUIPOS', subtotal: 200, partidas: [partida] }], totalesPorGrupo: { EQUIPOS: 200 } };

describe('sinSuMargen', () => {
  it('después del IVA: reparte el margen y los renglones dan el total', () => {
    const q: any = sinSuMargen({ ...base, marginMode: 'DESPUES_IVA', subtotal: 200, taxTotal: 32 });
    expect(q).toMatchObject({ marginPercent: null, margen: null, margenReservado: true, marginMode: 'ANTES_IVA', subtotal: 240, taxTotal: 38.4, total: 278.4 });
    expect(q.subtotal + q.taxTotal).toBeCloseTo(q.total, 2);
    expect(q.items[0]).toMatchObject({ unitPrice: 120, unitCost: null, marginPercent: null, lineTotal: 278.4 });
    expect(q.grupos[0]).toMatchObject({ subtotal: 240, partidas: [{ unitPrice: 120 }] });
    expect(q.totalesPorGrupo.EQUIPOS).toBe(240);
  });

  it('antes del IVA: el subtotal ya lo traía y las partidas ahora también, así que restando no sale', () => {
    const q: any = sinSuMargen({ ...base, marginMode: 'ANTES_IVA', subtotal: 240, taxTotal: 38.4 });
    expect(q.subtotal).toBe(240);
    expect(q.items[0].unitPrice * q.items[0].qty).toBe(q.subtotal);
  });

  it('lo que no es una cotización pasa igual, y no muta la entrada', () => {
    const lista = [{ version: 1 }];
    expect(sinSuMargen(lista)).toBe(lista);
    sinSuMargen(base);
    expect(base.items[0]!.unitCost).toBe(80);
  });
});

it('sugerencias, proyectos comerciales y qué cuenta como cambiar precios', () => {
  const filas = [{ unitCost: 1, cotizacion: { createdById: 30 } }, { unitCost: 2, cotizacion: { createdById: 7, asignadoAId: 30 } }, { unitCost: 3, cotizacion: { createdById: 7 } }];
  expect(sinCostoAjeno(filas, 30).map((f) => f.unitCost)).toEqual([1, 2, null]);
  expect(sinCostoAjeno([{ unitCost: 1, unitPrice: 100, cotizacion: { createdById: 7, marginPercent: 20 } }], 30)[0]).toMatchObject({ unitCost: null, unitPrice: 120 });
  const venta = { budget: 10, margin: 4, costProducts: 6, orderPdfUrl: '/x.pdf', costs: { budget: 10, total: 6 }, actual: { actualTotal: 6 }, quote: { marginPercent: 20, marginMode: 'DESPUES_IVA', subtotal: 100, total: 139.2 } };
  expect(sinMargenes([venta])).toEqual([{ budget: 10, margin: null, costProducts: null, orderPdfUrl: null, costs: { budget: null, total: null }, actual: { actualTotal: null },
    quote: { marginPercent: null, marginMode: 'ANTES_IVA', margen: null, margenReservado: true, subtotal: 120, total: 139.2 } }]);
  expect(cambiaPrecios({ conIva: false })).toBe(true);
  expect(cambiaPrecios({ status: 'BORRADOR' })).toBe(false);
  expect(cambiaPrecios({ items: [] })).toBe(true);
});

describe('MargenAjenoInterceptor', () => {
  const correr = (opciones: { roleKey?: string; dueno?: number; ruta?: string; method?: string; body?: unknown; sale?: any }) => {
    const prisma: any = { cotizacion: { findFirst: jest.fn(async () => ({ createdById: opciones.dueno ?? 7, asignadoAId: null })) } };
    const req = { user: { id: 30, roleKey: opciones.roleKey ?? 'arquitecto' }, params: { id: '9' }, method: opciones.method ?? 'GET', route: { path: opciones.ruta ?? '/api/cotizaciones/core/:id' }, body: opciones.body };
    const ctx: any = { switchToHttp: () => ({ getRequest: () => req }) };
    return lastValueFrom(new MargenAjenoInterceptor(prisma).intercept(ctx, { handle: () => opciones.sale ?? of(base) })) as Promise<any>;
  };

  it('la suya y la de los demás puestos, completas; la ajena, sin margen', async () => {
    expect((await correr({ dueno: 30 })).marginPercent).toBe(20);
    expect((await correr({ roleKey: 'dir_operaciones' })).marginPercent).toBe(20);
    expect((await correr({})).marginPercent).toBeNull();
  });

  it('de la ajena no baja el PDF interno ni cambia precios, pero sí su estado', async () => {
    await expect(correr({ ruta: '/api/cotizaciones/:id/pdf/internal' })).rejects.toThrow('PDF interno');
    await expect(correr({ method: 'PUT', ruta: '/api/cotizaciones/:id', body: { items: [] } })).rejects.toThrow('la lleva otra persona');
    expect((await correr({ method: 'PUT', ruta: '/api/cotizaciones/:id', body: { status: 'BORRADOR' } })).margenReservado).toBe(true);
    expect(await correr({ ruta: '/api/cotizaciones/:id/costos-de-hoy' })).toEqual({});
  });

  it('el aviso de margen bajo sale sin la cifra', async () => {
    const sale = throwError(() => new ConflictException('La cotización deja 7 % de margen, debajo del 10 % mínimo, y necesita la autorización de dirección: se la pedimos ahora.'));
    await expect(correr({ method: 'POST', ruta: '/api/cotizaciones/:id/send', sale })).rejects.toThrow('La cotización necesita la autorización de dirección: se la pedimos ahora.');
  });
});
