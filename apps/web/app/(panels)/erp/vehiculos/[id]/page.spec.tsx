import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import VehiculoDetallePage from "./page";

/** La ficha: el viaje con sus números y la evidencia de salida y devolución. */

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

const foto = (slot: string) => ({
  slot,
  url: `/uploads/vehiculos/${slot}.jpg`,
  capturedAt: "2026-09-18T15:04:00.000Z",
  lat: 19.0414,
  lng: -98.2063,
});

const RESPUESTA = {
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
  historial: [
    {
      id: 11,
      origen: "solicitud",
      conductor: { id: 9, nombre: "Beto Ruiz" },
      actividad: "AN-2026-014",
      inicio: "2026-09-18T15:00:00.000Z",
      fin: null,
      odometroInicio: 120000,
      odometroFin: null,
      kmRecorridos: null,
      combustibleInicioPct: 75,
      combustibleFinPct: null,
      fotosSalida: [foto("frontal"), foto("tablero")],
      fotosDevolucion: [],
      estatus: "En uso",
    },
  ],
};

const ESTATUS = {
  vehiculos: [
    {
      id: 3,
      nombre: "Ranger 2021",
      placas: "ABC-123",
      modelo: null,
      estado: "PRESTADO",
      conQuien: { id: 9, nombre: "Beto Ruiz" },
      destino: "OPERATIVO",
      destinoNombre: "Operativo",
      prestamoId: 11,
      desde: "2026-09-18T15:00:00.000Z",
      hasta: "2099-09-20T23:00:00.000Z",
      atrasado: false,
      kmActual: 120345,
      porKm: null,
      extension: null,
      revision: null,
    },
  ],
  solicitudes: [],
  acceso: { gestiona: true, inventario: false },
};

describe("ficha del vehículo", () => {
  it("muestra el estado, el viaje y las fotos de salida con el tablero al frente", async () => {
    const fetchMock = vi.fn(
      async (url: string) =>
        new Response(JSON.stringify(String(url).includes("vehicles/estatus") ? ESTATUS : String(url).includes("vehicles/flotilla/3") ? RESPUESTA : {}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<VehiculoDetallePage />);

    // Arriba, lo mismo que en la lista: quién lo trae y qué se puede hacer.
    expect(await screen.findByText("Lo trae Beto Ruiz")).toBeInTheDocument();
    expect(screen.queryByText("Disponible")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recibir vehículo" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Viajes" }));
    expect(await screen.findByText("Historial · 1 viajes")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("vehicles/flotilla/3"))).toBe(true);
    expect(screen.getByText("120,345 km")).toBeInTheDocument();
    expect(screen.getByText(/AN-2026-014/)).toBeInTheDocument();

    // Antes (salida) y después (devolución) del mismo ángulo, lado a lado.
    const comparacion = screen.getByText("Antes y después").parentElement!;
    const botones = within(comparacion).getAllByRole("button");
    // El tablero va primero: es la foto que prueba kilometraje y gasolina.
    expect(botones[0]).toHaveTextContent("Tablero");
    expect(within(comparacion).getByAltText("Salida · Frente")).toBeInTheDocument();
    expect(within(comparacion).getByText("Devolución · Frente: sin foto")).toBeInTheDocument();
  });
});
