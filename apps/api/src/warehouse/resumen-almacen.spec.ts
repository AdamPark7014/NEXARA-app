import { ResumenAlmacenService } from './resumen-almacen.service.js';
import { fijarCompartimentada } from '../common/visibilidad/visibilidad.js';
import { claseDeMovimiento, diasTarde, filasBajoMinimo, skuDeDescripcion, textoDeDestino, type NivelParaResumen } from './resumen-almacen.js';

const nivel = (over: Partial<NivelParaResumen> = {}): NivelParaResumen => ({
  stockLevelId: 1,
  productId: 10,
  sku: 'CON-RJ45',
  producto: 'Conector RJ45',
  unidad: 'pz',
  almacen: 'Central',
  ubicacion: null,
  existencia: 140,
  minimoCapturado: 500,
  maximoCapturado: 0,
  ...over,
});

describe('bajo el mínimo', () => {
  it('cuenta lo que tocó el mínimo capturado y sugiere hasta el máximo, o el doble si no hay máximo', () => {
    expect(filasBajoMinimo([nivel()], [])[0]).toMatchObject({ minimo: 500, sugerido: 860, agotado: false });
    expect(filasBajoMinimo([nivel({ maximoCapturado: 800 })], [])[0].sugerido).toBe(660);
  });

  it('con cálculo de reabastecimiento manda el mínimo más alto y su cantidad sugerida', () => {
    const [f] = filasBajoMinimo([nivel({ minimoCapturado: 200 })], [{ stockLevelId: 1, min: 300, reponer: true, sugerido: 400 }]);
    expect(f).toMatchObject({ minimo: 300, sugerido: 400 });
  });

  it('sin mínimo y sin cálculo no hay aviso; agotado con mínimo va primero', () => {
    expect(filasBajoMinimo([nivel({ minimoCapturado: 0, existencia: 0 })], [])).toEqual([]);
    const filas = filasBajoMinimo([nivel(), nivel({ stockLevelId: 2, productId: 11, producto: 'NVR', existencia: 0, minimoCapturado: 1 })], []);
    expect(filas.map((f) => f.producto)).toEqual(['NVR', 'Conector RJ45']);
    expect(filas[0]).toMatchObject({ agotado: true, sugerido: 2 });
  });

  it('lo que ya se pidió lo dice, para no pedirlo dos veces', () => {
    const pedidos = new Map([[10, { folio: 'REQ-7', estado: 'PEDIDO' as const, el: '2026-12-15T18:00:00.000Z' }]]);
    expect(filasBajoMinimo([nivel()], [], pedidos)[0].pedido?.folio).toBe('REQ-7');
  });
});

describe('cómo se lee un movimiento', () => {
  it('dice a dónde fue: el proyecto, la actividad o la compra', () => {
    expect(textoDeDestino({ type: 'DISPATCH', project: { title: 'CCTV bodega norte' } })).toBe('A proyecto CCTV bodega norte');
    expect(textoDeDestino({ type: 'DISPATCH', activity: { anNumber: 'AN-12', titulo: 'Cambio de cámara' } })).toBe('A AN-12 · Cambio de cámara');
    expect(textoDeDestino({ type: 'DISPATCH' })).toBe('Sin destino escrito');
    expect(textoDeDestino({ type: 'RECEIPT', purchaseOrder: { poNumber: 'OC-0192' } })).toBe('Compra OC-0192');
    expect(textoDeDestino({ type: 'TRANSFER', fromWarehouse: { name: 'Central' }, toWarehouse: { name: 'Puebla' } })).toBe('De Central a Puebla');
    expect(textoDeDestino({ type: 'RETURN', notes: 'Sobró de la obra' })).toBe('Sobró de la obra');
  });

  it('un tipo que no conoce se lee como ajuste', () => {
    expect(claseDeMovimiento('RETURN')).toBe('REGRESO');
    expect(claseDeMovimiento('OTRO')).toBe('AJUSTE');
  });
});

