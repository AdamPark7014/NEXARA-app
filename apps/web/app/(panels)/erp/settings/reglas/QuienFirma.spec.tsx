import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import QuienFirma from "./QuienFirma";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const FABRICA = [
  { paso: 1, rolKey: "coord_admin", etiqueta: "Gestión de viáticos", montoDesde: null },
  { paso: 2, rolKey: "ceo", etiqueta: "CEO — Autorización final", montoDesde: null },
];
const VIATICOS = { flujo: "viaticos", etiqueta: "Viáticos", esPorOmision: true, pasos: FABRICA, fabrica: FABRICA, desde: null };

afterEach(() => vi.unstubAllGlobals());

describe("Quién firma", () => {
  it("enseña la cadena de fábrica con el nombre de cada rol", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([VIATICOS])));
    render(<QuienFirma token="jwt" puedeEditar={false} />);
    const lista = await screen.findByRole("list", { name: "Viáticos" });
    expect(within(lista).getByText(/Gestión de viáticos · Coordinador Administrativo/)).toBeTruthy();
    expect(screen.getByText("De fábrica")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cambiar" })).toBeNull();
  });

  it("dirección cambia la cadena: agrega un paso con monto y se guarda con PUT", async () => {
    const llamadas: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      llamadas.push({ url: String(url), init });
      if (init?.method === "PUT") {
        const pasos = JSON.parse(String(init.body)).pasos.map((p: any, i: number) => ({ paso: i + 1, rolKey: p.rolKey, etiqueta: p.etiqueta, montoDesde: p.montoDesde ? Number(p.montoDesde) : null }));
        return json({ ...VIATICOS, esPorOmision: false, pasos });
      }
      return json([VIATICOS]);
    }));
    render(<QuienFirma token="jwt" puedeEditar />);
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar paso" }));
    const montos = screen.getAllByLabelText("Desde (MXN, opcional)");
    fireEvent.change(montos[2], { target: { value: "5000" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cadena" }));
    await waitFor(() => expect(screen.getByText("Ajustado")).toBeTruthy());
    const put = llamadas.find((l) => l.init?.method === "PUT");
    expect(put?.url).toContain("reglas-aprobacion/viaticos");
    expect(JSON.parse(String(put?.init?.body)).pasos).toEqual([
      { rolKey: "coord_admin", etiqueta: "Gestión de viáticos", montoDesde: "" },
      { rolKey: "ceo", etiqueta: "CEO — Autorización final", montoDesde: "" },
      { rolKey: "ceo", etiqueta: "Autorización", montoDesde: "5000" },
    ]);
    expect(screen.getByText(/desde \$5,000/)).toBeTruthy();
  });

  it("ignora respuestas con otra forma (p. ej. una API vieja) y no se enseña", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([{ clave: "x" }])));
    const { container } = render(<QuienFirma token="jwt" puedeEditar />);
    await waitFor(() => expect(container.textContent).toBe(""));
  });
});
