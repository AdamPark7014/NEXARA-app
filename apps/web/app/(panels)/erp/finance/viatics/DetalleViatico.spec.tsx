import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import DetalleViatico from "./DetalleViatico";

const v = {
  id: 9,
  motivo: "Viaje a Tlaxcala · 2 días",
  montoSolicitado: 2400,
  estatus: "Pendiente",
  categoria: "HOSPEDAJE",
  fechaSolicitud: "2026-12-16T00:12:00.000Z",
  usuario: { id: 5, nombre: "Iván Camargo" },
  project: { id: 3, name: "Biblioteca Tlaxcala" },
};

describe("DetalleViatico", () => {
  it("enseña la solicitud, su cadena, a qué se carga y deja autorizar o rechazar a quien le toca", () => {
    const onAutorizar = vi.fn();
    const onRechazar = vi.fn();
    render(<DetalleViatico viatico={v} puedeAutorizar onAutorizar={onAutorizar} onRechazar={onRechazar} />);
    const panel = screen.getByRole("region", { name: "Viaje a Tlaxcala · 2 días" });
    expect(within(panel).getAllByText("$2,400").length).toBeGreaterThan(0);
    const pasos = within(panel).getByRole("list", { name: "Cadena de aprobación" });
    expect(within(pasos).getAllByRole("listitem").map((li) => li.getAttribute("data-estado"))).toEqual([
      "hecho",
      "actual",
      "pendiente",
      "pendiente",
      "pendiente",
    ]);
    expect(within(panel).getByText("Se carga a: Biblioteca Tlaxcala")).toBeTruthy();
    expect(within(panel).getByText("Hospedaje")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Autorizar y pasar a dirección" }));
    expect(onAutorizar).toHaveBeenCalledWith(v);
    fireEvent.click(within(panel).getByRole("button", { name: "Rechazar" }));
    expect(onRechazar).toHaveBeenCalledWith(v);
  });

  it("enseña el tope de la política para recortar sin hacer cuentas (18-12-2026)", () => {
    render(<DetalleViatico viatico={{ ...v, topePorUnidad: 600 }} puedeAutorizar onAutorizar={vi.fn()} onRechazar={vi.fn()} />);
    expect(screen.getByText("Tope")).toBeTruthy();
    expect(screen.getByText("$600 por noche")).toBeTruthy();
  });

  it("sin tope (otra categoría o API vieja) no enseña el renglón", () => {
    render(<DetalleViatico viatico={{ ...v, categoria: "COMBUSTIBLE", topePorUnidad: null }} puedeAutorizar onAutorizar={vi.fn()} onRechazar={vi.fn()} />);
    expect(screen.queryByText("Tope")).toBeNull();
  });

  it("si no le toca a quien mira, dice con quién está y no ofrece botones", () => {
    render(<DetalleViatico viatico={{ ...v, estatus: "Aprobado_Coordinador" }} puedeAutorizar onAutorizar={vi.fn()} onRechazar={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Autorizar/ })).toBeNull();
    expect(screen.getByText("Está con Dirección.")).toBeTruthy();
  });
});

describe("el botón Autorizar sigue lo que dice la API (19-12)", () => {
  it("la API manda sobre el permiso general", async () => {
    const { leTocaAutorizar } = await import("./DetalleViatico");
    expect(leTocaAutorizar({ estatus: "Pendiente", puedeDecidir: { aprobar: false, rechazar: true } }, true)).toBe(false);
    expect(leTocaAutorizar({ estatus: "Aprobado_Coordinador", puedeDecidir: { aprobar: true, rechazar: true } }, false)).toBe(true);
    expect(leTocaAutorizar({ estatus: "Pendiente" }, true)).toBe(true);
  });
});