it('el día pactado completo todavía es a tiempo', () => {
  expect(diasTarde('2026-12-14T18:00:00.000Z', '2026-12-16')).toBe(2);
  expect(diasTarde('2026-12-16T18:00:00.000Z', '2026-12-16')).toBe(0);
  expect(diasTarde(null, '2026-12-16')).toBe(0);
});

it('reconoce el artículo por la clave que va al final del renglón del pedido', () => {
  expect(skuDeDescripcion('Conector RJ45 (CON-RJ45)')).toBe('CON-RJ45');
  expect(skuDeDescripcion('Escalera (de tijera) grande')).toBeNull();
});

describe('resumen por perfil', () => {
  function build() {
    const prisma = {
      stockLevel: {
        findMany: jest.fn().mockResolvedValue([
          { id: 1, productId: 10, quantity: 4, unitCost: 100, reorderPoint: 10, minStock: 0, maxStock: 0, product: { sku: 'F12', name: 'Fuente 12 V', unitName: null }, warehouse: { name: 'Central' }, location: null },
          { id: 2, productId: 10, quantity: 2, unitCost: 0, reorderPoint: 0, minStock: 0, maxStock: 0, product: { sku: 'F12', name: 'Fuente 12 V', unitName: null }, warehouse: { name: 'Puebla' }, location: null },
        ]),
      },
      purchaseRequisitionItem: {
        findMany: jest.fn().mockResolvedValue([
          { productId: null, description: 'Fuente 12 V (F12)', requisition: { reqNumber: 'REQ-3', status: 'APPROVED', createdAt: new Date('2026-12-15T18:00:00Z') } },
        ]),
      },
      stockMovement: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      toolInventoryItem: { count: jest.fn().mockResolvedValue(46) },
      toolRequest: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(2) },
      cycleCount: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
    };
    const servicio = new ResumenAlmacenService(prisma as any, { listar: jest.fn().mockResolvedValue([]) } as any);
    return { servicio, prisma };
  }
  const AHORA = new Date('2026-12-16T15:00:00.000Z');
  afterEach(() => fijarCompartimentada(false));

  it('cuenta artículos (no renglones) y reconoce lo ya pedido', async () => {
    const { servicio } = build();
    const r = await servicio.resumen({ id: 1, permissions: ['stock.view'] }, 7, AHORA);
    expect(r.articulos).toBe(1);
    expect(r.bajoMinimo).toHaveLength(1);
    expect(r.bajoMinimo[0].pedido).toMatchObject({ folio: 'REQ-3', estado: 'APROBADO' });
    expect(r.valor).toEqual({ total: 400, sinCosto: 1 });
  });

  it('sin acceso a herramientas no las manda ni las consulta', async () => {
    const { servicio, prisma } = build();
    const r = await servicio.resumen({ id: 1, permissions: ['stock.view'] }, 7, AHORA);
    expect(r.herramientas).toBeNull();
    expect(prisma.toolRequest.findMany).not.toHaveBeenCalled();
    expect(r.puede).toEqual({ mover: false, recibirHerramientas: false });
  });

  it('quien solo consulta herramientas las ve pero no se le ofrece recibir', async () => {
    const { servicio } = build();
    const consulta = await servicio.resumen({ id: 1, email: 'x@demo.invalid', permissions: ['stock.view', 'tools.inventory'] }, 7, AHORA);
    expect(consulta.herramientas?.total).toBe(46);
    expect(consulta.puede.recibirHerramientas).toBe(false);
    const encargado = await servicio.resumen(
      { id: 2, email: 'administracion.ventas@nexara.com.mx', permissions: ['stock.view', 'stock.manage', 'tools.manage'] },
      7,
      AHORA,
    );
    expect(encargado.puede).toEqual({ mover: true, recibirHerramientas: true });
  });

  it('con «quién ve qué» prendido, el valor solo lo recibe quien ve precios', async () => {
    fijarCompartimentada(true);
    const { servicio } = build();
    expect((await servicio.resumen({ id: 1, permissions: ['stock.view'] }, 7, AHORA)).valor).toBeNull();
    expect((await servicio.resumen({ id: 1, permissions: ['stock.view'], accesos: ['precios.ver'] }, 7, AHORA)).valor?.total).toBe(400);
  });
});
