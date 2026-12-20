import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchNoCumplidasPorReprogramar: vi.fn(),
  reprogramarNoCumplidasEnLote: vi.fn(),
}));
vi.mock("@/lib/ops-activities-api", () => api);

import NoCumplidasPorReprogramar, { cuando } from "./NoCumplidasPorReprogramar";

const items = [
  {
    id: 11,
    titulo: "Revisar cámaras Plaza Dorada",
    fecha: "2026-12-18T16:30:00.000Z",
    responsable: { id: 20, nombre: "Erick Ruiz", avatarUrl: null },
    causa: "CIERRE_JORNADA",
    causaEtiqueta: "Cierre de jornada sin entregar",
    registradoAt: "2026-12-19T01:00:00.000Z",
    fechaSugerida: "2026-12-21T16:30:00.000Z",
  },
  {
    id: 12,
    titulo: "Cableado IPADE día 2",
    fecha: "2026-12-18T15:00:00.000Z",
    responsable: { id: 21, nombre: "Oscar Muñoz", avatarUrl: null },
    causa: "MANUAL",
    causaEtiqueta: "Falta de material",
    registradoAt: "2026-12-19T01:00:00.000Z",
    fechaSugerida: "2026-12-21T15:00:00.000Z",
  },
];

describe("No cumplidas por reprogramar", () => {
  beforeEach(() => {
    api.fetchNoCumplidasPorReprogramar.mockReset();
    api.reprogramarNoCumplidasEnLote.mockReset();
  });

  it("sin no cumplidas no pinta nada", async () => {
    api.fetchNoCumplidasPorReprogramar.mockResolvedValue({ dias: 14, total: 0, items: [] });
    const { container } = render(<NoCumplidasPorReprogramar token="t" />);
    await waitFor(() => expect(api.fetchNoCumplidasPorReprogramar).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("elige varias, pide motivo y reprograma en lote; avisa las que fallaron", async () => {
    api.fetchNoCumplidasPorReprogramar
      .mockResolvedValueOnce({ dias: 14, total: 2, items })
      .mockResolvedValueOnce({ dias: 14, total: 1, items: [items[1]] });
    api.reprogramarNoCumplidasEnLote.mockResolvedValue({
      reprogramadas: 1,
      fallidas: 1,
      resultados: [
        { id: 11, ok: true, fecha: "2026-12-21T16:30:00.000Z" },
        { id: 12, ok: false, error: "Solo los superiores…" },
      ],
    });
    render(<NoCumplidasPorReprogramar token="t" />);
    await screen.findByText("Revisar cámaras Plaza Dorada");
    expect(screen.getByRole("button", { name: "Reprogramar" })).toBeDisabled();

    fireEvent.click(screen.getByLabelText("Elegir todas"));
    fireEvent.click(screen.getByRole("button", { name: "Reprogramar (2)" }));
    const motivo = await screen.findByRole("textbox", { name: /motivo/i });
    fireEvent.change(motivo, { target: { value: "Se cruzó con la urgencia de IPADE" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Reprogramar" }).at(-1)!);

    await waitFor(() =>
      expect(api.reprogramarNoCumplidasEnLote).toHaveBeenCalledWith("t", [11, 12], "Se cruzó con la urgencia de IPADE", undefined),
    );
    expect(await screen.findByText(/Se reprogramaron 1\. No se pudieron 1: Cableado IPADE día 2/)).toBeInTheDocument();
  });

  it("la fecha se lee en la hora de la empresa", () => {
    expect(cuando("2026-12-21T16:30:00.000Z")).toMatch(/21/);
    expect(cuando("2026-12-21T16:30:00.000Z")).toMatch(/10:30/);
    expect(cuando(null)).toBe("sin fecha");
  });
});
