import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import DesactivarCuenta from "./DesactivarCuenta";

const cotizaciones = [
  { id: 11, folio: "COT-011", cliente: "Ánfora", proyecto: "CCTV planta" },
  { id: 12, folio: "COT-012", cliente: null, proyecto: null },
];
const candidatos = [
  { id: 9, nombre: "Luis Aguilar", puesto: "Supervisor General" },
  { id: 3, nombre: "Christian", puesto: "Dirección" },
];

describe("DesactivarCuenta", () => {
  it("pregunta a quién pasan sus cotizaciones abiertas y las enseña", () => {
    render(<DesactivarCuenta open nombre="Daniela" cotizaciones={cotizaciones} candidatos={candidatos} onCancelar={vi.fn()} onConfirmar={vi.fn()} />);
    expect(screen.getByText(/¿A quién pasan sus 2 cotizaciones abiertas\?/)).toBeTruthy();
    expect(screen.getByText(/COT-011/)).toBeTruthy();
    expect(screen.getByText(/Ánfora/)).toBeTruthy();
  });

  it("no deja desactivar sin elegir a quién", () => {
    const onConfirmar = vi.fn();
    render(<DesactivarCuenta open nombre="Daniela" cotizaciones={cotizaciones} candidatos={candidatos} onCancelar={vi.fn()} onConfirmar={onConfirmar} />);
    const boton = screen.getByRole("button", { name: "Pasar y desactivar" }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Pasar y desactivar" }));
    expect(onConfirmar).toHaveBeenCalledWith(9);
  });

  it("con una sola cotización lo dice en singular", () => {
    render(<DesactivarCuenta open nombre="Daniela" cotizaciones={[cotizaciones[0]]} candidatos={candidatos} onCancelar={vi.fn()} onConfirmar={vi.fn()} />);
    expect(screen.getByText(/¿A quién pasa su cotización abierta\?/)).toBeTruthy();
  });

  it("mientras trabaja no se puede tocar dos veces", () => {
    render(<DesactivarCuenta open ocupado nombre="Daniela" cotizaciones={cotizaciones} candidatos={candidatos} onCancelar={vi.fn()} onConfirmar={vi.fn()} />);
    expect((screen.getByRole("combobox") as HTMLSelectElement).disabled).toBe(true);
  });
});
