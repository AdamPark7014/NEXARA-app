import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { workDateKey } from '../../common/time/workday.js';
import { armarDinero, type FacturaAbierta } from './dinero.js';

/** Lee lo que alimenta a `armarDinero` (FIN-11). Una sola fuente para los tableros. */
@Injectable()
export class DineroService {
  constructor(private readonly prisma: PrismaService) {}

  async resumen(companyIdRaw: number | null) {
    const companyId = requireCompanyId(companyIdRaw);
    const [cuentas, facturas, nomina, gastos, viaticos] = await Promise.all([
      this.prisma.bankAccount.findMany({
        where: { companyId },
        select: { id: true, name: true, currentBalance: true, currency: true },
        take: 100,
      }),
      this.prisma.invoice.findMany({
        where: {
          companyId,
          deletedAt: null,
          isCancelled: false,
          status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] },
        },
        select: { type: true, totalAmount: true, paidAmount: true, dueDate: true, currency: true },
        take: 5000,
      }),
      this.prisma.employeePayment.aggregate({
        where: { companyId, deletedAt: null, status: 'Borrador' },
        _sum: { amount: true },
      }),
      this.prisma.expense.aggregate({
        where: { companyId, deletedAt: null, estatusPago: 'Aprobado' },
        _sum: { montoSolicitado: true },
      }),
      this.prisma.viatico.findMany({
        where: { companyId, deletedAt: null, estatus: 'Aprobado' },
        select: { montoAprobado: true, montoSolicitado: true },
        take: 2000,
      }),
    ]);

    const abiertas: FacturaAbierta[] = facturas
      .filter((f) => (f.currency || 'MXN') === 'MXN')
      .map((f) => ({
        tipo: f.type === 'ACCOUNTS_PAYABLE' ? ('PAGAR' as const) : ('COBRAR' as const),
        pendiente: Math.max(0, Number(f.totalAmount) - Number(f.paidAmount)),
        vence: f.dueDate.toISOString().slice(0, 10),
      }))
      .filter((f) => f.pendiente > 0.009);

    return armarDinero({
      hoy: workDateKey(new Date()),
      cuentas: cuentas.map((c) => ({ id: c.id, nombre: c.name, saldo: Number(c.currentBalance ?? 0), moneda: c.currency || 'MXN' })),
      facturas: abiertas,
      nominaBorrador: Number(nomina._sum.amount ?? 0),
      gastosAprobados: Number(gastos._sum.montoSolicitado ?? 0),
      viaticosAprobados: viaticos.reduce((a, v) => a + Number(v.montoAprobado ?? v.montoSolicitado ?? 0), 0),
    });
  }
}
