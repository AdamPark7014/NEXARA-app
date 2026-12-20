import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DetalleRenglon from "./DetalleRenglon";
import { renglonVacio, type RenglonFormato } from "@/lib/formatos-actividad";

function Ejemplo({ inicial }: { inicial: RenglonFormato }) {
  const [r, setR] = useState(inicial);
  return (
    <>
      <DetalleRenglon renglon={r} onCambio={(c) => setR((x) => ({ ...x, ...c }))} id="r0" minutos={{ unidad: null }} />
      <output data-testid="estado">{JSON.stringify({ tipo: r.tipo, tipoClave: r.tipoClave ?? null, sistema: r.sistema ?? null })}</output>
    </>
  );
}

const estado = () => JSON.parse(screen.getByTestId("estado").textContent ?? "{}");

describe("renglón de un formato: «Otro» y sistema (20-12-2026)", () => {
  it("«Otro…» en el tipo abre el nombre libre y guarda «Otro: texto»", () => {
    render(<Ejemplo inicial={{ ...renglonVacio(), tipo: "Instalación", tipoClave: "proyectos.instalacion" }} />);
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "tarea:__otro__" } });
    fireEvent.change(screen.getByLabelText("¿Qué tarea es?"), { target: { value: "Pintar rack" } });
    expect(estado()).toMatchObject({ tipo: "Otro: Pintar rack", tipoClave: null });
  });

  it("cambiar el tipo suelta el tipo del catálogo con el que nació el renglón", () => {
    render(<Ejemplo inicial={{ ...renglonVacio(), tipo: "Instalación", tipoClave: "proyectos.instalacion" }} />);
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "tarea:Levantamiento" } });
    expect(estado()).toMatchObject({ tipo: "Levantamiento", tipoClave: null });
  });

  it("un «Otro» que ya traía el renglón se ve en el campo", () => {
    render(<Ejemplo inicial={{ ...renglonVacio(), tipo: "Otro: Pruebas y puesta en marcha" }} />);
    expect((screen.getByLabelText("¿Qué tarea es?") as HTMLInputElement).value).toBe("Pruebas y puesta en marcha");
  });

  it("el sistema se elige de la lista o se escribe como «Otro…»", () => {
    render(<Ejemplo inicial={renglonVacio()} />);
    fireEvent.change(screen.getByLabelText(/^Sistema/), { target: { value: "Cámaras (CCTV)" } });
    expect(estado().sistema).toBe("Cámaras (CCTV)");
    fireEvent.change(screen.getByLabelText(/^Sistema/), { target: { value: "__otro__" } });
    fireEvent.change(screen.getByLabelText("¿Qué sistema es?"), { target: { value: "Cercas" } });
    expect(estado().sistema).toBe("Otro: Cercas");
    fireEvent.change(screen.getByLabelText(/^Sistema/), { target: { value: "" } });
    expect(estado().sistema).toBeNull();
  });
});
