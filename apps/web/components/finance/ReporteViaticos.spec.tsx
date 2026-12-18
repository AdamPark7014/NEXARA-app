import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchReporteViaticos: vi.fn() }));
vi.mock("@/lib/gestion-viaticos-api", async (orig) => ({ ...(await orig<object>()), ...api }));

import ReporteViaticos, { mesAnterior, nombreMes } from "./ReporteViaticos";

const tot = (o: Record<string, number> = {}) => ({
  viaticos: 2, solicitado: 1470, aprobado: 1470, noAprobado: 0, enTramite: 0, comprobado: 680, enRevision: 0,
  porComprobar: 790, excedente: 0, porcentaje: 46, ...o,
});

describe("ReporteViaticos", () => {
  beforeEach(() => api.fetchReporteViaticos.mockReset());

  it("enseña el versus del mes y filtra por persona", async () => {
    api.fetchReporteViaticos.mockResolvedValue({
      desde: "2026-12-01", hasta: "2026-12-31", totales: tot(),
      personas: [{ usuarioId: 7, nombre: "Antonio", ...tot() }], meses: [{ mes: "2026-12", ...tot() }],
    });
    render(<ReporteViaticos token="t" />);
    expect(await screen.findByText("Falta comprobar o devolver")).toBeTruthy();
    expect(screen.getAllByText(/790\.00/).length).toBeGreaterThan(0);
    expect(api.fetchReporteViaticos).toHaveBeenCalledWith("t", expect.objectContaining({ mes: expect.stringMatching(/^\d{4}-\d{2}$/) }));
    fireEvent.click(screen.getByRole("button", { name: "Antonio" }));
    await waitFor(() => expect(api.fetchReporteViaticos).toHaveBeenLastCalledWith("t", expect.objectContaining({ usuarioId: 7 })));
  });

  it("por fechas manda desde y hasta", async () => {
    api.fetchReporteViaticos.mockResolvedValue({ desde: "x", hasta: "y", totales: tot({ viaticos: 0, aprobado: 0 }), personas: [], meses: [] });
    render(<ReporteViaticos token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Por fechas" }));
    await waitFor(() => expect(api.fetchReporteViaticos).toHaveBeenLastCalledWith("t", expect.objectContaining({ desde: expect.any(String), hasta: expect.any(String) })));
    expect(await screen.findByText(/No hay viáticos solicitados/)).toBeTruthy();
  });

  it("nombres de mes", () => {
    expect(nombreMes("2026-12")).toBe("dic 2026");
    expect(mesAnterior("2026-01")).toBe("2025-12");
  });
});
