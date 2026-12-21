import { describe, expect, it } from "vitest";
import { aBorradores, descripcionCorta, motivoDeBloqueo, type EvidenciaSugerida } from "@/lib/evidencia-ia";

const sug = (extra: Partial<EvidenciaSugerida>): EvidenciaSugerida => ({ suficiente: true, faltan: [], campos: [], archivo: null, origen: "ia", ...extra });

describe("evidencia con IA", () => {
  it("la descripción es obligatoria", () => {
    expect(descripcionCorta("curso")).toBe(true);
    expect(motivoDeBloqueo("curso", null)).toMatch(/Describe la actividad/);
  });

  it("si la IA pide detalle, no deja guardar y dice qué falta", () => {
    const d = "Curso de capacitación de cámaras para el equipo";
    expect(motivoDeBloqueo(d, sug({ suficiente: false, faltan: ["¿Cuántas horas dura?"] }))).toBe("Falta detalle en la descripción: ¿Cuántas horas dura?");
    expect(motivoDeBloqueo(d, sug({}))).toBeNull();
  });

  it("los campos se vuelven borradores editables", () => {
    const b = aBorradores([{ nombre: "Inicio del curso", momentos: ["ANTES"], notas: "Sala" }], 1);
    expect(b).toEqual([{ key: "ia-1-0", id: null, nombre: "Inicio del curso", momentos: ["ANTES"], notas: "Sala" }]);
  });
});
