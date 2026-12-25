import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ACTIVITY_STATUS, FINISHED_ACTIVITY_WHERE, statusVariants } from '../activities/activity-status.js';
import { calendarMonthColumnRange, workDateColumn, workMonth, workMonthOf, workYearStart } from '../common/time/workday.js';
import { kpiFallback } from '../common/kpi-fallback.js';
import type { SalesLeadStatus } from '@prisma/client';

/**
 * Leads que siguen vivos. Mismo criterio que `integra-presence.service.ts`.
 *
 * Tipado contra el enum de Prisma A PROPOSITO: aqui habia `'CONTACTED' as any`,
 * que no existe en `SalesLeadStatus`, y la consulta reventaba en produccion cada
 * vez que se pedia el KPI. Con el tipo puesto, un valor inventado no compila.
 */
const LEADS_ABIERTOS: SalesLeadStatus[] = ['NEW', 'QUALIFIED', 'NURTURING'];

/**
 * Actividades vivas. `Asignada` se escribía aquí como `Asignado` (masculino), grafía que el
 * resto del sistema ya no usa: `statusVariants` acepta las dos, así que ninguna fila queda fuera.
 */
export const ESTATUS_ABIERTOS = [
  ...new Set([
    ...statusVariants(ACTIVITY_STATUS.PENDIENTE),
    ...statusVariants(ACTIVITY_STATUS.ASIGNADA),
    ...statusVariants(ACTIVITY_STATUS.EN_PROCESO),
  ]),
];

/** Facturas que todavía se deben cobrar o pagar. `OVERDUE` casi nunca se escribe: se ve por fecha. */
export const FACTURA_CON_SALDO = ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] as const;

/** Los importes de dirección son en pesos: lo de otra moneda no se suma como si lo fuera. */
export const SOLO_PESOS = { currency: 'MXN' } as const;

/** Saldo pendiente = importe menos lo ya cobrado/pagado. */
export function saldoPendiente(suma: { totalAmount?: unknown; paidAmount?: unknown } | null | undefined): number {
  const saldo = Number(suma?.totalAmount || 0) - Number(suma?.paidAmount || 0);
  return Math.round(Math.max(0, saldo) * 100) / 100;
}

