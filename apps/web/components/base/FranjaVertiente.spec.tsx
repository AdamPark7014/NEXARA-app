import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAreaActiva } from "@/lib/area-activa";
import { FranjaVertiente } from "./FranjaVertiente";

const SECCIONES = [
  { id: "prospectos", label: "Prospectos", count: 0, href: "/erp/ventas" },
  { id: "ventas", label: "Ventas", count: null },
  { id: "clientes", label: "Clientes finales", count: 12 },
];

function Barra() {
  const a = useAreaActiva();
  return <p data-testid="barra">{a ? `${a.nombre} / ${a.seccion}` : "sin área"}</p>;
}

describe("FranjaVertiente", () => {
  it("dice el área y sus secciones; la cuenta que no se conoce no sale y el cero sí", () => {
    render(<FranjaVertiente clave="comercial" secciones={SECCIONES} activa="clientes" />);
    expect(screen.getByRole("tablist", { name: "Secciones de Comercial" })).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Prospectos0", "Ventas", "Clientes finales12"]);
    expect(screen.getByRole("tab", { selected: true }).textContent).toContain("Clientes finales");
  });

  it("la sección que vive en otra pantalla navega; las demás cambian aquí", () => {
    const elegir = vi.fn();
    render(<FranjaVertiente clave="comercial" secciones={SECCIONES} activa="clientes" onElegir={elegir} />);
    expect(screen.getByRole("tab", { name: /Prospectos/ }).getAttribute("href")).toBe("/erp/ventas");
    fireEvent.click(screen.getByRole("tab", { name: "Ventas" }));
    expect(elegir).toHaveBeenCalledWith("ventas");
    // Tocar la que ya está abierta no recarga nada.
    fireEvent.click(screen.getByRole("tab", { selected: true }));
    expect(elegir).toHaveBeenCalledTimes(1);
  });

  it("le dice a la barra de arriba dónde está la persona, y lo quita al salir", () => {
    const { rerender } = render(
      <>
        <Barra />
        <FranjaVertiente clave="comercial" secciones={SECCIONES} activa="ventas" />
      </>,
    );
    expect(screen.getByTestId("barra").textContent).toBe("Comercial / Ventas");
    rerender(<Barra />);
    expect(screen.getByTestId("barra").textContent).toBe("sin área");
  });
});
