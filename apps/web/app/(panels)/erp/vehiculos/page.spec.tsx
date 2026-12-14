import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import VehiculosEstatusPage from "./page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/erp/vehiculos",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ token: "tok", user: { id: 7, nombre: "Liz", isSuperAdmin: true, permissions: [] } }),
}));

const fetchEstatusVehiculos = vi.fn();
const decidirSolicitudVehiculo = vi.fn();
vi.mock("@/lib/gastos-panel-api", async (orig) => {
  const real = await orig<typeof import("@/lib/gastos-panel-api")>();
  return {
    ...real,
    fetchEstatusVehiculos: () => fetchEstatusVehiculos(),
    decidirSolicitudVehiculo: (...a: unknown[]) => decidirSolicitudVehiculo(...a),
    fetchOpcionesDestino: vi.fn().mockResolvedValue({ destinos: [], proyectos: [], personas: [] }),
    fetchServiciosOpciones: vi.fn().mockResolvedValue([]),
  };
});

const base = {
  placas: null,
  conQuien: null,
  destino: null,
  destinoNombre: null,
  prestamoId: null,
  desde: null,
  hasta: null,
  atrasado: false,
  kmActual: 120500,
  porKm: null,
};

describe("Vehículos: estatus simple", () => {
  beforeEach(() => {
    fetchEstatusVehiculos.mockReset();
    decidirSolicitudVehiculo.mockReset();
    fetchEstatusVehiculos.mockResolvedValue({
      vehiculos: [
        { ...base, id: 1, nombre: "Hilux blanca", estado: "DISPONIBLE" },
        {
          ...base,
          id: 2,
          nombre: "NP300",
          estado: "PRESTADO",
          conQuien: { id: 3, nombre: "Erick" },
          destino: "PROYECTO",
          destinoNombre: "IPADE",
          hasta: "2026-12-15T00:00:00Z",
        },
        { ...base, id: 3, nombre: "Tsuru", estado: "INACTIVO" },
      ],
      solicitudes: [
        {
          id: 9,
          persona: { id: 4, nombre: "Ana" },
          vehiculo: "Hilux blanca",
          vehicleId: 1,
          destino: "OPERATIVO",
          destinoNombre: "Operativo",
          desde: null,
          hasta: null,
          motivo: "Ir por material",
        },
      ],
    });
  });

  it("dice dónde está cada vehículo, con quién y en qué proyecto", async () => {
    render(<VehiculosEstatusPage />);
    expect(await screen.findByText("NP300")).toBeTruthy();
    expect(screen.getByText("Erick")).toBeTruthy();
    expect(screen.getByText(/IPADE/)).toBeTruthy();
    // Desactivados no estorban en «Todos».
    expect(screen.queryByText("Tsuru")).toBeNull();
  });

  it("Liz aprueba la solicitud desde arriba", async () => {
    render(<VehiculosEstatusPage />);
    await screen.findByText("Ana");
    decidirSolicitudVehiculo.mockResolvedValue({});
    await userEvent.click(screen.getByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(decidirSolicitudVehiculo).toHaveBeenCalledWith(9, "approve"));
  });
});
