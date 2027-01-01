import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HrModuleRail from "./HrModuleRail";

const { sesion } = vi.hoisted(() => ({
  sesion: { user: { id: 2, roleKey: "rh", nombre: "Persona Demo" } as Record<string, unknown> | null, ruta: "/erp/hr" },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion }));
vi.mock("next/navigation", () => ({ usePathname: () => sesion.ruta }));

/**
 * Las pestañas de Recursos Humanos enseñaban todas las secciones a todos. Coordinación
 * Administrativa veía «Bitácora de incidencias» y «Prenómina», entraba y la página le negaba el
 * paso. Una pestaña solo aparece si la guarda de ruta deja abrirla (la misma función decide).
 */
describe("pestañas de Recursos Humanos", () => {
  const pestañas = () => screen.queryAllByRole("link").map((a) => a.textContent);

  beforeEach(() => {
    sesion.user = { id: 2, roleKey: "rh", nombre: "Persona Demo" };
  });

  it("Recursos Humanos ve sus secciones en una sola fila", () => {
    render(<HrModuleRail />);

    expect(pestañas()).toEqual([
      "Personas",
      "Permisos",
      "Evaluaciones",
      "Incidencias y sanciones",
      "Prenómina",
      "Organigrama",
      "Indicadores",
    ]);
  });

  it("Coordinación Administrativa ya no abre nada de Recursos Humanos (Adam, 28-12-2026): la fila no sale", () => {
    sesion.user = { id: 3, roleKey: "coord_admin", nombre: "Persona Demo" };

    render(<HrModuleRail />);

    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("«Cuentas y roles» solo le sale a quien administra las cuentas", () => {
    sesion.user = { id: 1, roleKey: "super_admin", isSuperAdmin: true, nombre: "Persona Demo" };

    render(<HrModuleRail />);

    expect(screen.getByRole("link", { name: "Cuentas y roles" })).toHaveAttribute("href", "/erp/users");
  });

  it("marca la sección en la que se está", () => {
    render(<HrModuleRail />);

    expect(screen.getByRole("link", { name: "Personas" })).toHaveAttribute("aria-current", "page");
  });

  it("medidas, cargos y multas de antes son parte de «Incidencias y sanciones»", () => {
    sesion.ruta = "/erp/hr/fines";
    render(<HrModuleRail />);
    expect(screen.getByRole("link", { name: "Incidencias y sanciones" })).toHaveAttribute("aria-current", "page");
    sesion.ruta = "/erp/hr";
  });

  it("en el teléfono un solo selector dice dónde está y lleva a las demás", () => {
    render(<HrModuleRail seccion="permisos" permisosPorAprobar={2} />);
    const selector = screen.getByRole("button", { name: /cambiar de sección/ });
    expect(selector).toHaveTextContent("Permisos 7 secciones");
    fireEvent.click(selector);
    expect(screen.getByRole("menuitem", { name: "Indicadores" })).toHaveAttribute("href", "/erp/hr/kpis");
  });

  it("quien solo puede abrir una sección no ve una fila con una sola pestaña", () => {
    // Coordinación de Operaciones llega al organigrama; el resto de RH no es suyo.
    sesion.user = { id: 4, roleKey: "coord_operaciones", nombre: "Persona Demo" };

    render(<HrModuleRail />);

    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("sin sesión cargada no pinta pestañas", () => {
    sesion.user = null;

    render(<HrModuleRail />);

    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
