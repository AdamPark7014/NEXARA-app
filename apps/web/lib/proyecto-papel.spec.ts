import { describe, expect, it } from "vitest";
import { gruposVisibles, papelDe } from "./proyecto-papel";

const GRUPOS = [
  { id: "general", titulo: "General", secciones: ["resumen", "alcance", "requerimientos", "historial"] },
  { id: "plan", titulo: "Plan", secciones: ["planeacion", "cronograma"] },
  { id: "trabajo", titulo: "Trabajo", secciones: ["actividades", "gente", "equipo"] },
  { id: "dinero", titulo: "Dinero", secciones: ["cotizaciones", "gastos", "vehiculos", "costos"] },
  { id: "archivos", titulo: "Archivos", secciones: ["planos", "documentos"] },
] as const;

/** Adam, 18-12-2026: «que un proyecto solo vea lo que tiene que ver». */
describe("ficha de proyecto por papel", () => {
  it("quien lo lleva ve todo (y una API vieja sin miPapel también)", () => {
    expect(papelDe(undefined)).toEqual({ gestiona: true, veDinero: true });
    const g = gruposVisibles(GRUPOS, papelDe({ gestiona: true, veDinero: true }), true);
    expect(g.map((x) => x.secciones.length)).toEqual([4, 2, 3, 4, 2]);
  });

  it("Liz y los demás: resumen, actividades, gastos, vehículos y archivos, sin plan, alcance ni dinero", () => {
    const g = gruposVisibles(GRUPOS, { gestiona: false, veDinero: false }, true);
    expect(g.map((x) => [x.id, [...x.secciones]])).toEqual([
      ["general", ["resumen"]],
      ["trabajo", ["actividades", "gente"]],
      ["dinero", ["gastos", "vehiculos"]],
      ["archivos", ["planos", "documentos"]],
    ]);
  });

  it("la contadora ve el dinero sin gestionar", () => {
    const g = gruposVisibles(GRUPOS, { gestiona: false, veDinero: true }, true);
    expect(g.find((x) => x.id === "dinero")?.secciones).toEqual(["cotizaciones", "gastos", "vehiculos", "costos"]);
  });

  it("sin acceso a Costos, la sección Costos no sale aunque vea el dinero", () => {
    const g = gruposVisibles(GRUPOS, { gestiona: true, veDinero: true }, false);
    expect(g.find((x) => x.id === "dinero")?.secciones).toEqual(["cotizaciones", "gastos", "vehiculos"]);
  });
});
