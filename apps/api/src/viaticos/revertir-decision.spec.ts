import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ViaticosService } from './viaticos.service';

/** Regresar una decisión de viático (Adam, 20-12-2026): lo pagado solo lo reabre el dueño. */
const MOTIVO = 'Se autorizó con el monto equivocado';
const gestora = { id: 7, nombre: 'Liz', esDireccion: false, esDueno: false, esContabilidad: true };
const dueno = { id: 1, nombre: 'Christian', esDireccion: true, esDueno: true, esContabilidad: true };

function armar(v: Record<string, unknown>, tickets = 0) {
  let fila: any = { id: 5, companyId: 7, usuarioId: 9, asignadoPorId: null, deletedAt: null, journalEntryId: null, approvalTrail: [], montoSolicitado: 900, ...v };
  const prisma: any = {
    viatico: {
      findFirst: jest.fn(async () => ({ ...fila })),
      findUnique: jest.fn(async () => ({ ...fila })),
      updateMany: jest.fn(async ({ data }: any) => {
        fila = { ...fila, ...data };
        return { count: 1 };
      }),
    },
    viaticoTicket: { count: jest.fn(async () => tickets) },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  const accounting: any = { reverseJournalEntry: jest.fn(async () => ({ id: 77 })) };
  const svc = new ViaticosService(prisma, {} as any, { subscribe: jest.fn() } as any, accounting, { log: jest.fn() } as any);
  return { svc, prisma, accounting, fila: () => fila };
}

describe('regresar una decisión de viático', () => {
  it('autorizado vuelve a pendiente y su cadena empieza otra vez', async () => {
    const t = armar({ estatus: 'Aprobado', approvalStep: 2, montoAprobado: 900 });
    await t.svc.revertirDecision(5, gestora, MOTIVO, 7);
    expect(t.fila()).toMatchObject({ estatus: 'Pendiente', approvalStep: 0, montoAprobado: null });
    expect(t.fila().approvalTrail.at(-1)).toMatchObject({ action: 'revert', userId: 7 });
    expect(t.prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ source: 'correccion', action: 'decision_revertida' });
  });

  it('pagado: solo el dueño, con contrapóliza; con comprobantes no se reabre', async () => {
    const t = armar({ estatus: 'Pagado', journalEntryId: 30 });
    await expect(t.svc.revertirDecision(5, gestora, MOTIVO, 7)).rejects.toBeInstanceOf(ForbiddenException);
    await t.svc.revertirDecision(5, dueno, MOTIVO, 7);
    expect(t.accounting.reverseJournalEntry).toHaveBeenCalledWith(30, 1, 7);
    expect(t.fila()).toMatchObject({ estatus: 'Aprobado', journalEntryId: null, pagadoAt: null });

    const c = armar({ estatus: 'Pagado', journalEntryId: 30 }, 2);
    await expect(c.svc.revertirDecision(5, dueno, MOTIVO, 7)).rejects.toThrow(/comprobantes/);
    expect(c.accounting.reverseJournalEntry).not.toHaveBeenCalled();
  });

  it('nadie regresa lo suyo ni sin motivo', async () => {
    const t = armar({ estatus: 'Rechazado', usuarioId: 7 });
    await expect(t.svc.revertirDecision(5, gestora, MOTIVO, 7)).rejects.toThrow(/suyo/);
    await expect(t.svc.revertirDecision(5, dueno, 'corto', 7)).rejects.toBeInstanceOf(BadRequestException);
  });
});
