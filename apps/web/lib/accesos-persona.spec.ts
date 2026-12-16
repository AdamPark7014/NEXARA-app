import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCESOS_PERSONA } from "./accesos-persona";
import { ACCESO_VENDER } from "./ventas-acceso";

/** Las claves que valida la API (`User.accesos`): se leen de su fuente para que la pantalla no se quede atrás. */
const clavesDeLaApi = (): string[] => {
  const fuente = readFileSync(resolve(__dirname, "../../api/src/common/visibilidad/visibilidad.ts"), "utf8");
  const bloque = /export const ACCESOS = \{([\s\S]*?)\} as const;/.exec(fuente)?.[1] ?? "";
  return [...bloque.matchAll(/:\s*'([a-z_.]+)'/g)].map((m) => m[1]);
};

describe("accesos por persona (Usuarios)", () => {
  it("ofrece «También vende», con la misma clave que abre Ventas", () => {
    expect(ACCESOS_PERSONA.find((a) => a.clave === ACCESO_VENDER)?.etiqueta).toBe("También vende (entra a Ventas)");
  });

  it("ofrece cada acceso que la API acepta, y ninguno que no acepte", () => {
    const api = clavesDeLaApi();
    expect(api.length).toBeGreaterThanOrEqual(3);
    expect(ACCESOS_PERSONA.map((a) => a.clave).sort()).toEqual([...api].sort());
  });

  it("cada acceso dice para qué sirve", () => {
    for (const a of ACCESOS_PERSONA) expect(a.ayuda.length).toBeGreaterThan(10);
  });
});
