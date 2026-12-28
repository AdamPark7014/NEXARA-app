import { describe, expect, it } from "vitest";
import { agruparCuadros, columnasDeCuadros, cuadrosDeModulos, cuadrosDeVertiente, esInicioDeCuadros, regresoDeCuadros, saludo } from "./inicio-cuadros";

const m = (id: string) => ({ id, label: id, url: `/erp/${id}` });

describe("Inicio de cuadros", () => {
  it("reconoce su ruta con o sin diagonal final", () => {
    expect(esInicioDeCuadros("/erp/inicio")).toBe(true);
    expect(esInicioDeCuadros("/erp/inicio/")).toBe(true);
    expect(esInicioDeCuadros("/erp/pizarra")).toBe(false);
    expect(esInicioDeCuadros(null)).toBe(false);
  });

  it("a quien lleva proyectos y servicios, cada vertiente le abre su módulo", () => {
    const v = cuadrosDeVertiente([m("pizarra"), m("erp-proyectos"), m("erp-servicios")]);
    expect(v.map((x) => [x.clave, x.url])).toEqual([
      ["proyectos", "/erp/erp-proyectos"],
      ["servicios", "/erp/erp-servicios"],
      ["operativo", "/erp/pizarra"],
    ]);
  });

  it("el padrón viejo de Clientes ya no abre el cuadro de Servicios (punto 2.1)", () => {
    const v = cuadrosDeVertiente([m("pizarra"), m("erp-proyectos"), m("erp-clients")]);
    expect(v.map((x) => x.clave)).toEqual(["proyectos", "operativo"]);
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

  it("la flecha regresa al Inicio desde un módulo y al módulo desde un registro", () => {
    const modulos = [
      { url: "/erp/proyectos", label: "Proyectos" },
      { url: "/erp/almacen", label: "Almacén" },
      { url: "/erp/almacen/herramientas", label: "Herramientas" },
    ];
    expect(regresoDeCuadros("/erp/proyectos", modulos)).toEqual({ href: "/erp/inicio", label: "Inicio", alInicio: true });
    expect(regresoDeCuadros("/erp/proyectos/25", modulos)).toEqual({ href: "/erp/proyectos", label: "Proyectos", alInicio: false });
    expect(regresoDeCuadros("/erp/proyectos/nuevo/", modulos).label).toBe("Proyectos");
    // «Mis vehículos» es subpágina para quien ve la flotilla y portada para los demás.
    const conVehiculos = [...modulos, { url: "/erp/vehiculos", label: "Vehículos" }];
    expect(regresoDeCuadros("/erp/vehiculos/mis-vehiculos", conVehiculos).href).toBe("/erp/vehiculos");
    expect(regresoDeCuadros("/erp/vehiculos/mis-vehiculos", conVehiculos, true).alInicio).toBe(true);
    // Costos no está en el menú: se entra desde Proyectos.
    expect(regresoDeCuadros("/erp/costos", modulos)).toEqual({ href: "/erp/proyectos", label: "Proyectos", alInicio: false });
    expect(regresoDeCuadros("/erp/costos", modulos.filter((m) => m.url !== "/erp/proyectos")).href).toBe("/erp/contabilidad");
    expect(regresoDeCuadros("/erp/costos/tarifas", modulos)).toEqual({ href: "/erp/costos", label: "Horas sin proyecto", alInicio: false });
    // Un módulo que vive bajo otro es portada: regresa al Inicio; su registro regresa a él, no al de arriba.
    expect(regresoDeCuadros("/erp/control", modulos)).toEqual({ href: "/erp/settings", label: "Parámetros", alInicio: false });
    expect(regresoDeCuadros("/erp/almacen/herramientas", modulos).alInicio).toBe(true);
    expect(regresoDeCuadros("/erp/almacen/herramientas/8", modulos).label).toBe("Herramientas");
    // Contabilidad no está en el menú y aun así sus secciones regresan a ella.
    expect(regresoDeCuadros("/erp/contabilidad/polizas", modulos)).toEqual({ href: "/erp/contabilidad", label: "Contabilidad", alInicio: false });
    expect(regresoDeCuadros("/erp/contabilidad", modulos).alInicio).toBe(true);
    // Sin módulo a la vista (no lo lleva su rol), al Inicio.
    expect(regresoDeCuadros("/erp/cotizaciones/7", modulos).alInicio).toBe(true);
    expect(regresoDeCuadros(null, modulos).alInicio).toBe(true);
    // Las hojas y las multas de antes se abren desde Incidencias; la propia, desde su lista.
    const rh = [...modulos, { url: "/erp/hr", label: "Plantilla" }, { url: "/erp/hr/incidencias", label: "Incidencias y sanciones" }];
    expect(regresoDeCuadros("/erp/hr/medidas", rh)).toEqual({ href: "/erp/hr/incidencias", label: "Incidencias y sanciones", alInicio: false });
    expect(regresoDeCuadros("/erp/hr/12", rh).label).toBe("Plantilla");
    expect(regresoDeCuadros("/erp/mis-incidencias/12", modulos).href).toBe("/erp/mis-incidencias");
  });

  it("agrupa los módulos por familia, como la app, y los busca sin acentos", () => {
    const todos = [m("erp-almacen"), m("pizarra"), m("erp-proyectos"), m("settings"), m("nuevo-raro")].map((c) =>
      c.id === "erp-almacen" ? { ...c, label: "Almacén" } : c,
    );
    expect(agruparCuadros(todos).map((g) => g.titulo)).toEqual(["Trabajo", "Clientes y obra", "Recursos", "Ajustes"]);
    expect(agruparCuadros(todos).find((g) => g.titulo === "Ajustes")!.cuadros.map((c) => c.id)).toEqual(["settings", "nuevo-raro"]);
    expect(agruparCuadros(todos, "almacen").flatMap((g) => g.cuadros.map((c) => c.id))).toEqual(["erp-almacen"]);
    expect(agruparCuadros(todos, "zzz")).toEqual([]);
  });
});
