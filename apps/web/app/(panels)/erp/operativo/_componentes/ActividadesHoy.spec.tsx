import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok" }) }));
const api = vi.hoisted(() => ({ fetchTeamBoard: vi.fn() }));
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
        { id: 1, titulo: "Cableado", deQueEs: "PROYECTO", atrasada: false },
        { id: 2, titulo: "Llevar escalera", deQueEs: "TRASLADO", vertiente: "OPERATIVO", atrasada: true },
      ],
      2,
    ),
    persona(21, "Israel Ramos", 3, 1, [
      { id: 3, titulo: "Buscar licitaciones", deQueEs: "TAREA", vertiente: "OPERATIVO" },
      { id: 1, titulo: "Cableado", deQueEs: "PROYECTO" },
    ]),
  ],
};

describe("ActividadesHoy", () => {
  beforeEach(() => api.fetchTeamBoard.mockReset());

  const titulos = () =>
    within(screen.getByRole("list", { name: "Actividades internas de hoy" }))
      .getAllByRole("link")
      .map((l) => l.textContent);

  it("solo cuenta y enseña lo interno: lo de proyectos está en Actividades", async () => {
    api.fetchTeamBoard.mockResolvedValue(tablero);
    render(<ActividadesHoy />);
    await screen.findByRole("list", { name: "Actividades internas de hoy" });
    expect(titulos().sort()).toEqual(["Buscar licitaciones", "Llevar escalera"]);
    expect(screen.getByRole("button", { name: "Ver todas las internas" }).textContent).toContain("2");
  });

  it("cada cifra filtra la lista aquí mismo, sin mandar a la pizarra", async () => {
    api.fetchTeamBoard.mockResolvedValue(tablero);
    render(<ActividadesHoy />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver las que van tarde" }));
    expect(titulos()).toEqual(["Llevar escalera"]);
    fireEvent.click(screen.getByRole("button", { name: "Ver todas las internas" }));
    expect(titulos()).toHaveLength(2);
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
    expect(await screen.findByRole("list", { name: "Actividades internas de hoy" })).toBeTruthy();
  });
});
