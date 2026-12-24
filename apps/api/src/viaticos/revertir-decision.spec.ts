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
      // Respeta el estado del `where`, como la base: así se prueba el reclamo y la vuelta atrás.
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (where?.estatus !== undefined && where.estatus !== fila.estatus) return { count: 0 };
        if (where?.companyId !== undefined && where.companyId !== fila.companyId) return { count: 0 };
        fila = { ...fila, ...data };
        return { count: 1 };
      }),
    },
    viaticoTicket: { count: jest.fn(async () => tickets) },
    auditLog: { create: jest.fn(async () => ({})) },
  };
  const accounting: any = { reverseJournalEntry: jest.fn(async () => ({ id: 77 })) };
  const avisos: any = { notifyViaticNextApprover: jest.fn(async () => 1) };
  const svc = new ViaticosService(prisma, avisos, { subscribe: jest.fn() } as any, accounting, { log: jest.fn() } as any);
  return { svc, prisma, accounting, avisos, fila: () => fila };
}

describe('regresar una decisión de viático', () => {
  it('autorizado vuelve a pendiente y su cadena empieza otra vez', async () => {
    const t = armar({ estatus: 'Aprobado', approvalStep: 2, montoAprobado: 900 });
    await t.svc.revertirDecision(5, gestora, MOTIVO, 7);
    expect(t.fila()).toMatchObject({ estatus: 'Pendiente', approvalStep: 0, montoAprobado: null });
    expect(t.fila().approvalTrail.at(-1)).toMatchObject({ action: 'revert', userId: 7 });
    expect(t.prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({ source: 'correccion', action: 'decision_revertida' });
    // El viático 13 (23-12-2026) regresó a pendiente y a quien lo autoriza no le llegó nada.
    expect(t.avisos.notifyViaticNextApprover).toHaveBeenCalledWith(expect.objectContaining({ viaticId: 5, role: 'coord_operaciones', amount: 900, companyId: 7 }));
  });

  it('pagado: solo el dueño, con contrapóliza; con comprobantes no se reabre', async () => {
    const t = armar({ estatus: 'Pagado', journalEntryId: 30 });
    await expect(t.svc.revertirDecision(5, gestora, MOTIVO, 7)).rejects.toBeInstanceOf(ForbiddenException);
    await t.svc.revertirDecision(5, dueno, MOTIVO, 7);
    expect(t.accounting.reverseJournalEntry).toHaveBeenCalledWith(30, 1, 7);
    expect(t.fila()).toMatchObject({ estatus: 'Aprobado', journalEntryId: null, pagadoAt: null });
    expect(t.avisos.notifyViaticNextApprover).not.toHaveBeenCalled();

    const c = armar({ estatus: 'Pagado', journalEntryId: 30 }, 2);
    await expect(c.svc.revertirDecision(5, dueno, MOTIVO, 7)).rejects.toThrow(/comprobantes/);
    expect(c.accounting.reverseJournalEntry).not.toHaveBeenCalled();
  });

  it('si la contrapóliza falla, el viático queda pagado como estaba; con tickets no se regresa ni autorizado', async () => {
    const t = armar({ estatus: 'Pagado', journalEntryId: 30, pagadoPorId: 4, comprobantePagoUrl: '/x.pdf' });
    t.accounting.reverseJournalEntry.mockRejectedValueOnce(new BadRequestException('Periodo cerrado'));
    await expect(t.svc.revertirDecision(5, dueno, MOTIVO, 7)).rejects.toThrow('Periodo cerrado');
    expect(t.fila()).toMatchObject({ estatus: 'Pagado', journalEntryId: 30, pagadoPorId: 4, comprobantePagoUrl: '/x.pdf' });
    const a = armar({ estatus: 'Aprobado' }, 1);
    await expect(a.svc.revertirDecision(5, gestora, MOTIVO, 7)).rejects.toThrow(/comprobantes/);
  });

  it('nadie regresa lo suyo ni sin motivo', async () => {
    const t = armar({ estatus: 'Rechazado', usuarioId: 7 });
    await expect(t.svc.revertirDecision(5, gestora, MOTIVO, 7)).rejects.toThrow(/suyo/);
    await expect(t.svc.revertirDecision(5, dueno, 'corto', 7)).rejects.toBeInstanceOf(BadRequestException);
  });
});
