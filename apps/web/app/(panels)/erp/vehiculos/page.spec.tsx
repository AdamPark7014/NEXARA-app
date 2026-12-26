import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchOpcionesDestino, fetchServiciosOpciones } from "@/lib/gastos-panel-api";
import VehiculosPage from "./page";

/** Vehículos: lo que piden, dónde anda cada unidad y qué botones le tocan a cada quien. */

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/erp/vehiculos",
  useRouter: () => ({ push: vi.fn(), replace }),
}));

const usuario = { id: 7, nombre: "Gestora", token: "tok", role: "coord_admin", permissions: [] as string[] };
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok", user: usuario }) }));

const ocultos = { actual: new Set<string>() };
vi.mock("@/lib/use-hidden-modules", () => ({ useHiddenModuleIds: () => ({ hidden: ocultos.actual, listo: true }) }));

const api = vi.hoisted(() => ({
  fetchEstatusVehiculos: vi.fn(),
  decidirSolicitudVehiculo: vi.fn(),
  extenderPrestamo: vi.fn(),
  negarExtension: vi.fn(),
  cancelarPrestamo: vi.fn(),
  asignarVehiculo: vi.fn(),
}));
const asignaciones = vi.hoisted(() => ({ fetchOpcionesAsignar: vi.fn(), fetchActividadesDe: vi.fn() }));
vi.mock("@/lib/asignaciones-api", async (orig) => ({ ...(await orig<typeof import("@/lib/asignaciones-api")>()), ...asignaciones }));
vi.mock("@/lib/gastos-panel-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/gastos-panel-api")>()),
  ...api,
  fetchOpcionesDestino: vi.fn().mockResolvedValue({ destinos: [], proyectos: [], personas: [] }),
  fetchServiciosOpciones: vi.fn().mockResolvedValue([]),
}));

const base = {
  placas: null,
  modelo: null,
  conQuien: null,
  destino: null,
  destinoNombre: null,
  prestamoId: null,
  desde: null,
  hasta: null,
  atrasado: false,
  kmActual: 120500,
  porKm: null,
  extension: null,
  revision: null,
};
const NP300 = {
  ...base,
  id: 2,
  nombre: "NP300",
  estado: "PRESTADO",
  prestamoId: 21,
  conQuien: { id: 3, nombre: "Erick Soto" },
  destino: "PROYECTO",
  destinoNombre: "IPADE",
  hasta: "2099-12-15T00:00:00Z",
};
const POR_APROBAR = {
  id: 9,
  persona: { id: 4, nombre: "Ana Ruiz" },
  vehiculo: "Hilux blanca",
  vehicleId: 1,
  destino: "OPERATIVO",
  destinoNombre: "Operativo",
  desde: null,
  hasta: null,
  motivo: "Ir por material",
  puedeDecidir: true,
  despues: "dirección",
};

function estatus(cambios: Record<string, unknown> = {}) {
  return {
    vehiculos: [{ ...base, id: 1, nombre: "Hilux blanca", estado: "DISPONIBLE" }, NP300, { ...base, id: 3, nombre: "Tsuru", estado: "INACTIVO" }],
    solicitudes: [POR_APROBAR],
    acceso: { gestiona: true, inventario: true },
    porRevisar: { danos: 1, incidencias: 1 },
    ...cambios,
  };
}

