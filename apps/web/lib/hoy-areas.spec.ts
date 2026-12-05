import { describe, expect, it } from "vitest";
import type { ExecutiveDashboard } from "@/lib/executive-api";
import { areasDeHoy } from "./hoy-areas";

const base = (o: Partial<ExecutiveDashboard> = {}): ExecutiveDashboard =>
  ({
    generatedAt: "2026-12-04T15:00:00.000Z",
    headlineKpis: { revenueMtd: 0, revenuePrevMonth: 0, revenueMoMChange: 0, revenueYtd: 0, wonOppsMtd: 0, pipelineValue: 0, pipelineCount: 0, cashOnHand: 0, arOutstanding: 0, apOutstanding: 0, workingCapital: 0 },
    sales: { hotLeads: 0, tendersOpen: 0, tendersWon: 0 },
    operations: { activeProjects: 0, otOpen: 0, otOverdue: 0, otCompletedMtd: 0, ticketsOpen: 0, ticketsClosedMtd: 0 },
    finance: { invoicedMtd: 0, invoicesCountMtd: 0, overdueInvoices: 0 },
    maintenance: { activeContracts: 0, upcomingVisits: 0 },
    procurement: { pendingRequisitions: 0, pendingPOs: 0, lowStockItems: 0 },
    clientsCount: 0,
    teamSize: 0,
    topSellers: [],
    projectTypeBreakdown: [],
    alerts: [],
    ...o,
  }) as ExecutiveDashboard;

const nivel = (e: ExecutiveDashboard, p: number | null = null) => Object.fromEntries(areasDeHoy(e, p).map((a) => [a.clave, a.nivel]));

describe("Por área (Hoy)", () => {
  it("con todo en ceros no inventa salud: dice que no hay movimiento (compras queda en orden)", () => {
    expect(nivel(base())).toEqual({ ventas: "sin-movimiento", operacion: "sin-movimiento", finanzas: "sin-movimiento", compras: "bien", soporte: "sin-movimiento" });
    expect(areasDeHoy(base(), null)[0]!.nota).toBe("Sin oportunidades activas");
  });

  it("solo sube de nivel con una señal real (vencido, bajo mínimo, caída)", () => {
    const e = base({
      headlineKpis: { ...base().headlineKpis, revenueMtd: 10, pipelineCount: 4, revenueMoMChange: -25 },
      operations: { ...base().operations, activeProjects: 3, otOpen: 5, otOverdue: 7, ticketsOpen: 2 },
      finance: { invoicedMtd: 1, invoicesCountMtd: 2, overdueInvoices: 3 },
      procurement: { pendingRequisitions: 0, pendingPOs: 1, lowStockItems: 5 },
      maintenance: { activeContracts: 1, upcomingVisits: 0 },
    });
    expect(nivel(e, 5000)).toEqual({ ventas: "vigilar", operacion: "atender", finanzas: "vigilar", compras: "atender", soporte: "bien" });
    const notas = Object.fromEntries(areasDeHoy(e, 5000).map((a) => [a.clave, a.nota]));
    expect(notas.operacion).toBe("7 órdenes de trabajo vencidas · 3 proyectos activos");
    expect(notas.finanzas).toContain("3 facturas vencidas");
  });

  it("sin permiso de contabilidad la nota de Finanzas no dice cuánto hay por cobrar", () => {
    const e = base({ finance: { invoicedMtd: 1, invoicesCountMtd: 2, overdueInvoices: 0 } });
    expect(areasDeHoy(e, null).find((a) => a.clave === "finanzas")!.nota).toBe("Sin facturas este mes");
    expect(areasDeHoy(e, 0).find((a) => a.clave === "finanzas")!.nota).toBe("Cobranza al día");
  });
});
