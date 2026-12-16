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
});
