import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TeamBoardUser } from "@/lib/team-board-api";
import InicioDirector from "./InicioDirector";

const { replace, push } = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push }),
  usePathname: () => "/erp/executive",
  useSearchParams: () => new URLSearchParams(),
}));

let usuario: Record<string, unknown> | null = { id: 7, nombre: "Valeria Montes", email: "valeria@nexara.com.mx", role: "CEO", roleKey: "ceo", token: "tok" };
vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: usuario, token: (usuario as { token?: string } | null)?.token ?? null }),
}));

const api = vi.hoisted(() => ({
  cargarEsperas: vi.fn(),
  cargarCotizaciones: vi.fn(),
  cargarKpisPeriodo: vi.fn(),
  cargarEquipo: vi.fn(),
  cargarActividadViva: vi.fn(),
  cargarAgenda: vi.fn(),
  abrirMensajeDirecto: vi.fn(),
  aprobarEspera: vi.fn(),
}));
vi.mock("@/lib/inicio-api", async (original) => ({ ...(await original<typeof import("@/lib/inicio-api")>()), ...api }));
const dineroApi = vi.hoisted(() => ({ cargarDinero: vi.fn() }));
vi.mock("@/lib/dinero-api", async (original) => ({ ...(await original<typeof import("@/lib/dinero-api")>()), ...dineroApi }));

const DINERO = {
  hoy: "2026-12-04",
  caja: { total: 120_000.5, cuentas: [{ id: 1, nombre: "BBVA", saldo: 120_000.5, moneda: "MXN" }] },
  porCobrar: 80_000,
  porPagar: { proveedores: 30_000, nomina: 25_000, gastos: 0, viaticos: 1_840, total: 56_840 },
  capitalDeTrabajo: 143_160.5,
  flujo13: [],
  alerta: null,
};

/** Viernes 4 de diciembre de 2026, 09:41 en México. */
const AHORA = new Date("2026-12-04T15:41:00.000Z");

const esperas = [
  { clave: "aprobacion-1", origen: "workflow", aprobacionId: 1, clase: "compra", titulo: "Orden de compra 1187 · Almacén", detalle: null, solicita: "Emilio Ramos", creadaAt: "2026-12-04T14:40:00.000Z", importe: 48_720.5, moneda: "MXN", href: "/erp/approvals?highlight=1" },
  { clave: "aprobacion-2", origen: "workflow", aprobacionId: 2, clase: "viatico", titulo: "Viáticos · Tehuacán, 1 día", detalle: null, solicita: "Rodrigo Palacios", creadaAt: "2026-12-04T13:55:00.000Z", importe: 1_840, moneda: "MXN", href: "/erp/approvals?highlight=2" },
];

const persona = (id: number, nombre: string, o: Partial<TeamBoardUser>): TeamBoardUser =>
  ({ id, nombre, email: `${id}@nexara.com.mx`, avatarUrl: null, puesto: null, status: "activo", currentActivity: null, clockInAt: null, workedMinutes: null, activityStartedAt: null, activityElapsedMinutes: null, ...o }) as TeamBoardUser;

const kpi = (pct: number, medidas: number, aTiempo: number) => ({ equipo: { totales: { entregas: { medidas, aTiempo, pctATiempo: pct } } } });

function datosBuenos() {
  api.cargarEsperas.mockResolvedValue(esperas);
  api.cargarCotizaciones.mockResolvedValue([
    { id: 1, folio: "NEX-1", estado: "ENVIADA", total: 154_593.2, currency: "MXN", validUntil: "2026-12-30T00:00:00.000Z", sentAt: "2026-12-02T17:00:00.000Z" },
    { id: 2, folio: "NEX-2", estado: "APROBADA", total: 116_508, currency: "MXN", aceptadaAt: "2026-12-03T18:00:00.000Z", proyectoId: null },
  ]);
  api.cargarKpisPeriodo.mockImplementation(async (_t: string, r: { desde: string }) => (r.desde === "2026-11-30" ? kpi(91, 54, 49) : kpi(88, 40, 35)));
  api.cargarEquipo.mockResolvedValue({
    scope: "subtree",
    users: [
      persona(11, "Joel Rangel", { status: "atrasado", currentLateMinutes: 45, currentLateReason: "inicio", openActivities: [{ id: 9, anNumber: "AN-0142", titulo: "Revisión en Hotel Casa Azul", estatus: "Asignada", evidenceStatus: "x", progressPct: 0, coreKind: null, fechaFinalizacion: null, atrasada: true, minutosAtraso: 45 }] }),
      persona(12, "Diego Ramírez", { status: "activo" }),
      persona(13, "Rodrigo Palacios", { status: "libre" }),
    ],
  });
  api.cargarActividadViva.mockResolvedValue([{ id: "n-1", kind: "notification", at: "2026-12-04T15:38:00.000Z", title: "Ya quedó el tablero", actorName: "Mariana López", icon: "x", deepLink: "/erp/chat?channel=3" }]);
  api.cargarAgenda.mockResolvedValue([{ id: 5, tipo: "EXTRAORDINARIA", titulo: "Junta de operación", fecha: "2026-12-04T00:00:00.000Z", horaInicio: "11:00", estado: "PROGRAMADA", asistentes: 6, acuerdos: 0 }]);
}

