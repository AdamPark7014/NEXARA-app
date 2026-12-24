import { describe, expect, it } from "vitest";
import { cambiosDeDatos, datosIniciales, documentoRh, eventoRh, faltaCambio, resumenDeCambio, valorDeCambio } from "./expediente-rh";

describe("expediente laboral", () => {
  it("manda solo lo que cambió y vacío borra", () => {
    const antes = datosIniciales({ rfc: "XAXX010101000", telefono: "222 000 0000", fechaNacimiento: "1990-05-02T00:00:00.000Z" });
    expect(antes.fechaNacimiento).toBe("1990-05-02");
    expect(cambiosDeDatos(antes, { ...antes, rfc: " XAXX010101000 ", telefono: "", ciudad: "Puebla" })).toEqual({ telefono: "", ciudad: "Puebla" });
  });

  it("dice qué falta en cada cambio", () => {
    expect(faltaCambio("AJUSTE_SUELDO", "abc")).toBe("Escribe el sueldo semanal.");
    expect(faltaCambio("AJUSTE_SUELDO", "0")).not.toBeNull();
    expect(faltaCambio("AJUSTE_SUELDO", "$2,500")).toBeNull();
    expect(valorDeCambio("AJUSTE_SUELDO", "$2,500.50")).toBe("2500.50");
    expect(faltaCambio("CAMBIO_PUESTO", "a")).not.toBeNull();
    expect(faltaCambio("CAMBIO_JEFE", "")).toBe("Elige a su jefe.");
  });

  it("resume el cambio con lo que había y lo nuevo", () => {
    expect(resumenDeCambio("AJUSTE_SUELDO", { sueldoAnterior: 1000, sueldoNuevo: 2500 })).toBe("Sueldo semanal: de $1,000.00 a $2,500.00");
    expect(resumenDeCambio("AJUSTE_SUELDO", { sueldoAnterior: null, sueldoNuevo: 2500 })).toBe("Sueldo semanal: $2,500.00");
    expect(resumenDeCambio("CAMBIO_PUESTO", { puestoAnterior: "Técnico", puestoNuevo: "Supervisor" })).toBe("Puesto: de Técnico a Supervisor");
  });

  it("nombra los documentos en español", () => {
    expect(documentoRh("csf")).toBe("Constancia de situación fiscal");
    expect(documentoRh("Otro papel")).toBe("Otro papel");
  });

  it("la historia se lee en español", () => {
    expect(eventoRh("DOCUMENTO", { tipo: "INE", quitado: true })).toBe("Se quitó: INE");
    expect(eventoRh("OTRO", { tipo: "AJUSTE_SUELDO", estado: "PENDIENTE" })).toBe("Se pidió cambiar sueldo semanal");
    expect(eventoRh("OTRO", { tipo: "CAMBIO_PUESTO", estado: "CANCELADA" })).toBe("Se canceló el cambio de puesto");
    expect(eventoRh("CAMBIO_PUESTO", null)).toBe("Puesto: cambió");
    expect(eventoRh("OTRO", null)).toBe("Otro movimiento");
  });
});