@Injectable()
export class ExecutiveService {
  private readonly logger = new Logger(ExecutiveService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Snapshot completo C-Level con datos de todos los módulos. */
  async getCLevelDashboard(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const tw = companyWhere(tenantId);

    const now = new Date();
    // El mes es el de la empresa, no el del reloj del servidor (UTC): con ese reloj, la tarde del
    // último día el tablero ya contaba el mes siguiente y lo cerrado esa tarde se iba a ese mes.
    const mes = workMonth(now);
    const mesAnterior = workMonthOf(mes.year, mes.month - 1);
    const startOfMonth = mes.start;
    const endOfMonth = mes.end;
    const startOfYear = workYearStart(now);
    const startOfPrevMonth = mesAnterior.start;
    const endOfPrevMonth = mesAnterior.end;
    // La fecha de la factura guarda solo el día (medianoche UTC): su mes es el calendario tal cual.
    const facturadoEnElMes = calendarMonthColumnRange(mes.year, mes.month);
    // El cierre real de un proyecto puede venir como día sin hora: el año se cuenta desde el 1 de enero calendario.
    const inicioDeAnioCalendario = new Date(Date.UTC(mes.year, 0, 1));

    // Ejecuto todo en paralelo
    const [
      revenueMtd,
      revenuePrevMonth,
      revenueYtd,
      wonOppsMtd,
      pipelineValue,
      hotLeads,
      tendersOpen,
      tendersWon,
      // Operación
      activeProjects,
      otOpen,
      otOverdue,
      otCompletedMtd,
      // Finanzas
      invoicedMtd,
      arOutstanding,
      apOutstanding,
      overdueInvoices,
      cashOnHand,
      // Tickets/clientes
      ticketsOpen,
      ticketsClosedMtd,
      activeClients,
      // Mantenimiento
      activeContracts,
      upcomingVisits,
      // Recursos humanos
      activeUsers,
      // Compras
      pendingRequisitions,
      pendingPOs,
      // Inventario
      lowStockItems,
      // Top performers
      topSellers,
      topProjectTypes,
    ] = await Promise.all([
      this.prisma.salesOpportunity.aggregate({
        where: { ...tw, stage: 'WON' as any, closedAt: { gte: startOfMonth, lte: endOfMonth } },
        _sum: { value: true },
      }),
      this.prisma.salesOpportunity.aggregate({
        where: { ...tw, stage: 'WON' as any, closedAt: { gte: startOfPrevMonth, lte: endOfPrevMonth } },
        _sum: { value: true },
      }),
      this.prisma.salesOpportunity.aggregate({
        where: { ...tw, stage: 'WON' as any, closedAt: { gte: startOfYear } },
        _sum: { value: true },
      }),
      this.prisma.salesOpportunity.count({
        where: { ...tw, stage: 'WON' as any, closedAt: { gte: startOfMonth, lte: endOfMonth } },
      }),
      this.prisma.salesOpportunity.aggregate({
        where: { ...tw, stage: { notIn: ['WON' as any, 'LOST' as any] } },
        _sum: { value: true },
        _count: { _all: true },
      }),
      this.prisma.salesLead.count({
      // `CONTACTED` NO existe en SalesLeadStatus —los valores son NEW,
        // QUALIFIED, NURTURING, LOST y CONVERTED— así que esta consulta
        // reventaba en produccion cada vez que se pedia el KPI. Compilaba solo
        // gracias a los `as any`, que es justo para lo que no sirven. Se usa el
        // mismo conjunto de «lead abierto» que ya tenia nombre en
        // integra-presence.service.ts.
        where: { ...tw, score: { gte: 70 }, status: { in: LEADS_ABIERTOS } },
      }).catch(kpiFallback('executive.service.ts:83', 0)),
      (this.prisma as any).tender.count({
        where: { ...tw, status: { in: ['PROSPECT', 'INTERESTED', 'IN_PREP', 'SUBMITTED', 'EVALUATION'] } },
      }).catch(kpiFallback('executive.service.ts:86', 0)),
      (this.prisma as any).tender.count({ where: { ...tw, status: 'AWARDED' } }).catch(kpiFallback('executive.service.ts:87', 0)),
      this.prisma.operationalProject.count({
        where: { ...tw, status: 'ACTIVE' as any, deletedAt: null },
      }).catch(kpiFallback('executive.service.ts:90', 0)),
      this.prisma.activity.count({
        where: { ...tw, estatus: { in: ESTATUS_ABIERTOS } },
      }).catch(kpiFallback('executive.service.ts:93', 0)),
      this.prisma.activity.count({
        where: { ...tw, estatus: { in: ESTATUS_ABIERTOS }, fechaEntregaEsperada: { lt: now } },
      }).catch(kpiFallback('executive.service.ts:96', 0)),
      this.prisma.activity.count({
        where: { ...tw, ...FINISHED_ACTIVITY_WHERE, fechaFinalizacion: { gte: startOfMonth, lte: endOfMonth } },
      }).catch(kpiFallback('executive.service.ts:99', 0)),
      this.prisma.invoice.aggregate({
        where: { ...tw, issueDate: facturadoEnElMes, status: { not: 'CANCELLED' }, type: 'ACCOUNTS_RECEIVABLE', ...SOLO_PESOS },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }).catch(() => ({ _sum: { totalAmount: 0 }, _count: { _all: 0 } } as any)),
      this.prisma.invoice.aggregate({
        where: { ...tw, deletedAt: null, type: 'ACCOUNTS_RECEIVABLE', status: { in: [...FACTURA_CON_SALDO] }, ...SOLO_PESOS },
        _sum: { totalAmount: true, paidAmount: true },
      }).catch(kpiFallback('executive.service.ts:cxc', { _sum: { totalAmount: 0, paidAmount: 0 } } as any)),
      this.prisma.invoice.aggregate({
        where: { ...tw, deletedAt: null, type: 'ACCOUNTS_PAYABLE', status: { in: [...FACTURA_CON_SALDO] }, ...SOLO_PESOS },
        _sum: { totalAmount: true, paidAmount: true },
      }).catch(kpiFallback('executive.service.ts:cxp', { _sum: { totalAmount: 0, paidAmount: 0 } } as any)),
      // Cobranza vencida: por fecha de vencimiento (el estado `OVERDUE` nunca se escribe, así que
      // contarlo daba siempre cero). Solo lo que se nos debe; lo que debemos no es «por cobrar».
      this.prisma.invoice.count({
        where: {
          ...tw,
          deletedAt: null,
          type: 'ACCOUNTS_RECEIVABLE',
          status: { in: [...FACTURA_CON_SALDO] },
          dueDate: { lt: workDateColumn(now) },
        },
      }).catch(kpiFallback('executive.service.ts:115', 0)),
      this.prisma.bankAccount.aggregate({
        where: { ...tw, isActive: true, ...SOLO_PESOS },
        _sum: { currentBalance: true },
      }).catch(() => ({ _sum: { currentBalance: 0 } } as any)),
      this.prisma.activity.count({
        where: { ...tw, ticketType: { not: null }, estatus: { in: ESTATUS_ABIERTOS } },
      }).catch(kpiFallback('executive.service.ts:122', 0)),
      this.prisma.activity.count({
        where: { ...tw, ticketType: { not: null }, ...FINISHED_ACTIVITY_WHERE, fechaFinalizacion: { gte: startOfMonth, lte: endOfMonth } },
      }).catch(kpiFallback('executive.service.ts:125', 0)),
      this.prisma.salesClient.count({ where: { ...tw } }).catch(kpiFallback('executive.service.ts:126', 0)),
      (this.prisma as any).maintenanceContract.count({ where: { ...tw, status: 'ACTIVE' } }).catch(kpiFallback('executive.service.ts:127', 0)),
      // MaintenanceContractVisit has no companyId — scope via contract relation
      (this.prisma as any).maintenanceContractVisit.count({
        where: {
          contract: tw,
          scheduledDate: { gte: workDateColumn(now), lte: new Date(workDateColumn(now).getTime() + 30 * 86400000) },
          status: { in: ['SCHEDULED', 'GENERATED'] },
        },
      }).catch(kpiFallback('executive.service.ts:135', 0)),
      this.prisma.user.count({
        where: { companyMemberships: { some: { companyId: tenantId } } },
      }).catch(kpiFallback('executive.service.ts:138', 0)),
      this.prisma.purchaseRequisition.count({ where: { ...tw, status: 'SUBMITTED' } }).catch(kpiFallback('executive.service.ts:139', 0)),
      this.prisma.purchaseOrder.count({ where: { ...tw, status: { in: ['DRAFT', 'SENT'] } } }).catch(kpiFallback('executive.service.ts:140', 0)),
      // Existencias por debajo del mínimo (el calculado por reabastecimiento o, si no hay, el capturado).
      // Antes consultaba `stockItem`, un modelo que no existe: siempre salía cero.
      this.prisma
        .$queryRaw<Array<{ n: number }>>`
          SELECT COUNT(*)::int AS n FROM stock_levels
          WHERE "companyId" = ${tenantId}
            AND COALESCE("minCalculado", "minStock") > 0
            AND quantity <= COALESCE("minCalculado", "minStock")`
        .then((rows) => Number(rows?.[0]?.n ?? 0))
        .catch(kpiFallback('executive.service.ts:stock', 0)),
      this.prisma.salesOpportunity.groupBy({
        by: ['ownerId'],
        where: { ...tw, stage: 'WON' as any, closedAt: { gte: startOfMonth, lte: endOfMonth } },
        _sum: { value: true },
        _count: { _all: true },
        orderBy: { _sum: { value: 'desc' } },
        take: 5,
      }).catch(kpiFallback('executive.service.ts:153', [])),
      this.prisma.operationalProject.groupBy({
        by: ['projectType'],
        where: { ...tw, status: 'COMPLETED' as any, actualEndDate: { gte: inicioDeAnioCalendario } },
        _count: { _all: true },
      }).catch(kpiFallback('executive.service.ts:158', [])),
    ]);

    const revenueMtdValue = Number(revenueMtd._sum?.value || 0);
    const revenuePrevMonthValue = Number(revenuePrevMonth._sum?.value || 0);
    const revenueMoMChange = revenuePrevMonthValue > 0
      ? +(((revenueMtdValue - revenuePrevMonthValue) / revenuePrevMonthValue) * 100).toFixed(1)
      : 0;

    // Hydrate top sellers con nombres
    const ownerIds = topSellers.map((s: any) => s.ownerId).filter(Boolean);
    const owners = ownerIds.length > 0
      ? await this.prisma.user.findMany({
          where: { id: { in: ownerIds as number[] } },
          select: { id: true, nombre: true },
        })
      : [];
    const ownerMap = new Map(owners.map((o) => [o.id, o.nombre]));
    const topAccounts = await this.getTopClientAccounts(tenantId, 5);

    return {
      generatedAt: now.toISOString(),
      headlineKpis: {
        revenueMtd: revenueMtdValue,
        revenuePrevMonth: revenuePrevMonthValue,
        revenueMoMChange,
        revenueYtd: Number(revenueYtd._sum?.value || 0),
        wonOppsMtd,
        pipelineValue: Number(pipelineValue._sum?.value || 0),
        pipelineCount: pipelineValue._count?._all || 0,
        cashOnHand: Number(cashOnHand._sum?.currentBalance || 0),
        arOutstanding: saldoPendiente(arOutstanding._sum),
        apOutstanding: saldoPendiente(apOutstanding._sum),
        workingCapital: saldoPendiente(arOutstanding._sum) - saldoPendiente(apOutstanding._sum),
      },
      sales: {
        hotLeads,
        tendersOpen,
        tendersWon,
      },
      operations: {
        activeProjects,
        otOpen,
        otOverdue,
        otCompletedMtd,
        ticketsOpen,
        ticketsClosedMtd,
      },
      finance: {
        invoicedMtd: Number((invoicedMtd._sum as any)?.totalAmount || 0),
        invoicesCountMtd: (invoicedMtd as any)._count?._all || 0,
        overdueInvoices,
      },
      maintenance: {
        activeContracts,
        upcomingVisits,
      },
      procurement: {
        pendingRequisitions,
        pendingPOs,
        lowStockItems,
      },
      clientsCount: activeClients,
      teamSize: activeUsers,
      cadena: await this.cadenaDelNegocio(tenantId, now),
      topSellers: topSellers.map((s: any) => ({
        ownerId: s.ownerId,
        ownerName: ownerMap.get(s.ownerId) || `User ${s.ownerId}`,
        revenue: Number(s._sum?.value || 0),
        wonCount: s._count?._all || 0,
      })),
      topAccounts,
      projectTypeBreakdown: topProjectTypes.map((g: any) => ({
        type: g.projectType,
        count: g._count?._all || 0,
      })),
      alerts: this.buildAlerts({
        revenueMoMChange,
        otOverdue,
        overdueInvoices,
        lowStockCount: lowStockItems,
        hotLeads,
        upcomingVisits,
      }),
    };
  }

  private buildAlerts(s: { revenueMoMChange: number; otOverdue: number; overdueInvoices: number; lowStockCount: number; hotLeads: number; upcomingVisits: number }) {
    const alerts: Array<{ level: 'critical' | 'warning' | 'info'; icon: string; title: string; message: string }> = [];
    if (s.revenueMoMChange < -10) {
      alerts.push({ level: 'critical', icon: '📉', title: 'Revenue en caída', message: `${s.revenueMoMChange}% vs mes anterior` });
    } else if (s.revenueMoMChange > 15) {
      alerts.push({ level: 'info', icon: '🚀', title: 'Revenue en alza', message: `+${s.revenueMoMChange}% vs mes anterior` });
    }
    if (s.otOverdue > 0) {
      alerts.push({ level: 'warning', icon: '⏰', title: 'OT vencidas', message: s.otOverdue === 1 ? '1 orden de trabajo vencida requiere atención' : `${s.otOverdue} órdenes de trabajo vencidas requieren atención` });
    }
    if (s.overdueInvoices > 0) {
      alerts.push({ level: 'warning', icon: '💵', title: 'Facturas vencidas', message: s.overdueInvoices === 1 ? '1 factura pendiente de cobro' : `${s.overdueInvoices} facturas pendientes de cobro` });
    }
    if (s.lowStockCount > 0) {
      alerts.push({ level: 'warning', icon: '📦', title: 'Stock bajo', message: s.lowStockCount === 1 ? '1 insumo en nivel crítico' : `${s.lowStockCount} insumos en nivel crítico` });
    }
    if (s.hotLeads >= 5) {
      alerts.push({ level: 'info', icon: '🔥', title: 'Leads calientes', message: `${s.hotLeads} leads de alta puntuación esperan atención` });
    }
    if (s.upcomingVisits > 0) {
      alerts.push({ level: 'info', icon: '🛠️', title: 'Visitas próximas', message: s.upcomingVisits === 1 ? '1 visita de mantenimiento en los próximos 30 días' : `${s.upcomingVisits} visitas de mantenimiento en los próximos 30 días` });
    }
    return alerts;
  }

  /** De la cotización al cobro, para que Hoy diga dónde se detiene el negocio. Si falla, Hoy se abre igual. */
  private async cadenaDelNegocio(tenantId: number, now: Date) {
    const tw = companyWhere(tenantId);
    const cotizacion = { ...tw, deletedAt: null } as any;
    const actividad = { ...tw, deletedAt: null } as any;
    const factura = {
      ...tw,
      deletedAt: null,
      type: 'ACCOUNTS_RECEIVABLE',
      isCancelled: false,
      status: { notIn: ['DRAFT', 'CANCELLED', 'CREDITED'] },
    } as any;
    try {
      const [total, borradores, vigentesPorEnviar, enviadas, porDecidir, ganadas, ganadasSinProyecto] = await Promise.all([
        this.prisma.cotizacion.count({ where: cotizacion }),
        this.prisma.cotizacion.count({ where: { ...cotizacion, status: 'DRAFT' } }),
        this.prisma.cotizacion.count({ where: { ...cotizacion, status: 'DRAFT', validUntil: { gte: workDateColumn(now) } } }),
        this.prisma.cotizacion.count({ where: { ...cotizacion, sentAt: { not: null } } }),
        this.prisma.cotizacion.count({ where: { ...cotizacion, status: 'SENT' } }),
        this.prisma.cotizacion.count({ where: { ...cotizacion, status: 'APPROVED' } }),
        this.prisma.cotizacion.count({
          where: { ...cotizacion, status: 'APPROVED', proyectos: { none: { deletedAt: null, status: { not: 'CANCELLED' } } } },
        }),
      ]);
      const [proyectos, facturas, cobrado, actividades, conProyecto, porValidar, enProceso, finalizadas] = await Promise.all([
        this.prisma.operationalProject.count({ where: { ...tw, deletedAt: null, status: { not: 'CANCELLED' } } as any }),
        this.prisma.invoice.count({ where: factura }),
        this.prisma.invoice.aggregate({ where: factura, _sum: { paidAmount: true } }),
        this.prisma.activity.count({ where: actividad }),
        this.prisma.activity.count({ where: { ...actividad, projectId: { not: null } } }),
        this.prisma.activity.count({ where: { ...actividad, estatus: 'Por Validar' } }),
        this.prisma.activity.count({ where: { ...actividad, estatus: 'En Proceso' } }),
        this.prisma.activity.count({ where: { ...actividad, estatus: 'Finalizada' } }),
      ]);
      return {
        cotizaciones: { total, borradores, vigentesPorEnviar, enviadas, porDecidir, ganadas, ganadasSinProyecto },
        proyectos,
        facturas,
        cobrado: Number((cobrado as any)?._sum?.paidAmount ?? 0),
        actividades: { total: actividades, conProyecto, porValidar, enProceso, finalizadas },
      };
    } catch (e) {
      this.logger.warn(`Cadena del negocio: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  }

  private async getTopClientAccounts(companyId: number, limit = 5) {
    const since = new Date();
    since.setMonth(since.getMonth() - 12);

    const projects = await this.prisma.salesProject.findMany({
      where: {
        createdAt: { gte: since },
        opportunity: { companyId },
      },
      select: {
        budget: true,
        costProducts: true,
        costViaticos: true,
        costOperativo: true,
        opportunity: {
          select: {
            clientId: true,
            client: { select: { id: true, name: true } },
          },
        },
      },
    });

    const buckets = new Map<
      number,
      { clientId: number; clientName: string; projects: number; revenue: number; margin: number }
    >();

    for (const p of projects) {
      const client = p.opportunity?.client;
      if (!client) continue;
      const revenue = Number(p.budget);
      const cost =
        Number(p.costProducts) + Number(p.costViaticos) + Number(p.costOperativo);
      const margin = revenue - cost;
      const current = buckets.get(client.id) || {
        clientId: client.id,
        clientName: client.name,
        projects: 0,
        revenue: 0,
        margin: 0,
      };
      current.projects += 1;
      current.revenue += revenue;
      current.margin += margin;
      buckets.set(client.id, current);
    }

    return Array.from(buckets.values())
      .map((v) => ({
        ...v,
        revenue: Math.round(v.revenue * 100) / 100,
        margin: Math.round(v.margin * 100) / 100,
        marginPercent: v.revenue > 0 ? +((v.margin / v.revenue) * 100).toFixed(1) : 0,
      }))
      .sort((a, b) => b.margin - a.margin)
      .slice(0, limit);
  }
}
