import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const getCostosProyecto = vi.fn();
vi.mock("@/lib/costos", async (orig) => ({ ...(await orig<typeof import("@/lib/costos")>()), getCostosProyecto: (...a: unknown[]) => getCostosProyecto(...a) }));

import { DineroDelProyecto, EquipoYSuPapel } from "./EquipoYDinero";

const persona = (id: number, nombre: string) => ({ id, nombre });

describe("EquipoYSuPapel", () => {
  it("pone primero al responsable y a cada quien con lo que hace y su papel", () => {
    const irA = vi.fn();
    render(
      <EquipoYSuPapel
        irA={irA}
        responsable={persona(1, "David Morales")}
        miembros={[
          { id: 10, userId: 2, role: "INSTALADOR", notas: "Monta las cámaras 1 a 20", user: persona(2, "Iván Camargo") },
          { id: 11, userId: 1, role: "RESPONSABLE", notas: "Coordina la obra", user: persona(1, "David Morales") },
        ]}
      />,
    );
    const filas = screen.getAllByRole("listitem");
    expect(within(filas[0]).getByText("David Morales")).toBeTruthy();
    expect(within(filas[0]).getByText("Coordina la obra")).toBeTruthy();
    expect(within(filas[0]).getByText("Responsable")).toBeTruthy();
    expect(within(filas[1]).getByText("Instalador")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Agregar persona al equipo" }));
    expect(irA).toHaveBeenCalledWith("equipo");
  });

  it("a quien no tiene dicho su trabajo se le pide ahí mismo; quien solo lee, lo lee", () => {
    const irA = vi.fn();
    const miembros = [{ id: 10, userId: 2, role: "INSTALADOR" as const, notas: null, user: persona(2, "Iván Camargo") }];
    const { unmount } = render(<EquipoYSuPapel irA={irA} miembros={miembros} />);
    fireEvent.click(screen.getByRole("button", { name: "Decir qué hará Iván Camargo" }));
    expect(irA).toHaveBeenCalledWith("equipo");
    unmount();
    render(<EquipoYSuPapel miembros={miembros} />);
    expect(screen.getByText("Falta decir qué hará")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Decir qué hará/ })).toBeNull();
  });

  it("si el responsable no está en el equipo, igual aparece arriba", () => {
    render(<EquipoYSuPapel responsable={persona(1, "David Morales")} miembros={[]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Lleva el proyecto")).toBeTruthy();
  });
});

describe("DineroDelProyecto", () => {
  const proyecto = { id: 5, budgetAmount: 250000, currency: "MXN", montosOcultos: false, cotizacion: null };
  beforeEach(() => getCostosProyecto.mockReset());

  it("compara el costo de obra con lo cotizado y el avance, sin enseñar venta ni margen", async () => {
    getCostosProyecto.mockResolvedValue({ directo: { cotizado: 240000, real: 212400 }, avance: 17, venta: 300000 });
    render(<DineroDelProyecto token="t" proyecto={proyecto} veCostos />);
    await waitFor(() => expect(screen.getByText(/^89 % de .*240,000.* cotizados, con 17 % de avance$/)).toBeTruthy());
    expect(screen.getByText(/\$212,400/)).toBeTruthy();
    expect(screen.queryByText(/300,000/)).toBeNull();
  });

  it("sin cotizado no inventa un porcentaje y ofrece ligar la cotización", async () => {
    getCostosProyecto.mockResolvedValue({ directo: { cotizado: null, real: 1500 }, avance: null });
    const ligar = vi.fn();
    render(<DineroDelProyecto token="t" proyecto={proyecto} veCostos onLigarCotizacion={ligar} />);
    await waitFor(() => expect(screen.getByText(/\$1,500/)).toBeTruthy());
    expect(screen.queryByText(/ % de /)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ligar cotización" }));
    expect(ligar).toHaveBeenCalled();
  });

  it("quien no puede ver los costos no los pide", () => {
    render(<DineroDelProyecto token="t" proyecto={proyecto} veCostos={false} />);
    expect(screen.queryByText("Gastado en obra")).toBeNull();
    expect(getCostosProyecto).not.toHaveBeenCalled();
  });
});
