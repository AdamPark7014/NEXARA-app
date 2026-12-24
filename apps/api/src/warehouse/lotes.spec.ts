import { WarehouseService } from './warehouse.service.js';

const lote = {
  id: 7, lotNumber: 'L-1', productId: 3, companyId: 1, notes: 'Cemento',
  manufacturingDate: new Date('2026-01-10'), expirationDate: new Date('2027-01-10'),
};
function armar(cuenta: Partial<Record<'movements' | 'lotStocks' | 'qualityInspections', number>> = {}, hay = true) {
  const prisma = {
    lot: {
      findFirst: jest.fn().mockResolvedValue(hay ? { ...lote, _count: { movements: 0, lotStocks: 0, qualityInspections: 0, ...cuenta } } : null),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ ...lote, ...data })),
      delete: jest.fn().mockResolvedValue(lote),
    },
    product: { findFirst: jest.fn().mockResolvedValue({ id: 4 }) },
  };
  return { prisma, s: new WarehouseService(prisma as any, {} as any, {} as any, {} as any, {} as any) };
}

describe('corregir un lote', () => {
  it('cambia solo lo que viene; un texto vacío quita la fecha', async () => {
    const { s, prisma } = armar();
    await s.updateLot(7, { lotNumber: ' L-2 ', expirationDate: '' }, 1);
    expect(prisma.lot.update.mock.calls[0][0].data).toEqual({
      lotNumber: 'L-2', productId: 3, manufacturingDate: lote.manufacturingDate, expirationDate: null, notes: 'Cemento',
    });
  });

  it('no deja la caducidad antes de la fabricación ni el número vacío', async () => {
    const { s } = armar();
    await expect(s.updateLot(7, { expirationDate: '2025-12-01' }, 1)).rejects.toThrow('La caducidad no puede ser antes de la fabricación');
    await expect(s.updateLot(7, { lotNumber: ' ' }, 1)).rejects.toThrow('Escribe el número de lote');
  });

  it('el producto solo cambia si el lote no se ha usado', async () => {
    await expect(armar({ movements: 1 }).s.updateLot(7, { productId: 4 }, 1)).rejects.toThrow('su producto no se puede cambiar');
    const { s, prisma } = armar();
    await s.updateLot(7, { productId: 4 }, 1);
    expect(prisma.lot.update.mock.calls[0][0].data.productId).toBe(4);
  });

  it('un número repetido se dice con todas sus letras', async () => {
    const { s, prisma } = armar();
    prisma.lot.update.mockRejectedValue({ code: 'P2002' });
    await expect(s.updateLot(7, { lotNumber: 'L-9' }, 1)).rejects.toThrow('Ya hay un lote con ese número');
  });
});

describe('borrar un lote', () => {
  it('se borra el que se registró por error, no el que ya tiene movimientos', async () => {
    const { s, prisma } = armar();
    await expect(s.deleteLot(7, 1)).resolves.toEqual({ ok: true });
    expect(prisma.lot.delete).toHaveBeenCalledWith({ where: { id: 7 } });
    await expect(armar({ lotStocks: 1 }).s.deleteLot(7, 1)).rejects.toThrow('ya tiene movimientos');
    await expect(armar({}, false).s.deleteLot(7, 1)).rejects.toThrow('ya no existe');
  });
});
