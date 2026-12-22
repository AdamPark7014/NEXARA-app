import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cambiar la hora de inicio tiraba la página («Esta sección no cargó bien.»): con el día ya puesto, la hora a
 * medio escribir («1», «10:0») llegaba a `toISOString()` durante el dibujo del formulario (22-12-2026).
 */
const m = vi.hoisted(() => ({
  user: { id: 7, token: "tok", isSuperAdmin: true, role: { nombre: "Superadmin" } },
  createActivity: vi.fn(),
  createMyActivity: vi.fn(),
  listAssignableUsers: vi.fn(),
  salida: vi.fn(),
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
}));
vi.mock("@/lib/my-activities-api", async (original) => ({ ...(await original<object>()), createMyActivity: m.createMyActivity }));
vi.mock("@/lib/sales-api", async (original) => ({
  ...(await original<object>()),
  getClientPermissions: async () => ({}),
  listSalesClients: async () => [],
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

const campo = (id: string) => document.getElementById(id) as HTMLInputElement;

async function abrir(props: { selfAssign?: boolean }) {
  render(
    <OpsActivityForm
      tone="core"
      coreKind="administrativa"
      forcedProjectMode="without_project"
      hideProjectModePicker
      initialResponsableId={7}
      hideResponsableSelect
      {...props}
    />,
  );
  // La entrada de quien la hace al asignar a otro; al autoasignarse no se pide la lista y queda la de la oficina.
  await waitFor(() => expect(campo("oaf-hora")?.value).toBe(props.selfAssign ? "10:00" : "08:00"));
  fireEvent.change(campo("oaf-dia"), { target: { value: "2027-01-15" } });
}

describe("Hora de inicio al crear una actividad", () => {
  beforeEach(() => {
    m.listAssignableUsers.mockResolvedValue([{ id: 7, nombre: "Persona de Prueba", horaEntrada: "08:00" }]);
  });

  for (const [quien, props] of [
    ["al asignar a otra persona", {}],
    ["al asignarse a uno mismo", { selfAssign: true }],
  ] as const) {
    it(`se borra y se vuelve a escribir sin que se caiga la página, ${quien}`, async () => {
      const user = userEvent.setup();
      await abrir(props);
      const hora = campo("oaf-hora");
      await user.click(hora);
      const antes = hora.value;
      await user.keyboard("{Backspace}");
      expect(campo("oaf-hora").value).toBe(antes.slice(0, 4));
      await user.keyboard("{Backspace}{Backspace}{Backspace}{Backspace}");
      // Se puede vaciar: ya no regresa sola a la de siempre a media escritura.
      expect(campo("oaf-hora").value).toBe("");
      await user.keyboard("1430");
      expect(campo("oaf-hora").value).toBe("14:30");
      expect(m.salida).toHaveBeenLastCalledWith("2027-01-15T20:30:00.000Z");
    });
  }

  it("vacía, al salir vuelve la entrada de quien la hace", async () => {
    const user = userEvent.setup();
    await abrir({});
    await user.clear(campo("oaf-hora"));
    await user.tab();
    expect(campo("oaf-hora").value).toBe("08:00");
  });

  it("una hora que no existe se avisa y no se crea nada", async () => {
    const user = userEvent.setup();
    await abrir({ selfAssign: true });
    fireEvent.change(campo("oaf-titulo"), { target: { value: "Ordenar el archivo de planos" } });
    await user.clear(campo("oaf-hora"));
    await user.type(campo("oaf-hora"), "2570");
    await user.click(screen.getByRole("button", { name: "Crear mi actividad" }));
    expect((await screen.findAllByText(/hora de inicio completa/i)).length).toBeGreaterThan(0);
    expect(m.createMyActivity).not.toHaveBeenCalled();
    expect(m.createActivity).not.toHaveBeenCalled();
  });
});
