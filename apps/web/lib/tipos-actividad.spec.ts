import { describe, expect, it } from "vitest";
import { pideProyecto, tiposPermitidos, type CatalogoTipos } from "./tipos-actividad";

const CAT: CatalogoTipos = {
  areas: [
    { clave: "proyectos", nombre: "Proyectos", ayuda: "" },
    { clave: "servicios", nombre: "Servicios", ayuda: "" },
    { clave: "comercial", nombre: "Comercial", ayuda: "" },
    { clave: "operativo", nombre: "Operativo", ayuda: "" },
  ],
  tipos: [
    { clave: "proyectos.instalacion", area: "proyectos", nombre: "Instalación", ayuda: "", coreKind: "obra", ticketType: "INSTALACION", ticketTypeCustom: null, titulo: null, pide: ["proyecto", "horario"], cierre: "" },
    { clave: "servicios.preventivo", area: "servicios", nombre: "Preventivo", ayuda: "", coreKind: "servicio", ticketType: "PREVENTIVO", ticketTypeCustom: null, titulo: null, pide: ["clienteServicio"], cierre: "" },
    { clave: "comercial.cotizacion", area: "comercial", nombre: "Cotización", ayuda: "", coreKind: "comercial", ticketType: "OTRO", ticketTypeCustom: "COMERCIAL", titulo: "Cotización: ", pide: ["clienteFinal"], cierre: "" },
    { clave: "operativo.traslado", area: "operativo", nombre: "Traslado interno", ayuda: "", coreKind: "tarea", ticketType: "OTRO", ticketTypeCustom: "Otro: Traslado", titulo: "Traslado a ", pide: [], cierre: "" },
  ],
};

describe("tipos de actividad por área", () => {
  it("solo enseña los tipos que se pueden asignar, y las áreas que tienen alguno", () => {
    const r = tiposPermitidos(CAT, ["tarea", "servicio"]);
    expect(r.tipos.map((t) => t.clave)).toEqual(["servicios.preventivo", "operativo.traslado"]);
    expect(r.areas.map((a) => a.clave)).toEqual(["servicios", "operativo"]);
  });

  it("sin catálogo no hay tipos (queda la rejilla de antes)", () => {
    expect(tiposPermitidos(null, ["tarea"]).tipos).toEqual([]);
  });

  it("la instalación se liga a un proyecto; el traslado no", () => {
    expect(pideProyecto(CAT.tipos[0])).toBe(true);
    expect(pideProyecto(CAT.tipos[3])).toBe(false);
    expect(pideProyecto(null)).toBe(false);
  });
});
