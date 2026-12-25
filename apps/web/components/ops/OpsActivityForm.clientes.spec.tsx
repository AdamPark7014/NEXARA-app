import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cada actividad usa los clientes de su sección (Adam, 22-12-2026): el cliente que se eligió para otra no se arrastra
 * escondido al cambiar el tipo, y lo comercial solo lista clientes comerciales.
 */
const m = vi.hoisted(() => ({
  user: { id: 7, token: "tok", isSuperAdmin: true, role: { nombre: "Superadmin" } },
  createActivity: vi.fn(),
  createMyActivity: vi.fn(),
  listAssignableUsers: vi.fn(),
  salida: vi.fn(),
  listSalesClients: vi.fn(),
}));

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: m.user, token: "tok" }) }));
vi.mock("@/lib/permissions", async (original) => ({ ...(await original<object>()), hasPermission: () => true }));
vi.mock("@/lib/section-views", async (original) => ({
  ...(await original<object>()),
  getActivitiesSectionConfig: () => ({ canCreate: true, canAssign: true }),
}));
vi.mock("@/lib/cronometro-proceso", async (original) => ({
  ...(await original<object>()),
  useCronometroProceso: () => ({ marcar: () => undefined, terminar: () => undefined, abandonar: () => undefined }),
}));
vi.mock("@/lib/ops-activities-api", async (original) => ({
  ...(await original<object>()),
  createActivity: m.createActivity,
  listAssignableUsers: m.listAssignableUsers,
  listOperationalProjects: async () => [],
  listApprovedTicketRequests: async () => [],
  fetchNextAnNumber: async () => "AN-0001",
  listCommercialClientsForActivity: async () => [{ clienteFinalId: 31, name: "Consultorio Norte" }],
}));
vi.mock("@/lib/my-activities-api", async (original) => ({ ...(await original<object>()), createMyActivity: m.createMyActivity }));
vi.mock("@/lib/sales-api", async (original) => ({
  ...(await original<object>()),
  getClientPermissions: async () => ({}),
  listSalesClients: m.listSalesClients,
}));
vi.mock("@/lib/cotizaciones-api", async (original) => ({ ...(await original<object>()), listarCotizaciones: async () => [] }));
// Las tarjetas que reciben la salida: aquí solo importa qué les llega.
vi.mock("./TiempoEstandarCampo", () => ({
  default: ({ salida }: { salida: string | null }) => {
    m.salida(salida);
    return null;
  },
}));
vi.mock("./TiempoFijoCampo", () => ({
  default: ({ fechaInicio }: { fechaInicio: string | null }) => {
    m.salida(fechaInicio);
    return null;
  },
}));
vi.mock("./ComplejidadCampo", () => ({ default: () => null }));
vi.mock("./EvidenciaConIA", () => ({ default: () => null }));
vi.mock("./EvidenciaCamposEditor", () => ({ default: () => null }));
vi.mock("./HerramientasChecklistEditor", () => ({ default: () => null }));
vi.mock("@/components/asistencias/AvisoGuardia", () => ({ default: () => null }));

import OpsActivityForm from "./OpsActivityForm";

const POR_SECCION: Record<string, object[]> = {
  CORPORATIVO: [{ id: 1, name: "Venta Luna", serviceClientId: 5 }],
  PROYECTO: [{ id: 2, name: "Escuela Alameda", serviceClientId: 4 }],
  COMERCIAL: [{ id: 3, name: "Hotel Centro", serviceClientId: 6 }],
};

const abrir = (props: { coreKind: "servicio" | "comercial"; tipoClave?: string; initialClientId: number }) =>
  render(<OpsActivityForm tone="core" forcedProjectMode="without_project" hideProjectModePicker initialResponsableId={7} hideResponsableSelect {...props} />);
const cliente = () => screen.getByRole("combobox", { name: "Cliente" }) as HTMLInputElement;

