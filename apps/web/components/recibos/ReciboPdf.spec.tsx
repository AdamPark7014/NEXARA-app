import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/recibos-nomina";
import ReciboPdf from "./ReciboPdf";

// pdf.js no corre en jsdom: el visor es un testigo que dice qué bytes y qué nombre recibió.
vi.mock("@/components/PDFViewer", () => ({
  default: ({ pdfData, fileName }: { pdfData?: Uint8Array; fileName?: string }) => (
    <div data-testid="visor">
      {fileName} · {pdfData?.length ?? 0} bytes
    </div>
  ),
}));
vi.mock("@/lib/recibos-nomina", async () => {
  const real = await vi.importActual<typeof api>("@/lib/recibos-nomina");
  return { ...real, bajarPdfRecibo: vi.fn() };
});
const m = vi.mocked(api);

beforeEach(() => {
  m.bajarPdfRecibo.mockResolvedValue(new Uint8Array([37, 80, 68, 70, 45]));
});
afterEach(() => vi.clearAllMocks());

describe("ReciboPdf", () => {
  it("baja el PDF con la sesión y se lo da al visor con el folio como nombre", async () => {
    render(<ReciboPdf reciboId={4} folio="RN-2026-00004" token="tok" version="PENDIENTE_FIRMA::" />);
    expect(screen.getByRole("status", { name: "Abriendo el recibo" })).toBeInTheDocument();
    expect(await screen.findByTestId("visor")).toHaveTextContent("RN-2026-00004.pdf · 5 bytes");
    expect(m.bajarPdfRecibo).toHaveBeenCalledWith("tok", 4);
  });

  it("si no se puede bajar lo dice y deja reintentar", async () => {
    m.bajarPdfRecibo.mockRejectedValueOnce(new api.ErrorDeRecibos("Ese recibo no es tuyo", 403));
    render(<ReciboPdf reciboId={4} folio="RN-2026-00004" token="tok" version="v1" />);
    expect(await screen.findByText("Ese recibo no es tuyo")).toBeInTheDocument();
    expect(screen.queryByTestId("visor")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByTestId("visor")).toBeInTheDocument();
    expect(m.bajarPdfRecibo).toHaveBeenCalledTimes(2);
  });

  it("cuando el recibo cambia de estado (al firmar el PDF se regenera) lo vuelve a bajar", async () => {
    const { rerender } = render(<ReciboPdf reciboId={4} folio="RN-2026-00004" token="tok" version="PENDIENTE_FIRMA::" />);
    await screen.findByTestId("visor");
    rerender(<ReciboPdf reciboId={4} folio="RN-2026-00004" token="tok" version="FIRMADO:2026-12-20T16:00:00Z:" />);
    await screen.findByTestId("visor");
    expect(m.bajarPdfRecibo).toHaveBeenCalledTimes(2);
  });
});
