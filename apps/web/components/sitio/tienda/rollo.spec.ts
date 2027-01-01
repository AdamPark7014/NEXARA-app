import { describe, expect, it } from "vitest";
import { ESPERA_FINO, cuadroDe, entreCuadros, ordenDeCarga, rutaDeCuadro, tocaFino, type Rollo } from "./rollo";

const r: Rollo = {
  tam: [16, 9],
  s: [-1, -0.5, 0, 0.5, 1, 1.5, 2],
  entrada: 2,
  anclas: { rack: [null, null, null, null, [0.2, 0.4, 5], [0.6, 0.4, 5], [0.7, 0.4, -1]] },
};

describe("rollo de la portada", () => {
  it("elige el cuadro más cercano y no se sale del rollo", () => {
    expect([-9, -1, -0.8, -0.7, 0, 0.24, 0.26, 2, 9].map((s) => cuadroDe(r, s))).toEqual([0, 0, 0, 1, 2, 2, 3, 6, 6]);
  });

  it("pone el rótulo donde cae en el cuadro que se ve", () => {
    expect(entreCuadros(r, "rack", 1.1)).toEqual([0.2, 0.4, 5]);
    expect(entreCuadros(r, "rack", 1.4)).toEqual([0.6, 0.4, 5]);
  });

  it("un rótulo que no sale en ese cuadro queda detrás de la cámara", () => {
    expect(entreCuadros(r, "rack", 0)[2]).toBeLessThan(0);
    expect(entreCuadros(r, "cam1", 1)[2]).toBeLessThan(0);
  });

  it("baja todos los cuadros una vez y empieza por lo que se ve al abrir", () => {
    const con = ordenDeCarga(r, true);
    const sin = ordenDeCarga(r, false);
    for (const orden of [con, sin]) expect([...orden].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(con.slice(0, 3)).toEqual([0, 1, 2]);
    expect(sin[0]).toBe(2);
  });

  it("arma la ruta de un cuadro con tres cifras, en su carpeta y su versión", () => {
    expect(rutaDeCuadro(2, "h", 7)).toBe("/portada/2/h/007.webp");
    expect(rutaDeCuadro(3, "vf", 231)).toBe("/portada/3/vf/231.webp");
  });

  it("pide el cuadro fino solo cuando la persona ya se detuvo en él", () => {
    expect(tocaFino(ESPERA_FINO - 0.01, 50, -1, -1)).toBe(false);
    expect(tocaFino(ESPERA_FINO, 50, -1, -1)).toBe(true);
    expect(tocaFino(9, -1, -1, -1)).toBe(false);
  });

  it("no vuelve a pedir el cuadro fino que ya pidió o que ya está puesto", () => {
    expect(tocaFino(9, 50, 50, -1)).toBe(false);
    expect(tocaFino(9, 50, -1, 50)).toBe(false);
    expect(tocaFino(9, 51, 50, 50)).toBe(true);
  });
});
