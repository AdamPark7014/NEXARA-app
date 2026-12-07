import { describe, expect, it } from "vitest";
import { Cintas, desplazar } from "./cintas";

describe("cintas (pistas y cables con brillo propio)", () => {
  it("cada pista lleva dos tiras (núcleo y halo) con dos vértices por punto y dos triángulos por tramo", () => {
    const c = new Cintas();
    const largo = c.agregar([[0, 0], [3, 0], [3, 4]], 0.01, 0.04, [1, 0.5, 0.25], 0.5, 0.3);
    expect(largo).toBe(7);
    expect(c.largo).toBe(7.5);
    expect(c.vertices).toBe(12);
    expect(c.pos).toHaveLength(12 * 3);
    expect(c.col).toHaveLength(12 * 3);
    expect(c.dist).toHaveLength(12);
    expect(c.idx).toHaveLength(2 * 2 * 6);
    expect(Math.max(...c.idx)).toBe(11);
    // El halo (segunda tira) es seis veces más ancho que el núcleo.
    const anchoEn = (v: number) => Math.hypot(c.pos[v * 3] - c.pos[v * 3 + 3], c.pos[v * 3 + 2] - c.pos[v * 3 + 5]);
    expect(anchoEn(0)).toBeCloseTo(0.04, 6);
    expect(anchoEn(6)).toBeCloseTo(0.24, 6);
    // La distancia recorrida crece a lo largo de la pista: con ella el dibujo avanza y viajan los pulsos.
    expect(Array.from(c.dist.slice(0, 6))).toEqual([0, 0, 3, 3, 7, 7]);
  });

  it("la segunda pista se indexa después de la primera", () => {
    const c = new Cintas();
    c.agregar([[0, 0], [1, 0]], 0, 0.02, [1, 1, 1], 0, 0);
    c.agregar([[0, 1], [1, 1]], 0, 0.02, [1, 1, 1], 0, 0);
    expect(c.vertices).toBe(16);
    expect(c.idx.slice(12, 18)).toEqual([8, 9, 10, 9, 11, 10]);
  });

  it("desplazar corre una ruta en paralelo, también en las esquinas", () => {
    const d = desplazar([[0, 0], [0, -10], [5, -15]], 1);
    expect(d[0][0]).toBeCloseTo(1, 6);
    expect(d[0][1]).toBeCloseTo(0, 6);
    expect(d).toHaveLength(3);
    // Sin desplazamiento la ruta queda igual.
    expect(desplazar([[2, 3], [4, 3]], 0)).toEqual([[2, 3], [4, 3]]);
  });
});
