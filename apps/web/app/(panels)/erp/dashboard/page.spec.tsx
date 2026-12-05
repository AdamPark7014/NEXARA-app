import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Hoy (`/erp/dashboard`): las cifras de caja, por cobrar y por pagar salen de `accounting/dinero`, igual que en
 * contabilidad. Sin permiso de contabilidad ni se piden ni se muestran (ni el «Por cobrar» que antes salía del
 * resumen ejecutivo).
 */

let usuario: Record<string, unknown> = { id: 7, nombre: "Valeria Montes", email: "v@nexara.com.mx", roleKey: "ceo", token: "tok" };
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: usuario, token: "tok" }) }));
vi.mock("@/lib/use-hidden-modules", () => ({ useHiddenModuleIds: () => ({ hidden: new Set<string>() }) }));
vi.mock("@/lib/workflow-api", async (original) => ({ ...(await original<typeof import("@/lib/workflow-api")>()), listMyPendingApprovals: vi.fn(async () => []) }));

const exec = {
  generatedAt: "2026-12-04T15:00:00.000Z",
  headlineKpis: { revenueMtd: 500_000, revenuePrevMonth: 400_000, revenueMoMChange: 25, revenueYtd: 5_000_000, wonOppsMtd: 2, pipelineValue: 900_000, pipelineCount: 4, cashOnHand: 1, arOutstanding: 999_999, apOutstanding: 1, workingCapital: 1 },
  sales: { hotLeads: 1, tendersOpen: 1, tendersWon: 0 },
  operations: { activeProjects: 3, otOpen: 5, otOverdue: 1, otCompletedMtd: 2, ticketsOpen: 1, ticketsClosedMtd: 1 },
  finance: { invoicedMtd: 1, invoicesCountMtd: 1, overdueInvoices: 2 },
  maintenance: { activeContracts: 1, upcomingVisits: 1 },
  procurement: { pendingRequisitions: 1, pendingPOs: 1, lowStockItems: 0 },
  clientsCount: 10,
  teamSize: 12,
  topSellers: [],
  projectTypeBreakdown: [],
  alerts: [],
};
vi.mock("@/lib/executive-api", async (original) => ({ ...(await original<typeof import("@/lib/executive-api")>()), fetchExecutiveDashboard: vi.fn(async () => exec) }));

const dineroApi = vi.hoisted(() => ({ cargarDinero: vi.fn() }));
vi.mock("@/lib/dinero-api", async (original) => ({ ...(await original<typeof import("@/lib/dinero-api")>()), ...dineroApi }));

const DINERO = {
  hoy: "2026-12-04",
  caja: { total: 120_000, cuentas: [{ id: 1, nombre: "BBVA", saldo: 120_000, moneda: "MXN" }] },
  porCobrar: 80_000,
  porPagar: { proveedores: 30_000, nomina: 0, gastos: 0, viaticos: 0, total: 30_000 },
  capitalDeTrabajo: 170_000,
  flujo13: [],
  alerta: null,
};

import ErpDashboardPage from "./page";

beforeEach(() => {
  dineroApi.cargarDinero.mockReset();
  usuario = { id: 7, nombre: "Valeria Montes", email: "v@nexara.com.mx", roleKey: "ceo", token: "tok" };
});
afterEach(cleanup);

describe("Hoy · dinero", () => {
  it("con permiso de contabilidad: caja, por cobrar y por pagar de accounting/dinero (no los del resumen ejecutivo)", async () => {
    usuario = { ...usuario, permissions: ["contabilidad.view"] };
    dineroApi.cargarDinero.mockResolvedValue(DINERO);
    render(<ErpDashboardPage />);
    await waitFor(() => expect(screen.getByText("Caja")).toBeTruthy());
    expect(screen.getByText("Por cobrar")).toBeTruthy();
    expect(screen.getByText("Por pagar")).toBeTruthy();
    expect(screen.getByText("2 facturas vencidas")).toBeTruthy();
    // el 999,999 del resumen ejecutivo ya no es la cifra de por cobrar
    expect(screen.queryByText(/999/)).toBeNull();
    expect(dineroApi.cargarDinero).toHaveBeenCalledTimes(1);
  });

  it("sin permiso de contabilidad: no se pide y no hay ni Caja, ni Por cobrar ni Por pagar", async () => {
    render(<ErpDashboardPage />);
    await waitFor(() => expect(screen.getByText("Ingresos del mes")).toBeTruthy());
    expect(dineroApi.cargarDinero).not.toHaveBeenCalled();
    expect(screen.queryByText("Caja")).toBeNull();
    expect(screen.queryByText("Por cobrar")).toBeNull();
    expect(screen.queryByText("Por pagar")).toBeNull();
    // lo demás del tablero sigue
    expect(screen.getByText("Proyectos en campo")).toBeTruthy();
  });

  it("si la API niega el dinero (403) el tablero queda sin esas tres cifras", async () => {
    usuario = { ...usuario, permissions: ["accounting.view"] };
    dineroApi.cargarDinero.mockRejectedValue(Object.assign(new Error(JSON.stringify({ statusCode: 403 })), { status: 403 }));
    render(<ErpDashboardPage />);
    await waitFor(() => expect(dineroApi.cargarDinero).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("Ingresos del mes")).toBeTruthy());
    expect(screen.queryByText("Caja")).toBeNull();
    expect(screen.queryByText("Por cobrar")).toBeNull();
  });
});
