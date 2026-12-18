import React from "react";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ token: "tok", user: { id: 19, nombre: "Rubén Ayala", email: "ruben@nexara.com.mx", avatarUrl: "/fotos/ruben.jpg" } }),
}));
vi.mock("@/components/asistencias/MotivosAviso", () => ({ MotivoDelDia: () => null }));
vi.mock("@/components/kpis/TuDesempeno", () => ({ default: () => null }));
vi.mock("./QueSigue", () => ({ default: () => null }));
const api = vi.hoisted(() => ({ fetchMyActivities: vi.fn() }));
vi.mock("@/lib/my-activities-api", async (original) => ({ ...(await original<typeof import("@/lib/my-activities-api")>()), ...api }));

import MisActividadesView from "./MisActividadesView";

afterEach(() => vi.clearAllMocks());

const vacio = { canReorder: false, canSelfAssign: true, open: [], seguimiento: [], doneToday: [], noCumplidas: [] };

describe("Mis actividades: saludo como la maqueta «Mi día»", () => {
  it("saluda con su foto, la fecha de hoy y dice que va al día", async () => {
    api.fetchMyActivities.mockResolvedValue(vacio);
    render(<MisActividadesView />);
    const saludo = await screen.findByRole("region", { name: "Tu día" });
    expect(within(saludo).getByRole("heading", { name: "Hola, Rubén" })).toBeTruthy();
    expect(saludo.querySelector("img")?.getAttribute("src")).toContain("/fotos/ruben.jpg");
    expect(await within(saludo).findByText("Todo al día. Lo que te asignen aparece aquí.")).toBeTruthy();
    expect(saludo.querySelector("[data-fecha]")?.textContent).toMatch(/\d/);
  });

  it("las dos acciones siguen ahí: actualizar y auto-asignarme", async () => {
    api.fetchMyActivities.mockResolvedValue(vacio);
    render(<MisActividadesView />);
    const saludo = await screen.findByRole("region", { name: "Tu día" });
    expect(within(saludo).getByRole("button", { name: "Actualizar" })).toBeTruthy();
    // El botón sale cuando llega `canSelfAssign`: en CI (más lento) aún no está al aparecer el saludo.
    expect(await within(saludo).findByRole("button", { name: /Auto-asignarme/ })).toBeTruthy();
  });
});
