import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sesion = vi.hoisted(() => ({ user: { id: 7, nombre: "Luis" } as { id: number; nombre: string; roleKey?: string } }));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok", user: sesion.user }) }));
const api = vi.hoisted(() => ({ listarAsignables: vi.fn(), listarClientesFinales: vi.fn() }));
vi.mock("@/lib/operativo-api", async (original) => ({ ...(await original<typeof import("@/lib/operativo-api")>()), ...api }));

import NuevaActividad from "./NuevaActividad";

const abrir = () => render(<NuevaActividad tipo="comercial" onCerrar={() => undefined} onCreada={() => undefined} />);

describe("NuevaActividad: sus listas", () => {
  beforeEach(() => {
    api.listarAsignables.mockReset();
    api.listarClientesFinales.mockReset();
  });

  it("si no cargan lo dice y «Reintentar» las trae sin cerrar el formulario", async () => {
    api.listarAsignables.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue([{ id: 7, nombre: "Luis" }, { id: 9, nombre: "Iván" }]);
    api.listarClientesFinales.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue([{ id: 3, nombre: "Papelería Ejemplo" }]);
    abrir();
    expect(await screen.findByText("No se pudieron cargar los clientes finales ni las personas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("option", { name: "Papelería Ejemplo" })).toBeTruthy();
    expect(await screen.findByRole("option", { name: "Iván" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/No se pudieron cargar/)).toBeNull());
  });

  it("ventas y finanzas agregan solo lo suyo: no se les pregunta quién la lleva ni se pide la lista", async () => {
    sesion.user = { id: 7, nombre: "Paulina", roleKey: "administrativo" };
    api.listarClientesFinales.mockResolvedValue([{ id: 3, nombre: "Papelería Ejemplo" }]);
    abrir();
    expect(await screen.findByRole("option", { name: "Papelería Ejemplo" })).toBeTruthy();
    expect(screen.queryByText("Quién la lleva")).toBeNull();
    expect(api.listarAsignables).not.toHaveBeenCalled();
    sesion.user = { id: 7, nombre: "Luis" };
  });

  it("quien no puede ver a las personas no recibe un aviso de falla: la actividad es suya", async () => {
    api.listarAsignables.mockRejectedValue(new Error(JSON.stringify({ statusCode: 403, message: "Forbidden" })));
    api.listarClientesFinales.mockResolvedValue([]);
    abrir();
    expect(await screen.findByRole("option", { name: "Yo" })).toBeTruthy();
    expect(screen.queryByText(/No se pudieron cargar/)).toBeNull();
  });
});