const lista = () => screen.findByRole("list", { name: /vehículos/i });
const panel = () => screen.getByRole("complementary", { name: "El vehículo elegido" });

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue({}));
  api.fetchEstatusVehiculos.mockResolvedValue(estatus());
  replace.mockReset();
  ocultos.actual = new Set();
  // Elegir un vehículo lo escribe en la dirección: cada caso empieza sin el del anterior.
  window.history.replaceState(null, "", "/");
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(JSON.stringify(String(url).includes("vehicles/flotilla/") ? { vehiculo: { combustibleUltimoPct: 75 }, historial: [] } : {}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("Vehículos", () => {
  it("dice dónde está cada uno, con quién y en qué proyecto; los desactivados quedan al pie", async () => {
    render(<VehiculosPage />);
    const filas = await lista();
    expect(within(filas).getByText("NP300")).toBeTruthy();
    expect(within(filas).getByText(/Erick Soto/)).toBeTruthy();
    expect(within(filas).queryByText("Tsuru")).toBeNull();

    await userEvent.click(within(filas).getByText("NP300"));
    expect(await within(panel()).findByText("Lo trae Erick Soto")).toBeTruthy();
    expect(within(panel()).getByText(/IPADE/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Ver 1 desactivado" }));
    expect(within(await lista()).getByText("Tsuru")).toBeTruthy();
  });

  it("la gestora aprueba desde arriba y sabe quién sigue", async () => {
    render(<VehiculosPage />);
    expect(await screen.findByText("Ana Ruiz pide Hilux blanca")).toBeTruthy();
    expect(screen.getByText(/Después de ti la autoriza dirección/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Aprobar la solicitud de Ana Ruiz" }));
    await waitFor(() => expect(api.decidirSolicitudVehiculo).toHaveBeenCalledWith(9, "approve"));
  });

  it("rechazar pide el motivo y lo manda", async () => {
    render(<VehiculosPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Rechazar la solicitud de Ana Ruiz" }));
    const dialogo = await screen.findByRole("dialog");
    await userEvent.type(within(dialogo).getByRole("textbox"), "Ese día va a servicio");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(api.decidirSolicitudVehiculo).toHaveBeenCalledWith(9, "reject", "Ese día va a servicio"));
  });

  it("la que ya firmó no se le vuelve a ofrecer", async () => {
    api.fetchEstatusVehiculos.mockResolvedValue(estatus({ solicitudes: [{ ...POR_APROBAR, puedeDecidir: false, faltaDe: "dirección" }] }));
    render(<VehiculosPage />);
    expect(await screen.findByText("Espera a dirección")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Aprobar/ })).toBeNull();
  });

  it("quien pidió más tiempo recibe un sí o un no", async () => {
    api.fetchEstatusVehiculos.mockResolvedValue(
      estatus({ solicitudes: [], vehiculos: [{ ...NP300, extension: { hasta: "2099-12-20T00:00:00Z", motivo: "Falta cablear" } }] }),
    );
    render(<VehiculosPage />);
    expect(await screen.findByText("Erick Soto pide más tiempo")).toBeTruthy();
    await userEvent.click(within(panel()).getByRole("button", { name: "No extender" }));
    const dialogo = await screen.findByRole("dialog");
    await userEvent.type(within(dialogo).getByRole("textbox"), "Lo ocupa otra obra");
    await userEvent.click(within(dialogo).getByRole("button", { name: "No extender" }));
    await waitFor(() => expect(api.negarExtension).toHaveBeenCalledWith(21, "Lo ocupa otra obra"));
  });

  it("quien solo consulta no ve botones que le contestarían que no", async () => {
    api.fetchEstatusVehiculos.mockResolvedValue(estatus({ acceso: { gestiona: false, inventario: false } }));
    render(<VehiculosPage />);
    await lista();
    expect(screen.queryByRole("link", { name: /Nuevo vehículo/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Revisión/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Solicitudes de vehículo" })).toBeNull();
    for (const nombre of ["Asignar", "Asignar vehículo", "Recibir vehículo", "Extender préstamo", "Cancelar préstamo"]) {
      expect(screen.queryByRole("button", { name: nombre })).toBeNull();
    }
  });

  it("asigna un vehículo a una persona para su actividad, ya aprobado y sin preguntar para qué", async () => {
    const manana = new Date(Date.now() + 3 * 86_400_000).toISOString();
    api.fetchEstatusVehiculos.mockResolvedValue({ vehiculos: [{ ...base, id: 5, nombre: "Hilux", estado: "DISPONIBLE" }], solicitudes: [], acceso: { gestiona: true, inventario: true } });
    vi.mocked(fetchOpcionesDestino).mockResolvedValue({ destinos: [], proyectos: [], personas: [] });
    vi.mocked(fetchServiciosOpciones).mockResolvedValue([]);
    api.asignarVehiculo.mockResolvedValue({});
    asignaciones.fetchOpcionesAsignar.mockResolvedValue({ puede: { vehiculo: true }, personas: [{ id: 3, nombre: "Erick Soto", puesto: "Técnico", avatarUrl: null }] });
    asignaciones.fetchActividadesDe.mockResolvedValue([{ id: 90, folio: "AN-90", titulo: "Cablear rack", fecha: manana, de: "IPADE", proyectoId: 1 }]);
    const user = userEvent.setup();
    render(<VehiculosPage />);

    await user.click(await screen.findByRole("button", { name: "Asignar vehículo" }));
    const hoja = await screen.findByRole("dialog");
    const boton = within(hoja).getByRole("button", { name: "Asignar" });
    expect(boton).toBeDisabled();
    await within(hoja).findByRole("option", { name: "Erick Soto · Técnico" });
    await user.selectOptions(within(hoja).getByLabelText(/^A quién/), "3");
    await within(hoja).findByRole("option", { name: /Cablear rack · IPADE/ });
    await user.selectOptions(within(hoja).getByLabelText(/^Actividad/), "90");
    expect(within(hoja).queryByRole("button", { name: "Operativo" })).toBeNull();
    await user.selectOptions(within(hoja).getByLabelText(/^Vehículo/), "5");
    await user.click(boton);

    await waitFor(() => expect(api.asignarVehiculo).toHaveBeenCalledTimes(1));
    const cuerpo = api.asignarVehiculo.mock.calls[0][0];
    expect(cuerpo).toMatchObject({ usuarioId: 3, vehicleId: 5, actividadId: 90 });
    expect(cuerpo).not.toHaveProperty("destino");
    // La salida se mueve al día de la actividad.
    expect(new Date(cuerpo.desde).getTime()).toBeGreaterThan(Date.now() + 86_400_000);
  });

  it("quien no lee la flotilla pasa a sus vehículos sin pedirla", async () => {
    ocultos.actual = new Set(["erp-vehiculos:flotilla"]);
    render(<VehiculosPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/erp/vehiculos/mis-vehiculos"));
    expect(api.fetchEstatusVehiculos).not.toHaveBeenCalled();
  });
});
