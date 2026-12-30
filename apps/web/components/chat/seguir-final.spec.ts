import { describe, expect, it } from "vitest";
import { siguePegadoAlFinal } from "./seguir-final";

describe("siguePegadoAlFinal", () => {
  it("la bajada animada al abrir no la suelta aunque vaya lejos del final", () => {
    expect(siguePegadoAlFinal({ pegado: true, topAntes: 0, top: 300, distancia: 1400 })).toBe(true);
  });
  it("subir a leer lo anterior sí la suelta", () => {
    expect(siguePegadoAlFinal({ pegado: true, topAntes: 1700, top: 1500, distancia: 200 })).toBe(false);
  });
  it("bajar un poco sin llegar al final no la vuelve a pegar", () => {
    expect(siguePegadoAlFinal({ pegado: false, topAntes: 500, top: 700, distancia: 1000 })).toBe(false);
  });
  it("llegar al final la vuelve a pegar", () => {
    expect(siguePegadoAlFinal({ pegado: false, topAntes: 1500, top: 1690, distancia: 10 })).toBe(true);
  });
});
