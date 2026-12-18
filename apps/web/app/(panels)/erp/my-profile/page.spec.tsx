import React from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import MyProfilePage from "./page";

/**
 * Mi perfil abre con el perfil único (punto 6.6): a instaladores y soporte les enseña lo suyo arriba de sus datos.
 * Quién es de campo lo dice la API; las cuentas de dirección no llevan actividades propias y no lo piden.
 */

const sesion = vi.hoisted(() => ({ user: { id: 9, nombre: "Joan Sánchez", email: "joan.sanchez@nexara.com.mx", roleKey: "ing_campo", token: "jwt" } }));

vi.mock("@/components/UserContext", () => ({ useUser: () => sesion }));

vi.mock("@/components/perfil/PerfilUnicoResumen", () => ({
  default: (p: { token: string; userId?: number; soloCampo?: boolean }) => (
    <div data-testid="perfil-unico" data-token={p.token} data-solo-campo={String(Boolean(p.soloCampo))} data-user={p.userId ?? ""} />
  ),
}));

vi.mock("@/components/seguridad/DosPasos", () => ({ default: () => null }));

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ message: "sin datos" }), { status: 500, headers: { "Content-Type": "application/json" } })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  sesion.user.email = "joan.sanchez@nexara.com.mx";
});

describe("Mi perfil · perfil único", () => {
  it("lo monta arriba, solo para gente de campo, con la sesión de quien entra", () => {
    render(<MyProfilePage />);

    const resumen = screen.getByTestId("perfil-unico");
    expect(resumen).toHaveAttribute("data-token", "jwt");
    expect(resumen).toHaveAttribute("data-solo-campo", "true");
    expect(resumen).toHaveAttribute("data-user", "");
  });

  it("las cuentas de dirección no lo piden", () => {
    sesion.user.email = "gerencia@nexara.com.mx";
    render(<MyProfilePage />);

    expect(screen.queryByTestId("perfil-unico")).not.toBeInTheDocument();
  });

  it("a las externas no les habla del checador ni pide su asistencia", async () => {
    sesion.user.roleKey = "rh";
    vi.mocked(fetch).mockImplementation(async (url) =>
      String(url).includes("users/profile/me")
        ? new Response(JSON.stringify({ id: 27, nombre: "Persona de RH", email: "rh@nexara.test", perfil: null }), { status: 200, headers: { "Content-Type": "application/json" } })
        : new Response("{}", { status: 500 }),
    );
    render(<MyProfilePage />);

    expect(await screen.findByText("Datos de cuenta")).toBeInTheDocument();
    expect(screen.queryByText("Tu asistencia de hoy")).not.toBeInTheDocument();
    expect(screen.queryByText("Control de acceso")).not.toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes("attendance/hybrid"))).toBe(false);
    sesion.user.roleKey = "ing_campo";
  });
});
