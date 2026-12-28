import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import DetalleCajon from "./DetalleCajon";

describe("detalle de un renglón sin página propia", () => {
  it("enseña los datos que hay y calla los vacíos", () => {
    render(<DetalleCajon titulo="Gasolina" datos={[["Monto", "$500.00"], ["Nota", null], ["Folio", ""], ["Partidas", 0]]} onCerrar={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Gasolina" })).toBeInTheDocument();
    expect(screen.getByText("$500.00")).toBeInTheDocument();
    expect(screen.getByText("Partidas")).toBeInTheDocument();
    expect(screen.queryByText("Nota")).toBeNull();
    expect(screen.queryByText("Folio")).toBeNull();
  });

  it("al tocar una acción la hace y se cierra", () => {
    const hacer = vi.fn();
    const cerrar = vi.fn();
    render(<DetalleCajon titulo="Gasolina" datos={[]} acciones={<button onClick={hacer}>Aprobar</button>} onCerrar={cerrar} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprobar" }));
    expect(hacer).toHaveBeenCalledTimes(1);
    expect(cerrar).toHaveBeenCalledTimes(1);
  });
});
