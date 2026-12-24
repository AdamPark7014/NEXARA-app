import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { erpFetch, quien, avisos } = vi.hoisted(() => ({
  erpFetch: vi.fn(),
  quien: { user: { token: "t", email: "", permissions: [] as string[] } },
  avisos: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: quien.user, token: "t", isContextReady: true }) }));
vi.mock("@/lib/erp-api", async (real) => ({ ...(await real<typeof import("@/lib/erp-api")>()), erpFetch }));
vi.mock("@/components/Toast", () => ({ toast: avisos }));
vi.mock("@/components/mesa-contable/MesaPagina", () => ({ MesaPagina: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import ConciliacionPage from "./page";

const candidato = { id: 11, tipo: "INVOICE", folio: "F-1182", fecha: "2026-12-18", vencimiento: "2026-12-18", monto: 186000, sentido: "IN", contraparte: "IPADE", contraparteRfc: null, proyecto: null, facturaId: 11, factura: "F-1182", score: 95, razones: ["mismo importe"], diferenciaMonto: 0, diferenciaDias: 0 };
const movimiento = (cuadrado: boolean) => ({
  id: 5, fecha: "2026-12-18", monto: 186000, esCargo: false, descripcion: "SPEI RECIBIDO", referencia: null, speiTrackingKey: null, concepto: null, contraparte: "IPADE", contraparteRfc: null,
  estado: cuadrado ? "CONCILIADO" : "SUGERENCIA_ALTA",
  conciliacion: cuadrado ? { id: 1, estado: "MATCHED", montoConciliado: 186000, notas: null, conciliadoEn: "2026-12-19T12:00:00Z", conciliadoPor: null } : null,
  candidatos: cuadrado ? [] : [candidato],
});
let cuadrado = true;
const respuesta = () => ({
  cuentas: [{ id: 2, nombre: "Operativa", banco: "Banorte", moneda: "MXN", saldo: 1000 }],
  cuentaSeleccionada: 2,
  cuenta: { id: 2, nombre: "Operativa", banco: "Banorte", moneda: "MXN" },
  rango: { from: null, to: null },
  parametros: { toleranciaMonto: 1, toleranciaPorcentaje: 0.005, ventanaDias: 5, scoreAlto: 80 },
  resumen: { total: 1, conciliados: cuadrado ? 1 : 0, sugerenciaAlta: cuadrado ? 0 : 1, sugerenciaMultiple: 0, discrepancias: 0, pendientes: 0, sugeridos: cuadrado ? 0 : 1 },
  movimientos: [movimiento(cuadrado)],
});

describe("Cuadrar el banco", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/erp/contabilidad/conciliacion");
    cuadrado = true;
    quien.user = { token: "t", email: "", permissions: ["banking.view", "banking.reconcile"] };
    avisos.success.mockReset();
    erpFetch.mockReset().mockImplementation(async (ruta: string, _t: string, init?: RequestInit) => {
      if (init?.method !== "POST") return respuesta();
      cuadrado = ruta.endsWith("/aplicar");
      return cuadrado ? {} : { movimientoId: 5, pago: { folio: "F-1182", importe: 186000, esCobro: true } };
    });
  });

  it("deshace un cuadre equivocado y dice que también quitó el cobro", async () => {
    render(<ConciliacionPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(avisos.success).toHaveBeenCalledWith(expect.stringMatching(/se quitó el cobro de .*186,000.* de F-1182/)));
    expect(erpFetch.mock.calls.some((c) => c[0] === "accounting/workspace/conciliacion/5/deshacer")).toBe(true);
  });

  it("la tolerancia se lee como porcentaje, no como fracción", async () => {
    // Sale al explicar por qué un movimiento no tiene con qué cuadrarse.
    erpFetch.mockResolvedValue({ ...respuesta(), movimientos: [{ ...movimiento(false), estado: "PENDIENTE", candidatos: [] }] });
    const { container } = render(<ConciliacionPage />);
    await waitFor(() => expect(container.textContent).toMatch(/±\s*0\.5%/));
    expect(container.textContent).not.toContain("0.005%");
  });

  it("quien solo ve el banco no tiene botones que el servidor le va a negar", async () => {
    quien.user = { token: "t", email: "", permissions: ["banking.view"] };
    render(<ConciliacionPage />);
    expect((await screen.findAllByText("SPEI RECIBIDO")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  });
});
