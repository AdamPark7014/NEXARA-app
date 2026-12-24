import { describe, expect, it } from "vitest";
import type { Fila } from "@/lib/desempeno-ranking";
import { detalleFila, filasDeInicio } from "./EquipoEnInicio";

const resumen = { indice: 90, nivel: null, medidas: 10, alto: 5, enTiempo: 3, bajo: 0, noCumplidas: 2, sinMedir: 0, horasPlan: 0, horasReales: 0 };
const forma = { total: 10, hechas: 8, enForma: 8, enFormaPct: 80, evidenciaPct: 100, estrellas: null, calificadas: 0, noCumplidas: 2 };
const fila = (id: number, lugar: number | null): Fila => ({ persona: { id, nombre: `P${id}`, puesto: null, avatarUrl: null }, lugar, resumen, forma, cambio: null, veDetalle: true, soyYo: false });

describe("«Cómo va cada puesto» en Inicio", () => {
  it("los tres primeros y el último con lugar", () => {
    const f = filasDeInicio([fila(1, 1), fila(2, 2), fila(3, 3), fila(4, 4), fila(5, 5), fila(6, null)]);
    expect(f.map((x) => x.lugar)).toEqual([1, 2, 3, 5]);
    expect(f[3].ultimo).toBe(true);
    expect(filasDeInicio([fila(1, null)])).toEqual([]);
  });

  it("la línea de cada quien", () => {
    expect(detalleFila(fila(1, 1))).toBe("8 de 10 a tiempo · 2 no cumplidas");
  });
});
