import { describe, expect, it } from "vitest";
import { cuandoEs, diasDelMes, fechasEnPalabras, rangoCorto, sumarMeses, tituloMes } from "./ausencias-api";
import { ausenciaEnPalabras, faltaTodoElDia } from "./horarios-api";
import { enRangos } from "@/components/ausencias/PedirDias";

describe("vacaciones y permisos en palabras", () => {
  it("junta los días seguidos y separa los sueltos, aunque crucen de año", () => {
    expect(fechasEnPalabras(["2027-01-04", "2026-12-28", "2026-12-29", "2026-12-28"])).toBe("28 al 29 dic, 4 ene");
    expect(rangoCorto("2026-12-30", "2027-01-05")).toBe("30 dic al 5 ene");
    expect(enRangos(["2027-01-01", "2026-12-31", "2027-01-04"])).toEqual([
      { desde: "2026-12-31", hasta: "2027-01-01" },
      { desde: "2027-01-04", hasta: "2027-01-04" },
    ]);
  });

  it("un permiso por horas dice el día y las horas; uno completo, el rango y los días", () => {
    const base = { desde: "2026-12-28", hasta: "2026-12-28", dias: 0, horaDesde: "16:00", horaHasta: "18:00" };
    expect(cuandoEs(base)).toBe("Lunes 28 dic, de 16:00 a 18:00");
    expect(cuandoEs({ ...base, dias: 1, horaDesde: null, horaHasta: null })).toBe("28 dic · 1 día");
  });

  it("recorre los meses", () => {
    expect(sumarMeses("2026-12", 1)).toBe("2027-01");
    expect(sumarMeses("2026-01", -1)).toBe("2025-12");
    expect(diasDelMes("2028-02")).toHaveLength(29);
    expect(tituloMes("2026-12")).toBe("Diciembre 2026");
  });

  it("en los horarios, solo el día completo quita la hora de entrada", () => {
    const horas = { ausencia: { etiqueta: "Permiso con goce", horaDesde: "16:00", horaHasta: "18:00" } };
    expect(faltaTodoElDia(horas)).toBe(false);
    expect(ausenciaEnPalabras(horas)).toBe("Permiso con goce de 16:00 a 18:00");
    expect(faltaTodoElDia({ ausencia: { etiqueta: "Vacaciones", horaDesde: null, horaHasta: null } })).toBe(true);
    expect(faltaTodoElDia({})).toBe(false);
  });
});
