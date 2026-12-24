import { ProcurementService } from './procurement.service';
import { leerRecepcion, ordenPorRecibir, recepcionReciente, revisarPartidas } from './por-recibir';

const linea = (extra: object = {}) => ({ id: 1, description: 'Cámara domo', quantity: '10', receivedQty: '4', productId: null, unitPrice: '900', product: null, ...extra });

function armar({ apartadas = 1, estado = 'CONFIRMED' } = {}) {
  const po = { id: 5, companyId: 2, status: estado, poNumber: 'OC-0005', deletedAt: null, createdById: 9, items: [linea()] };
  const tx = {
    purchaseOrderItem: { updateMany: jest.fn(async (_: any) => ({ count: apartadas })) },
    goodsReceipt: { create: jest.fn(async (_: any) => ({ id: 77, receiptNumber: 'GR-0001', items: [] })) },
  };
  const prisma = {
    purchaseOrder: {
      findFirst: jest.fn(async () => po),
      findUnique: jest.fn(async () => ({ ...po, status: 'RECEIVED', items: [linea({ receivedQty: '10' })] })),
      update: jest.fn(),
    },
    warehouse: { findFirst: jest.fn(async () => ({ id: 3 })) },
    $transaction: jest.fn(async (f: any) => f(tx)),
  };
  const s = Object.create(ProcurementService.prototype) as ProcurementService;
  Object.assign(s, {
    prisma,
    folio: { next: jest.fn(async () => 'GR-0001') },
    accounting: { postPurchaseReceiptAccrual: jest.fn(async () => null), createInvoiceFromGoodsReceipt: jest.fn(async () => null) },
    audit: { log: jest.fn(async () => undefined) },
    warehouse: { createStockMovement: jest.fn() },
    notificationHierarchy: { notifyGoodsReceiptPosted: jest.fn(async () => undefined) },
  });
  return { s, tx, prisma };
}

describe('por recibir en Almacén', () => {
  it('recibe lo que llegó y contesta sin precios', async () => {
    const { s, tx } = armar();
    await expect(s.recibirEnAlmacen(5, { partidas: [{ id: 1, cantidad: 6 }], nota: ' Una caja golpeada ' }, 10, 2)).resolves.toEqual({
      id: 77,
      folio: 'GR-0001',
      orden: 'OC-0005',
      completa: true,
    });
    // La condición viaja en la misma escritura: solo entra si todavía faltan esas 6.
    expect(String(tx.purchaseOrderItem.updateMany.mock.calls[0][0].where.receivedQty.lte)).toBe('4');
    expect(tx.goodsReceipt.create.mock.calls[0][0].data.notes).toBe('Una caja golpeada');
  });

  it('dos personas a la vez: la segunda no crea otra recepción', async () => {
    const { s, tx } = armar({ apartadas: 0 });
    await expect(s.recibirEnAlmacen(5, { partidas: [{ id: 1, cantidad: 6 }] }, 10, 2)).rejects.toThrow(/Alguien acaba de recibir/);
    expect(tx.goodsReceipt.create).not.toHaveBeenCalled();
  });

  it('una orden sin aprobar no se recibe', async () => {
    const { s } = armar({ estado: 'DRAFT' });
    await expect(s.recibirEnAlmacen(5, { partidas: [{ id: 1, cantidad: 1 }] }, 10, 2)).rejects.toThrow(/confirmadas/);
  });

  it.each([
    ['de más', [{ purchaseOrderItemId: 1, quantityReceived: 7 }], /solo faltan 6/],
    ['negativa', [{ purchaseOrderItemId: 1, quantityReceived: -1 }], /Revisa la cantidad/],
    ['que no es número', [{ purchaseOrderItemId: 1, quantityReceived: Number('x') }], /Revisa la cantidad/],
    ['de otra orden', [{ purchaseOrderItemId: 8, quantityReceived: 1 }], /no pertenece/],
    ['repetida', [{ purchaseOrderItemId: 1, quantityReceived: 1 }, { purchaseOrderItemId: 1, quantityReceived: 1 }], /dos veces/],
    ['en cero', [{ purchaseOrderItemId: 1, quantityReceived: 0 }], /al menos una cantidad/],
    ['ninguna', [], /al menos una cantidad/],
  ])('no acepta una cantidad %s', (_, items, mensaje) => {
    expect(() => revisarPartidas(items, [linea()])).toThrow(mensaje);
  });

  it('una pieza rechazada cuenta aunque no entre ninguna buena', () => {
    expect(revisarPartidas([{ purchaseOrderItemId: 1, quantityReceived: 0, quantityRejected: 2 }], [linea()])).toHaveLength(1);
  });

  it('la orden dice lo que falta y no trae costos', () => {
    const o = ordenPorRecibir(
      { id: 5, poNumber: 'OC-0005', status: 'PARTIALLY_RECEIVED', expectedDate: new Date('2026-12-20T00:00:00Z'), supplier: { name: 'Syscom' }, items: [linea(), linea({ id: 2, receivedQty: '10' })] as never },
      '2026-12-24',
    );
    expect(o).toMatchObject({ folio: 'OC-0005', proveedor: 'Syscom', atrasada: true, enParte: true });
    expect(o.partidas).toEqual([{ id: 1, descripcion: 'Cámara domo', sku: null, unidad: null, enCatalogo: false, pedido: 10, recibido: 4, falta: 6 }]);
    expect(JSON.stringify(o)).not.toMatch(/900|price|precio/i);
  });

  it('lo recibido hace poco sale con el día de México y sin precios', () => {
    const r = recepcionReciente({
      id: 7,
      receiptNumber: 'GR-0007',
      createdAt: new Date('2026-12-25T03:00:00Z'),
      receivedBy: null,
      purchaseOrder: { poNumber: 'OC-0005', supplier: null },
      items: [
        { quantityReceived: '4.0000', purchaseOrderItem: { description: 'Cámara domo' } },
        { quantityReceived: '0', purchaseOrderItem: { description: 'Rechazada' } },
      ],
    });
    expect(r).toEqual({ id: 7, folio: 'GR-0007', orden: 'OC-0005', proveedor: null, dia: '2026-12-24', quien: null, articulos: [{ descripcion: 'Cámara domo', cantidad: 4 }] });
  });

  it('lo que se manda se lee sin confiar en nada', () => {
    expect(leerRecepcion(null)).toEqual({ partidas: [] });
    expect(leerRecepcion({ almacenId: 'x', partidas: [{ id: '3', cantidad: '2.5' }] })).toEqual({ partidas: [{ purchaseOrderItemId: 3, quantityReceived: 2.5 }] });
  });
});
