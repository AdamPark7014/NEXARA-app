import { WarehouseService } from './warehouse.service.js';

function armar(opciones: { contado: number | null; esperado: number; enSistema: number }) {
  const renglon = { id: 5, productId: 9, expectedQty: opciones.esperado, countedQty: opciones.contado, varianceQty: null };
  const conteo = { id: 1, status: 'IN_PROGRESS', companyId: 2, warehouseId: 3, countNumber: 'CC-1', items: [renglon], warehouse: {} };
  const guardado = jest.fn(async (_: any) => ({}));
  const prisma: any = {
    cycleCount: { findFirst: jest.fn(async () => conteo), update: jest.fn(async () => ({ ...conteo, status: 'CLOSED' })) },
    cycleCountItem: { findFirst: jest.fn(async () => renglon), update: guardado },
    stockLevel: { findFirst: jest.fn(async () => ({ quantity: opciones.enSistema, unitCost: 1 })) },
    stockMovement: { findMany: jest.fn(async (): Promise<{ productId: number }[]> => []) },
  };
  prisma.$transaction = (f: any) => f(prisma);
  const service: any = Object.assign(Object.create(WarehouseService.prototype), { prisma });
  service.getCycleCount = jest.fn(async () => conteo);
  service.createStockMovement = jest.fn();
  return { service, guardado, prisma };
}

describe('captura de un conteo físico', () => {
  it('compara contra lo que hay al contar, no contra la foto de cuando se programó', async () => {
    // Se programó con 10, salieron 3 y se contaron 7: no falta nada.
    const { service, guardado } = armar({ contado: null, esperado: 10, enSistema: 7 });
    await service.recordCycleCountItems(1, [{ productId: 9, countedQty: 7 }], 2);
    const datos = guardado.mock.calls[0]![0].data;
    expect([Number(datos.expectedQty), Number(datos.countedQty), Number(datos.varianceQty)]).toEqual([7, 7, 0]);
  });

  it('reenviar la misma cantidad no recalcula la diferencia', async () => {
    const { service, guardado } = armar({ contado: 7, esperado: 7, enSistema: 4 });
    await service.recordCycleCountItems(1, [{ productId: 9, countedQty: 7 }], 2);
    expect(guardado).not.toHaveBeenCalled();
  });

  it('se cierra aunque falten artículos (se quedan como están), pero no sin haber contado ninguno', async () => {
    const vacio = armar({ contado: null, esperado: 10, enSistema: 10 });
    await expect(vacio.service.closeCycleCount(1, 4, 2)).rejects.toThrow('Cuenta al menos un artículo antes de cerrar');

    const parcial = armar({ contado: 8, esperado: 8, enSistema: 8 });
    parcial.prisma.cycleCount.findFirst = jest.fn(async () => ({
      id: 1, status: 'IN_PROGRESS', companyId: 2, warehouseId: 3, countNumber: 'CC-1', warehouse: {},
      items: [
        { productId: 9, expectedQty: 8, countedQty: 6, varianceQty: -2 },
        { productId: 10, expectedQty: 5, countedQty: null, varianceQty: null },
      ],
    }));
    await parcial.service.closeCycleCount(1, 4, 2);
    expect(parcial.service.createStockMovement).toHaveBeenCalledTimes(1);
    expect(parcial.service.createStockMovement.mock.calls[0][0]).toMatchObject({ productId: 9, fromWarehouseId: 3, quantity: 2 });
  });

  it('si el cierre se cortó a la mitad, reintentar no ajusta dos veces lo mismo', async () => {
    const { service, prisma } = armar({ contado: 6, esperado: 8, enSistema: 6 });
    prisma.cycleCount.findFirst = jest.fn(async () => ({
      id: 1, status: 'IN_PROGRESS', companyId: 2, warehouseId: 3, countNumber: 'CC-1', warehouse: {},
      items: [
        { productId: 9, expectedQty: 8, countedQty: 6, varianceQty: -2 },
        { productId: 10, expectedQty: 5, countedQty: 7, varianceQty: 2 },
      ],
    }));
    prisma.stockMovement.findMany = jest.fn(async () => [{ productId: 9 }]);
    await service.closeCycleCount(1, 4, 2);
    expect(service.createStockMovement).toHaveBeenCalledTimes(1);
    expect(service.createStockMovement.mock.calls[0][0]).toMatchObject({ productId: 10, toWarehouseId: 3, quantity: 2 });
  });
});
