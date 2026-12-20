import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ExpensesService } from './expenses.service';
import { motivoParaNoRevertir, type QuienRevierte } from './autorizacion-gasto';

/** Regresar una decisión de gasto (Adam, 20-12-2026): lo pagado solo lo reabre el dueño, con contrapóliza. */
const MOTIVO = 'Se autorizó el gasto equivocado';
const conta: QuienRevierte = { id: 7, esDireccion: false, esDueno: false, esContabilidad: true };
const dueno: QuienRevierte = { id: 1, esDireccion: true, esDueno: true, esContabilidad: true };
const direccion: QuienRevierte = { id: 2, esDireccion: true, esDueno: false, esContabilidad: false };

function armar(gasto: Record<string, unknown>) {
  let fila: any = { id: 8, companyId: 7, usuarioId: 9, createdById: 9, isAdministrative: true, deletedAt: null, journalEntryId: null, ...gasto };
  const prisma: any = {
    expense: {
      findFirst: jest.fn(async () => ({ ...fila })),
      // Respeta el estado del `where`, como la base: así se prueba el reclamo y la vuelta atrás.
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (where?.estatusPago !== undefined && where.estatusPago !== fila.estatusPago) return { count: 0 };
        if (where?.companyId !== undefined && where.companyId !== fila.companyId) return { count: 0 };
        fila = { ...fila, ...data };
        return { count: 1 };
      }),
    },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  const accounting: any = { reverseJournalEntry: jest.fn(async () => ({ id: 555 })) };
  const svc = new ExpensesService(prisma, {} as any, accounting, { log: jest.fn(async () => undefined) } as any);
  return { svc, prisma, accounting, fila: () => fila };
}

describe('regresar una decisión de gasto', () => {
  it('reglas: pagado solo el dueño; nadie regresa lo suyo salvo dirección', () => {
    expect(motivoParaNoRevertir({ estatusPago: 'Pagado', usuarioId: 9 } as any, conta)).toMatch(/dueño/);
    expect(motivoParaNoRevertir({ estatusPago: 'Pagado', usuarioId: 9 } as any, direccion)).toMatch(/dueño/);
    expect(motivoParaNoRevertir({ estatusPago: 'Pagado', usuarioId: 9 } as any, dueno)).toBeNull();
    expect(motivoParaNoRevertir({ estatusPago: 'Aprobado', usuarioId: 7 } as any, conta)).toMatch(/suyo/);
    expect(motivoParaNoRevertir({ estatusPago: 'Rechazado', usuarioId: 2 } as any, direccion)).toBeNull();
    expect(motivoParaNoRevertir({ estatusPago: 'Pendiente', usuarioId: 9 } as any, dueno)).toMatch(/autorizado/);
    expect(motivoParaNoRevertir({ estatusPago: 'Aprobado', usuarioId: 9 } as any, { id: 4, esDireccion: false, esDueno: false, esContabilidad: false })).toMatch(/contabilidad/);
  });

  it('autorizado vuelve a pendiente, con motivo en la bitácora', async () => {
    const t = armar({ estatusPago: 'Aprobado' });
    await t.svc.revertirDecision(8, conta, MOTIVO, 7);
    expect(t.fila().estatusPago).toBe('Pendiente');
    expect(t.accounting.reverseJournalEntry).not.toHaveBeenCalled();
    expect(t.prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'decision_revertida',
      source: 'correccion',
      changes: { motivo: MOTIVO, de: 'Aprobado', a: 'Pendiente' },
    });
  });

  it('pagado vuelve a autorizado con contrapóliza, solo el dueño', async () => {
    const t = armar({ estatusPago: 'Pagado', journalEntryId: 44 });
    await expect(t.svc.revertirDecision(8, conta, MOTIVO, 7)).rejects.toBeInstanceOf(ForbiddenException);
    await t.svc.revertirDecision(8, dueno, MOTIVO, 7);
    expect(t.accounting.reverseJournalEntry).toHaveBeenCalledWith(44, 1, 7);
    expect(t.fila()).toMatchObject({ estatusPago: 'Aprobado', journalEntryId: null, contabilidadRef: null, comprobantePagoUrl: null });
    // Un segundo toque ya no encuentra el gasto «Pagado»: lo regresa a pendiente, sin otra contrapóliza.
    await t.svc.revertirDecision(8, dueno, MOTIVO, 7);
    expect(t.fila().estatusPago).toBe('Pendiente');
    expect(t.accounting.reverseJournalEntry).toHaveBeenCalledTimes(1);
    expect(t.prisma.auditLog.create.mock.calls[0][0].data.changes.contrapolizaId).toBe(555);
  });

  it('sin motivo no hace nada; si la contrapóliza falla, el gasto no cambia', async () => {
    const t = armar({ estatusPago: 'Pagado', journalEntryId: 44 });
    await expect(t.svc.revertirDecision(8, dueno, 'corto', 7)).rejects.toBeInstanceOf(BadRequestException);
    t.accounting.reverseJournalEntry.mockRejectedValueOnce(new BadRequestException('Periodo cerrado'));
    await expect(t.svc.revertirDecision(8, dueno, MOTIVO, 7)).rejects.toThrow('Periodo cerrado');
    expect(t.fila()).toMatchObject({ estatusPago: 'Pagado', journalEntryId: 44 });
  });
});