async function montar() {
  render(<InicioDirector />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(AHORA);
  replace.mockReset();
  push.mockReset();
  Object.values(api).forEach((f) => f.mockReset());
  dineroApi.cargarDinero.mockReset();
  usuario = { id: 7, nombre: "Valeria Montes", email: "valeria@nexara.com.mx", role: "CEO", roleKey: "ceo", token: "tok" };
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Inicio del dueño en cuatro bloques (maqueta 11-12-2026)", () => {
  it("pinta Hoy en campo, Actividades atrasadas, Espera tu firma y Cotizaciones de la semana", async () => {
    datosBuenos();
    await montar();
    expect(screen.getByText("Valeria", { exact: false }).textContent).toContain("Buenos días, Valeria · viernes 4 de diciembre, 09:41");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2 aprobaciones esperan · $50,560.50");

    const campo = within(screen.getByRole("region", { name: "Hoy en campo" }));
    expect(campo.getByText("trabajando")).toBeTruthy();
    expect(campo.getByText("sin entrada")).toBeTruthy();

    const atrasadas = within(screen.getByRole("region", { name: "Actividades atrasadas" }));
    expect(atrasadas.getByText("Revisión en Hotel Casa Azul")).toBeTruthy();
    expect(atrasadas.getByText("Joel Rangel")).toBeTruthy();
    expect(atrasadas.getByRole("link", { name: "Ver Revisión en Hotel Casa Azul" }).getAttribute("href")).toBe("/erp/actividades/9");

    expect(screen.getByRole("region", { name: "Espera tu firma" })).toBeTruthy();

    const cot = within(screen.getByRole("region", { name: "Cotizaciones de la semana" }));
    expect(cot.getByText("enviadas")).toBeTruthy();
    expect(cot.getByText("Firmada")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("no muestra cifras de dinero ni pide la contabilidad", async () => {
    usuario = { id: 7, nombre: "Valeria Montes", email: "valeria@nexara.com.mx", role: "CEO", roleKey: "ceo", token: "tok", permissions: ["contabilidad.view"] };
    datosBuenos();
    dineroApi.cargarDinero.mockResolvedValue(DINERO);
    await montar();
    expect(dineroApi.cargarDinero).not.toHaveBeenCalled();
    for (const t of ["Por cerrar", "Ganadas", "Por cobrar", "Por pagar", "Caja"]) expect(screen.queryByText(t)).toBeNull();
    expect(screen.queryByText("$154,593.20")).toBeNull();
    expect(api.cargarKpisPeriodo).not.toHaveBeenCalled();
    expect(api.cargarActividadViva).not.toHaveBeenCalled();
  });

  it("una falla no tumba los demás bloques y deja reintentar", async () => {
    datosBuenos();
    api.cargarCotizaciones.mockRejectedValue(new Error(JSON.stringify({ message: "El servidor tuvo un problema." })));
    await montar();
    const cot = within(screen.getByRole("region", { name: "Cotizaciones de la semana" }));
    expect(cot.getByText("El servidor tuvo un problema.")).toBeTruthy();
    expect(screen.getByText("Revisión en Hotel Casa Azul")).toBeTruthy();
    api.cargarCotizaciones.mockResolvedValue([]);
    await act(async () => {
      fireEvent.click(cot.getByRole("button", { name: "Reintentar" }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(within(screen.getByRole("region", { name: "Cotizaciones de la semana" })).getByText("Esta semana no se ha movido ninguna.")).toBeTruthy();
  });

  it("sin nada atrasado dice «Todo al día»", async () => {
    datosBuenos();
    api.cargarEquipo.mockResolvedValue({ scope: "subtree", users: [persona(12, "Diego Ramírez", { status: "activo", entradaHoyAt: "2026-12-04T14:00:00.000Z" })] });
    await montar();
    expect(screen.getByText("Todo al día: nada atrasado.")).toBeTruthy();
  });

});
