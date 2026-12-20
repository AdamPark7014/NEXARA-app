import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SistemaCampo from "./SistemaCampo";
import { SISTEMAS_RESPALDO } from "@/lib/sistemas-actividad";

function Ejemplo({ inicial = "", intentado = false, sistemas }: { inicial?: string; intentado?: boolean; sistemas?: string[] }) {
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <SistemaCampo id="sis" value={valor} onChange={setValor} intentado={intentado} sistemas={sistemas} />
      <output data-testid="valor">{valor}</output>
    </>
  );
}

describe("«Sistema» (Adam, 20-12-2026)", () => {
  it("ofrece los ocho de la lista, «Sin sistema» y «Otro…»", () => {
    render(<Ejemplo />);
    const opciones = screen.getAllByRole("option").map((o) => o.textContent);
    expect(opciones).toEqual(["Sin sistema", ...SISTEMAS_RESPALDO, "Otro…"]);
  });

  it("usa la lista que manda la API cuando la hay", () => {
    render(<Ejemplo sistemas={["Cámaras (CCTV)", "Cercas"]} />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Sin sistema", "Cámaras (CCTV)", "Cercas", "Otro…"]);
  });

  it("elegir uno de la lista no pide escribir nada", () => {
    render(<Ejemplo />);
    fireEvent.change(screen.getByLabelText(/^Sistema/), { target: { value: "Control de acceso" } });
    expect(screen.getByTestId("valor").textContent).toBe("Control de acceso");
    expect(screen.queryByLabelText("¿Qué sistema es?")).toBeNull();
  });

  it("«Otro…» abre el campo para escribir cuál y guarda «Otro: texto»", () => {
    render(<Ejemplo />);
    fireEvent.change(screen.getByLabelText(/^Sistema/), { target: { value: "__otro__" } });
    const campo = screen.getByLabelText("¿Qué sistema es?");
    fireEvent.change(campo, { target: { value: "Cercas eléctricas" } });
    expect(screen.getByTestId("valor").textContent).toBe("Otro: Cercas eléctricas");
  });

  it("un «Otro» corto avisa; con 3 letras ya no", () => {
    render(<Ejemplo inicial="Otro: ab" />);
    expect(screen.getByText(/al menos 3 caracteres/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("¿Qué sistema es?"), { target: { value: "abc" } });
    expect(screen.queryByText(/al menos 3 caracteres/)).toBeNull();
  });

  it("un «Otro» vacío solo avisa después de intentar guardar", () => {
    const { rerender } = render(<Ejemplo inicial="Otro: " />);
    expect(screen.queryByText(/al menos 3 caracteres/)).toBeNull();
    rerender(<Ejemplo inicial="Otro: " intentado />);
    expect(screen.getByText(/al menos 3 caracteres/)).toBeTruthy();
  });

  it("un sistema que ya traía la actividad y no está en la lista se lee como «Otro»", () => {
    render(<Ejemplo inicial="Otro: Pantallas LED" />);
    expect((screen.getByLabelText("¿Qué sistema es?") as HTMLInputElement).value).toBe("Pantallas LED");
  });

  it("«Sin sistema» lo quita", () => {
    render(<Ejemplo inicial="Red y cableado" />);
    fireEvent.change(screen.getByLabelText(/^Sistema/), { target: { value: "" } });
    expect(screen.getByTestId("valor").textContent).toBe("");
  });
});
