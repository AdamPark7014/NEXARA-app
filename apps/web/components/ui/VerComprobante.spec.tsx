import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-base", () => ({ getApiAssetOrigin: () => "https://api.prueba.test" }));
vi.mock("next/dynamic", () => ({ default: () => ({ pdfUrl }: { pdfUrl: string }) => <div data-testid="pdf">{pdfUrl}</div> }));

import VerComprobante, { urlDeComprobante } from "./VerComprobante";

describe("VerComprobante", () => {
  it("abre la foto dentro de la página, con acercar", () => {
    render(<VerComprobante archivos={["/uploads/viatico-tickets/a"]} titulo="La Fonda">Ver foto</VerComprobante>);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver foto" }));
    expect(screen.getByRole("img", { name: "La Fonda" }).getAttribute("src")).toBe("https://api.prueba.test/uploads/viatico-tickets/a");
    fireEvent.click(screen.getByRole("button", { name: "Acercar" }));
    expect(screen.getByRole("button", { name: "Ver completo" })).toBeTruthy();
  });

  it("un PDF va al visor de PDF y se pasa de un papel a otro", () => {
    render(<VerComprobante archivos={["/uploads/viatico-tickets/a", "/uploads/viatico-tickets/b.pdf"]} titulo="Hotel">Ver los 2 papeles</VerComprobante>);
    fireEvent.click(screen.getByRole("button", { name: "Ver los 2 papeles" }));
    expect(screen.getByText("Papel 1 de 2 del mismo gasto")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Papel siguiente" }));
    expect(screen.getByTestId("pdf").textContent).toBe("https://api.prueba.test/uploads/viatico-tickets/b.pdf");
  });

  it("si la foto no abre, lo dice", () => {
    render(<VerComprobante archivos={["/uploads/viatico-tickets/a"]} titulo="La Fonda">Ver foto</VerComprobante>);
    fireEvent.click(screen.getByRole("button", { name: "Ver foto" }));
    fireEvent.error(screen.getByRole("img", { name: "La Fonda" }));
    expect(screen.getByText("No se pudo abrir la foto")).toBeTruthy();
  });

  it("una liga de fuera se sigue abriendo aparte y sin archivo no hay botón", () => {
    const { container, rerender } = render(<VerComprobante archivos={["https://drive.example.com/x"]} titulo="x">Ver</VerComprobante>);
    expect(screen.getByRole("link", { name: "Ver" }).getAttribute("href")).toBe("https://drive.example.com/x");
    rerender(<VerComprobante archivos={[null, ""]} titulo="x">Ver</VerComprobante>);
    expect(container.innerHTML).toBe("");
    // Otro sitio que empieza igual no cuenta como propio.
    expect(urlDeComprobante("https://api.prueba.test.malo.com/uploads/x")).toBeNull();
  });
});
