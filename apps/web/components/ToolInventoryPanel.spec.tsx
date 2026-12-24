import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Inventario de herramientas: quién trae cada una, lo prestado arriba, y las acciones solo para quien inventaría.
 * «Completar códigos» pide una confirmación ligera y avisa cuántas revisó y completó.
 */

const usuario = vi.hoisted(() => ({ actual: { id: 1, token: "jwt", permissions: ["tools.manage"] as string[] } }));
const completar = vi.hoisted(() => vi.fn());
const avisos = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));

vi.mock("./UserContext", () => ({ useUser: () => ({ user: usuario.actual }) }));
vi.mock("@/lib/api-base", () => ({ buildApiUrl: (p: string) => `/api/${p}`, getSocketBaseUrl: () => "" }));
vi.mock("@/lib/realtime-socket", () => ({ createRealtimeSocket: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("@/lib/almacen-api", () => ({ completarCodigosHerramientas: completar }));
vi.mock("@/components/Toast", () => ({ toast: avisos }));
vi.mock("@/components/almacen/EtiquetasHerramientaDialog", () => ({ default: () => null }));

import ToolInventoryPanel from "./ToolInventoryPanel";

const base = {
  id: 7,
  toolName: "Multímetro",
  model: "Fluke 117",
  serialNumber: "SN-1",
  codigoInterno: "MUL-00001",
  barcode: "MUL-00001",
  panoramicPhotoUrl: "",
  serialPhotoUrl: "",
  status: "AVAILABLE",
  poseedor: null as unknown,
};
const rotomartillo = {
  ...base,
  id: 8,
  toolName: "Rotomartillo",
  model: "Bosch GBH 2-26",
  status: "ASSIGNED",
  poseedor: {
    persona: { id: 16, nombre: "Israel Ramos", avatarUrl: null },
    tipo: "PRESTAMO",
    prestamoId: 41,
    vuelve: "2020-01-10",
    tarde: 3,
    para: { tipo: "PROYECTO", nombre: "Bodega norte" },
  },
};
let inventario: unknown[] = [base];
const abrirMenu = (nombre: string) => userEvent.click(screen.getByRole("button", { name: nombre }));

beforeEach(() => {
  inventario = [base];
  usuario.actual = { id: 1, token: "jwt", permissions: ["tools.manage"] };
  completar.mockReset();
  Object.values(avisos).forEach((f) => f.mockReset());
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (String(url).includes("tool-requests/inventory") ? inventario : []),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("inventario de herramientas · completar códigos", () => {
  it("con TOOLS_MANAGE confirma y avisa revisadas, completadas y errores", async () => {
    completar.mockResolvedValue({ revisadas: 3, completadas: 2, errores: [9] });
    render(<ToolInventoryPanel />);
    await screen.findByText("Multímetro Fluke 117");

    await abrirMenu("Más opciones del inventario");
    await userEvent.click(screen.getByRole("menuitem", { name: "Completar códigos" }));
    expect(screen.getByText("¿Completar los códigos de etiqueta?")).toBeInTheDocument();
    expect(completar).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Completar" }));
    await waitFor(() => expect(completar).toHaveBeenCalledWith("jwt"));
    await waitFor(() => expect(avisos.warning).toHaveBeenCalled());
    const texto = String(avisos.warning.mock.calls[0][0]);
    expect(texto).toContain("3 revisadas");
    expect(texto).toContain("2 completadas");
    expect(texto).toContain("1 con error");
  });

  it("sin errores el aviso es de éxito", async () => {
    completar.mockResolvedValue({ revisadas: 1, completadas: 1, errores: [] });
    render(<ToolInventoryPanel />);
    await screen.findByText("Multímetro Fluke 117");
    await abrirMenu("Más opciones del inventario");
    await userEvent.click(screen.getByRole("menuitem", { name: "Completar códigos" }));
    await userEvent.click(screen.getByRole("button", { name: "Completar" }));
    await waitFor(() => expect(avisos.success).toHaveBeenCalled());
  });
});

describe("inventario de herramientas · la lista", () => {
  it("lo prestado va arriba, con quién la trae y para qué; lo que ya debía volver se dice", async () => {
    inventario = [base, rotomartillo];
    render(<ToolInventoryPanel />);
    await screen.findByText("Rotomartillo Bosch GBH 2-26");
    const [primera, segunda] = screen.getAllByRole("listitem");
    expect(primera).toHaveTextContent("Rotomartillo");
    expect(primera).toHaveTextContent("Israel Ramos");
    expect(primera).toHaveTextContent("Bodega norte");
    expect(primera).toHaveTextContent("No ha vuelto");
    expect(segunda).toHaveTextContent("En almacén");
    expect(segunda).toHaveTextContent("Disponible");
  });

  it("quien solo consulta ve la lista sin ninguna acción", async () => {
    usuario.actual = { id: 2, token: "jwt", permissions: ["tools.inventory"] };
    inventario = [base, rotomartillo];
    render(<ToolInventoryPanel abrirAlta />);
    await screen.findByText("Multímetro Fluke 117");
    expect(screen.queryByRole("button", { name: /Más opciones/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Nueva herramienta")).not.toBeInTheDocument();
  });

  it("a lo que alguien trae no se le cambia el estado a mano", async () => {
    inventario = [rotomartillo];
    render(<ToolInventoryPanel />);
    await screen.findByText("Rotomartillo Bosch GBH 2-26");
    await abrirMenu("Más opciones de Rotomartillo");
    await userEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    expect(screen.getByRole("combobox", { name: /Dónde está/ })).toBeDisabled();
    expect(screen.getByText(/La trae Israel Ramos/)).toBeInTheDocument();
  });

  it("la versión corta enseña cinco y lleva a la lista completa", async () => {
    inventario = Array.from({ length: 8 }, (_, i) => ({ ...base, id: i + 1, toolName: `Pinza ${i + 1}` }));
    const verTodo = vi.fn();
    render(<ToolInventoryPanel onVerTodo={verTodo} />);
    await screen.findByText("Pinza 1 Fluke 117");
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    await userEvent.click(screen.getByRole("button", { name: "Ver las 8" }));
    expect(verTodo).toHaveBeenCalled();
  });
});
