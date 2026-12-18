import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 4, token: "jwt" } }) }));
const equiposDeActividad = vi.fn();
const guardarDatosDeEquipo = vi.fn();
vi.mock("@/lib/equipos-api", async (original) => ({
  ...(await original<typeof import("@/lib/equipos-api")>()),
  equiposDeActividad: (...a: unknown[]) => equiposDeActividad(...a),
  guardarDatosDeEquipo: (...a: unknown[]) => guardarDatosDeEquipo(...a),
}));

import DatosDeEquipos from "./DatosDeEquipos";

const IMPRESORAS = [
  {
    id: 3,
    clave: "base-26",
    familia: "computo",
    nombre: "Impresora",
    cantidad: 2,
    campos: [
      { clave: "serie", etiqueta: "Número de serie", tipo: "texto" },
      { clave: "contador", etiqueta: "Contador de páginas", tipo: "numero" },
    ],
    valores: [{ serie: "AB1" }],
  },
];

beforeEach(() => vi.clearAllMocks());

describe("datos de cada equipo en sitio", () => {
  it("una fila por unidad con los campos de su familia, y se guardan", async () => {
    equiposDeActividad.mockResolvedValue(IMPRESORAS);
    guardarDatosDeEquipo.mockResolvedValue({ id: 3, valores: [] });
    render(<DatosDeEquipos activityId={50} puedeLlenar />);
    expect(await screen.findByLabelText("Número de serie de Impresora 1")).toHaveValue("AB1");
    fireEvent.change(screen.getByLabelText("Contador de páginas de Impresora 2"), { target: { value: "1520" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar datos" }));
    await waitFor(() =>
      expect(guardarDatosDeEquipo).toHaveBeenCalledWith("jwt", 50, 3, [{ serie: "AB1" }, { contador: "1520" }]),
    );
    expect(await screen.findByText("Guardado.")).toBeInTheDocument();
  });

  it("sin equipos no se pinta", async () => {
    equiposDeActividad.mockResolvedValue([]);
    const { container } = render(<DatosDeEquipos activityId={50} puedeLlenar={false} />);
    await waitFor(() => expect(equiposDeActividad).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
