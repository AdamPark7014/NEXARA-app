import { describe, expect, it } from "vitest";
import { camposConEquipos, momentosDeEquipo, nombreDeEquipo, puntosDeEquipo } from "./equipos-api";
import { campoVacio } from "./evidencia-campos";

describe("equipos de la actividad", () => {
  it("cada unidad es un punto con foto, sin repetir lo que ya escribió quien asigna", () => {
    const r = camposConEquipos([campoVacio("Rack")], [
      { clave: "base-1", familia: "camaras", nombre: "Cámara domo", cantidad: 2 },
      { clave: "emp-7", familia: "computo", nombre: "Rack", cantidad: 1 },
    ], "proyectos.instalacion");
    expect(r.map((c) => c.nombre)).toEqual(["Rack", "Cámara domo 1", "Cámara domo 2"]);
    expect(r[1].momentos).toEqual(["ANTES", "DESPUES"]);
  });

  it("no pasa de 40 puntos", () => {
    expect(camposConEquipos([], [{ clave: null, familia: "cableado", nombre: "Nodo", cantidad: 90 }]).length).toBe(40);
  });

  it("el levantamiento pide la foto de cómo está; la entrega, de cómo quedó", () => {
    expect(momentosDeEquipo("proyectos.levantamiento")).toEqual(["ANTES"]);
    expect(momentosDeEquipo("comercial.entrega")).toEqual(["DESPUES"]);
  });

  it("nombres legibles", () => {
    expect(nombreDeEquipo({ nombre: "Impresora", marca: "HP", modelo: "M404" })).toBe("Impresora · HP M404");
    expect(puntosDeEquipo("UPS", 1)).toEqual(["UPS"]);
  });
});
