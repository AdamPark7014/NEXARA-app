import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const cot = vi.hoisted(() => ({ actividadesParaCotizar: vi.fn() }));
const mias = vi.hoisted(() => ({ createMyActivity: vi.fn(), iniciarMiActividad: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok", user: { id: 4 } }) }));
vi.mock("@/lib/cotizaciones-api", async (original) => ({ ...(await original<typeof import("@/lib/cotizaciones-api")>()), ...cot }));
vi.mock("@/lib/my-activities-api", async (original) => ({ ...(await original<typeof import("@/lib/my-activities-api")>()), ...mias }));

import EmpezarDesdeActividad, { rutaDelEditor } from "./EmpezarDesdeActividad";

describe("Nueva cotización empieza desde su actividad iniciada (Adam, 18-12-2026)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cot.actividadesParaCotizar.mockResolvedValue([
      { id: 11, anNumber: "AN-0011", titulo: "Cotización cámaras IPADE", estatus: "En Proceso", iniciada: true },
      { id: 12, anNumber: "AN-0012", titulo: "Cotización control de acceso Tox", estatus: "Asignada", iniciada: false },
    ]);
    mias.iniciarMiActividad.mockResolvedValue({ ok: true });
    mias.createMyActivity.mockResolvedValue({ id: 30 });
  });

  it("conserva la plantilla al abrir el editor con la actividad", () => {
    expect(rutaDelEditor(11, new URLSearchParams("plantilla=3"))).toBe("/erp/cotizaciones/nueva?plantilla=3&activityId=11");
  });

  it("la iniciada se cotiza directo; la que no, se inicia y luego se cotiza", async () => {
    render(<EmpezarDesdeActividad resto={new URLSearchParams()} />);
    expect(await screen.findByRole("link", { name: "Cotizar" })).toHaveAttribute("href", "/erp/cotizaciones/nueva?activityId=11");
    await userEvent.click(screen.getByRole("button", { name: "Iniciar y cotizar" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/erp/cotizaciones/nueva?activityId=12"));
    expect(mias.iniciarMiActividad).toHaveBeenCalledWith("tok", 12);
  });

  it("sin actividad, la crea comercial a su nombre, la inicia y abre el editor", async () => {
    cot.actividadesParaCotizar.mockResolvedValue([]);
    render(<EmpezarDesdeActividad resto={new URLSearchParams()} />);
    await screen.findByText(/No tienes actividades de cotización abiertas/);
    await userEvent.type(screen.getByLabelText("Qué vas a cotizar y para quién"), "cámaras para la bodega de IPADE");
    await userEvent.click(screen.getByRole("button", { name: "Crear, iniciar y cotizar" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/erp/cotizaciones/nueva?activityId=30"));
    expect(mias.createMyActivity.mock.calls[0][1]).toMatchObject({
      titulo: "Cotización cámaras para la bodega de IPADE",
      coreKind: "comercial",
      responsableId: 4,
      creadoPorId: 4,
    });
    expect(mias.iniciarMiActividad).toHaveBeenCalledWith("tok", 30);
  });

  it("si no se puede iniciar (sin entrada de hoy), lo dice y no abre el editor", async () => {
    mias.iniciarMiActividad.mockRejectedValue(new Error("Primero registra tu entrada de hoy."));
    render(<EmpezarDesdeActividad resto={new URLSearchParams()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Iniciar y cotizar" }));
    expect(await screen.findByText("Primero registra tu entrada de hoy.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("un rechazo de la API se lee como frase, no como código", async () => {
    mias.iniciarMiActividad.mockRejectedValue(new Error(JSON.stringify({ statusCode: 422, code: "X", message: "Pon los dos en el mismo día.", path: "/api/me/activities" })));
    render(<EmpezarDesdeActividad resto={new URLSearchParams()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Iniciar y cotizar" }));
    expect(await screen.findByText("Pon los dos en el mismo día.")).toBeInTheDocument();
    expect(screen.queryByText(/statusCode/)).not.toBeInTheDocument();
  });
});
