import { describe, expect, it } from "vitest";
import { columnasDeCuadros, cuadrosDeModulos, cuadrosDeVertiente, esInicioDeCuadros, saludo } from "./inicio-cuadros";

const m = (id: string) => ({ id, label: id, url: `/erp/${id}` });

describe("Inicio de cuadros", () => {
  it("reconoce su ruta con o sin diagonal final", () => {
    expect(esInicioDeCuadros("/erp/inicio")).toBe(true);
    expect(esInicioDeCuadros("/erp/inicio/")).toBe(true);
    expect(esInicioDeCuadros("/erp/pizarra")).toBe(false);
    expect(esInicioDeCuadros(null)).toBe(false);
  });

  it("a quien lleva proyectos y clientes, cada vertiente le abre su módulo", () => {
    const v = cuadrosDeVertiente([m("pizarra"), m("erp-proyectos"), m("erp-clients")]);
    expect(v.map((x) => [x.clave, x.url])).toEqual([
      ["proyectos", "/erp/erp-proyectos"],
      ["servicios", "/erp/erp-clients"],
      ["operativo", "/erp/pizarra"],
    ]);
  });

  it("quien lleva proyectos pero no clientes ve dos cuadros grandes, no tres", () => {
    const v = cuadrosDeVertiente([m("pizarra"), m("erp-proyectos")]);
    expect(v.map((x) => x.clave)).toEqual(["proyectos", "operativo"]);
  });

  it("a la gente de campo no le pone tres cuadros que abran lo mismo: ve directo sus módulos", () => {
    const modulos = [m("mis-actividades"), m("asistencias")];
    const v = cuadrosDeVertiente(modulos);
    expect(v).toEqual([]);
    expect(cuadrosDeModulos(modulos, v).map((x) => x.id)).toEqual(["mis-actividades", "asistencias"]);
  });

  it("abajo no repite lo que ya abre un cuadro grande y el tablero se llama Resumen", () => {
    const modulos = [
      { id: "executive", label: "Inicio", url: "/erp/executive" },
      { id: "pizarra", label: "Actividades", url: "/erp/pizarra" },
      { id: "erp-proyectos", label: "Proyectos", url: "/erp/proyectos" },
      { id: "asistencias", label: "Asistencia", url: "/erp/asistencias", cuenta: "2" },
    ];
    expect(cuadrosDeModulos(modulos, cuadrosDeVertiente(modulos))).toEqual([
      { id: "executive", label: "Resumen", url: "/erp/executive" },
      { id: "asistencias", label: "Asistencia", url: "/erp/asistencias", cuenta: "2" },
    ]);
  });

  it("saluda según la hora", () => {
    expect(saludo(8)).toBe("Buenos días");
    expect(saludo(15)).toBe("Buenas tardes");
    expect(saludo(22)).toBe("Buenas noches");
    expect(saludo(3)).toBe("Buenas noches");
  });

  it("acomoda las columnas para que el último cuadro no quede solo", () => {
    // Escritorio: caben 7; con 15 quedaría uno solo, así que usa 6 (3 en el último renglón).
    expect(columnasDeCuadros(16, 1040)).toBe(7);
    expect(columnasDeCuadros(15, 1040)).toBe(6);
    // Tablet vertical: caben 5; 16 dejaría uno solo → 4.
    expect(columnasDeCuadros(16, 788)).toBe(4);
    // Si una menos también deja uno solo, se queda con las que caben.
    expect(columnasDeCuadros(13, 540)).toBe(3);
    // Pocos cuadros: nunca más columnas que cuadros (mínimo 3).
    expect(columnasDeCuadros(2, 1040)).toBe(3);
  });
});
