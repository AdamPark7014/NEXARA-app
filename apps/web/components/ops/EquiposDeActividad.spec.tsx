import React, { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const buscarEquipos = vi.fn();
const agregarEquipoAlCatalogo = vi.fn();
vi.mock("@/lib/equipos-api", async (original) => ({
  ...(await original<typeof import("@/lib/equipos-api")>()),
  buscarEquipos: (...a: unknown[]) => buscarEquipos(...a),
  agregarEquipoAlCatalogo: (...a: unknown[]) => agregarEquipoAlCatalogo(...a),
}));

import EquiposDeActividad from "./EquiposDeActividad";
import type { EquipoElegido } from "@/lib/equipos-api";

const FAMILIAS = [
  { clave: "camaras", nombre: "Cámaras", campos: [] },
  { clave: "computo", nombre: "Cómputo e impresión", campos: [] },
  { clave: "otros", nombre: "Otro", campos: [] },
];

let ultimo: EquipoElegido[] = [];
function Prueba() {
  const [v, setV] = useState<EquipoElegido[]>([]);
  ultimo = v;
  return <EquiposDeActividad token="jwt" value={v} onChange={setV} />;
}

beforeEach(() => {
  vi.clearAllMocks();
  buscarEquipos.mockResolvedValue({
    familias: FAMILIAS,
    equipos: [
      { clave: "base-1", familia: "camaras", nombre: "Cámara domo", marca: "", modelo: "", base: true },
      { clave: "base-26", familia: "computo", nombre: "Impresora", marca: "", modelo: "", base: true },
    ],
  });
});

describe("equipos de la actividad (Adam, 18-12-2026)", () => {
  it("se eligen del catálogo y se suman con su cantidad", async () => {
    render(<Prueba />);
    fireEvent.click(await screen.findByRole("button", { name: /^Cámara domo/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Cámara domo/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Impresora/ }));
    await waitFor(() => expect(ultimo).toHaveLength(2));
    expect(ultimo[0]).toMatchObject({ clave: "base-1", cantidad: 2 });
    expect(screen.getByText(/Se pedirá foto de 3 puntos/)).toBeInTheDocument();
  });

  it("«Agregar otro» lo da de alta y lo pone", async () => {
    agregarEquipoAlCatalogo.mockResolvedValue({ clave: "emp-9", familia: "otros", nombre: "Báscula", marca: "Torrey", modelo: "", base: false });
    render(<Prueba />);
    await screen.findByRole("button", { name: /^Impresora/ });
    fireEvent.click(screen.getByRole("button", { name: "Agregar otro" }));
    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: "Báscula" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar y poner" }));
    await waitFor(() => expect(ultimo).toEqual([{ clave: "emp-9", familia: "otros", nombre: "Báscula · Torrey", cantidad: 1 }]));
  });
});
