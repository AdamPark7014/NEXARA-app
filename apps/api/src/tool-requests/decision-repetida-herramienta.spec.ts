import { ToolRequestsService } from './tool-requests.service';

const JEFE = 'gerencia@nexara.com.mx';

function servicio(solicitud: Record<string, unknown>, renovacion?: Record<string, unknown>) {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: 7, nombre: 'Luis' }) },
    toolRequest: { update: jest.fn(), updateMany: jest.fn(async () => ({ count: 1 })), findUniqueOrThrow: jest.fn(async () => ({ id: 5 })) },
    toolRenewal: { findFirst: jest.fn().mockResolvedValue(renovacion), updateMany: jest.fn(async () => ({ count: 1 })), findUniqueOrThrow: jest.fn(async () => renovacion) },
  };
  const s = new ToolRequestsService(prisma as any, { notifyToolReview: jest.fn(), notifyToolPickupReady: jest.fn() } as any);
  (s as any).findById = jest.fn().mockResolvedValue({ id: 5, usuarioId: 30, toolName: 'Taladro', companyId: 2, approvedBy: 7, ...solicitud });
  return { s, prisma };
}

describe('cancelar la solicitud propia de herramienta', () => {
  const NOTA = 'La canceló quien la pidió.';

  it('solo quien la pidió', async () => {
    const { s, prisma } = servicio({ status: 'PENDING' });
    await expect(s.cancelarPropia(5, 9, 2)).rejects.toThrow('Solo quien pidió la herramienta');
    expect(prisma.toolRequest.updateMany).not.toHaveBeenCalled();
  });

  it('pendiente: queda cerrada con la nota y sin quien rechace', async () => {
    const { s, prisma } = servicio({ status: 'PENDING' });
    await s.cancelarPropia(5, 30, 2);
    expect(prisma.toolRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 5, usuarioId: 30, status: 'PENDING' }), data: { status: 'REJECTED', adminNotes: NOTA } }),
    );
  });

  it('dos toques: el segundo no es error', async () => {
    const { s, prisma } = servicio({ status: 'REJECTED', adminNotes: NOTA });
    await expect(s.cancelarPropia(5, 30, 2)).resolves.toMatchObject({ status: 'REJECTED' });
    expect(prisma.toolRequest.updateMany).not.toHaveBeenCalled();
  });

  it('si ya la contestaron, lo dice', async () => {
    const { s, prisma } = servicio({ status: 'APPROVED' });
    prisma.toolRequest.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(s.cancelarPropia(5, 30, 2)).rejects.toThrow('Ya contestaron esta solicitud');
  });
});

describe('decidir otra vez sobre una herramienta', () => {
  it.each(['IN_USE', 'RETURNED', 'DAMAGED'])('ya en %s, aprobar no la regresa a «lista para entregar»', async (status) => {
    const { s, prisma } = servicio({ status });
    await expect(s.approve(5, 9, 2, JEFE)).resolves.toMatchObject({ status, avisoDecision: 'Ya la había autorizado Luis.' });
    expect(prisma.toolRequest.updateMany).not.toHaveBeenCalled();
  });

  it('aprobada con su código vigente: el código no cambia', async () => {
    const { s, prisma } = servicio({ status: 'APPROVED', pickupCode: 'AC3F7K', pickupExpiresAt: new Date(Date.now() + 3600_000) });
    await expect(s.approve(5, 7, 2, JEFE)).resolves.toMatchObject({ pickupCode: 'AC3F7K', avisoDecision: 'Ya estaba autorizada.' });
    expect(prisma.toolRequest.updateMany).not.toHaveBeenCalled();
  });

  it('con el código vencido sí se vuelve a aprobar', async () => {
    const { s, prisma } = servicio({ status: 'APPROVED', pickupCode: 'AC3F7K', pickupExpiresAt: new Date(Date.now() - 1000) });
    await s.approve(5, 7, 2, JEFE);
    expect(prisma.toolRequest.updateMany).toHaveBeenCalled();
  });

  it('rechazar una que ya se entregó no la borra de quien la trae', async () => {
    const { s, prisma } = servicio({ status: 'IN_USE' });
    await expect(s.reject(5, 9, 'no hay', 2, JEFE)).rejects.toThrow('Ya la había autorizado Luis.');
    expect(prisma.toolRequest.updateMany).not.toHaveBeenCalled();
  });

  it('una prórroga aprobada dos veces cuenta una', async () => {
    const { s, prisma } = servicio({}, { id: 3, companyId: 2, status: 'APPROVED', approvedBy: 7, toolRequest: { usuarioId: 30 } });
    await expect(s.approveRenewal(3, { id: 9, email: JEFE }, 2)).resolves.toMatchObject({ avisoDecision: 'Ya la había autorizado Luis.' });
    await expect(s.rejectRenewal(3, { id: 9, email: JEFE }, 'no', 2)).rejects.toThrow('Ya la había autorizado Luis.');
    expect(prisma.toolRequest.update).not.toHaveBeenCalled();
    expect(prisma.toolRenewal.updateMany).not.toHaveBeenCalled();
  });

  it('dos personas a la vez: la segunda no avisa ni cambia el código, y se entera de quién se adelantó', async () => {
    const { s, prisma } = servicio({ status: 'PENDING', approvedBy: null });
    const leer = (s as any).findById as jest.Mock;
    leer.mockResolvedValueOnce({ id: 5, usuarioId: 30, companyId: 2, status: 'PENDING' }).mockResolvedValue({ id: 5, usuarioId: 30, companyId: 2, status: 'REJECTED', approvedBy: 7 });
    prisma.toolRequest.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(s.approve(5, 9, 2, JEFE)).rejects.toThrow('Ya la había rechazado Luis.');
    expect((s as any).notificationHierarchy.notifyToolReview).not.toHaveBeenCalled();
  });
});