describe("Clientes de la sección al crear una actividad", () => {
  beforeEach(() => {
    m.listAssignableUsers.mockResolvedValue([{ id: 7, nombre: "Persona de Prueba", horaEntrada: "08:00" }]);
    m.listSalesClients.mockReset().mockImplementation(async (_t: string, q: { sector: string }) => POR_SECCION[q.sector]);
  });

  it("un servicio que llega con un cliente de Servicios lo conserva", async () => {
    abrir({ coreKind: "servicio", tipoClave: "servicios.preventivo", initialClientId: 5 });
    await waitFor(() => expect(cliente().value).toBe("Venta Luna"));
  });

  it("un servicio que llega con el cliente de un proyecto lo suelta y vuelve a pedirlo", async () => {
    abrir({ coreKind: "servicio", tipoClave: "servicios.preventivo", initialClientId: 4 });
    await waitFor(() => expect(m.listSalesClients).toHaveBeenCalledWith("tok", { sector: "CORPORATIVO" }));
    await waitFor(() => expect(m.listAssignableUsers).toHaveBeenCalled());
    // Que la lista ya esté puesta en pantalla, no solo pedida: con la máquina cargada el clic se adelantaba.
    await act(async () => void (await Promise.all(m.listSalesClients.mock.results.map((r) => r.value))));
    fireEvent.change(document.getElementById("oaf-titulo") as HTMLInputElement, { target: { value: "Revisar el rack de cámaras" } });
    // Sin soltarlo, el formulario daba por elegido a un cliente que ni se ve.
    fireEvent.click(await screen.findByRole("button", { name: /Crear|Asignar/ }));
    expect((await screen.findAllByText("Elige o crea el cliente de servicio")).length).toBeGreaterThan(0);
    expect(cliente().value).toBe("");
    expect(m.createActivity).not.toHaveBeenCalled();
  });

  it("lo comercial solo pide la lista de clientes comerciales", async () => {
    abrir({ coreKind: "comercial", tipoClave: "comercial.seguimiento", initialClientId: 6 });
    await waitFor(() => expect(cliente().value).toBe("Hotel Centro"));
    expect(m.listSalesClients.mock.calls.map((c) => c[1].sector)).not.toContain("CORPORATIVO");
  });

  it("quien no ve el padrón (Recursos Humanos, un técnico) elige de los clientes finales y sí puede guardar", async () => {
    m.listSalesClients.mockImplementation(async () => {
      throw Object.assign(new Error("Tu rol no puede acceder"), { status: 403 });
    });
    m.createActivity.mockReset().mockResolvedValue({ id: 88 });
    render(
      <OpsActivityForm tone="core" forcedProjectMode="without_project" hideProjectModePicker initialResponsableId={7} hideResponsableSelect coreKind="comercial" tipoClave="comercial.entrega" />,
    );
    fireEvent.change(document.getElementById("oaf-titulo") as HTMLInputElement, { target: { value: "Entregar el teclado" } });
    fireEvent.change(screen.getByLabelText(/Descripción/), { target: { value: "Entregar 2 teclados en recepción y recabar la firma de recibido" } });
    await waitFor(() => {
      fireEvent.focus(cliente());
      fireEvent.change(cliente(), { target: { value: "Consul" } });
      expect(screen.getByRole("option", { name: /Consultorio Norte/ })).toBeInTheDocument();
    });
    fireEvent.mouseDown(screen.getByRole("option", { name: /Consultorio Norte/ }));
    await waitFor(() => expect(cliente().value).toBe("Consultorio Norte"));
    fireEvent.click(screen.getByRole("button", { name: /Crear|Asignar/ }));
    await waitFor(() => expect(m.createActivity).toHaveBeenCalled());
    expect(m.createActivity.mock.calls[0][1]).toMatchObject({ clienteFinalId: 31, tipoClave: "comercial.entrega" });
    expect(m.createActivity.mock.calls[0][1].clientId ?? null).toBeNull();
  });
});
