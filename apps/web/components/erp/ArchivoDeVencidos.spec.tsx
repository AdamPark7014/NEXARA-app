import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ArchivoDeVencidos from "./ArchivoDeVencidos";

// Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… se pueden reactivar… que los puedas ver».
describe("Archivo de lo vencido", () => {
  const base = { titulo: "Archivo de proyectos", explicacion: "x", volverHref: "/erp/proyectos", volverTexto: "Volver", vacio: "Vacío" };

  it("se ve y reactivar lo saca de la lista", async () => {
    const reactivar = vi.fn().mockResolvedValue("NEX-1 regresó a Cotizaciones como borrador.");
    render(<ArchivoDeVencidos {...base} cargar={async () => [{ id: 1, titulo: "NEX-1 · IPADE", detalle: "Vencida", href: "/erp/cotizaciones/1" }]} reactivar={reactivar} />);
    expect(await screen.findByRole("link", { name: "NEX-1 · IPADE" })).toHaveAttribute("href", "/erp/cotizaciones/1");
    await userEvent.click(screen.getByRole("button", { name: "Reactivar" }));
    expect(await screen.findByText(/regresó a Cotizaciones/)).toBeInTheDocument();
    expect(reactivar).toHaveBeenCalledWith(1, undefined);
    expect(screen.queryByRole("link", { name: "NEX-1 · IPADE" })).toBeNull();
  });

  it("si su fecha de fin ya pasó, pide la nueva antes de reactivar", async () => {
    const reactivar = vi.fn().mockResolvedValue("«CCTV Tox» regresó a Proyectos.");
    render(<ArchivoDeVencidos {...base} cargar={async () => [{ id: 7, titulo: "CCTV Tox", detalle: "Planeado", href: "/erp/proyectos/7", vencioFin: true }]} reactivar={reactivar} />);
    await userEvent.click(await screen.findByRole("button", { name: "Reactivar" }));
    expect(reactivar).not.toHaveBeenCalled();
    const fecha = screen.getByLabelText("Nueva fecha de fin");
    expect(screen.getByRole("button", { name: "Reactivar" })).toBeDisabled();
    await userEvent.type(fecha, "2027-01-31");
    await userEvent.click(screen.getByRole("button", { name: "Reactivar" }));
    await waitFor(() => expect(reactivar).toHaveBeenCalledWith(7, "2027-01-31"));
  });
});
