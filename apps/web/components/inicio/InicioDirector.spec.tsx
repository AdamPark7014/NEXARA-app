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
    { id: 1, folio: "NEX-1", estado: "ENVIADA", total: 154_593.2, currency: "MXN", validUntil: "2026-12-30T00:00:00.000Z" },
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

describe("Inicio del director", () => {
  it("dice el día en una frase y pinta cada bloque con datos reales", async () => {
    datosBuenos();
    await montar();
    expect(screen.getByText("Valeria", { exact: false }).textContent).toContain("Buenos días, Valeria · viernes 4 de diciembre, 09:41");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("2 aprobaciones esperan · $50,560.50");
    expect(screen.getByText("1 persona del equipo necesita atención. Lo demás va en orden: 2 de 3 van a tiempo.")).toBeTruthy();

    const cifras = within(screen.getByRole("region", { name: "Cifras del periodo" }));
    expect(cifras.getByText("$154,593.20")).toBeTruthy();
    expect(cifras.getByText("$116,508.00")).toBeTruthy();
    expect(cifras.getByText("91 %")).toBeTruthy();
    expect(cifras.getByText("49 de 54 terminadas a tiempo")).toBeTruthy();
    expect(cifras.getByText(/3\s*pts/)).toBeTruthy();

    expect(screen.getByText("Joel Rangel")).toBeTruthy();
    expect(screen.getByText("Atrasado 45 min · no la ha iniciado")).toBeTruthy();
    expect(screen.getByText("Los otros 2 van bien")).toBeTruthy();
    expect(screen.getByText("Ya quedó el tablero")).toBeTruthy();
    expect(screen.getByText("Junta de operación")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Vista ejecutiva completa/ }).getAttribute("href")).toBe("/erp/executive?vista=ejecutiva");
    expect(replace).not.toHaveBeenCalled();
  });

  it("una falla no tumba las demás: el bloque que falló pide Reintentar y el resto sigue", async () => {
    datosBuenos();
    api.cargarCotizaciones.mockRejectedValue(new Error(JSON.stringify({ message: "El servidor tuvo un problema." })));
    api.cargarActividadViva.mockRejectedValue(new Error("HTTP 502"));
    await montar();
    // lo que falló
    expect(within(screen.getByRole("region", { name: "Cifras del periodo" })).getAllByRole("button", { name: "Reintentar" }).length).toBeGreaterThan(0);
    expect(screen.getByText("El servidor tuvo un problema.")).toBeTruthy();
    expect(screen.getByText("El servidor tuvo un problema. Vuelve a intentarlo en un momento.")).toBeTruthy(); // 502 de la actividad
    // lo que no
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("2 aprobaciones esperan");
    expect(screen.getByText("91 %")).toBeTruthy();
    expect(screen.getByText("Joel Rangel")).toBeTruthy();
    expect(screen.getByText("Junta de operación")).toBeTruthy();

    // «Reintentar» de las cifras vuelve a pedir y ya trae datos
    api.cargarCotizaciones.mockResolvedValue([]);
    const antes = api.cargarCotizaciones.mock.calls.length;
    await act(async () => {
      fireEvent.click(within(screen.getByRole("region", { name: "Cifras del periodo" })).getAllByRole("button", { name: "Reintentar" })[0]!);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(api.cargarCotizaciones.mock.calls.length).toBe(antes + 1);
    expect(screen.getByText("Ninguna cotización enviada")).toBeTruthy();
  });

  it("sin permiso en un bloque lo dice sin ofrecer reintentar; sin permiso en las dos fuentes quita el conmutador", async () => {
    datosBuenos();
    api.cargarAgenda.mockRejectedValue(new Error(JSON.stringify({ statusCode: 403, message: "Forbidden resource" })));
    await montar();
    expect(screen.getByText("Tu rol no tiene agenda de reuniones.")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Periodo de las cifras" })).toBeTruthy();
    cleanup();

    datosBuenos();
    api.cargarCotizaciones.mockRejectedValue(new Error("HTTP 403"));
    api.cargarKpisPeriodo.mockRejectedValue(new Error("HTTP 403"));
    await montar();
    expect(screen.queryByRole("group", { name: "Periodo de las cifras" })).toBeNull();
    expect(screen.getAllByText("Tu rol no ve las cotizaciones.")).toHaveLength(2);
  });

  it("cambiar de periodo pide el mismo largo contra el anterior y se acuerda de la elección", async () => {
    datosBuenos();
    await montar();
    // semana: lunes 30 nov → hoy contra lunes 23 → viernes 27
    expect(api.cargarKpisPeriodo).toHaveBeenCalledWith("tok", { desde: "2026-11-30", hasta: "2026-12-04" });
    expect(api.cargarKpisPeriodo).toHaveBeenCalledWith("tok", { desde: "2026-11-23", hasta: "2026-11-27" });
    await act(async () => {
      fireEvent.click(within(screen.getByRole("group", { name: "Periodo de las cifras" })).getByRole("button", { name: "Hoy" }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(api.cargarKpisPeriodo).toHaveBeenCalledWith("tok", { desde: "2026-12-04", hasta: "2026-12-04" });
    expect(api.cargarKpisPeriodo).toHaveBeenCalledWith("tok", { desde: "2026-12-03", hasta: "2026-12-03" });
    expect(window.localStorage.getItem("nx-inicio-periodo")).toBe("hoy");
  });

  it("«Chat» abre el mensaje directo existente y navega a él", async () => {
    datosBuenos();
    api.cargarEquipo.mockResolvedValue({ scope: "subtree", users: [persona(11, "Joel Rangel", { status: "atrasado", currentLateMinutes: 45 })] });
    api.abrirMensajeDirecto.mockResolvedValueOnce(42);
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Abrir chat con Joel Rangel" }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(api.abrirMensajeDirecto).toHaveBeenCalledWith("tok", 11);
    expect(push).toHaveBeenCalledWith("/erp/chat?channel=42");
  });

  it("si «Chat» falla, dice por qué con el mensaje de la API y deja volver a intentar", async () => {
    datosBuenos();
    api.cargarEquipo.mockResolvedValue({ scope: "subtree", users: [persona(11, "Joel Rangel", { status: "atrasado", currentLateMinutes: 45 })] });
    api.abrirMensajeDirecto.mockRejectedValueOnce(new Error(JSON.stringify({ message: "No puedes escribirle a esa persona." })));
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Abrir chat con Joel Rangel" }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText("No puedes escribirle a esa persona.")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Abrir chat con Joel Rangel" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("«Llamar» solo aparece si la persona trae teléfono", async () => {
    datosBuenos();
    api.cargarEquipo.mockResolvedValue({
      scope: "subtree",
      users: [persona(11, "Joel Rangel", { status: "atrasado", currentLateMinutes: 45, telefono: "222 696 0350" } as Partial<TeamBoardUser>), persona(12, "Brenda Salas", { status: "atrasado", currentLateMinutes: 30 })],
    });
    await montar();
    const llamar = screen.getAllByRole("link", { name: /^Llamar a / });
    expect(llamar).toHaveLength(1);
    expect(llamar[0]!.getAttribute("href")).toBe("tel:2226960350");
  });

  it("nadie necesita atención: lo dice en positivo", async () => {
    datosBuenos();
    api.cargarEquipo.mockResolvedValue({ scope: "subtree", users: [persona(12, "Diego Ramírez", { status: "activo" })] });
    await montar();
    expect(screen.getAllByText("Todo el equipo va bien").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Abrir chat/ })).toBeNull();
  });

  it("quien no es de dirección va al resumen general y no pide nada", async () => {
    usuario = { id: 9, nombre: "Técnico", email: "t@nexara.com.mx", role: "Técnico", roleKey: "ing_campo", token: "tok" };
    datosBuenos();
    await montar();
    expect(replace).toHaveBeenCalledWith("/erp/dashboard");
    expect(api.cargarEsperas).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("sin nada por aprobar, el día se dice así", async () => {
    datosBuenos();
    api.cargarEsperas.mockResolvedValue([]);
    await montar();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Nada espera tu aprobación");
    expect(screen.getAllByText("Nada espera tu aprobación")).toHaveLength(2);
  });

  describe("dinero: caja, por cobrar y por pagar salen de accounting/dinero", () => {
    const conContabilidad = () => {
      usuario = { id: 7, nombre: "Valeria Montes", email: "valeria@nexara.com.mx", role: "CEO", roleKey: "ceo", token: "tok", permissions: ["contabilidad.view"] };
    };

    it("con permiso de contabilidad pinta las tres cifras de la API", async () => {
      conContabilidad();
      datosBuenos();
      dineroApi.cargarDinero.mockResolvedValue(DINERO);
      await montar();
      const dinero = within(screen.getByRole("region", { name: "Dinero" }));
      expect(dinero.getByText("Caja")).toBeTruthy();
      expect(dinero.getByText("$120,000.50")).toBeTruthy();
      expect(dinero.getByText("$80,000.00")).toBeTruthy();
      expect(dinero.getByText("$56,840.00")).toBeTruthy();
      expect(dinero.getByText("Proveedores $30,000.00 · Nómina $25,000.00 · Viáticos $1,840.00")).toBeTruthy();
    });

    it("sin permiso de contabilidad no se pide ni se muestra nada", async () => {
      datosBuenos();
      await montar();
      expect(dineroApi.cargarDinero).not.toHaveBeenCalled();
      expect(screen.queryByRole("region", { name: "Dinero" })).toBeNull();
    });

    it("si la API contesta 403 el bloque desaparece (ni una cifra «sin acceso»)", async () => {
      conContabilidad();
      datosBuenos();
      dineroApi.cargarDinero.mockRejectedValue(Object.assign(new Error(JSON.stringify({ statusCode: 403, message: "Forbidden resource" })), { status: 403 }));
      await montar();
      expect(screen.queryByRole("region", { name: "Dinero" })).toBeNull();
      expect(screen.queryByText("Tu rol no ve el dinero.")).toBeNull();
    });

    it("si falla de otra manera, dice el mensaje de la API y deja reintentar sin tumbar lo demás", async () => {
      conContabilidad();
      datosBuenos();
      dineroApi.cargarDinero.mockRejectedValueOnce(new Error(JSON.stringify({ message: "La contabilidad no contestó." })));
      await montar();
      const dinero = within(screen.getByRole("region", { name: "Dinero" }));
      expect(dinero.getByText("La contabilidad no contestó.")).toBeTruthy();
      expect(screen.getByText("$154,593.20")).toBeTruthy();
      dineroApi.cargarDinero.mockResolvedValue(DINERO);
      await act(async () => {
        fireEvent.click(dinero.getByRole("button", { name: "Reintentar" }));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(within(screen.getByRole("region", { name: "Dinero" })).getByText("$120,000.50")).toBeTruthy();
    });
  });
});
