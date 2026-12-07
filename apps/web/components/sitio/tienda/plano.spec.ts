import { describe, expect, it } from "vitest";
import { ALCANCE, ALTO, ANCHO, ANTENAS, CAMARAS, OBSTACULOS, conoDeVision, rayo, rutasDeCable } from "./plano";

const dentro = (x: number, y: number, [rx, ry, rw, rh]: readonly number[], margen = 0.5) =>
  x > rx + margen && x < rx + rw - margen && y > ry + margen && y < ry + rh - margen;

describe("plano de la tienda de ejemplo", () => {
  it("un rayo mide la distancia a la cara cercana del mueble y no ve lo que queda a su espalda", () => {
    expect(rayo(0, 50, 1, 0, [100, 0, 20, 100])).toBe(100);
    expect(rayo(0, 50, -1, 1e-6, [100, 0, 20, 100])).toBe(Infinity);
    expect(rayo(0, 150, 1, 1e-6, [100, 0, 20, 100])).toBe(Infinity);
  });

  it("la cámara de acceso ve el pasillo completo y las góndolas le recortan los lados", () => {
    const cono = conoDeVision(CAMARAS[0]);
    expect(cono).toHaveLength(57);
    const centro = cono[28];
    expect(centro.r).toBeCloseTo(1, 5);
    expect(centro.y).toBeCloseTo(CAMARAS[0].y - ALCANCE, 3);
    expect(cono.some((p) => p.r < 0.9)).toBe(true);
  });

  it("ningún cono de visión atraviesa un mueble o un muro", () => {
    for (const cam of CAMARAS) {
      for (const p of conoDeVision(cam)) {
        expect(p.r).toBeGreaterThan(0);
        expect(p.r).toBeLessThanOrEqual(1);
        for (const o of OBSTACULOS) expect(dentro(p.x, p.y, o), `${cam.id} cruza ${o.join(",")}`).toBe(false);
      }
    }
  });

  it("hay un cable por cada cámara y cada antena, más la charola, y todos quedan dentro de la tienda", () => {
    const rutas = rutasDeCable();
    expect(rutas.filter((r) => r.tipo === "charola")).toHaveLength(1);
    expect(rutas.filter((r) => r.tipo === "camara")).toHaveLength(CAMARAS.length);
    expect(rutas.filter((r) => r.tipo === "antena")).toHaveLength(ANTENAS.length);
    for (const r of rutas) {
      expect(r.retardo).toBeGreaterThanOrEqual(0);
      for (const [x, y] of r.puntos) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(ANCHO);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(ALTO);
      }
    }
    const camaras = rutas.filter((r) => r.tipo === "camara");
    camaras.forEach((r, i) => {
      const [x, y] = r.puntos[r.puntos.length - 1];
      expect(x).toBe(CAMARAS[i].x);
      expect(y).toBe(Math.min(CAMARAS[i].y, 378));
    });
  });
});
