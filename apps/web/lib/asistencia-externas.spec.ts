import { describe, expect, it } from "vitest";
import { getAttendanceSectionConfig, getAttendanceViewMode } from "./section-views";

describe("Asistencia de las externas (Adam, 17-12-2026)", () => {
  it("Liz no checa: ve el tablero sin checador propio", () => {
    const liz = { email: "lizeth.antonio@nexara.com.mx", roleKey: "coord_admin" };
    expect(getAttendanceViewMode(liz)).toBe("manage");
    expect(getAttendanceSectionConfig(liz).canRegisterSelf).toBe(false);
  });

  it("Tere tampoco", () => {
    expect(getAttendanceSectionConfig({ email: "tere.garcia@nexara.com.mx", roleKey: "rh" }).canRegisterSelf).toBe(false);
  });

  it("otro coordinador administrativo sí checa", () => {
    expect(getAttendanceSectionConfig({ email: "otra@nexara.com.mx", roleKey: "coord_admin" }).canRegisterSelf).toBe(true);
  });
});

describe("Liz no entra a Asistencias ni a Comidas (Adam, 18-12-2026: «tampoco tiene que meter… asistencias, ni de comida»)", () => {
  const liz = { email: "lizeth.antonio@nexara.com.mx", roleKey: "coord_admin" };

  it("tampoco escribiendo la dirección", async () => {
    const { canUserAccessPath } = await import("./user-access");
    for (const ruta of ["/erp/asistencias", "/erp/asistencias/indicadores", "/erp/hr/attendance", "/erp/hr/lunch-breaks"]) {
      expect(canUserAccessPath(liz, ruta)).toBe(false);
    }
  });

  it("sí a lo suyo: viáticos y vehículos", async () => {
    const { canUserAccessPath } = await import("./user-access");
    expect(canUserAccessPath(liz, "/erp/gestion-viaticos")).toBe(true);
    expect(canUserAccessPath(liz, "/erp/vehiculos")).toBe(true);
  });

  it("Tere sí supervisa la asistencia de todos", async () => {
    const { canUserAccessPath } = await import("./user-access");
    expect(canUserAccessPath({ email: "tere.garcia@nexara.com.mx", roleKey: "rh" }, "/erp/asistencias")).toBe(true);
  });
});
