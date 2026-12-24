import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

import OperativoPage from "./page";

const ANA = {
  id: 5,
  nombre: "Ana Ruiz",
  empresa: "TaskUs",
  correo: "ana@taskus.com",
  telefono: "2221234567",
  origen: "contacto-page",
  estado: "NEW",
  mensaje: "Dos cámaras del piso 3 no dan imagen.",
  creado: "2026-12-15T18:00:00.000Z",
  tomadoPor: null,
  yaEsCliente: [{ vertiente: "servicio", id: 7, nombre: "TaskUs", por: "nombre" }],
};

beforeEach(() => {
  api.resumenOperativo.mockResolvedValue({ comercialAbiertas: 0, tareasAbiertas: 0, clientesFinales: 0, prospectos: 4 });
  api.listarActividadesOperativas.mockResolvedValue([]);
  api.listarClientesFinales.mockResolvedValue([]);
  api.listarProspectos.mockResolvedValue({ puedes: { proyecto: true, servicio: true }, filas: [ANA] });
});
afterEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

const abrirProspectos = async () => {
  // Prospectos vive en el área Comercial (las cuatro áreas, 18-12-2026).
  window.history.replaceState(null, "", "/erp/operativo?area=comercial");
  render(<OperativoPage />);
  fireEvent.click(await screen.findByRole("tab", { name: /Prospectos/ }));
};

describe("Operativo › Prospectos", () => {
  it("la pestaña dice cuántos esperan y enseña a quien ya es cliente con su botón", async () => {
    await abrirProspectos();
    expect((await screen.findByRole("tab", { name: /Prospectos/ })).textContent).toContain("4");
    expect(await screen.findByText("Ana Ruiz · TaskUs")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mandar a servicio de TaskUs" })).toBeTruthy();
    expect(api.listarProspectos).toHaveBeenCalledWith("tok-sesion");
  });

  it("aquí no hay botón de alta: los prospectos llegan del sitio", async () => {
    await abrirProspectos();
    await screen.findByText("Ana Ruiz · TaskUs");
    expect(screen.queryByRole("button", { name: /Nueva venta|Nueva tarea|Nuevo cliente final/ })).toBeNull();
  });

  it("la búsqueda filtra lo que ya está en pantalla", async () => {
    await abrirProspectos();
    await screen.findByText("Ana Ruiz · TaskUs");
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "ferretería" } });
    await waitFor(() => expect(screen.queryByText("Ana Ruiz · TaskUs")).toBeNull());
    expect(await screen.findByText("Nada con esa búsqueda")).toBeTruthy();
  });

  it("sin prospectos lo dice con calma", async () => {
    api.listarProspectos.mockResolvedValue({ puedes: { proyecto: true, servicio: true }, filas: [] });
    await abrirProspectos();
    expect(await screen.findByText("Sin prospectos esperando")).toBeTruthy();
  });

  it("si no carga, avisa y deja reintentar", async () => {
    api.listarProspectos.mockRejectedValueOnce(new Error("Sin conexión"));
    await abrirProspectos();
    expect((await screen.findByRole("alert")).textContent).toContain("Sin conexión");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Ana Ruiz · TaskUs")).toBeTruthy();
  });
});
