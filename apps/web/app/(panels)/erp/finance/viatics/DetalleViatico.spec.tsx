import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import DetalleViatico, { estadoEnBandeja } from "./DetalleViatico";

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

const firma = { id: 1, puedeAutorizar: true, puedeDepositar: false, revisaTickets: false };

describe("DetalleViatico", () => {
  it("enseña la solicitud, su cadena, a qué se carga y deja autorizar o rechazar a quien le toca", () => {
    const onAutorizar = vi.fn();
    const onRechazar = vi.fn();
    render(<DetalleViatico viatico={v} quien={firma} onAutorizar={onAutorizar} onRechazar={onRechazar} />);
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
    fireEvent.click(within(panel).getByRole("button", { name: "Autorizar" }));
    expect(onAutorizar).toHaveBeenCalledWith(v);
    fireEvent.click(within(panel).getByRole("button", { name: "Rechazar" }));
    expect(onRechazar).toHaveBeenCalledWith(v);
  });

  it("enseña el tope de la política para recortar sin hacer cuentas (18-12-2026)", () => {
    render(<DetalleViatico viatico={{ ...v, topePorUnidad: 600 }} quien={firma} onAutorizar={vi.fn()} onRechazar={vi.fn()} />);
    expect(screen.getByText("Tope")).toBeTruthy();
    expect(screen.getByText("$600 por noche")).toBeTruthy();
  });

  it("sin tope (otra categoría o API vieja) no enseña el renglón", () => {
    render(<DetalleViatico viatico={{ ...v, categoria: "COMBUSTIBLE", topePorUnidad: null }} quien={firma} onAutorizar={vi.fn()} onRechazar={vi.fn()} />);
    expect(screen.queryByText("Tope")).toBeNull();
  });

  it("si no le toca a quien mira, dice con quién está y no ofrece botones", () => {
    render(<DetalleViatico viatico={{ ...v, estatus: "Aprobado_Coordinador" }} quien={firma} onAutorizar={vi.fn()} onRechazar={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Autorizar/ })).toBeNull();
    expect(screen.getByText("Está con Dirección.")).toBeTruthy();
  });
});

describe("dice en qué paso va y qué sigue (24-12-2026)", () => {
  const ver = (mas: object) => render(<DetalleViatico viatico={{ ...v, ...mas }} quien={firma} onAutorizar={vi.fn()} onRechazar={vi.fn()} />);
  it("autorizado: falta que administración deposite", () => {
    ver({ estatus: "Aprobado" });
    expect(screen.getByText("Paso 2 de 5 · Por depositar")).toBeTruthy();
    expect(screen.getByText("Autorizado: administración hace el depósito.")).toBeTruthy();
  });
  it("depositado: le toca a quien gastó", () => {
    ver({ estatus: "Pagado" });
    expect(screen.getByText("Paso 3 de 5 · Por comprobar")).toBeTruthy();
    expect(screen.getByText("Depositado: Iván sube sus tickets.")).toBeTruthy();
  });
  it("se carga a lo que diga la API: proyecto, servicio u operativo", () => {
    ver({ project: null, cargo: { destino: "SERVICIO", nombre: "Tekserve" } });
    expect(screen.getByText("Se carga a: Tekserve")).toBeTruthy();
  });
  it("lo autorizado sin depositar no se anuncia como «Falta comprobar» en la lista", () => {
    expect(estadoEnBandeja({ ...v, estatus: "Aprobado" }, firma).etiqueta).toBe("Falta depositar");
  });
});
