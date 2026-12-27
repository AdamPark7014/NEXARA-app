import { describe, expect, it } from "vitest";
import type { Fila } from "@/lib/desempeno-ranking";
import { botonCompleto, detalleFila, faltanParaLugar, filasDeInicio } from "./EquipoEnInicio";

const resumen = { indice: 90, nivel: null, medidas: 10, alto: 5, enTiempo: 3, bajo: 0, noCumplidas: 2, sinMedir: 0, horasPlan: 0, horasReales: 0 };
const forma = { total: 10, hechas: 8, enForma: 8, enFormaPct: 80, evidenciaPct: 100, estrellas: null, calificadas: 0, noCumplidas: 2 };
const fila = (id: number, lugar: number | null): Fila => ({ persona: { id, nombre: `P${id}`, puesto: null, avatarUrl: null }, lugar, resumen, forma, cambio: null, veDetalle: true, soyYo: false });

describe("«Cómo va cada puesto» en Inicio", () => {
  it("los lugares van seguidos y completo salen todos", () => {
    const todas = [fila(1, 1), fila(2, 2), fila(3, 3), fila(4, 4), fila(5, 5), fila(6, 6), fila(7, null)];
    expect(filasDeInicio(todas, false).map((x) => x.lugar)).toEqual([1, 2, 3, 4, 5]);
    expect(filasDeInicio(todas, true).map((x) => x.lugar)).toEqual([1, 2, 3, 4, 5, 6, null]);
    expect(botonCompleto(todas, false)).toBe("Ver completo · 7 personas");
    expect(botonCompleto(todas, true)).toBe("Ver menos");
    expect(botonCompleto([fila(1, 1)], false)).toBeNull();
    expect(botonCompleto([fila(1, null)], false)).toBe("Ver completo · 1 persona");
  });

  it("a quien no tiene lugar se le dice cuántas le faltan", () => {
    const nueva = { ...fila(1, null), resumen: { ...resumen, medidas: 0, noCumplidas: 0 } };
    expect(faltanParaLugar(nueva, 3)).toBe("faltan 3");
    expect(detalleFila(nueva)).toBe("Sin actividades medidas esta semana");
    expect(faltanParaLugar(fila(1, 1), 3)).toBeNull();
  });

  it("la línea de cada quien", () => {
    expect(detalleFila(fila(1, 1))).toBe("8 de 10 a tiempo · 2 no cumplidas");
  });
});
