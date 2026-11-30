import { BadRequestException } from '@nestjs/common';
import { ViaticosService } from '../viaticos/viaticos.service';
import { ExpensesService } from '../expenses/expenses.service';

/** Auditoría de módulos 29-11-2026, dinero filas 2 y 4. */
describe('candados de dinero', () => {
  it('un viático aprobado o pagado ya no se edita por PATCH', async () => {
    for (const estatus of ['Aprobado', 'Pagado']) {
      const prisma: any = {
        viatico: { findFirst: jest.fn(async () => ({ id: 1, companyId: 1, estatus })), update: jest.fn() },
      };
      const svc = new ViaticosService(prisma, {} as any, {} as any, {} as any, {} as any);
      await expect(svc.update(1, { montoSolicitado: 99999 }, 1, 7)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.viatico.update).not.toHaveBeenCalled();
    }
  });

  it('un gasto pagado no se borra (su póliza quedaría huérfana)', async () => {
    for (const estatusPago of ['Pagado', 'PAGADO', 'paid']) {
      const prisma: any = {
        expense: { findFirst: jest.fn(async () => ({ id: 1, companyId: 1, estatusPago })), update: jest.fn() },
      };
      const svc = new ExpensesService(prisma, {} as any, {} as any, { log: jest.fn(async () => undefined) } as any);
      await expect(svc.remove(1, 7, 1)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.expense.update).not.toHaveBeenCalled();
    }
  });

  it('un gasto pendiente sí se puede borrar', async () => {
    const prisma: any = {
      expense: {
        findFirst: jest.fn(async () => ({ id: 1, companyId: 1, estatusPago: 'Pendiente' })),
        update: jest.fn(async () => ({ id: 1 })),
      },
    };
    const svc = new ExpensesService(prisma, {} as any, {} as any, { log: jest.fn(async () => undefined) } as any);
    await expect(svc.remove(1, 7, 1)).resolves.toEqual({ id: 1 });
  });
});
