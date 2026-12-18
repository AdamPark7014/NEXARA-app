import { describe, expect, it } from "vitest";
import { getErpViaticsAdminSectionConfig } from "./section-views";

/** Cadena de viáticos del 18-12-2026: Liz revisa, David autoriza hasta $5,000 y arriba firma dirección. */
describe("quién autoriza viáticos en la bandeja", () => {
  it("Liz (coordinación administrativa) y David (coordinación de operaciones) ven Autorizar", () => {
    expect(getErpViaticsAdminSectionConfig({ id: 68, roleKey: "coord_admin" } as never).canApprove).toBe(true);
    expect(getErpViaticsAdminSectionConfig({ id: 8, roleKey: "coord_operaciones" } as never).canApprove).toBe(true);
  });

  it("David autoriza pero no solicita desde la bandeja de administración", () => {
    expect(getErpViaticsAdminSectionConfig({ id: 8, roleKey: "coord_operaciones" } as never).canCreate).toBe(false);
  });

  it("un ingeniero de campo no autoriza", () => {
    expect(getErpViaticsAdminSectionConfig({ id: 60, roleKey: "ing_campo" } as never).canApprove).toBe(false);
  });
});
