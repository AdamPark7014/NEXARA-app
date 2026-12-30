import { describe, expect, it } from "vitest";
import { pasosDelFlujo } from "./flujo-proyecto";
import type { FlujoProyecto, PasoFlujoProyecto } from "./proyectos-api";

/**
 * Renglón 3.1 (lista de Adam del 14-12): «Flujo: lead → levantamiento → cotización → aprobación → planos → cronología →
 * cierre → proyectos anteriores». Maqueta «Proyectos» (tanda 2), aprobada por Adam el 16-12: «Del lead a proyectos anteriores».
 */
const paso = (clave: PasoFlujoProyecto["clave"], estado: PasoFlujoProyecto["estado"], detalle = "", titulo: string = clave): PasoFlujoProyecto => ({
  clave, titulo, estado, detalle, pestana: "resumen",
});

const VIVO: FlujoProyecto = {
  pasos: [
    paso("prospecto", "hecho", "Llegó como prospecto", "Prospecto"),
    paso("levantamiento", "hecho", "Hecho el 4 dic", "Levantamiento"),
    paso("cotizacion", "hecho", "NEX-0012", "Cotización"),
    paso("aprobacion", "hecho", "Aprobada el 9 dic", "Aprobación"),
    paso("planos", "saltado", "", "Planos"),
    paso("cronologia", "actual", "Faltan fechas en 2 etapas", "Cronología"),
    paso("cierre", "pendiente", "", "Cierre"),
  ],
  actual: "cronologia",
  anterior: false,
  cancelado: false,
};

describe("el flujo del proyecto como pasos de la cabecera", () => {
  it("ocho pasos con los nombres de la maqueta, del lead a «Anteriores»", () => {
    expect(pasosDelFlujo(VIVO)!.map((p) => p.label)).toEqual([
      "Lead", "Levantamiento", "Cotización", "Aprobación", "Planos", "Cronología", "Cierre", "Anteriores",
    ]);
  });

  it("hecho, el que toca y lo pendiente; un paso saltado dice que no quedó registro", () => {
    const pasos = pasosDelFlujo(VIVO)!;
    expect(pasos.map((p) => p.state)).toEqual(["done", "done", "done", "done", "pending", "current", "pending", "pending"]);
    expect(pasos[4].hint).toBe("Sin registro");
    expect(pasos[5].hint).toBe("Faltan fechas en 2 etapas");
    expect(pasos[7].hint).toBe("Al cerrar");
  });

  it("sin arrancar, el cierre queda pendiente y no como el paso de hoy", () => {
    const alCierre = { ...VIVO, actual: "cierre" as const, pasos: VIVO.pasos.map((p) => (p.clave === "cierre" ? { ...p, estado: "actual" as const } : { ...p, estado: "hecho" as const })) };
    expect(pasosDelFlujo(alCierre)![6].state).toBe("current");
    expect(pasosDelFlujo(alCierre, true)![6].state).toBe("pending");
  });

  it("sin prospecto, el lead dice que se abrió directo", () => {
    const sinLead = { ...VIVO, pasos: [paso("prospecto", "no_aplica", "Se abrió directo, sin prospecto", "Prospecto"), ...VIVO.pasos.slice(1)] };
    expect(pasosDelFlujo(sinLead)![0]).toMatchObject({ state: "done", hint: "Directo, sin lead" });
  });

  it("un proyecto cerrado ya está en «Anteriores»", () => {
    const cerrado: FlujoProyecto = {
      ...VIVO, actual: null, anterior: true,
      pasos: VIVO.pasos.map((p) => ({ ...p, estado: p.estado === "saltado" ? "saltado" : "hecho" })),
    };
    expect(pasosDelFlujo(cerrado)!.at(-1)).toMatchObject({ state: "done", hint: "Ya está aquí" });
  });

  it("cancelado no enseña flujo", () => {
    expect(pasosDelFlujo({ ...VIVO, cancelado: true, anterior: true, actual: null })).toBeUndefined();
  });
});
