import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import VehiculoDetallePage from "./page";

/** La pestaña Historial de un vehículo: el expediente del vehículo, junto a sus viajes. */

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "3" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/erp/vehiculos/3",
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({
    user: { id: 7, nombre: "Ada", email: "ada@nexara.com.mx", token: "jwt" },
    token: "jwt",
  }),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const FLOTILLA = {
  vehiculo: {
    id: 3,
    nombre: "Ranger 2021",
    placas: "ABC-123",
    estatus: "En uso",
    activo: true,
    disponible: false,
    conductor: { id: 9, nombre: "Beto Ruiz" },
    desde: "2026-09-18T15:00:00.000Z",
    proximaDevolucion: "2026-09-20T23:00:00.000Z",
    odometroUltimo: 120345,
    combustibleUltimoPct: 75,
    gpsProveedor: "Demo",
    tieneRastreador: true,
  },
  historial: [],
};

const EXPEDIENTE = {
  tipo: "VehicleAsset",
  registroId: 3,
  puedeComentar: false,
  entradas: [
    {
      id: 52,
      at: "2026-11-27T14:31:00.000Z",
      clase: "cambio",
      origen: "web",
      autor: { id: 7, nombre: "Ada" },
      titulo: "cambió el estado",
      campos: [{ campo: "estatus", etiqueta: "Estado", antes: "Disponible", despues: "En taller" }],
      nota: null,
      motor: null,
    },
  ],
};

describe("vehículo · pestaña Historial", () => {
  it("abre el historial del vehículo; sin permiso para comentar, el pie lo explica", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("expediente/VehicleAsset/3")) return json(EXPEDIENTE);
        // Quien no puede leer el estatus se queda con la sección «Estado» de siempre.
        return url.includes("vehicles/estatus") ? json({ message: "Sin permiso" }, 403) : json(FLOTILLA);
      }),
    );
    const user = userEvent.setup();
    render(<VehiculoDetallePage />);

    await user.click(await screen.findByRole("button", { name: "Historial" }));

    // Lo del expediente: quién lo cambió, con su antes y su después.
    const tarjeta = (await screen.findByRole("heading", { level: 2, name: "Historial" })).closest("section")!;
    expect(await within(tarjeta).findByText("Estado")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Disponible")).toHaveTextContent("Antes: Disponible");
    expect(within(tarjeta).getByText("En taller")).toHaveTextContent("Después: En taller");
    expect(urls.some((u) => u.includes("/api/expediente/VehicleAsset/3?limite=100"))).toBe(true);

    expect(within(tarjeta).getByRole("textbox", { name: /Nota para el historial/ })).toBeDisabled();
    expect(within(tarjeta).getByText("No tienes permiso para agregar notas en este historial.")).toBeInTheDocument();

    // Los viajes siguen en su pestaña, con su propio título.
    await user.click(screen.getByRole("button", { name: "Viajes" }));
    expect(await screen.findByText("Historial · 0 viajes")).toBeInTheDocument();
  });
});
