import { describe, expect, it } from "vitest";
import { canUserAccessPath } from "./user-access";
import { shouldShowModuleInSidebar } from "./section-views";
import { MODULES } from "./access-matrix";
import { ACCESO_VENDER, esRutaDeVentas, puedeVender } from "./ventas-acceso";

const persona = (roleKey: string, extra: Record<string, unknown> = {}) => ({ id: 9, role: roleKey, roleKey, ...extra });

describe("Ventas: quién entra", () => {
  it("entra quien vende por su puesto", () => {
    for (const r of ["vendedor", "coord_ventas", "ceo", "dir_admin", "dir_operaciones"]) expect(puedeVender(persona(r))).toBe(true);
    expect(puedeVender({ id: 1, isSuperAdmin: true })).toBe(true);
  });

  it("alguien de campo entra solo con «También vende»", () => {
    expect(puedeVender(persona("ing_campo"))).toBe(false);
    expect(puedeVender(persona("ing_campo", { accesos: [ACCESO_VENDER] }))).toBe(true);
    expect(puedeVender(persona("ing_campo", { accesos: ["precios.ver"] }))).toBe(false);
    expect(puedeVender(null)).toBe(false);
  });

  it("reconoce las rutas de Ventas", () => {
    expect(esRutaDeVentas("/erp/ventas")).toBe(true);
    expect(esRutaDeVentas("/erp/ventas/embudo")).toBe(true);
    expect(esRutaDeVentas("/erp/ventas-viejas")).toBe(false);
    expect(esRutaDeVentas("/erp/operativo")).toBe(false);
  });

  it("la página abre para quien vende y se le niega a quien no", () => {
    expect(canUserAccessPath(persona("vendedor"), "/erp/ventas")).toBe(true);
    expect(canUserAccessPath(persona("ing_campo", { accesos: [ACCESO_VENDER] }), "/erp/ventas")).toBe(true);
    expect(canUserAccessPath(persona("ing_campo"), "/erp/ventas")).toBe(false);
    expect(canUserAccessPath(persona("contabilidad"), "/erp/ventas")).toBe(false);
  });

  it("el menú enseña «Ventas» solo a quien vende", () => {
    const modulo = MODULES["erp-ventas"];
    expect(modulo.label).toBe("Ventas");
    expect(shouldShowModuleInSidebar(persona("vendedor"), modulo)).toBe(true);
    expect(shouldShowModuleInSidebar(persona("ing_campo", { accesos: [ACCESO_VENDER] }), modulo)).toBe(true);
    expect(shouldShowModuleInSidebar(persona("ing_campo"), modulo)).toBe(false);
    expect(shouldShowModuleInSidebar(persona("administrativo"), modulo)).toBe(false);
  });
});
