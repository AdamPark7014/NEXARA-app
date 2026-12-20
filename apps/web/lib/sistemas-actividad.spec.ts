import { describe, expect, it } from "vitest";
import {
  SISTEMAS_RESPALDO,
  SISTEMA_OTRO_OPCION,
  esOtroSistema,
  nombreOtroSistema,
  opcionDeSistema,
  sistemaDeOtro,
  sistemaParaGuardar,
  sistemaVisible,
  validarSistema,
} from "./sistemas-actividad";

describe("sistema de la actividad", () => {
  it("la lista de respaldo trae los ocho de siempre", () => {
    expect(SISTEMAS_RESPALDO).toHaveLength(8);
    expect(SISTEMAS_RESPALDO[0]).toBe("Cámaras (CCTV)");
  });

  it("reconoce «Otro» y saca el texto", () => {
    expect(esOtroSistema("Otro: Cercas")).toBe(true);
    expect(esOtroSistema("Otro…")).toBe(true);
    expect(esOtroSistema("Red y cableado")).toBe(false);
    expect(esOtroSistema("")).toBe(false);
    expect(nombreOtroSistema("Otro:   Cercas   eléctricas ")).toBe("Cercas eléctricas");
    expect(nombreOtroSistema("Otro: ")).toBe("");
    expect(nombreOtroSistema("Control de acceso")).toBe("");
  });

  it("la lista muestra el sistema, «Otro…» o nada", () => {
    expect(opcionDeSistema("", SISTEMAS_RESPALDO)).toBe("");
    expect(opcionDeSistema("Energía y UPS", SISTEMAS_RESPALDO)).toBe("Energía y UPS");
    expect(opcionDeSistema(sistemaDeOtro(""), SISTEMAS_RESPALDO)).toBe(SISTEMA_OTRO_OPCION);
    expect(opcionDeSistema("Otro: Cercas", SISTEMAS_RESPALDO)).toBe(SISTEMA_OTRO_OPCION);
  });

  it("el «Otro» pide de 3 a 60 caracteres; lo demás no se valida", () => {
    expect(validarSistema("")).toBeNull();
    expect(validarSistema("Audio y voceo")).toBeNull();
    expect(validarSistema("Otro: ")).toBe("Escribe qué sistema es (al menos 3 caracteres)");
    expect(validarSistema("Otro: ab")).toBe("Escribe qué sistema es (al menos 3 caracteres)");
    expect(validarSistema("Otro: Cercas")).toBeNull();
    expect(validarSistema(`Otro: ${"x".repeat(61)}`)).toBe("Máximo 60 caracteres");
  });

  it("lo que va a la API sale limpio", () => {
    expect(sistemaParaGuardar("")).toBeUndefined();
    expect(sistemaParaGuardar("  ")).toBeUndefined();
    expect(sistemaParaGuardar("Control de acceso")).toBe("Control de acceso");
    expect(sistemaParaGuardar("Otro:  Cercas   eléctricas ")).toBe("Otro: Cercas eléctricas");
  });

  it("se muestra sin el «Otro:»", () => {
    expect(sistemaVisible("Otro: Cercas eléctricas")).toBe("Cercas eléctricas");
    expect(sistemaVisible("Red y cableado")).toBe("Red y cableado");
    expect(sistemaVisible(null)).toBe("");
  });
});
