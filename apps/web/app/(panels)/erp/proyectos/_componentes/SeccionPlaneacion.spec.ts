import { describe, expect, it } from "vitest";
import { calcularPlan, textoFechaEsperada } from "./SeccionPlaneacion";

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

  it("respeta la jornada y el tope de la empresa cuando vienen de Parámetros", () => {
    const filas = [{ concepto: "x", cantidad: "90", horasPorUnidad: "1" }];
    expect(calcularPlan(filas, 1, 24, { normal: 9, maxima: 10 }).dias).toBe(9);
    expect(calcularPlan(filas, 1, 0, { normal: 9, maxima: 10 }).dias).toBe(10);
  });
});

describe("fecha esperada en palabras (3.11)", () => {
  const base = { fecha: "2026-12-18", diasDeTrabajoRestantes: 5, finPlaneado: "2026-12-18", diferenciaDias: 0, personas: 2, personasDelPlan: 2 };

  it("en fecha", () => {
    expect(textoFechaEsperada({ ...base, estado: "EN_FECHA" })).toBe("Fecha esperada: 18 dic 2026, la misma del fin planeado.");
  });

  it("se alarga, y dice por qué cuando falta gente del plan", () => {
    expect(textoFechaEsperada({ ...base, estado: "SE_ALARGA", fecha: "2026-12-25", diferenciaDias: 7, personas: 1 })).toBe(
      "Fecha esperada: 25 dic 2026, 7 días después del fin planeado. Hoy hay 1 de las 2 personas del plan.",
    );
  });

  it("se acorta, en singular cuando es un día", () => {
    expect(textoFechaEsperada({ ...base, estado: "SE_ACORTA", fecha: "2026-12-17", diferenciaDias: -1 })).toBe(
      "Fecha esperada: 17 dic 2026, 1 día antes del fin planeado.",
    );
  });

  it("con más gente de campo que la del plan también lo dice", () => {
    expect(textoFechaEsperada({ ...base, estado: "SE_ACORTA", fecha: "2026-12-16", diferenciaDias: -2, personas: 4 })).toBe(
      "Fecha esperada: 16 dic 2026, 2 días antes del fin planeado. Hoy hay 4 personas de campo; el plan decía 2.",
    );
  });

  it("sin fin planeado da la fecha y pide capturarlo", () => {
    expect(textoFechaEsperada({ ...base, estado: "SIN_FECHA", finPlaneado: null, diferenciaDias: null })).toBe(
      "Fecha esperada: 18 dic 2026. Falta el fin planeado para saber si se alarga o se acorta.",
    );
  });

  it("sin horas por hacer no inventa fecha", () => {
    expect(textoFechaEsperada({ ...base, estado: "SIN_PENDIENTE", fecha: null, diferenciaDias: null })).toBe("Las horas del plan ya están trabajadas.");
  });

  it("sin dato (API anterior, sin plan o proyecto cerrado) no dice nada", () => {
    expect(textoFechaEsperada(null)).toBeNull();
    expect(textoFechaEsperada(undefined)).toBeNull();
  });
});
