import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { workDateKey } from '../../common/time/workday.js';
import { PorFacturarService, folioFactura } from './por-facturar.service.js';
import { PAGADO } from './pagos-gastos.service.js';
import { cents } from './por-facturar.js';
import {
  atajosDeHoy,
  pendientesDeHoy,
  sumaPorMoneda,
  type AccesoHoy,
  type BancoHoy,
  type FacturaHoy,
  type NominaHoy,
  type PeriodoHoy,
} from './hoy.js';

const ABIERTAS = ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] as const;
const NOMINA_EN_BORRADOR = ['Borrador', 'DRAFT', 'borrador', 'draft'];
const COTEJO_RESUELTO = ['MATCHED', 'WAIVED', 'NOT_REQUIRED'];

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const dia = (texto: string) => new Date(`${texto}T00:00:00.000Z`);
/** Sin movimiento de banco conciliado, o con la conciliación todavía abierta. */
const SIN_CUADRAR = { OR: [{ reconciliation: { is: null } }, { reconciliation: { is: { status: 'PENDING' as const } } }] };

/** La portada de Contabilidad en una sola consulta: cifras de hoy, lo urgente, atajos y el resumen del periodo. */
@Injectable()
export class HoyContableService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly porFacturar: PorFacturarService,
  ) {}

  async hoy(companyIdRaw: number | null | undefined, q: { from?: string; to?: string }, acceso: AccesoHoy) {
    const companyId = requireCompanyId(companyIdRaw);
    const hoy = workDateKey(new Date());
    const periodo = this.periodo(q, hoy);

    const [facturas, cuentas, sinCuadrar, nomina, sinTimbrar, borradores, periodos, polizasDelPeriodo, polizasEnBorrador, porFacturar, catalogo, mes] =
      await Promise.all([
        this.facturasAbiertas(companyId),
        this.prisma.bankAccount.findMany({
          where: { companyId, isActive: true },
          select: { id: true, name: true, currentBalance: true, currency: true },
          take: 100,
        }),
        this.prisma.bankTransaction.groupBy({
          by: ['bankAccountId'],
          where: { companyId, ...SIN_CUADRAR },
          _count: { _all: true },
          _min: { transactionDate: true },
          _max: { transactionDate: true },
        }),
        acceso.nomina
          ? this.prisma.employeePayment.groupBy({
              by: ['periodFrom', 'periodTo'],
              where: { companyId, deletedAt: null, status: { in: NOMINA_EN_BORRADOR } },
              _sum: { amount: true },
              _count: { _all: true },
              orderBy: { periodTo: 'desc' },
              take: 6,
            })
          : Promise.resolve(null),
        this.prisma.invoice.aggregate({
          where: {
            companyId,
            deletedAt: null,
            isCancelled: false,
            type: 'ACCOUNTS_RECEIVABLE',
            status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] },
            cfdiUuid: null,
          },
          _count: { _all: true },
          _sum: { totalAmount: true },
        }),
        this.prisma.invoice.count({ where: { companyId, deletedAt: null, isCancelled: false, type: 'ACCOUNTS_RECEIVABLE', status: 'DRAFT' } }),
        this.prisma.fiscalPeriod.findMany({
          where: { companyId },
          select: { id: true, name: true, startDate: true, endDate: true, isClosed: true },
          orderBy: { endDate: 'desc' },
          take: 24,
        }),
        this.prisma.journalEntry.count({ where: { companyId, date: { gte: dia(periodo.from), lte: dia(periodo.to) } } }),
        this.prisma.journalEntry.count({ where: { companyId, status: 'DRAFT' } }),
        this.porFacturar.listar(companyId),
        this.prisma.account.count({ where: { companyId } }),
        this.delPeriodo(companyId, periodo, acceso.nomina),
      ]);

    const cobrar = facturas.filter((f) => f.tipo === 'COBRAR');
    const pagar = facturas.filter((f) => f.tipo === 'PAGAR');
    const saldo = (lista: FacturaHoy[]) => sumaPorMoneda(lista.map((f) => ({ importe: f.pendiente, moneda: f.moneda })));
    const vencido = (lista: FacturaHoy[]) => saldo(lista.filter((f) => f.vence !== null && f.vence < hoy)).total;
    const nombres = new Map(cuentas.map((c) => [c.id, c.name]));

    const banco: BancoHoy[] = sinCuadrar
      .filter((b) => nombres.has(b.bankAccountId) && b._min.transactionDate && b._max.transactionDate)
      .map((b) => ({
        cuentaId: b.bankAccountId,
        cuenta: nombres.get(b.bankAccountId)!,
        movimientos: b._count._all,
        desde: ymd(b._min.transactionDate!),
        hasta: ymd(b._max.transactionDate!),
      }))
      .sort((a, b) => b.movimientos - a.movimientos);

    const nominas: NominaHoy[] | null = nomina
      ? nomina.map((n) => ({ desde: ymd(n.periodFrom), hasta: ymd(n.periodTo), importe: cents(Number(n._sum.amount ?? 0)), personas: n._count._all }))
      : null;

    const calendario: PeriodoHoy[] = periodos.map((p) => ({ id: p.id, nombre: p.name, inicio: ymd(p.startDate), fin: ymd(p.endDate), cerrado: p.isClosed }));
    const tarde = porFacturar.items.filter((i) => i.semaforo === 'tarde');
    const enBanco = sumaPorMoneda(cuentas.map((c) => ({ importe: Number(c.currentBalance ?? 0), moneda: c.currency })));

    return {
      hoy,
      periodo,
      cifras: {
        banco: acceso.verBanco ? { ...enBanco, cuentas: cuentas.length } : null,
        meDeben: { ...saldo(cobrar), facturas: cobrar.length, vencido: vencido(cobrar) },
        deboPagar: { ...saldo(pagar), facturas: pagar.length, vencido: vencido(pagar) },
        nomina: nominas ? { borradores: nominas.length, importe: cents(nominas.reduce((s, n) => s + n.importe, 0)) } : null,
        porFacturar: porFacturar.conteos.TODO,
        borradores,
      },
      pendientes: pendientesDeHoy({
        hoy,
        acceso,
        facturas,
        nomina: nominas,
        banco,
        sinTimbrar: { cuantas: sinTimbrar._count._all, importe: cents(Number(sinTimbrar._sum.totalAmount ?? 0)) },
        porFacturarTarde: {
          cuantos: tarde.length,
          importe: cents(tarde.reduce((s, i) => s + (i.importe ?? 0) - (i.menos?.importe ?? 0), 0)),
          diasHabiles: tarde.reduce((m, i) => Math.max(m, i.diasHabiles), 0),
        },
        periodos: calendario,
      }),
      atajos: atajosDeHoy({
        hoy,
        acceso,
        facturas,
        movimientosSinCuadrar: banco.reduce((s, b) => s + b.movimientos, 0),
        cuentasDeBanco: cuentas.length,
        porFacturar: porFacturar.conteos.TODO,
        borradores,
        polizas: { delPeriodo: polizasDelPeriodo, enBorrador: polizasEnBorrador },
        periodos: calendario,
      }),
      mes,
      /** Lo mínimo para empezar a llevar la contabilidad aquí. */
      arranque: { cuentas: catalogo > 0, periodo: calendario.some((p) => !p.cerrado), banco: cuentas.length > 0 },
      acceso,
    };
  }

  private periodo(q: { from?: string; to?: string }, hoy: string): { from: string; to: string } {
    const leer = (v: string | undefined, porDefecto: string) => {
      if (!v) return porDefecto;
      const limpio = String(v).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(limpio) || Number.isNaN(dia(limpio).getTime()) || ymd(dia(limpio)) !== limpio) {
        throw new BadRequestException('Escribe las fechas del periodo como AAAA-MM-DD');
      }
      return limpio;
    };
    const from = leer(q.from, `${hoy.slice(0, 7)}-01`);
    const to = leer(q.to, hoy);
    if (from > to) throw new BadRequestException('La fecha final va antes que la inicial');
    return { from, to };
  }

  private async facturasAbiertas(companyId: number): Promise<FacturaHoy[]> {
    const filas = await this.prisma.invoice.findMany({
      where: { companyId, deletedAt: null, isCancelled: false, type: { in: ['ACCOUNTS_RECEIVABLE', 'ACCOUNTS_PAYABLE'] }, status: { in: [...ABIERTAS] } },
      select: {
        id: true,
        type: true,
        invoiceNumber: true,
        cfdiSerie: true,
        cfdiFolio: true,
        totalAmount: true,
        paidAmount: true,
        currency: true,
        dueDate: true,
        receptorName: true,
        emisorName: true,
        purchaseOrderId: true,
        goodsReceiptId: true,
        matchStatus: true,
        client: { select: { name: true } },
        supplier: { select: { name: true } },
        proyecto: { select: { title: true } },
        salesProjectOrder: { select: { project: { select: { name: true } } } },
        purchaseOrder: { select: { poNumber: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: 5000,
    });
    return filas
      .map((f): FacturaHoy => {
        const cobrar = f.type === 'ACCOUNTS_RECEIVABLE';
        const orden = f.purchaseOrder?.poNumber ? `orden ${f.purchaseOrder.poNumber}` : null;
        return {
          id: f.id,
          tipo: cobrar ? 'COBRAR' : 'PAGAR',
          folio: folioFactura(f),
          quien: (cobrar ? f.client?.name || f.receptorName : f.supplier?.name || f.emisorName)?.trim() || null,
          proyecto: f.proyecto?.title ?? f.salesProjectOrder?.project?.name ?? orden,
          pendiente: cents(Number(f.totalAmount) - Number(f.paidAmount)),
          moneda: (f.currency || 'MXN').toUpperCase(),
          vence: f.dueDate ? ymd(f.dueDate) : null,
          porCotejar: !cobrar && Boolean(f.purchaseOrderId || f.goodsReceiptId) && !COTEJO_RESUELTO.includes(f.matchStatus),
        };
      })
      .filter((f) => f.pendiente > 0.009);
  }

  /**
   * Dinero que de verdad entró y salió en el periodo: cobros registrados contra lo ya pagado a proveedores,
   * gastos, viáticos y personal. No son las facturas emitidas ni recibidas, que todavía no son dinero.
   */
  private async delPeriodo(companyId: number, p: { from: string; to: string }, verNomina: boolean) {
    const instantes = { gte: new Date(`${p.from}T00:00:00.000-06:00`), lte: new Date(`${p.to}T23:59:59.999-06:00`) };
    const dias = { gte: dia(p.from), lte: dia(p.to) };
    const pagos = (type: 'ACCOUNTS_RECEIVABLE' | 'ACCOUNTS_PAYABLE') =>
      this.prisma.payment.aggregate({
        where: { companyId, paymentDate: dias, invoice: { deletedAt: null, type, currency: 'MXN' } },
        _sum: { amount: true },
      });
    const nominaPagada = {
      companyId,
      deletedAt: null,
      status: { in: PAGADO },
      OR: [{ paidAt: instantes }, { paidAt: null, periodTo: dias }],
    };
    const [cobros, proveedores, gastos, viaticos, nomina, nominaOculta] = await Promise.all([
      pagos('ACCOUNTS_RECEIVABLE'),
      pagos('ACCOUNTS_PAYABLE'),
      this.prisma.expense.aggregate({
        where: { companyId, deletedAt: null, estatusPago: { in: PAGADO }, OR: [{ fechaGasto: instantes }, { fechaGasto: null, fechaSolicitud: instantes }] },
        _sum: { montoSolicitado: true },
      }),
      this.prisma.viatico.findMany({
        where: {
          companyId,
          deletedAt: null,
          estatus: { in: PAGADO },
          OR: [{ fechaComprobacion: instantes }, { fechaComprobacion: null, fechaSolicitud: instantes }],
        },
        select: { montoAprobado: true, montoSolicitado: true },
      }),
      verNomina ? this.prisma.employeePayment.aggregate({ where: nominaPagada, _sum: { amount: true } }) : Promise.resolve(null),
      verNomina ? Promise.resolve(0) : this.prisma.employeePayment.count({ where: nominaPagada }),
    ]);

    const entro = cents(Number(cobros._sum.amount ?? 0));
    const desglose = [
      { clave: 'proveedores', etiqueta: 'Proveedores', importe: cents(Number(proveedores._sum.amount ?? 0)) },
      { clave: 'nomina', etiqueta: 'Nómina', importe: cents(Number(nomina?._sum.amount ?? 0)) },
      { clave: 'gastos', etiqueta: 'Gastos', importe: cents(Number(gastos._sum.montoSolicitado ?? 0)) },
      { clave: 'viaticos', etiqueta: 'Viáticos', importe: cents(viaticos.reduce((s, v) => s + Number(v.montoAprobado ?? v.montoSolicitado ?? 0), 0)) },
    ].filter((d) => d.importe > 0);
    const salio = cents(desglose.reduce((s, d) => s + d.importe, 0));
    // Que hay nómina pagada fuera de la suma se dice sin decir cuánta: quien no la ve tampoco la deduce.
    return { entro, salio, quedo: cents(entro - salio), desglose, sinNomina: !verNomina && nominaOculta > 0 };
  }
}
