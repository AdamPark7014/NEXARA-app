import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MenuDeCuadrosContext, type MenuDeCuadros } from "@/components/app-shell/menu-context";

const listarProyectos = vi.fn();
const panel = vi.fn();
const fetchTeamBoard = vi.fn();
const resumenOperativo = vi.fn();
const listMyPendingApprovals = vi.fn();
const asistenciaDeHoy = vi.fn();
let veAsistencia = true;

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: { id: 1, email: "gerencia@nexara.com.mx", roleKey: "ceo" } }) }));
vi.mock("@/lib/inicio-asistencia", () => ({
  asistenciaDeHoy: (...a: unknown[]) => asistenciaDeHoy(...a),
  veAsistenciaDelEquipo: () => veAsistencia,
}));
vi.mock("@/lib/proyectos-api", () => ({ listarProyectos: (...a: unknown[]) => listarProyectos(...a) }));
vi.mock("@/lib/servicios-api", () => ({ serviciosApi: { panel: (...a: unknown[]) => panel(...a) } }));
vi.mock("@/lib/team-board-api", () => ({ fetchTeamBoard: (...a: unknown[]) => fetchTeamBoard(...a) }));
vi.mock("@/lib/operativo-api", () => ({ resumenOperativo: (...a: unknown[]) => resumenOperativo(...a) }));
vi.mock("@/lib/workflow-api", () => ({ listMyPendingApprovals: (...a: unknown[]) => listMyPendingApprovals(...a) }));

import InicioDeCuadros from "./page";

const MENU: MenuDeCuadros = {
  nombre: "Christian",
  listo: true,
  modulos: [
    { id: "erp-proyectos", label: "Proyectos", url: "/erp/proyectos" },
    { id: "erp-servicios", label: "Servicios", url: "/erp/servicios" },
    { id: "erp-operativo", label: "Operativo", url: "/erp/operativo" },
    { id: "pizarra", label: "Actividades", url: "/erp/pizarra" },
    { id: "erp-cotizaciones", label: "Cotizaciones", url: "/erp/cotizaciones", cuenta: "4" },
  ],
};

function montar(menu: MenuDeCuadros = MENU) {
  return render(
    <MenuDeCuadrosContext.Provider value={menu}>
      <InicioDeCuadros />
    </MenuDeCuadrosContext.Provider>,
  );
}

beforeEach(() => {
  veAsistencia = true;
  asistenciaDeHoy.mockReset().mockResolvedValue({ presentes: 1, total: 2 });
  listarProyectos.mockResolvedValue([
    { status: "ACTIVE", resumen: { enRiesgo: true, avance: { porcentaje: 20 } } },
    { status: "ACTIVE", resumen: { enRiesgo: false, avance: { porcentaje: 95 } } },
    { status: "COMPLETED", resumen: { avance: { porcentaje: 100 } } },
  ]);
  panel.mockResolvedValue({ nivel: "gestion", archivados: 2, clientes: [], misTickets: [] });
  fetchTeamBoard.mockResolvedValue({
    users: [
      { entradaHoyAt: "2026-12-16T15:00:00Z", enEsperaAprobacion: 1, openActivities: [{ id: 1, deQueEs: "TRASLADO", atrasada: true }] },
      { entradaHoyAt: null, openActivities: [{ id: 2, deQueEs: "PROYECTO" }] },
    ],
  });
  listMyPendingApprovals.mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]);
  resumenOperativo.mockResolvedValue({ comercialAbiertas: 4, tareasAbiertas: 7, clientesFinales: 12, prospectos: 3 });
});

