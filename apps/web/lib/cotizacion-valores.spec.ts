import { afterEach, describe, expect, it } from "vitest";
import {
  VALORES_RESPALDO,
  adoptarValores,
  leerValores,
  reiniciarValoresVigentes,
  sonLosDeSiempre,
  valoresVigentes,
} from "./cotizacion-valores";
import { documentoConValoresPorOmision, documentoVacio, MARGEN_INICIAL } from "./cotizacion-documento";

afterEach(() => reiniciarValoresVigentes());

describe("valores por omisión de una cotización nueva", () => {
  it("sin la API son los de siempre: 20 %, 50 %, 15 días", () => {
    expect(valoresVigentes()).toEqual({ marginPercent: 20, marginMode: "ANTES_IVA", depositPercent: 50, validityDays: 15 });
    expect(MARGEN_INICIAL).toBe(20);
    const doc = documentoVacio("COMERCIAL", new Date(2026, 8, 18));
    expect(doc).toMatchObject({ marginPercent: 20, depositPercent: 50, validUntil: "2026-10-03" });
  });

  it("lee lo que contesta la API", () => {
    expect(leerValores({ marginPercent: 25, marginMode: "ANTES_IVA", depositPercent: 30, validityDays: 10, taxPercent: 16, conIva: true, currency: "MXN" })).toEqual({
      marginPercent: 25,
      marginMode: "ANTES_IVA",
      depositPercent: 30,
      validityDays: 10,
    });
    expect(leerValores({ marginPercent: "22.5", depositPercent: "40", validityDays: "20" })).toEqual({
      marginPercent: 22.5,
      marginMode: "ANTES_IVA",
      depositPercent: 40,
      validityDays: 20,
    });
  });

  it("un campo ilegible o fuera de rango se queda con el de siempre, sin tirar los demás", () => {
    expect(leerValores({ marginPercent: "mucho", depositPercent: 150, validityDays: 0 })).toEqual(VALORES_RESPALDO);
    expect(leerValores({ marginPercent: null, depositPercent: 25, validityDays: 400 })).toEqual({
      marginPercent: 20,
      marginMode: "ANTES_IVA",
      depositPercent: 25,
      validityDays: 15,
    });
    expect(leerValores(null)).toEqual(VALORES_RESPALDO);
    expect(leerValores("hola")).toEqual(VALORES_RESPALDO);
    expect(leerValores({ depositPercent: 33.6, validityDays: 7.4 })).toMatchObject({ depositPercent: 34, validityDays: 7 });
  });

  it("al adoptar los de la API, una cotización nueva nace con ellos (y la tabla de partidas los lee)", () => {
    const v = adoptarValores({ marginPercent: 25, depositPercent: 30, validityDays: 10 });
    expect(sonLosDeSiempre(v)).toBe(false);
    expect(valoresVigentes().marginPercent).toBe(25);
    expect(documentoVacio("COMERCIAL", new Date(2026, 8, 18))).toMatchObject({ marginPercent: 25, depositPercent: 30, validUntil: "2026-09-28" });
  });

  it("una cotización abierta con los de siempre se pone al día con los de la API sin tocar nada más", () => {
    const abierta = { ...documentoVacio("COMERCIAL", new Date(2026, 8, 18)), clientName: "Hotel" };
    const nueva = documentoConValoresPorOmision(abierta, { marginPercent: 25, marginMode: "ANTES_IVA", depositPercent: 30, validityDays: 10 });
    expect(nueva).toMatchObject({ marginPercent: 25, depositPercent: 30, validUntil: "2026-09-28", clientName: "Hotel", issueDate: "2026-09-18" });
    expect(abierta).toMatchObject({ marginPercent: 20, depositPercent: 50, validUntil: "2026-10-03" });
  });

  it("dónde va el margen: lo que dice la API; sin dato o con algo raro, antes del IVA como las nuevas", () => {
    expect(leerValores({ marginMode: "DESPUES_IVA" }).marginMode).toBe("DESPUES_IVA");
    expect(leerValores({ marginMode: "ANTES_IVA" }).marginMode).toBe("ANTES_IVA");
    expect(leerValores({}).marginMode).toBe("ANTES_IVA");
    expect(leerValores({ marginMode: "antes_iva" }).marginMode).toBe("ANTES_IVA");
    expect(leerValores({ marginMode: 7 }).marginMode).toBe("ANTES_IVA");
    expect(leerValores(null).marginMode).toBe("ANTES_IVA");
  });

  it("una API que manda otro modo no es «los de siempre» y la cotización nueva nace con él", () => {
    expect(sonLosDeSiempre(VALORES_RESPALDO)).toBe(true);
    const v = adoptarValores({ marginPercent: 20, marginMode: "DESPUES_IVA", depositPercent: 50, validityDays: 15 });
    expect(sonLosDeSiempre(v)).toBe(false);
    expect(documentoVacio("COMERCIAL", new Date(2026, 8, 18)).marginMode).toBe("DESPUES_IVA");
    const abierta = { ...documentoVacio("COMERCIAL", new Date(2026, 8, 18), VALORES_RESPALDO), clientName: "Hotel" };
    expect(abierta.marginMode).toBe("ANTES_IVA");
    expect(documentoConValoresPorOmision(abierta, v)).toMatchObject({ marginMode: "DESPUES_IVA", clientName: "Hotel" });
  });

  it("los valores explícitos mandan sobre los vigentes", () => {
    adoptarValores({ marginPercent: 25 });
    const doc = documentoVacio("COMERCIAL", new Date(2026, 8, 18), VALORES_RESPALDO);
    expect(doc.marginPercent).toBe(20);
  });
});
