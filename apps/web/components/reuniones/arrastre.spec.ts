import { describe, expect, it } from "vitest";
import { dentroDeLaVentana } from "./arrastre";

describe("islita de grabación que se arrastra", () => {
  const ventana = { w: 1366, h: 768 };
  const caja = { w: 400, h: 56 };

  it("deja la posición si cabe completa", () => {
    expect(dentroDeLaVentana({ x: 100, y: 200 }, caja, ventana)).toEqual({ x: 100, y: 200 });
  });

  it("no la deja salirse por la derecha ni por abajo", () => {
    expect(dentroDeLaVentana({ x: 5000, y: 5000 }, caja, ventana)).toEqual({ x: 1366 - 400 - 8, y: 768 - 56 - 8 });
  });

  it("no la deja salirse por la izquierda ni por arriba", () => {
    expect(dentroDeLaVentana({ x: -50, y: -50 }, caja, ventana)).toEqual({ x: 8, y: 8 });
  });

  it("en un teléfono más angosto que la islita la pega al margen", () => {
    expect(dentroDeLaVentana({ x: 30, y: 30 }, { w: 500, h: 56 }, { w: 360, h: 640 })).toEqual({ x: 8, y: 30 });
  });
});
