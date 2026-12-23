import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { halton, muestraDeCielo, muestraDeSol } from "./afinado";

describe("afinado de la maqueta", () => {
  it("reparte las muestras parejo entre 0 y 1", () => {
    const v = Array.from({ length: 64 }, (_, i) => halton(i + 1, 2));
    expect(Math.min(...v)).toBeGreaterThan(0);
    expect(Math.max(...v)).toBeLessThan(1);
    expect(v.reduce((s, x) => s + x, 0) / 64).toBeCloseTo(0.5, 1);
    expect(new Set(v).size).toBe(64);
  });

  it("el sol solo se mueve dentro de su disco, y en promedio queda donde estaba", () => {
    const sol = new THREE.Vector3(-0.5, 0.8, 0.3).normalize();
    const suma = new THREE.Vector3();
    for (let i = 0; i < 32; i++) {
      const m = muestraDeSol(sol, i);
      expect(m.length()).toBeCloseTo(1, 6);
      expect(m.angleTo(sol)).toBeLessThan(0.023);
      suma.add(m);
    }
    expect(suma.normalize().angleTo(sol)).toBeLessThan(0.003);
  });

  it("el cielo alumbra desde arriba, nunca al ras ni por debajo del piso", () => {
    const suma = new THREE.Vector3();
    for (let i = 0; i < 32; i++) {
      const m = muestraDeCielo(i);
      expect(m.length()).toBeCloseTo(1, 6);
      expect(m.y).toBeGreaterThan(0.15);
      suma.add(m);
    }
    expect(suma.normalize().angleTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(0.12);
  });
});
