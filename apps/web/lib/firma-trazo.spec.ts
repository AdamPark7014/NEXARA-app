import { describe, expect, it } from "vitest";
import {
  FIRMA_ALTO,
  FIRMA_ANCHO,
  FIRMA_MAX_BYTES,
  FIRMA_MIN_BYTES,
  errorDeArchivoDeFirma,
  faltaParaFirmar,
  firmaSuficiente,
  largoDeTrazo,
  puntoEnLienzo,
  type Punto,
} from "./firma-trazo";

const raya = (largo: number): Punto[] => [
  { x: 0, y: 0 },
  { x: largo, y: 0 },
];

describe("firma de conformidad: cuentas del trazo", () => {
  it("el lienzo cumple el mínimo de 600 × 200 que pide el API, en cualquier pantalla", () => {
    expect(FIRMA_ANCHO).toBeGreaterThanOrEqual(600);
    expect(FIRMA_ALTO).toBeGreaterThanOrEqual(200);
  });

  it("pasa el punto de la pantalla al lienzo sin importar cuánto mida en el teléfono o el monitor", () => {
    const telefono = { left: 20, top: 100, width: 300, height: 120 };
    expect(puntoEnLienzo(170, 160, telefono)).toEqual({ x: FIRMA_ANCHO / 2, y: FIRMA_ALTO / 2 });
    const monitor = { left: 0, top: 0, width: 1200, height: 480 };
    expect(puntoEnLienzo(300, 100, monitor)).toEqual({ x: 300, y: 100 });
  });

  it("un dedo que sale del recuadro se queda en el borde, no fuera del lienzo", () => {
    const caja = { left: 50, top: 50, width: 400, height: 160 };
    expect(puntoEnLienzo(-500, -500, caja)).toEqual({ x: 0, y: 0 });
    expect(puntoEnLienzo(9000, 9000, caja)).toEqual({ x: FIRMA_ANCHO, y: FIRMA_ALTO });
  });

  it("una caja sin medida (aún sin pintar) no divide entre cero", () => {
    const p = puntoEnLienzo(10, 10, { left: 0, top: 0, width: 0, height: 0 });
    expect(Number.isFinite(p.x)).toBe(true);
    expect(Number.isFinite(p.y)).toBe(true);
  });

  it("mide el largo del trazo", () => {
    expect(largoDeTrazo([])).toBe(0);
    expect(largoDeTrazo([{ x: 5, y: 5 }])).toBe(0);
    expect(largoDeTrazo([{ x: 0, y: 0 }, { x: 3, y: 4 }])).toBe(5);
  });

  it("un toque suelto o una raya diminuta no firma; un trazo de verdad sí", () => {
    expect(firmaSuficiente([])).toBe(false);
    expect(firmaSuficiente([[{ x: 10, y: 10 }]])).toBe(false);
    expect(firmaSuficiente([raya(40)])).toBe(false);
    expect(firmaSuficiente([raya(400)])).toBe(true);
  });

  it("varios trazos cortos juntos cuentan como una firma", () => {
    expect(firmaSuficiente([raya(90), raya(90)])).toBe(true);
  });

  it("dice qué falta, primero la casilla y luego el trazo", () => {
    expect(faltaParaFirmar({ acepto: false, trazos: [] })).toMatch(/Recibí el pago y estoy de acuerdo/);
    expect(faltaParaFirmar({ acepto: false, trazos: [raya(500)] })).toMatch(/Recibí el pago y estoy de acuerdo/);
    expect(faltaParaFirmar({ acepto: true, trazos: [] })).toMatch(/Traza tu firma/);
    expect(faltaParaFirmar({ acepto: true, trazos: [raya(20)] })).toMatch(/Traza tu firma/);
    expect(faltaParaFirmar({ acepto: true, trazos: [raya(500)] })).toBeNull();
  });

  it("revisa el PNG con el mismo filtro del API antes de mandarlo", () => {
    expect(errorDeArchivoDeFirma(FIRMA_MIN_BYTES - 1)).toMatch(/muy corta/);
    expect(errorDeArchivoDeFirma(FIRMA_MIN_BYTES)).toBeNull();
    expect(errorDeArchivoDeFirma(FIRMA_MAX_BYTES)).toBeNull();
    expect(errorDeArchivoDeFirma(FIRMA_MAX_BYTES + 1)).toMatch(/1 MB/);
  });
});
