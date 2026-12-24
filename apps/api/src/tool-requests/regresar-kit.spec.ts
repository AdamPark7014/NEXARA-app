import { ToolRequestsService } from './tool-requests.service.js';

const ENCARGADO = { id: 2, email: 'administracion.ventas@nexara.com.mx', permissions: ['tools.manage'] };

function build(o: { kit?: any; prestamo?: any; estatus?: string; reporte?: boolean; cerradas?: number } = {}) {
  const tx = {
    toolKitAssignment: { updateMany: jest.fn().mockResolvedValue({ count: o.cerradas ?? 1 }) },
    toolInventoryItem: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma = {
    toolInventoryItem: {
      findFirst: jest.fn().mockResolvedValue({ id: 3, companyId: 7, status: o.estatus ?? 'AVAILABLE' }),
      update: jest.fn(async ({ data }: any) => data),
    },
    toolRequest: { findFirst: jest.fn().mockResolvedValue(o.prestamo ?? null) },
    toolKitAssignment: { findFirst: jest.fn().mockResolvedValue(o.kit ?? null) },
    toolKitEvent: { findFirst: jest.fn().mockResolvedValue(o.reporte ? { id: 1 } : null) },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  return { service: new ToolRequestsService(prisma as any, {} as any), prisma, tx };
}

const KIT = { id: 4, companyId: 7, userId: 9, inventoryItemId: 3, isActive: true, user: { nombre: 'Israel' } };

describe('regresar al almacén una herramienta de kit', () => {
  it('la saca del kit y la deja disponible', async () => {
    const { service, tx } = build({ kit: KIT });
    await expect(service.regresarKit(4, ENCARGADO, 7)).resolves.toEqual({ ok: true, id: 4 });
    expect(tx.toolKitAssignment.updateMany.mock.calls[0][0].data).toMatchObject({ isActive: false, proximaInspeccion: null });
    expect(tx.toolInventoryItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 3, status: 'ASSIGNED' }, data: { status: 'AVAILABLE', updatedById: 2 } }),
    );
  });

  it('no la regresa dos veces, ni con un daño sin resolver, ni quien no administra', async () => {
    await expect(build({ kit: { ...KIT, isActive: false } }).service.regresarKit(4, ENCARGADO, 7)).rejects.toThrow(/ya no está/);
    await expect(build({ kit: KIT, cerradas: 0 }).service.regresarKit(4, ENCARGADO, 7)).rejects.toThrow(/ya no está/);
    await expect(build({ kit: KIT, reporte: true }).service.regresarKit(4, ENCARGADO, 7)).rejects.toThrow(/sin resolver/);
    await expect(build({ kit: KIT }).service.regresarKit(4, { id: 9, permissions: ['tools.view'] }, 7)).rejects.toThrow(/administra/);
  });
});

describe('editar una herramienta', () => {
  it('guarda solo sus datos: ni empresa ni dueño', async () => {
    const { service } = build();
    const cuerpo = { model: ' XR ', companyId: 99, createdById: 1 } as any;
    await expect(service.updateInventoryItem(3, cuerpo, 2, 7)).resolves.toEqual({ model: 'XR', updatedById: 2 });
    await expect(service.updateInventoryItem(3, { serialNumber: ' ' }, 2, 7)).rejects.toThrow(/número de serie/);
  });

  it('lo que trae alguien no se cambia a mano', async () => {
    const prestada = build({ estatus: 'ASSIGNED', prestamo: { usuario: { nombre: 'Israel' } } });
    await expect(prestada.service.updateInventoryItem(3, { status: 'AVAILABLE' }, 2, 7)).rejects.toThrow(/Israel en préstamo/);
    await expect(build({ estatus: 'ASSIGNED', kit: KIT }).service.updateInventoryItem(3, { status: 'AVAILABLE' }, 2, 7)).rejects.toThrow(/kit de Israel/);
    await expect(build().service.updateInventoryItem(3, { status: 'ASSIGNED' }, 2, 7)).rejects.toThrow(/asígnala/);
  });

  it('ya reparada vuelve al almacén, o a su kit si es de alguien', async () => {
    await expect(build({ estatus: 'IN_REPAIR' }).service.updateInventoryItem(3, { status: 'AVAILABLE' }, 2, 7)).resolves.toMatchObject({ status: 'AVAILABLE' });
    await expect(build({ estatus: 'IN_REPAIR', kit: KIT }).service.updateInventoryItem(3, { status: 'AVAILABLE' }, 2, 7)).resolves.toMatchObject({ status: 'ASSIGNED' });
  });
});
