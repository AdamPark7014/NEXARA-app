import { Prisma } from '@prisma/client';
import { ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL } from '../../common/platform-accounts';
import type { ActorCorreccion } from '../correcciones-reglas';
import type { PersonasCorreccionService } from '../personas.service';
import { puedeRecibir, RecepcionCorregible } from './recepcion';

const D = (n: number) => new Prisma.Decimal(n);
const DATOS = { hora: null, fecha: null, regreso: null, motivo: 'Eran de otra orden de compra' };
const ALMACEN: ActorCorreccion = { id: 10, email: ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL, roleKey: 'supervisor', permissions: ['stock.manage'] };
const CEO: ActorCorreccion = { id: 1, email: 'ceo@prueba.local', roleKey: 'ceo', permissions: [] };

type Opciones = { recibio?: number; hace?: number; libres?: number; pagado?: number; cfdi?: string; ligada?: number; borrada?: number; cambio?: boolean; quedan?: number };

function armar(o: Opciones = {}) {
  const recepcion = {
    id: 7,
    receiptNumber: 'GR-0007',
    purchaseOrderId: 5,
    receivedById: o.recibio ?? 10,
    createdAt: new Date(Date.now() - (o.hace ?? 0)),
    items: [{ purchaseOrderItemId: 50, quantityReceived: D(4) }],
    purchaseOrder: { poNumber: 'OC-0005', status: 'RECEIVED' },
    journalEntry: { id: 90, entryNumber: 'PZ-90', status: 'POSTED', date: new Date() },
    invoices: [{ id: 30, paidAmount: D(o.pagado ?? 0), cfdiUuid: o.cfdi ?? null, _count: { payments: 0, vinculos: 0 } }],
  };
  const db = {
    goodsReceipt: { findFirst: jest.fn().mockResolvedValue(recepcion), deleteMany: jest.fn().mockResolvedValue({ count: o.borrada ?? 1 }) },
    movimientoVinculo: { count: jest.fn().mockResolvedValue(o.ligada ?? 0) },
    stockMovement: {
      findMany: jest.fn().mockResolvedValue([{ id: 1, productId: 3, toWarehouseId: 2, quantity: D(4), unitCost: D(200), product: { name: 'Cámara domo' } }]),
      create: jest.fn(),
    },
    // 5 piezas a $100 y 4 a $200: nueve a $144.4444.
    stockLevel: {
      findFirst: jest.fn().mockResolvedValue({ id: 8, quantity: D(o.libres ?? 9), reservedQty: D(0), unitCost: D(144.4444) }),
      updateMany: jest.fn().mockResolvedValue({ count: o.cambio ? 0 : 1 }),
    },
    invoice: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    purchaseOrderItem: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), count: jest.fn().mockResolvedValue(o.quedan ?? 0) },
    purchaseOrder: { updateMany: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: (f: (tx: unknown) => unknown): unknown => f(db),
  };
  const personas = { activas: async () => [], conCorreo: () => [1], directa: (x: object) => ({ pideMotivo: true, ...x, modo: 'directo' }), pedida: (x: object) => ({ ...x, modo: 'pedir' }) };
  const contabilidad = { exigirPeriodoAbierto: jest.fn().mockResolvedValue(undefined), reverseJournalEntry: jest.fn().mockResolvedValue({}) };
  const m = new RecepcionCorregible(db as never, personas as unknown as PersonasCorreccionService, { next: async () => 'MOV-1' } as never, contabilidad as never);
  return { m, db, contabilidad };
}
const aplicar = (m: RecepcionCorregible, actor = ALMACEN) => m.aplicar({ registro: '7', clave: 'deshacer-recepcion', datos: DATOS, actor, personaId: null, companyId: 1 });

