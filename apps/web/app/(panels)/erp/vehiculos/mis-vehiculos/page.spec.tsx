import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import MisVehiculosPage from "./page";

/** Mis vehículos: la asignación viva y el botón que abre el checklist. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/erp/vehiculos/mis-vehiculos",
  useSearchParams: () => new URLSearchParams(""),
}));

// La navegación (módulos ocultos) no es lo que prueban estas pantallas: sin pestañas escondidas y ya cargada.
vi.mock("@/lib/use-hidden-modules", () => ({
  useHiddenModuleIds: () => ({ hidden: new Set<string>(), listo: true }),
  modulosOcultos: async () => [],
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({
    user: { id: 7, nombre: "Ada", email: "ada@nexara.com.mx", token: "jwt" },
    token: "jwt",
  }),
}));

const RESPUESTA = {
  activa: {
    id: 11,
    origen: "solicitud",
    vehiculo: { id: 3, nombre: "Ranger 2021", placas: "ABC-123" },
    inicio: "2026-09-18T15:00:00.000Z",
    fin: "2026-09-20T23:00:00.000Z",
    odometroInicio: 120000,
    combustibleInicioPct: 75,
    requiereSalida: false,
    requiereDevolucion: true,
  },
  solicitudes: [
    {
      id: 11,
      nombreVehiculo: "Ranger 2021",
      placasVehiculo: "ABC-123",
      estatusAprobacion: "Aprobado",
      entregaEstatus: "En uso",
      fechaInicioSolicitada: "2026-09-18T15:00:00.000Z",
      fechaFinSolicitada: "2026-09-20T23:00:00.000Z",
    },
  ],
  disponibles: [],
  flotilla: [
    { id: 3, nombre: "Ranger 2021", placas: "ABC-123", disponible: false, enRevision: false, ocupadoHasta: "2099-09-20T23:00:00.000Z", apartadoDesde: null },
    { id: 4, nombre: "Hilux", placas: "XYZ-987", disponible: true, enRevision: false, ocupadoHasta: null, apartadoDesde: null },
  ],
};

const PENDIENTE = {
  id: 12,
  nombreVehiculo: "Hilux",
  placasVehiculo: "XYZ-987",
  estatusAprobacion: "Pendiente",
  entregaEstatus: "Pendiente",
  fechaInicioSolicitada: "2099-09-18T15:00:00.000Z",
  fechaFinSolicitada: "2099-09-18T23:00:00.000Z",
  espera: "dirección",
  puedeCancelar: true,
};

/** Contesta por ruta y guarda lo que se mandó. */
function stubFetch(mias: unknown = RESPUESTA) {
  const llamadas: { url: string; metodo: string; cuerpo: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      llamadas.push({ url: String(url), metodo: init?.method ?? "GET", cuerpo: typeof init?.body === "string" ? JSON.parse(init.body) : null });
      const cuerpo = String(url).includes("vehicles/mis-vehiculos") ? mias : String(url).includes("asignaciones/actividades") ? [{ id: 90, folio: "AN-90", titulo: "Cablear rack", fecha: null, de: null, proyectoId: null }] : {};
      return new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return llamadas;
}
afterEach(() => vi.unstubAllGlobals());

describe("mis vehículos", () => {
  it("con una asignación viva ofrece registrar el regreso y abre el checklist", async () => {
    const llamadas = stubFetch();
    const user = userEvent.setup();
    render(<MisVehiculosPage />);

    // Una sola vez: la solicitud que ya se entregó no se repite abajo de la tarjeta.
    expect((await screen.findAllByText("Ranger 2021")).length).toBe(1);
    expect(llamadas[0].url).toContain("vehicles/mis-vehiculos");
    expect(screen.getByText("120,000 km")).toBeInTheDocument();
    expect(screen.getByText("Va tarde")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar salida" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reportar problema" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pedir más tiempo" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Registrar regreso" }));
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveTextContent("Regreso de Ranger 2021");
    expect(dialogo).toHaveTextContent("Fotos del momento, tomadas con la cámara");
  });

  it("sin nada a su nombre puede pedir uno, ligado a su actividad", async () => {
    const llamadas = stubFetch({ ...RESPUESTA, activa: null, solicitudes: [] });
    const user = userEvent.setup();
    render(<MisVehiculosPage />);

    await user.click((await screen.findAllByRole("button", { name: "Pedir vehículo" }))[0]);
    const dialogo = await screen.findByRole("dialog");
    // También el que anda afuera: se aparta para otro día.
    expect(within(dialogo).getByRole("option", { name: /Ranger 2021/ })).toBeInTheDocument();
    await user.selectOptions(within(dialogo).getByLabelText(/^Vehículo/), "4");
    expect(within(dialogo).getByRole("button", { name: "Enviar solicitud" })).toBeDisabled();
    await user.click(await within(dialogo).findByRole("button", { name: /Cablear rack/ }));
    await user.click(within(dialogo).getByRole("button", { name: "Enviar solicitud" }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === "POST")).toBe(true));
    expect(llamadas.find((l) => l.metodo === "POST")?.cuerpo).toMatchObject({ actividadId: 90 });
  });

  it("dice quién se lo asignó, sin que lo haya pedido", async () => {
    stubFetch({ ...RESPUESTA, activa: { ...RESPUESTA.activa, requiereSalida: true, requiereDevolucion: false, asignadoPor: "Lizeth", nota: "Llevar cable" }, solicitudes: [] });
    render(<MisVehiculosPage />);
    expect(await screen.findByText("Te lo asignó Lizeth · «Llevar cable»")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar salida" })).toBeInTheDocument();
  });

  it("dice a quién espera su solicitud, la deja cancelar y enseña por qué no se aprobó otra", async () => {
    const llamadas = stubFetch({
      ...RESPUESTA,
      activa: null,
      solicitudes: [
        PENDIENTE,
        { ...PENDIENTE, id: 13, nombreVehiculo: "Van", estatusAprobacion: "Rechazado", espera: null, puedeCancelar: false, respuesta: "Ese día va a servicio" },
      ],
    });
    const user = userEvent.setup();
    render(<MisVehiculosPage />);

    expect(await screen.findByText("Espera a dirección")).toBeInTheDocument();
    expect(screen.getByText("«Ese día va a servicio»")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar la solicitud de Hilux" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancelar solicitud" }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo !== "GET" && l.url.includes("/12"))).toBe(true));
  });
});
