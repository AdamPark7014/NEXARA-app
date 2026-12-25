import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok" }) }));
const api = vi.hoisted(() => ({ fetchTeamBoard: vi.fn() }));
vi.mock("@/lib/revisiones-api", () => ({
  fetchRevisiones: async () => ({ pendientes: [{ paraTi: true }, { paraTi: true }, { paraTi: false }], revisadas: [] }),
}));
vi.mock("@/lib/team-board-api", async (original) => ({
  ...(await original<typeof import("@/lib/team-board-api")>()),
  ...api,
}));

import ActividadesHoy from "./ActividadesHoy";

const persona = (id: number, nombre: string, asignadas: number, cerradas: number, abiertas: object[] = [], enEspera = 0) => ({
  id,
  nombre,
  email: `${id}@nexara.com.mx`,
  avatarUrl: null,
  puesto: null,
  status: "activo",
  currentActivity: null,
  clockInAt: null,
  workedMinutes: null,
  activityStartedAt: null,
  activityElapsedMinutes: null,
  openActivities: abiertas,
  enEsperaAprobacion: enEspera,
  kpis: { asignadas, cerradas },
});

const tablero = {
  scope: "subtree",
  desde: "2026-12-16",
  hasta: "2026-12-16",
  users: [
    persona(
      20,
      "Iván Camargo",
      4,
      3,
      [
        { id: 1, deQueEs: "PROYECTO", atrasada: false },
        { id: 2, deQueEs: "TRASLADO", atrasada: true },
      ],
      2,
    ),
    persona(21, "Israel Ramos", 3, 1, [
      { id: 3, deQueEs: "TAREA" },
      { id: 1, deQueEs: "PROYECTO" },
    ]),
  ],
};

describe("ActividadesHoy", () => {
  beforeEach(() => api.fetchTeamBoard.mockReset());

  it("dice cuántas hay, cuántas esperan revisión y cuántas van tarde", async () => {
    api.fetchTeamBoard.mockResolvedValue(tablero);
    render(<ActividadesHoy />);
    const cifras = await screen.findByRole("group", { name: "Actividades de hoy en cifras" });
    // La 1 la llevan dos personas: se cuenta una vez.
    expect(within(cifras).getByText("3").nextSibling?.textContent).toBe("actividades abiertas");
    expect(
      within(cifras)
        .getByRole("link", { name: /2\s*por revisar/ })
        .getAttribute("href"),
    ).toBe("/erp/pizarra?vista=revision");
    expect(within(cifras).getByText("1").nextSibling?.textContent).toBe("van tarde");
  });

  it("desglosa de qué son y cada tipo abre la pizarra filtrada", async () => {
    api.fetchTeamBoard.mockResolvedValue(tablero);
    render(<ActividadesHoy />);
    const deQue = await screen.findByRole("list", { name: "De qué son" });
    const proyecto = within(deQue).getByRole("link", { name: /Proyecto/ });
    expect(proyecto.textContent).toContain("1");
    expect(proyecto.getAttribute("href")).toBe("/erp/pizarra?vista=equipo&de=PROYECTO");
    expect(within(deQue).getByRole("link", { name: /Servicio/ }).textContent).toContain("Aún no hay clientes de servicio");
    // Adam (17-12-2026): un traslado dice si es de un proyecto, de un servicio o de oficina; lo comercial va aparte.
    expect(within(deQue).getByRole("link", { name: /Traslado/ }).textContent).toContain("De un proyecto, un servicio o de oficina");
    expect(within(deQue).getByRole("link", { name: /Cliente comercial/ }).getAttribute("href")).toBe("/erp/pizarra?vista=equipo&de=COMERCIAL");
    expect(within(deQue).getByRole("link", { name: /Interna/ }).textContent).toContain("Oficina y pendientes internos");
  });

  it("cada persona del equipo dice cuántas cerró de las suyas y abre su pizarra", async () => {
    api.fetchTeamBoard.mockResolvedValue(tablero);
    render(<ActividadesHoy />);
    const equipo = await screen.findByRole("list", { name: "Equipo hoy" });
    const ivan = within(equipo).getByRole("link", { name: /Iván/ });
    expect(ivan.textContent).toContain("3 de 4");
    expect(ivan.getAttribute("href")).toBe("/erp/pizarra/20");
  });

  it("sin gente a cargo lo dice y no inventa ceros", async () => {
    api.fetchTeamBoard.mockResolvedValue({ ...tablero, users: [] });
    render(<ActividadesHoy />);
    expect(await screen.findByText("Nadie a tu cargo lleva actividades hoy")).toBeTruthy();
  });

  it("si falla, deja reintentar", async () => {
    api.fetchTeamBoard.mockRejectedValueOnce(new Error("caído")).mockResolvedValueOnce(tablero);
    render(<ActividadesHoy />);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("list", { name: "Equipo hoy" })).toBeTruthy();
  });
});
