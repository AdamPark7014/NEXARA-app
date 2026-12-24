import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

import CierresPage from "./page";

const periodo = (cerrado: boolean) => ({ id: 3, name: "Noviembre 2026", startDate: "2026-11-01", endDate: "2026-11-30", isClosed: cerrado, closedAt: cerrado ? "2026-12-05T18:00:00.000Z" : null });
const verificacion = (cerrado: boolean) => ({
  periodo: { id: 3, nombre: "Noviembre 2026", inicio: "2026-11-01", fin: "2026-11-30", cerrado, cerradoEl: cerrado ? "2026-12-05T18:00:00.000Z" : null },
  items: [],
  bloqueantes: 0,
  advertencias: 0,
  puedeCerrar: !cerrado,
  requiereJustificacion: false,
  proteccion: { activa: true, detalle: "", bloqueado: [], noBloqueado: [] },
  generadoEl: "2026-12-24T12:00:00.000Z",
});
let cerrado = true;
const CIERRA = ["accounting.view", "accounting.manage", "accounting.close_period"];

describe("Cierres de periodo", () => {
  beforeEach(() => {
    cerrado = true;
    quien.user = { token: "t", email: "", permissions: CIERRA };
    avisos.success.mockReset();
    erpFetch.mockReset().mockImplementation(async (ruta: string, _t: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        cerrado = ruta.endsWith("/cerrar");
        return {};
      }
      return ruta.endsWith("/checklist") ? verificacion(cerrado) : [periodo(cerrado)];
    });
  });

  it("un mes cerrado antes de tiempo se reabre aquí, diciendo por qué", async () => {
    render(<CierresPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver verificación" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reabrir periodo" }));
    const dialogo = await screen.findByRole("dialog", { name: "Reabrir Noviembre 2026" });
    fireEvent.change(within(dialogo).getByRole("textbox"), { target: { value: "Faltaba la nómina de la última semana." } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Reabrir periodo" }));
    await waitFor(() => expect(avisos.success).toHaveBeenCalledWith("Noviembre 2026 quedó abierto"));
    const post = erpFetch.mock.calls.find((c) => c[2]?.method === "POST")!;
    expect(post[0]).toBe("accounting/workspace/cierres/3/reabrir");
    expect(JSON.parse(String(post[2]?.body))).toEqual({ motivo: "Faltaba la nómina de la última semana." });
    expect(await screen.findByRole("button", { name: "Cerrar periodo" })).toBeInTheDocument();
  });

  it("quien solo consulta ve la verificación, sin un botón que el servidor le va a negar", async () => {
    quien.user = { token: "t", email: "", permissions: ["accounting.view", "accounting.manage"] };
    render(<CierresPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver verificación" }));
    expect(await screen.findByText(/Lo reabre quien lleva la contabilidad/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reabrir periodo" })).toBeNull();

    cerrado = false;
    fireEvent.click(screen.getByRole("button", { name: "Ver verificación" }));
    expect(await screen.findByText(/Lo cierra quien lleva la contabilidad/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cerrar periodo" })).toBeNull();
  });
});
