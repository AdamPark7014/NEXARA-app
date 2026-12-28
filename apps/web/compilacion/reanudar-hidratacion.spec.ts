import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const pide = createRequire(import.meta.url);
const { reanudarHidratacion } = pide("./reanudar-hidratacion.cjs") as { reanudarHidratacion: (fuente: string) => string };
const lee = (modo: string) => readFileSync(pide.resolve(`next/dist/compiled/react-dom/cjs/react-dom-client.${modo}.js`), "utf8");

describe("arreglo de React al activar la página", () => {
  it.each(["production", "development"])("encaja en el React de Next (%s)", (modo) => {
    const antes = lee(modo);
    const despues = reanudarHidratacion(antes);
    expect(despues.length).toBeGreaterThan(antes.length);
    expect(despues).toMatch(/=== hydrationParentFiber &&\s+\(isHydrating\s+\? \(popToNextHostParent/);
  });

  it("detiene la compilación si el archivo de React cambió", () => {
    expect(() => reanudarHidratacion("otro archivo")).toThrow(/se esperaba 1/);
  });

  it("no se aplica dos veces", () => {
    expect(() => reanudarHidratacion(reanudarHidratacion(lee("production")))).toThrow(/hay 0/);
  });
});
