import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let permitidos = new Set<string>();
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 1 } }) }));
vi.mock("@/lib/user-access", () => ({ puedeEntrarAModulo: (_u: unknown, m: string) => permitidos.has(m) }));

import PestanasPersonas from "./PestanasPersonas";

describe("pestañas que unen Personas", () => {
  it("Usuarios junta cuentas y plantilla y marca la actual", () => {
    permitidos = new Set(["users", "hr"]);
    render(<PestanasPersonas grupo="usuarios" activa="plantilla" />);
    expect(screen.getByRole("link", { name: "Cuentas y roles" }).getAttribute("href")).toBe("/erp/users");
    expect(screen.getByRole("link", { name: "Plantilla y expedientes" }).getAttribute("aria-current")).toBe("page");
  });

  it("Incidencias y sanciones en un solo lugar", () => {
    permitidos = new Set(["hr", "fines"]);
    render(<PestanasPersonas grupo="incidencias" activa="bitacora" />);
    expect(screen.getByRole("link", { name: "Multas y sanciones" }).getAttribute("href")).toBe("/erp/hr/fines");
  });

  it("si solo puede abrir una, no pinta pestañas", () => {
    permitidos = new Set(["users"]);
    const { container } = render(<PestanasPersonas grupo="usuarios" activa="cuentas" />);
    expect(container.querySelector("nav")).toBeNull();
  });
});
