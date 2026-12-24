import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { companyWhere, requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { AuditService } from '../../audit/audit.service.js';
import { NotificationHierarchyService } from '../../notifications/notification-hierarchy.service.js';
import { AccountingService } from '../accounting.service.js';
import { NOTA_DE_CONCILIACION, facturaSinElPago, movimientoCreadoPorElPago } from './deshacer-pago.js';

export interface PagoDeshecho {
  pagoId: number;
  facturaId: number;
  folio: string;
  importe: number;
  esCobro: boolean;
}

/**
 * Deshacer lo que se registró por error: un cobro o pago, o un movimiento cuadrado contra lo que no era.
 *
 * Nada desaparece en silencio: la póliza se revierte (no se borra), la bitácora guarda el pago como estaba y a quien
 * lo registró le llega un aviso. Un mes cerrado no se toca, y un complemento timbrado se cancela antes ante el SAT.
 */
@Injectable()
export class DeshacerPagoService {
  private readonly logger = new Logger(DeshacerPagoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
    private readonly bitacora: AuditService,
    private readonly avisos: NotificationHierarchyService,
  ) {}

  async pago(pagoId: number, motivo: string | null | undefined, userId: number, companyId?: number | null): Promise<PagoDeshecho> {
    const tenantId = requireCompanyId(companyId);
    const pago = await this.prisma.payment.findFirst({
      where: { id: Number(pagoId) || 0, ...companyWhere(tenantId), invoice: { deletedAt: null, ...companyWhere(tenantId) } },
      include: { invoice: { select: { id: true, invoiceNumber: true, type: true, currency: true } } },
    });
    if (!pago) throw new NotFoundException('Este pago ya no existe. Actualiza la pantalla.');
    const esCobro = pago.invoice.type === 'ACCOUNTS_RECEIVABLE';
    const cosa = esCobro ? 'cobro' : 'pago';
    if (pago.cfdiPaymentUuid) {
      throw new BadRequestException(`Este ${cosa} ya tiene su complemento timbrado ante el SAT. Cancela primero el complemento y luego deshaz el ${cosa}.`);
    }
    await this.accounting.exigirPeriodoAbierto(pago.paymentDate, tenantId);
    await this.accounting.exigirPeriodoAbierto(new Date(), tenantId);

    const importe = Number(pago.amount);
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM invoices WHERE id = ${pago.invoiceId} FOR UPDATE`;
      // Un doble toque llega aquí dos veces: solo el primero encuentra el pago.
      const borrado = await tx.payment.deleteMany({ where: { id: pago.id, ...companyWhere(tenantId) } });
      if (borrado.count === 0) throw new NotFoundException('Este pago ya se había deshecho.');

      const factura = await tx.invoice.findUniqueOrThrow({
        where: { id: pago.invoiceId },
        select: { status: true, isCancelled: true, paidAmount: true },
      });
      const queda = facturaSinElPago({ status: factura.status, isCancelled: factura.isCancelled, paidAmount: Number(factura.paidAmount) }, importe);
      await tx.invoice.update({
        where: { id: pago.invoiceId },
        data: { paidAmount: new Prisma.Decimal(queda.paidAmount), status: queda.status as never },
      });

      const vinculos = await tx.movimientoVinculo.findMany({
        where: { companyId: tenantId, origen: 'PAGO', origenId: pago.id },
        select: {
          bankTransaction: {
            select: { id: true, bankAccountId: true, importedAt: true, description: true, isDebit: true, amount: true, reconciliation: { select: { id: true } } },
          },
        },
      });
      await tx.movimientoVinculo.deleteMany({ where: { companyId: tenantId, origen: 'PAGO', origenId: pago.id } });
      for (const { bankTransaction: mov } of vinculos) {
        if (!mov) continue;
        if (movimientoCreadoPorElPago({ importedAt: mov.importedAt, description: mov.description, conciliado: Boolean(mov.reconciliation) }, pago)) {
          await tx.bankTransaction.delete({ where: { id: mov.id } });
          await tx.bankAccount.update({
            where: { id: mov.bankAccountId },
            data: { currentBalance: mov.isDebit ? { increment: mov.amount } : { decrement: mov.amount } },
          });
        } else if (mov.reconciliation) {
          // El movimiento es del banco: se queda, y vuelve a la lista de «sin cuadrar».
          await tx.bankReconciliation.delete({ where: { id: mov.reconciliation.id } });
        }
      }
    });

    await this.revertirPoliza(pago.id, userId, tenantId);
    const limpio = motivo?.trim().slice(0, 300) || null;
    const etiqueta = `${pago.invoice.currency} ${importe.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    await this.bitacora
      .log(
        {
          entityType: 'Payment',
          entityId: pago.id,
          action: 'pago_deshecho',
          changes: { motivo: limpio, factura: pago.invoice.invoiceNumber },
          previousData: {
            invoiceId: pago.invoiceId,
            amount: importe,
            paymentDate: pago.paymentDate.toISOString().slice(0, 10),
            method: pago.method,
            reference: pago.reference,
            bankAccountId: pago.bankAccountId,
            notes: pago.notes,
            createdById: pago.createdById,
          },
          companyId: tenantId,
        },
        userId,
      )
      .catch((e: unknown) => this.logger.error(`Pago ${pago.id} deshecho sin quedar en la bitácora: ${String(e)}`));
    void this.avisos
      .notifyPaymentUndone(userId, { paymentId: pago.id, invoiceId: pago.invoiceId, invoiceNumber: pago.invoice.invoiceNumber, amountLabel: etiqueta, esCobro, registradoPorId: pago.createdById, motivo: limpio })
      .catch(() => undefined);

    return { pagoId: pago.id, facturaId: pago.invoiceId, folio: pago.invoice.invoiceNumber, importe, esCobro };
  }

  /** Quita el cuadre de un movimiento. Si al cuadrarlo se registró un cobro o pago, también lo deshace. */
  async conciliacion(movimientoId: number, userId: number, companyId?: number | null): Promise<{ movimientoId: number; pago: PagoDeshecho | null }> {
    const tenantId = requireCompanyId(companyId);
    const mov = await this.prisma.bankTransaction.findFirst({
      where: { id: Number(movimientoId) || 0, ...companyWhere(tenantId) },
      select: { id: true, transactionDate: true, reconciliation: { select: { id: true, notes: true, matchedAmount: true, reconciledById: true } } },
    });
    if (!mov) throw new NotFoundException('Movimiento de banco no encontrado');
    if (!mov.reconciliation) throw new BadRequestException('Este movimiento ya está sin cuadrar.');
    await this.accounting.exigirPeriodoAbierto(mov.transactionDate, tenantId);

    const ligados = await this.prisma.movimientoVinculo.findMany({
      where: { companyId: tenantId, bankTransactionId: mov.id, origen: 'PAGO' },
      select: { origenId: true },
    });
    const creado = ligados.length
      ? await this.prisma.payment.findFirst({
          where: { id: { in: ligados.map((l) => l.origenId) }, notes: NOTA_DE_CONCILIACION, ...companyWhere(tenantId) },
          select: { id: true },
        })
      : null;
    if (creado) {
      const pago = await this.pago(creado.id, 'Se quitó el cuadre con el banco', userId, tenantId);
      // `pago` ya quitó la conciliación del movimiento real que lo respaldaba.
      return { movimientoId: mov.id, pago };
    }

    const { count } = await this.prisma.bankReconciliation.deleteMany({ where: { id: mov.reconciliation.id, ...companyWhere(tenantId) } });
    if (count === 0) throw new BadRequestException('Este movimiento ya está sin cuadrar.');
    await this.bitacora
      .log(
        { entityType: 'BankReconciliation', entityId: mov.reconciliation.id, action: 'cuadre_deshecho', previousData: { movimientoId: mov.id, notas: mov.reconciliation.notes, conciliadoPorId: mov.reconciliation.reconciledById }, companyId: tenantId },
        userId,
      )
      .catch((e: unknown) => this.logger.error(`Cuadre ${mov.reconciliation?.id} deshecho sin quedar en la bitácora: ${String(e)}`));
    return { movimientoId: mov.id, pago: null };
  }

  /** El dinero ya se devolvió a la factura; si la póliza no se puede revertir, queda dicho para hacerlo a mano. */
  private async revertirPoliza(pagoId: number, userId: number, tenantId: number): Promise<void> {
    const poliza = await this.prisma.journalEntry.findFirst({
      where: { companyId: tenantId, reference: `PAY-${pagoId}`, status: 'POSTED' },
      select: { id: true },
    });
    if (!poliza) return;
    await this.accounting
      .reverseJournalEntry(poliza.id, userId, tenantId)
      .catch((e: unknown) => this.logger.error(`Pago ${pagoId} deshecho SIN revertir su póliza ${poliza.id}: hazlo a mano. ${String(e)}`));
  }
}
