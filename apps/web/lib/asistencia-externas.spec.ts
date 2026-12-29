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

describe("El arquitecto ve «Solo la suya» (Adam, 29-12-2026)", () => {
  it("checa la suya y no ve la de los demás", () => {
    const config = getAttendanceSectionConfig({ email: "obra@ejemplo.test", roleKey: "arquitecto" });
    expect(config.canRegisterSelf).toBe(true);
    expect(config.canManageTeam).toBe(false);
    expect(getAttendanceSectionConfig({ email: "ops@ejemplo.test", roleKey: "coord_operaciones" }).canManageTeam).toBe(true);
  });
});

describe("El arquitecto ve «Solo la suya» (Adam, 29-12-2026)", () => {
  it("checa la suya y no ve la de los demás", () => {
    const config = getAttendanceSectionConfig({ email: "obra@ejemplo.test", roleKey: "arquitecto" });
    expect(config.canRegisterSelf).toBe(true);
    expect(config.canManageTeam).toBe(false);
    expect(getAttendanceSectionConfig({ email: "ops@ejemplo.test", roleKey: "coord_operaciones" }).canManageTeam).toBe(true);
  });
});

describe("Liz no entra a Asistencias ni a Comidas (Adam, 18-12-2026: «tampoco tiene que meter… asistencias, ni de comida»)", () => {
  const liz = { email: "lizeth.antonio@nexara.com.mx", roleKey: "coord_admin" };

  it("tampoco escribiendo la dirección", async () => {
    const { canUserAccessPath } = await import("./user-access");
    for (const ruta of ["/erp/asistencias", "/erp/asistencias/indicadores", "/erp/hr/attendance", "/erp/hr/lunch-breaks", "/erp/pizarra", "/erp/mis-actividades"]) {
      expect(canUserAccessPath(liz, ruta)).toBe(false);
    }
  });

  it("sí a lo suyo: viáticos y vehículos", async () => {
    const { canUserAccessPath } = await import("./user-access");
    expect(canUserAccessPath(liz, "/erp/finance/viatics")).toBe(true);
    // La dirección anterior lleva a la misma pantalla.
    expect(canUserAccessPath(liz, "/erp/gestion-viaticos")).toBe(true);
    expect(canUserAccessPath(liz, "/erp/vehiculos")).toBe(true);
    // Un viático o un vehículo enlaza a su actividad: el detalle sigue abriendo.
    expect(canUserAccessPath(liz, "/erp/actividades/42")).toBe(true);
  });

  it("Tere sí supervisa la asistencia de todos", async () => {
    const { canUserAccessPath } = await import("./user-access");
    expect(canUserAccessPath({ email: "tere.garcia@nexara.com.mx", roleKey: "rh" }, "/erp/asistencias")).toBe(true);
  });
});

describe("Tere supervisa las actividades de todos (Adam, 18-12-2026)", () => {
  it("abre «Actividades ahora» (qué hace cada quien, solo lectura)", async () => {
    const { canUserAccessPath } = await import("./user-access");
    expect(canUserAccessPath({ email: "tere.garcia@nexara.com.mx", roleKey: "rh" }, "/erp/actividades/ahora")).toBe(true);
  });

  it("pero no precios: ni cotizaciones, ni costos, ni contabilidad, ni proyectos con su dinero", async () => {
    const { canUserAccessPath } = await import("./user-access");
    const tere = { email: "tere.garcia@nexara.com.mx", roleKey: "rh" };
    for (const ruta of ["/erp/cotizaciones", "/erp/costos", "/erp/contabilidad", "/erp/proyectos", "/erp/ventas", "/erp/executive"]) {
      expect([ruta, canUserAccessPath(tere, ruta)]).toEqual([ruta, false]);
    }
  });
});

describe("botón «Qué hace cada quien» en la Pizarra: solo a quien la API le contesta", () => {
  it("dirección, Luis y Tere sí; David y un técnico no", async () => {
    const { veQueHaceCadaQuien } = await import("./actividades-panel-api");
    expect(veQueHaceCadaQuien({ email: "gerencia@nexara.com.mx", roleKey: "ceo" })).toBe(true);
    expect(veQueHaceCadaQuien({ email: "direccion.operaciones@nexara.com.mx", roleKey: "dir_operaciones" })).toBe(true);
    expect(veQueHaceCadaQuien({ email: "tere.garcia@nexara.com.mx", roleKey: "rh" })).toBe(true);
    expect(veQueHaceCadaQuien({ email: "operaciones@nexara.com.mx", roleKey: "coord_operaciones" })).toBe(false);
    expect(veQueHaceCadaQuien({ email: "ivan.tapia@nexara.com.mx", roleKey: "ing_campo" })).toBe(false);
  });
});
