import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok-sesion" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const api = vi.hoisted(() => ({
  resumenOperativo: vi.fn(),
  listarActividadesOperativas: vi.fn(),
  listarClientesFinales: vi.fn(),
  listarProspectos: vi.fn(),
}));
vi.mock("@/lib/operativo-api", async (original) => ({ ...(await original<typeof import("@/lib/operativo-api")>()), ...api }));
vi.mock("./_componentes/ActividadesHoy", () => ({ default: () => <p>Vista de actividades de hoy</p> }));
vi.mock("./_componentes/TrasladosHoy", () => ({ default: () => <p>Vista de traslados de hoy</p> }));

import OperativoPage from "./page";

beforeEach(() => {
  api.resumenOperativo.mockResolvedValue({ comercialAbiertas: 2, tareasAbiertas: 1, clientesFinales: 3, prospectos: 0 });
  api.listarActividadesOperativas.mockResolvedValue([]);
  api.listarClientesFinales.mockResolvedValue([]);
  api.listarProspectos.mockResolvedValue({ puedes: { proyecto: true, servicio: true }, filas: [] });
});
afterEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("Operativo: pestañas de la maqueta aprobada", () => {
  it("abre en Actividades, con Traslados y Clientes finales enseguida; lo de antes sigue en su pestaña", async () => {
    render(<OperativoPage />);
    expect(await screen.findByText("Vista de actividades de hoy")).toBeTruthy();
    const pestañas = screen.getAllByRole("tab").map((t) => t.textContent?.replace(/\d+/g, "").trim());
    expect(pestañas).toEqual(["Actividades", "Traslados", "Clientes finales", "Tareas", "Comercial", "Prospectos"]);
    // Actividades no pide listas de Operativo ni pone buscador.
    expect(api.listarActividadesOperativas).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Buscar")).toBeNull();
  });

  it("?vista=traslados abre esa pestaña", async () => {
    window.history.replaceState(null, "", "/erp/operativo?vista=traslados");
    render(<OperativoPage />);
    expect(await screen.findByText("Vista de traslados de hoy")).toBeTruthy();
  });

  it("Tareas sigue funcionando como antes: lista, buscador y botón de alta", async () => {
    render(<OperativoPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /Tareas/ }));
    expect(await screen.findByText("Sin tareas")).toBeTruthy();
    expect(screen.getByLabelText("Buscar")).toBeTruthy();
    expect(api.listarActividadesOperativas).toHaveBeenCalledWith("tok-sesion", { tipo: "tarea", estado: "abiertas", buscar: "" });
  });
});
