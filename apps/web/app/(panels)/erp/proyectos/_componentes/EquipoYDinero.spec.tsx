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
    fireEvent.click(screen.getByRole("button", { name: "Agregar persona" }));
    expect(irA).toHaveBeenCalledWith("equipo");
  });

  it("si el responsable no está en el equipo, igual aparece arriba", () => {
    render(<EquipoYSuPapel responsable={persona(1, "David Morales")} miembros={[]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Lleva el proyecto")).toBeTruthy();
  });
});

describe("DineroDelProyecto", () => {
  beforeEach(() => getCostosProyecto.mockReset());

  it("compara el costo de obra con lo cotizado y el avance, sin enseñar venta ni margen", async () => {
    getCostosProyecto.mockResolvedValue({ directo: { cotizado: 240000, real: 212400 }, avance: 17, venta: 300000 });
    render(<DineroDelProyecto token="t" proyectoId={5} />);
    await waitFor(() => expect(screen.getByText("Vas en 89 % de lo cotizado con 17 % de avance.")).toBeTruthy());
    expect(screen.getByText(/\$212,400/)).toBeTruthy();
    expect(screen.queryByText(/300,000/)).toBeNull();
    expect(screen.getByText(/Venta y margen: en Dinero, pestaña Costos/)).toBeTruthy();
  });

  it("sin cotizado lo dice en lugar de inventar un porcentaje", async () => {
    getCostosProyecto.mockResolvedValue({ directo: { cotizado: null, real: 1500 }, avance: null });
    render(<DineroDelProyecto token="t" proyectoId={5} />);
    await waitFor(() => expect(screen.getByText("Sin cotización ligada: no hay contra qué comparar.")).toBeTruthy());
  });
});
