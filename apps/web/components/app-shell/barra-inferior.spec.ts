import { describe, expect, it } from "vitest";
import { pestañasInferiores } from "./barra-inferior";

describe("pestañasInferiores", () => {
  it("trae solo las pestañas a las que hay acceso, en el orden de la maqueta", () => {
    const todas = pestañasInferiores(["asistencias", "chat", "pizarra", "executive", "erp-clients"]);
    expect(todas.map((p) => p.etiqueta)).toEqual(["Inicio", "Actividades", "Chat", "Asistencia"]);
    expect(todas[1]!.moduloId).toBe("pizarra");
  });

  it("si falta el módulo principal usa su alterno y sin acceso a nada no hay pestañas", () => {
    expect(pestañasInferiores(["dashboard", "mis-actividades"]).map((p) => p.moduloId)).toEqual(["dashboard", "mis-actividades"]);
    expect(pestañasInferiores([])).toEqual([]);
  });

  it("quien no lleva Chat ni Asistencia completa la barra con sus módulos de trabajo, hasta tres", () => {
    const ventas = pestañasInferiores(["pizarra", "erp-cotizaciones", "erp-clients", "erp-vehiculos", "reuniones"]);
    expect(ventas.map((p) => p.etiqueta)).toEqual(["Actividades", "Cotizaciones", "Clientes"]);
  });

  it("con la barra ya completa no se agrega nada", () => {
    const campo = pestañasInferiores(["pizarra", "chat", "asistencias", "erp-vehiculos"]);
    expect(campo.map((p) => p.clave)).toEqual(["actividades", "chat", "asistencia"]);
  });
});
