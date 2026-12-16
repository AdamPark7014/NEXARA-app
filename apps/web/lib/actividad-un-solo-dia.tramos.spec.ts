import { describe, expect, it } from "vitest";
import { repartirCamposPorDia } from "./actividad-un-solo-dia";

/**
 * Un solo estándar de evidencia (Adam, 15-12-2026): los tramos de cable y tubería también se reparten entre los
 * días. Espejo de `apps/api/src/activities/actividad-un-solo-dia.ts`.
 */
describe("repartirCamposPorDia con tramos", () => {
  const c = (nombre: string) => ({ nombre });

  it("los tramos se reparten parejo entre los días, en orden, y van antes que los equipos de ese día", () => {
    const campos = [
      c("Tubería · tramo 1 (0 a 30 m)"), c("Tubería · tramo 2 (30 a 60 m)"), c("Tubería · tramo 3 (60 a 90 m)"), c("Tubería · tramo 4 (90 a 100 m)"),
      c("Cámara 1"), c("Cámara 2"), c("Cámara 3"), c("Cámara 4"),
    ];
    expect(repartirCamposPorDia(campos, [2, 2]).map((g) => g.map((x) => x.nombre))).toEqual([
      ["Tubería · tramo 1 (0 a 30 m)", "Tubería · tramo 2 (30 a 60 m)", "Cámara 1", "Cámara 2"],
      ["Tubería · tramo 3 (60 a 90 m)", "Tubería · tramo 4 (90 a 100 m)", "Cámara 3", "Cámara 4"],
    ]);
  });

  it("si los tramos no se dividen parejo, los primeros días llevan uno más", () => {
    const campos = [c("Cable · tramo 1 (0 a 30 m)"), c("Cable · tramo 2 (30 a 60 m)"), c("Cable · tramo 3 (60 a 70 m)")];
    expect(repartirCamposPorDia(campos, [0, 0]).map((g) => g.length)).toEqual([2, 1]);
  });
});
