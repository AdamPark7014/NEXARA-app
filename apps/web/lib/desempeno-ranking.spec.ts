import { describe, expect, it } from "vitest";
import { anchoBarra, etiquetaPeriodo, lecturaFila, minutos, moverPeriodo, periodoDe } from "./desempeno-ranking";

describe("desempeño (web): periodos y lectura", () => {
  it("la semana va de lunes a domingo y el mes completo", () => {
    expect(periodoDe("semana", "2026-12-13")).toEqual({ desde: "2026-12-07", hasta: "2026-12-13" });
    expect(periodoDe("mes", "2026-12-13")).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" });
  });

  it("mueve una semana o un mes", () => {
    expect(moverPeriodo("semana", "2026-12-07", -1)).toEqual({ desde: "2026-11-30", hasta: "2026-12-06" });
    expect(moverPeriodo("mes", "2026-12-01", -1)).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
  });

  it("etiquetas cortas", () => {
    expect(etiquetaPeriodo("semana", "2026-12-07", "2026-12-13")).toBe("7 – 13 dic");
    expect(etiquetaPeriodo("semana", "2026-12-28", "2027-01-03")).toBe("28 dic – 3 ene");
    expect(etiquetaPeriodo("mes", "2026-12-01", "2026-12-31")).toBe("diciembre 2026");
    expect(minutos(150)).toBe("2 h 30 min");
    expect(minutos(45)).toBe("45 min");
    expect(minutos(null)).toBe("—");
  });

  it("la barra pone el plan (100) a la mitad", () => {
    expect(anchoBarra(100)).toBe(50);
    expect(anchoBarra(200)).toBe(100);
    expect(anchoBarra(20)).toBe(4);
  });

  it("lectura de la fila", () => {
    const base = { indice: 100, nivel: null, alto: 0, enTiempo: 0, bajo: 0, sinMedir: 0, horasPlan: 0, horasReales: 0 };
    expect(lecturaFila({ ...base, medidas: 8, noCumplidas: 1 })).toBe("8 actividades · 1 no cumplida");
    expect(lecturaFila({ ...base, medidas: 1, noCumplidas: 0 })).toBe("1 actividad");
  });
});
