import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ParaCerrar from "./ParaCerrar";

describe("ParaCerrar", () => {
  it("enseña lo que falta para cerrar, marca lo listo y lleva a la pestaña de cada cosa", () => {
    const irA = vi.fn();
    render(
      <ParaCerrar
        irA={irA}
        entrada={{
          requirements: [{ id: 1, titulo: "Capacitación al cliente", status: "PENDIENTE" }],
          documents: [],
          resumen: { avance: { total: 2, cerradas: 2, abiertas: 0 } },
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Para cerrar el proyecto" })).toBeTruthy();
    expect(screen.getByText("1 de 3 · no se puede cerrar con pendientes")).toBeTruthy();
    const listo = screen.getByRole("button", { name: /Todas las actividades cerradas/ });
    expect(listo.getAttribute("data-hecho")).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /Acta de entrega firmada/ }));
    expect(irA).toHaveBeenCalledWith("documentos");
    fireEvent.click(screen.getByRole("button", { name: /Capacitación al cliente/ }));
    expect(irA).toHaveBeenCalledWith("requerimientos");
  });
});
