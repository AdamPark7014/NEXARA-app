import { describe, expect, it } from "vitest";
import { getErpViaticsAdminSectionConfig } from "./section-views";

/** Cadena de viáticos del 21-12-2026: primero el project manager y después dirección; administración paga, no aprueba. */
describe("quién autoriza viáticos en la bandeja", () => {
  it("administración y project manager trabajan la bandeja; si pueden firmar lo dice la API por viático", () => {
    expect(getErpViaticsAdminSectionConfig({ id: 68, roleKey: "coord_admin" } as never).canApprove).toBe(true);
    expect(getErpViaticsAdminSectionConfig({ id: 8, roleKey: "coord_operaciones" } as never).canApprove).toBe(true);
  });

  it("el project manager autoriza y también pide los suyos, como en las apps (24-12-2026)", () => {
    expect(getErpViaticsAdminSectionConfig({ id: 8, roleKey: "coord_operaciones" } as never).canCreate).toBe(true);
    expect(getErpViaticsAdminSectionConfig({ id: 9, roleKey: "dir_operaciones" } as never).canCreate).toBe(true);
  });

  it("el arquitecto ve los de sus proyectos y pide los suyos; no asigna, y qué firma lo dice la API (24-12-2026)", () => {
    const cfg = getErpViaticsAdminSectionConfig({ id: 30, roleKey: "arquitecto" } as never);
    expect(cfg).toMatchObject({ viewMode: "manage", canCreate: true, canAssign: false, canApprove: false });
  });

  it("un ingeniero de campo no autoriza", () => {
    expect(getErpViaticsAdminSectionConfig({ id: 60, roleKey: "ing_campo" } as never).canApprove).toBe(false);
  });
});
