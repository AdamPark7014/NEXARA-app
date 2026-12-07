import { describe, expect, it } from "vitest";
import { esPortadaAnterior } from "./interruptor";

/**
 * La portada del sitio es la nueva («del plano a la operación») desde que el dueño la aprobó. La anterior se conserva
 * un tiempo para poder compararlas, y solo se abre pidiéndola en la dirección.
 */
describe("interruptor de la portada anterior", () => {
  it("la portada nueva es la que sale si nadie pide otra cosa", () => {
    expect(esPortadaAnterior(undefined)).toBe(false);
    expect(esPortadaAnterior("")).toBe(false);
  });

  it("la anterior se abre con ?portada=anterior", () => {
    expect(esPortadaAnterior("anterior")).toBe(true);
  });

  it("cualquier otro valor deja la nueva: una dirección mal escrita o una liga vieja no cambian la página", () => {
    expect(esPortadaAnterior("Anterior")).toBe(false);
    expect(esPortadaAnterior("1")).toBe(false);
    expect(esPortadaAnterior("nueva")).toBe(false);
  });

  it("con el parámetro repetido manda el primero", () => {
    expect(esPortadaAnterior(["anterior", "nueva"])).toBe(true);
    expect(esPortadaAnterior(["nueva", "anterior"])).toBe(false);
    expect(esPortadaAnterior([])).toBe(false);
  });
});