describe("Inicio de cuadros con cifras (fila 1.3)", () => {
  it("cada cuadro grande trae sus tres cifras", async () => {
    montar();
    const proyectos = screen.getByRole("region", { name: "Proyectos" });
    await waitFor(() => expect(within(proyectos).getByText("en obra").nextSibling?.textContent).toBe("2"));
    expect(within(proyectos).getByText("por cerrar").nextSibling?.textContent).toBe("1");
    expect(within(proyectos).getByText("en riesgo").nextSibling?.textContent).toBe("1");
    // Las cuatro áreas (18-12-2026): Operativo cuenta solo lo interno; Comercial, sus clientes finales y ventas.
    const operativo = screen.getByRole("region", { name: "Operativo" });
    await waitFor(() => expect(within(operativo).getByText("tareas").nextSibling?.textContent).toBe("7"));
    expect(within(operativo).getByText("traslados").nextSibling?.textContent).toBe("1");
    expect(within(operativo).getByText("van tarde").nextSibling?.textContent).toBe("1");
    const comercial = screen.getByRole("region", { name: "Comercial" });
    await waitFor(() => expect(within(comercial).getByText("clientes finales").nextSibling?.textContent).toBe("12"));
    expect(within(comercial).getByText("ventas abiertas").nextSibling?.textContent).toBe("4");
    const servicios = screen.getByRole("region", { name: "Servicios" });
    await waitFor(() => expect(within(servicios).getByText("anteriores").nextSibling?.textContent).toBe("2"));
  });

  it("los atajos llevan a la pantalla ya filtrada", async () => {
    montar();
    const operativo = screen.getByRole("region", { name: "Operativo" });
    expect(within(operativo).getByRole("link", { name: /Traslados/ }).getAttribute("href")).toBe("/erp/operativo?vista=traslados");
    expect(within(operativo).queryByRole("link", { name: /De proyectos/ })).toBeNull();
    expect(screen.getByRole("link", { name: /^Operativo/ }).getAttribute("href") ?? "").toContain("area=interna");
    const proyectos = screen.getByRole("region", { name: "Proyectos" });
    expect(within(proyectos).getByRole("link", { name: /Cotizaciones/ }).getAttribute("href")).toBe("/erp/cotizaciones");
    expect(within(proyectos).queryByRole("link", { name: /Ventas/ })).toBeNull();
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Servicios" })).getByRole("link", { name: /Alta de cliente/ })).toBeTruthy());
  });

  it("arriba dice cuántas decisiones esperan y la asistencia de hoy", async () => {
    montar();
    // Con cifras en rojo abajo ya no dice «Lo demás va en orden» (capataz 19-12).
    await waitFor(() => expect(screen.getByText(/^3 decisiones te esperan\./)).toBeTruthy());
    expect(screen.getByText("te toca decidir").previousSibling?.textContent).toBe("3");
    expect(screen.getByText("asistencia").previousSibling?.textContent).toBe("1 / 2");
  });

  it("a quien no ve la asistencia de su gente (un técnico) no le sale la cifra ni se pide", async () => {
    veAsistencia = false;
    montar();
    await waitFor(() => expect(screen.getByText("te toca decidir")).toBeTruthy());
    expect(screen.queryByText("asistencia")).toBeNull();
    expect(asistenciaDeHoy).not.toHaveBeenCalled();
  });

  it("si una cifra no llega, su cuadro se queda sin números y los demás siguen", async () => {
    listarProyectos.mockRejectedValue(new Error("caído"));
    montar();
    const operativo = screen.getByRole("region", { name: "Operativo" });
    await waitFor(() => expect(within(operativo).getByText("traslados")).toBeTruthy());
    expect(within(screen.getByRole("region", { name: "Proyectos" })).queryByText("en obra")).toBeNull();
  });

  it("quien solo lleva sus actividades ve sus módulos, sin cuadros grandes ni llamadas de más", async () => {
    montar({ nombre: "Rubén", listo: true, modulos: [{ id: "mis-actividades", label: "Mis actividades", url: "/erp/mis-actividades" }] });
    expect(screen.queryByRole("region", { name: "Proyectos" })).toBeNull();
    expect(screen.getByRole("link", { name: /Mis actividades/ })).toBeTruthy();
    expect(listarProyectos).not.toHaveBeenCalled();
    expect(fetchTeamBoard).not.toHaveBeenCalled();
  });
});