describe('Deshacer una recepción de mercancía', () => {
  it('regresa existencias, costo, orden, cuenta por pagar y póliza, y queda en la bitácora', async () => {
    const { m, db, contabilidad } = armar();
    await expect(aplicar(m)).resolves.toMatch(/vuelve a esperar/);
    const nivel = db.stockLevel.updateMany.mock.calls[0][0].data;
    expect(Number(nivel.quantity)).toBe(5);
    expect(Number(nivel.unitCost)).toBeCloseTo(100, 2);
    expect(db.stockMovement.create.mock.calls[0][0].data).toMatchObject({ type: 'ADJUSTMENT', fromWarehouseId: 2, reference: 'GR-0007' });
    expect(db.purchaseOrder.updateMany.mock.calls[0][0].data).toEqual({ status: 'CONFIRMED' });
    expect(db.invoice.updateMany.mock.calls[0][0].where).toMatchObject({ id: { in: [30] }, paidAmount: 0, cfdiUuid: null });
    expect(contabilidad.reverseJournalEntry).toHaveBeenCalledWith(90, 10, 1);
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({ source: 'correccion', changes: { motivo: DATOS.motivo } });
  });

  it('si la orden tuvo otra recepción, sigue recibida en parte', async () => {
    const { m, db } = armar({ quedan: 1 });
    await aplicar(m);
    expect(db.purchaseOrder.updateMany.mock.calls[0][0].data).toEqual({ status: 'PARTIALLY_RECEIVED' });
  });

  it.each([
    ['ya salieron piezas', { libres: 3 }, /solo quedan 3 libres/],
    ['ya se pagó', { pagado: 10 }, /ya se pagó/],
    ['ya llegó la factura', { cfdi: 'UUID' }, /factura del proveedor/],
    ['tiene un CFDI ligado', { ligada: 1 }, /factura del proveedor/],
  ])('no se deshace si %s, y dice por qué', async (_, o, por) => {
    const { m, db, contabilidad } = armar(o);
    const r = await m.leer('7', CEO, 1);
    expect(r.opciones).toHaveLength(0);
    expect(r.titulo).toMatch(por);
    await expect(aplicar(m, CEO)).rejects.toThrow(por);
    expect(db.goodsReceipt.deleteMany).not.toHaveBeenCalled();
    expect(contabilidad.reverseJournalEntry).not.toHaveBeenCalled();
  });

  it('un segundo toque o una salida al mismo tiempo no mueven nada más', async () => {
    const doble = armar({ borrada: 0 });
    await expect(aplicar(doble.m)).rejects.toThrow(/ya la deshizo/);
    expect(doble.db.stockLevel.updateMany).not.toHaveBeenCalled();
    const salida = armar({ cambio: true });
    await expect(aplicar(salida.m)).rejects.toThrow(/acaban de cambiar/);
    expect(salida.contabilidad.reverseJournalEntry).not.toHaveBeenCalled();
  });

  it('con el mes contable cerrado no toca nada', async () => {
    const { m, db, contabilidad } = armar();
    contabilidad.exigirPeriodoAbierto.mockRejectedValue(new Error('cerrado'));
    await expect(aplicar(m)).rejects.toThrow(/mes contable/);
    expect(db.goodsReceipt.deleteMany).not.toHaveBeenCalled();
  });

  it('la propia: al momento sin motivo; después se pide; dirección, directo', async () => {
    const modo = async (o: Opciones, actor: ActorCorreccion) => (await armar(o).m.leer('7', actor, 1)).opciones.map((x) => `${x.modo}:${x.pideMotivo}`);
    await expect(modo({}, ALMACEN)).resolves.toEqual(['directo:false']);
    await expect(armar({ hace: 3_600_000 }).m.leer('7', ALMACEN, 1)).resolves.toMatchObject({ opciones: [{ modo: 'pedir', decidenIds: [1] }] });
    await expect(modo({ hace: 3_600_000, recibio: 4 }, ALMACEN)).resolves.toEqual(['directo:true']);
    await expect(modo({ hace: 3_600_000, recibio: 1 }, CEO)).resolves.toEqual(['directo:true']);
    await expect(modo({ hace: 40 * 86_400_000 }, CEO)).resolves.toEqual([]);
  });

  it('solo quien mueve el almacén', async () => {
    expect(puedeRecibir({ id: 2, roleKey: 'tecnico', permissions: ['stock.manage'] })).toBe(false);
    expect(puedeRecibir({ id: 2, roleKey: 'administrativo', permissions: ['stock.manage'] })).toBe(true);
    expect(puedeRecibir({ id: 2, roleKey: 'administrativo', permissions: [] })).toBe(false);
    expect(puedeRecibir({ id: 2, roleKey: 'coord_admin', permissions: ['stock.manage'] })).toBe(false);
    await expect(armar().m.leer('7', { id: 2, roleKey: 'tecnico' }, 1)).rejects.toThrow(/no existe/);
  });
});
