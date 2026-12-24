import { ToolRequestsService } from './tool-requests.service.js';

const PIEZAS = [
  { id: 1, toolName: 'Ponchadora RJ45', model: 'Klein', serialNumber: 'KL-1', status: 'AVAILABLE' },
  { id: 2, toolName: 'Ponchadora RJ45', model: 'Klein', serialNumber: 'KL-2', status: 'AVAILABLE' },
];

function servicio(piezas: unknown[], pedidas: number[]) {
  const prisma = {
    toolInventoryItem: { findMany: jest.fn(async () => piezas) },
    toolRequest: { findMany: jest.fn(async () => pedidas.map((inventoryItemId) => ({ inventoryItemId }))) },
  };
  return { prisma, service: new ToolRequestsService(prisma as any, {} as any) };
}

describe('buscar una herramienta para pedirla', () => {
  it('avisa cuál ya pidió alguien más: el servidor rechazaría otra solicitud', async () => {
    const { service, prisma } = servicio(PIEZAS, [2]);
    const r = await service.searchInventoryOptions('ponch', 2);
    expect(r.map((p: any) => [p.id, p.yaPedida])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect((prisma.toolRequest.findMany.mock.calls as any)[0][0].where).toMatchObject({
      inventoryItemId: { in: [1, 2] },
      status: { in: ['PENDING', 'APPROVED', 'IN_USE'] },
    });
  });

  it('sin coincidencias no consulta las solicitudes', async () => {
    const { service, prisma } = servicio([], []);
    expect(await service.searchInventoryOptions('grúa', 2)).toEqual([]);
    expect(prisma.toolRequest.findMany).not.toHaveBeenCalled();
  });
});
