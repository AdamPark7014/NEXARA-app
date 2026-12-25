import { ProcurementService } from './procurement.service';

function armar(fila: Record<string, unknown>) {
  const doc = { id: 5, companyId: 2, requestedById: 9, createdById: 9, approvedById: 7, notes: null, ...fila };
  const modelo = () => ({ findUnique: jest.fn(async () => doc), findFirst: jest.fn(async () => doc), update: jest.fn(), updateMany: jest.fn() });
  const prisma = { purchaseOrder: modelo(), purchaseRequisition: modelo(), user: { findUnique: jest.fn(async () => ({ id: 7, nombre: 'Luis' })) } };
  const s = Object.create(ProcurementService.prototype) as ProcurementService;
  Object.assign(s, { prisma });
  return { s, prisma };
}

describe('decidir otra vez sobre una compra', () => {
  it('una requisición que ya tiene orden no vuelve a «Aprobada»', async () => {
    const { s, prisma } = armar({ status: 'ORDERED' });
    await expect(s.approveRequisition(5, 1, 2)).resolves.toMatchObject({ status: 'ORDERED', avisoDecision: 'Ya la había autorizado Luis.' });
    await expect(s.rejectRequisition(5, 1, 'muy cara', 2)).rejects.toThrow('Ya la había autorizado Luis.');
    expect(prisma.purchaseRequisition.updateMany).not.toHaveBeenCalled();
  });

  it('una orden ya recibida no vuelve a «Confirmada»', async () => {
    const { s, prisma } = armar({ status: 'RECEIVED' });
    await expect(s.approvePurchaseOrder(5, 7, 2)).resolves.toMatchObject({ status: 'RECEIVED', avisoDecision: 'Ya estaba autorizada.' });
    expect(prisma.purchaseOrder.updateMany).not.toHaveBeenCalled();
  });

  it('rechazar otra vez la misma orden no es un error; una cancelada por otra razón sí', async () => {
    const a = armar({ status: 'CANCELLED', notes: 'Urgente\nRechazada: muy cara' });
    await expect(a.s.rejectPurchaseOrder(5, 1, 'muy cara', 2)).resolves.toMatchObject({ avisoDecision: 'Ya estaba rechazada.' });
    const b = armar({ status: 'CANCELLED' });
    await expect(b.s.rejectPurchaseOrder(5, 1, 'muy cara', 2)).rejects.toThrow(/ya se decidió/);
    await expect(armar({ status: 'CANCELLED' }).s.approveRequisition(5, 1, 2)).rejects.toThrow(/cancelada/);
  });

  it('dos personas a la vez: la segunda se entera de quién se adelantó', async () => {
    const { s, prisma } = armar({ status: 'SUBMITTED' });
    (s as any).esDireccionCompras = async () => true;
    prisma.purchaseRequisition.updateMany.mockImplementationOnce(async () => {
      const doc = await prisma.purchaseRequisition.findFirst();
      Object.assign(doc, { status: 'REJECTED' });
      return { count: 0 };
    });
    await expect(s.approveRequisition(5, 1, 2)).rejects.toThrow('Ya la había rechazado Luis.');
    expect(prisma.purchaseRequisition.updateMany).toHaveBeenCalledTimes(1);
  });
});
