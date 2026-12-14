import { describe, expect, it } from "vitest";
import { calcularPlan } from "./SeccionPlaneacion";

describe("planeación en pantalla", () => {
  it("da las mismas cuentas que la API: horas, por persona y días de jornada", () => {
    const filas = [
      { concepto: "Cámaras", cantidad: "40", horasPorUnidad: "1.5" },
      { concepto: "Tubería", cantidad: "300", horasPorUnidad: "0,2" },
      { concepto: "Vacío", cantidad: "", horasPorUnidad: "1" },
    ];
    expect(calcularPlan(filas, 4, 10)).toEqual({ horas: 120, porPersona: 30, dias: 3 });
  });

  it("nunca cuenta más de 12 horas por día ni menos de una persona", () => {
    expect(calcularPlan([{ concepto: "x", cantidad: "48", horasPorUnidad: "1" }], 0, 24)).toEqual({ horas: 48, porPersona: 48, dias: 4 });
  });
});
