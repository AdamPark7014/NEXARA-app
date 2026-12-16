import React from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import DesempenoPersonaPage from "./page";

/**
 * El jefe abre a una persona desde Desempeño y ve también lo que trae (punto 6.6: perfil único de instaladores y
 * soporte). Si la API no se lo da, la tarjeta no aparece; eso lo resuelve el componente.
 */

vi.mock("next/navigation", () => {
  const params = { userId: "9" };
  return { useParams: () => params };
});

vi.mock("@/components/UserContext", () => {
  const sesion = { user: { id: 3, nombre: "Luis Aguilar", email: "direccion.operaciones@nexara.com.mx", roleKey: "supervisor_general", token: "jwt" } };
  return { useUser: () => sesion };
});

vi.mock("@/components/perfil/PerfilUnicoResumen", () => ({
  default: (p: { token: string; userId?: number; soloCampo?: boolean }) => (
    <div data-testid="perfil-unico" data-token={p.token} data-solo-campo={String(Boolean(p.soloCampo))} data-user={p.userId ?? ""} />
  ),
}));

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ message: "sin datos" }), { status: 500, headers: { "Content-Type": "application/json" } })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Desempeño de una persona · perfil único", () => {
  it("pide el perfil único de esa persona, solo si es de campo", () => {
    render(<DesempenoPersonaPage />);

    const resumen = screen.getByTestId("perfil-unico");
    expect(resumen).toHaveAttribute("data-token", "jwt");
    expect(resumen).toHaveAttribute("data-user", "9");
    expect(resumen).toHaveAttribute("data-solo-campo", "true");
  });
});
