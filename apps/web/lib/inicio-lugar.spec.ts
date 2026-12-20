import { describe, expect, it } from "vitest";
import { lecturaDeLugar, ordinal, type MiLugar } from "./inicio-lugar";

const base: MiLugar = {
  periodo: "semana",
  desde: "2026-12-14",
  hasta: "2026-12-20",
  grupo: "campo",
  tituloGrupo: "Campo y soporte",
  posicion: 3,
  total: 8,
  indice: 92,
  nivel: "EN_TIEMPO",
  promedioGrupo: 85,
  mejorIndice: 120,
  medidas: 6,
  minimoMedidas: 3,
  tendencia: { indiceAnterior: 88, delta: 4, sentido: "sube" },
  sinLugar: null,
};

describe("«Tu lugar» del Inicio", () => {
  it("dice la posición, el índice, el promedio y el mejor", () => {
    const l = lecturaDeLugar(base)!;
    expect(l.principal).toBe("3.º de 8");
    expect(l.conLugar).toBe(true);
    expect(l.cifras).toEqual([
      { etiqueta: "Tu índice", valor: 92, destaca: true },
      { etiqueta: "Promedio", valor: 85 },
      { etiqueta: "El mejor", valor: 120 },
    ]);
    expect(l.mensaje).toBe("Estás arriba del promedio de tu rango.");
  });

  it("la tendencia se lee contra el periodo anterior y se dice con palabras", () => {
    expect(lecturaDeLugar(base)!.tendencia).toMatchObject({ texto: "▲ 4 vs semana pasada", lectura: "Subes 4 puntos contra la semana pasada", sentido: "sube" });
    const baja = lecturaDeLugar({ ...base, periodo: "mes", tendencia: { indiceAnterior: 96, delta: -1, sentido: "baja" } })!;
    expect(baja.tendencia).toMatchObject({ texto: "▼ 1 vs mes pasado", lectura: "Bajas 1 punto contra el mes pasado" });
    expect(lecturaDeLugar({ ...base, tendencia: { indiceAnterior: 92, delta: 0, sentido: "igual" } })!.tendencia?.texto).toBe("Igual que la semana pasada");
    expect(lecturaDeLugar({ ...base, tendencia: null })!.tendencia).toBeNull();
  });

  it("el primero lo sabe; por debajo del promedio, también", () => {
    expect(lecturaDeLugar({ ...base, posicion: 1, indice: 120 })!.mensaje).toBe("Vas al frente de tu rango.");
    expect(lecturaDeLugar({ ...base, indice: 70 })!.mensaje).toBe("Estás por debajo del promedio de tu rango.");
    expect(lecturaDeLugar({ ...base, indice: 85 })!.mensaje).toBe("Vas justo en el promedio de tu rango.");
  });

  it("solo en su rango no hay con quién compararse: ni «el mejor» ni mensaje de competencia", () => {
    const l = lecturaDeLugar({ ...base, posicion: 1, total: 1, promedioGrupo: 92, mejorIndice: 92 })!;
    expect(l.principal).toBe("1.º de 1");
    expect(l.cifras.map((c) => c.etiqueta)).toEqual(["Tu índice", "Promedio"]);
    expect(l.mensaje).toBeNull();
  });

  it("sin lugar aún dice cuántas actividades faltan, sin cifras ni barra", () => {
    const l = lecturaDeLugar({
      ...base,
      posicion: null,
      indice: 100,
      medidas: 1,
      tendencia: null,
      sinLugar: { codigo: "pocas_actividades", motivo: "Llevas 1 de 3 actividades medidas esta semana; con 3 entras al ranking." },
    })!;
    expect(l).toMatchObject({ principal: "Sin lugar aún", conLugar: false, cifras: [], barra: null, tendencia: null });
    expect(l.motivo).toContain("1 de 3");
  });

  it("quien no se mide (dirección, RH, gestora) o aún no llega no ve la tarjeta", () => {
    expect(lecturaDeLugar(null)).toBeNull();
    expect(lecturaDeLugar(undefined)).toBeNull();
    expect(
      lecturaDeLugar({ ...base, grupo: null, tituloGrupo: null, posicion: null, total: 0, indice: null, sinLugar: { codigo: "no_se_mide", motivo: "Tu puesto no entra a la comparación entre compañeros." } }),
    ).toBeNull();
  });

  it("la barra pone el índice 100 a la mitad y no se sale de 0–100 %", () => {
    expect(lecturaDeLugar({ ...base, indice: 100, promedioGrupo: 100, mejorIndice: 100 })!.barra).toEqual({ indice: 50, promedio: 50, mejor: 50 });
    expect(lecturaDeLugar({ ...base, indice: 300 })!.barra?.indice).toBe(100);
    expect(lecturaDeLugar({ ...base, indice: 40 })!.barra?.indice).toBe(4);
  });

  it("ordinal en masculino", () => {
    expect(ordinal(1)).toBe("1.º");
    expect(ordinal(12)).toBe("12.º");
  });
});
