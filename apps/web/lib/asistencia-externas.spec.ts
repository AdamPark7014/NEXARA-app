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
