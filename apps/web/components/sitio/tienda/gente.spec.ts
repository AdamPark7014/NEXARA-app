import { describe, expect, it } from "vitest";
import { PASEOS, aLaVista, personaEn } from "./gente";
import { CAMARAS, OBSTACULOS } from "./plano";

const adentro = (x: number, y: number) => OBSTACULOS.find(([ox, oy, w, h]) => x > ox && x < ox + w && y > oy && y < oy + h);

describe("la gente de la tienda de ejemplo", () => {
  it("nadie atraviesa un mueble ni un muro en toda su vuelta", () => {
    for (const [i, p] of PASEOS.entries()) {
      for (let t = 0; t < 90; t += 0.2) {
        const { x, y } = personaEn(p, t);
        expect(adentro(x, y), `persona ${i} a los ${t.toFixed(1)} s en ${x.toFixed(0)},${y.toFixed(0)}`).toBeUndefined();
      }
    }
  });

  it("camina sin brincos: entre un cuadro y el siguiente no avanza más de lo que da su paso", () => {
    for (const p of PASEOS) {
      for (let t = 0; t < 90; t += 0.1) {
        const [a, b] = [personaEn(p, t), personaEn(p, t + 0.1)];
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(p.paso * 0.1 + 0.001);
      }
    }
  });

  it("una cámara ve a quien tiene enfrente, y no a quien está detrás, lejos o tapado", () => {
    const acceso = CAMARAS[0];
    expect(aLaVista(acceso.x, acceso.y - 60)).toBe(true);
    expect(aLaVista(320, 900)).toBe(false);
    // Dentro de una góndola no hay línea de vista de nadie.
    expect(aLaVista(350, 160)).toBe(false);
  });

  it("en el recorrido hay momentos vistos y momentos fuera de cámara", () => {
    const vistos = PASEOS.flatMap((p) => Array.from({ length: 80 }, (_, i) => personaEn(p, i)).map(({ x, y }) => aLaVista(x, y)));
    expect(vistos).toContain(true);
    expect(vistos).toContain(false);
  });
});
