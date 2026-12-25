import { deOrdenesCompra } from '../me/decisiones-extra';
import { ProcurementService } from './procurement.service';

function armar(orden: Record<string, unknown> = {}, tocadas = 1) {
  const po = { id: 5, companyId: 2, status: 'DRAFT', poNumber: 'OC-0005', createdById: 9, notes: null, ...orden };
  const prisma = {
    purchaseOrder: { findUnique: jest.fn(async () => po), findFirst: jest.fn(async () => po), updateMany: jest.fn(async () => ({ count: tocadas })), update: jest.fn() },
  };
  const avisos = { notifyPurchaseOrderRejected: jest.fn(async () => undefined) };
  const s = Object.create(ProcurementService.prototype) as ProcurementService;
  Object.assign(s, { prisma, notificationHierarchy: avisos });
  return { s, prisma, avisos };
}

describe('rechazar una orden de compra desde «Te toca decidir»', () => {
  it('queda cancelada con su motivo y se le avisa a quien la hizo', async () => {
    const { s, prisma, avisos } = armar({ notes: 'Urgente' });
    await expect(s.rejectPurchaseOrder(5, 1, ' Está muy cara ', 2)).resolves.toMatchObject({ status: 'CANCELLED' });
    expect(prisma.purchaseOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 5, companyId: 2, status: 'DRAFT' },
      data: { status: 'CANCELLED', notes: 'Urgente\nRechazada: Está muy cara' },
    });
    expect(avisos.notifyPurchaseOrderRejected).toHaveBeenCalledWith(1, 9, 5, 'OC-0005', 'Está muy cara');
  });

  it('sin motivo, ya decidida o decidida por otra persona al mismo tiempo: no avisa', async () => {
    const a = armar();
    await expect(a.s.rejectPurchaseOrder(5, 1, 'no', 2)).rejects.toThrow(/motivo/);
    const b = armar({ status: 'CONFIRMED' });
    await expect(b.s.rejectPurchaseOrder(5, 1, 'muy cara', 2)).rejects.toThrow(/ya se decidió/);
    const c = armar({}, 0);
    await expect(c.s.rejectPurchaseOrder(5, 1, 'muy cara', 2)).rejects.toThrow(/Alguien más/);
    for (const x of [a, b, c]) expect(x.avisos.notifyPurchaseOrderRejected).not.toHaveBeenCalled();
  });

  it('una cancelada no se puede aprobar', async () => {
    const { s, prisma } = armar({ status: 'CANCELLED' });
    await expect(s.approvePurchaseOrder(5, 1, 2)).rejects.toThrow(/cancelada/);
    expect(prisma.purchaseOrder.updateMany).not.toHaveBeenCalled();
  });

  it('en el Inicio dice proveedor, artículos, importe y quién la hizo', () => {
    const [grupo, filas] = deOrdenesCompra([
      { id: 5, poNumber: 'OC-0005', totalAmount: '1160.00', supplier: { name: 'Syscom' }, _count: { items: 1 }, createdBy: { nombre: 'Ana' }, createdAt: new Date('2026-12-24T00:00:00Z') },
    ]);
    expect(grupo).toMatchObject({ clave: 'ordenesCompra', importe: 1160 });
    expect(filas[0]).toMatchObject({ titulo: 'OC-0005 · Syscom', detalle: '1 artículo', persona: 'Ana', monto: 1160, aprobable: true });
  });
});
