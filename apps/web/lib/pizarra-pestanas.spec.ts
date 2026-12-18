import { describe, expect, it } from "vitest";
import { pestanasDePizarra } from "./pizarra-pestanas";

describe("pestañas de Actividades según quién mira", () => {
  it("Christian: el tablero del equipo, sin «Mías»", () => {
    expect(pestanasDePizarra({ isCeo: true, sinActividades: false, tieneEquipo: true, revisaAlgo: false })[0]).toBe("equipo");
  });

  it("Tere (externa, supervisa a todos, 18-12-2026): igual que Christian, nunca «Mías»", () => {
    const p = pestanasDePizarra({ isCeo: false, sinActividades: true, tieneEquipo: true, revisaAlgo: false });
    expect(p[0]).toBe("equipo");
    expect(p).not.toContain("mias");
  });

  it("un coordinador con gente: lo suyo primero y luego su equipo", () => {
    expect(pestanasDePizarra({ isCeo: false, sinActividades: false, tieneEquipo: true, revisaAlgo: false }).slice(0, 2)).toEqual(["mias", "equipo"]);
  });

  it("un técnico: lo suyo y sus solicitudes", () => {
    expect(pestanasDePizarra({ isCeo: false, sinActividades: false, tieneEquipo: false, revisaAlgo: false })).toEqual(["mias", "solicitudes"]);
  });
});
