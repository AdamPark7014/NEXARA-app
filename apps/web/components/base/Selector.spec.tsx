import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Field } from "./campos";
import { Selector } from "./Selector";
import { SelectorFecha, leerFecha } from "./SelectorFecha";

function Prueba({ onCambio, opciones = ["Planta", "Temporal", "Honorarios"] }: { onCambio?: (v: string) => void; opciones?: string[] }) {
  const [v, setV] = useState("Planta");
  return (
    <Field label="Contrato">
      <Selector
        value={v}
        onChange={(e) => {
          setV(e.target.value);
          onCambio?.(e.target.value);
        }}
      >
        {opciones.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Selector>
    </Field>
  );
}

describe("Selector", () => {
  it("con buscador, el detalle de la opción se ve, se busca y no entra al campo; «Cerrar» no cambia nada", () => {
    const cambio = vi.fn();
    render(
      <Selector aria-label="Sucursal" value="a" onChange={(e) => cambio(e.target.value)} buscar>
        <option value="a" title="Reforma 1">Centro</option>
        <option value="b" title="Juárez 9">Norte</option>
      </Selector>,
    );
    const control = screen.getByLabelText("Sucursal");
    expect(control.textContent).toBe("Centro");
    fireEvent.click(control);
    fireEvent.change(screen.getByLabelText("Buscar en la lista"), { target: { value: "juarez" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["NorteJuárez 9"]);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(cambio).not.toHaveBeenCalled();
  });

  it("se encuentra por su etiqueta, abre su lista y elige con el ratón", () => {
    const cambio = vi.fn();
    render(<Prueba onCambio={cambio} />);
    const control = screen.getByLabelText("Contrato");
    expect(control.textContent).toBe("Planta");
    fireEvent.click(control);
    expect(screen.getByRole("option", { name: "Planta" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("option", { name: "Temporal" }));
    expect(cambio).toHaveBeenCalledWith("Temporal");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(control);
  });

  it("con teclado: flechas y Enter eligen; Escape cierra sin cerrar la ventana que lo contiene", () => {
    const cambio = vi.fn();
    const afuera = vi.fn();
    document.addEventListener("keydown", afuera);
    render(<Prueba onCambio={cambio} />);
    const control = screen.getByLabelText("Contrato");
    fireEvent.keyDown(control, { key: "ArrowDown" });
    afuera.mockClear();
    fireEvent.keyDown(control, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(afuera).not.toHaveBeenCalled();
    fireEvent.keyDown(control, { key: "ArrowDown" });
    fireEvent.keyDown(control, { key: "ArrowDown" });
    fireEvent.keyDown(control, { key: "Enter" });
    expect(cambio).toHaveBeenLastCalledWith("Temporal");
    fireEvent.keyDown(control, { key: "h" });
    expect(cambio).toHaveBeenLastCalledWith("Honorarios");
    document.removeEventListener("keydown", afuera);
  });

  it("desde un cajón fuera del marco, la lista no se queda dentro del marco (saldría detrás)", () => {
    const { container } = render(<div className="nx-app-shell" />);
    const marco = container.querySelector(".nx-app-shell")!;
    const { unmount } = render(<Prueba />);
    fireEvent.click(screen.getByLabelText("Contrato"));
    expect(marco.contains(screen.getByRole("listbox"))).toBe(false);
    unmount();
    render(<Prueba />, { container: marco as HTMLElement });
    fireEvent.click(screen.getByLabelText("Contrato"));
    expect(marco.contains(screen.getByRole("listbox"))).toBe(true);
  });

  it("con muchas opciones trae buscador que ignora acentos", () => {
    const cambio = vi.fn();
    render(<Prueba onCambio={cambio} opciones={["Planta", "José Núñez", ...Array.from({ length: 12 }, (_, i) => `Persona ${i}`)]} />);
    fireEvent.click(screen.getByLabelText("Contrato"));
    const buscador = screen.getByLabelText("Buscar en la lista");
    expect(document.activeElement).toBe(buscador);
    fireEvent.change(buscador, { target: { value: "nunez" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(buscador, { key: "Enter" });
    expect(cambio).toHaveBeenCalledWith("José Núñez");
  });
});

describe("SelectorFecha", () => {
  function Fecha({ onCambio, ...p }: { onCambio: (v: string) => void; min?: string; inicial?: string }) {
    const [v, setV] = useState(p.inicial ?? "2026-12-24");
    return (
      <SelectorFecha
        aria-label="Inicio"
        min={p.min}
        value={v}
        onChange={(e) => {
          setV(e.target.value);
          onCambio(e.target.value);
        }}
      />
    );
  }

  it("lee lo que la gente escribe y rechaza fechas que no existen", () => {
    expect(leerFecha("5/3/26")).toBe("2026-03-05");
    expect(leerFecha("05-03-2026")).toBe("2026-03-05");
    expect(leerFecha("31/02/2026")).toBeNull();
    expect(leerFecha("mañana")).toBeNull();
  });

  it("elige en el calendario, respeta el mínimo y pasa de mes sin brincarse días", () => {
    const cambio = vi.fn();
    render(<Fecha onCambio={cambio} min="2026-12-20" inicial="2026-12-31" />);
    expect((screen.getByLabelText("Inicio") as HTMLInputElement).value).toBe("31 dic 2026");
    fireEvent.click(screen.getByLabelText("Abrir el calendario"));
    expect((screen.getByLabelText("sábado 19 de diciembre de 2026") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Mes siguiente"));
    fireEvent.click(screen.getByLabelText("Mes siguiente"));
    expect(screen.getByText("febrero 2027")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("lunes 1 de febrero de 2027"));
    expect(cambio).toHaveBeenCalledWith("2027-02-01");
  });

  it("escrita: se guarda al salir; fuera de rango o mal escrita vuelve la anterior; vacía se quita", () => {
    const cambio = vi.fn();
    render(<Fecha onCambio={cambio} min="2026-12-20" />);
    const campo = screen.getByLabelText("Inicio") as HTMLInputElement;
    for (const mala of ["1/1/2026", "xx"]) {
      fireEvent.change(campo, { target: { value: mala } });
      fireEvent.blur(campo);
      expect(campo.value).toBe("24 dic 2026");
    }
    expect(cambio).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "2/1/2027" } });
    fireEvent.blur(campo);
    expect(cambio).toHaveBeenLastCalledWith("2027-01-02");
    fireEvent.change(campo, { target: { value: "" } });
    fireEvent.blur(campo);
    expect(cambio).toHaveBeenLastCalledWith("");
  });
});
