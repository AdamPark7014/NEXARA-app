import { describe, expect, it } from "vitest";
import { vaEnColumna } from "./ancho-de-ruta";
import { rotuloDeRuta } from "./rotulo-de-ruta";
import { seccionesDeComercial, seccionesDeProyectos, seccionesDeServicios } from "./secciones-de-area";

const CEO = { roleKey: "ceo", isSuperAdmin: true };
const VENDE = { roleKey: "vendedor" };
const RH = { roleKey: "rh" };
const ids = (s: { id: string }[]) => s.map((x) => x.id);

describe("secciones de cada área", () => {
  it("Proyectos: sus pestañas cambian aquí; Cotizaciones abre las suyas dentro de la sala", () => {
    const enProyectos = seccionesDeProyectos(CEO, { aqui: "proyectos", cuentas: { proyectos: 6 } });
    expect(ids(enProyectos)).toEqual(["proyectos", "cotizaciones", "clientes"]);
    expect(enProyectos.map((x) => x.href)).toEqual([undefined, "/erp/proyectos/cotizaciones", undefined]);
    expect(enProyectos.map((x) => x.count)).toEqual([6, undefined, undefined]);
  });

  it("Proyectos: sin Cotizaciones ni padrón, solo queda la lista", () => {
    expect(ids(seccionesDeProyectos(RH, { aqui: "proyectos", conClientes: false }))).toEqual(["proyectos"]);
  });

  it("Comercial: quien vende abre sus prospectos en Ventas; quien no, los ve en Operativo", () => {
    expect(seccionesDeComercial(VENDE, { aqui: "operativo" })[0]).toMatchObject({ id: "prospectos", href: "/erp/ventas" });
    expect(seccionesDeComercial(RH, { aqui: "operativo" })[0]!.href).toBeUndefined();
    expect(seccionesDeComercial(CEO, { aqui: "prospectos" }).map((x) => x.href)).toEqual([
      undefined,
      "/erp/operativo?area=comercial&vista=comercial",
      "/erp/operativo/cotizaciones",
      "/erp/operativo?area=comercial&vista=clientes",
    ]);
  });

  it("desde las cotizaciones de una sala se regresa a sus otras secciones", () => {
    expect(seccionesDeProyectos(CEO, { aqui: "cotizaciones" }).map((x) => x.href)).toEqual(["/erp/proyectos", undefined, "/erp/proyectos?vista=clientes"]);
    expect(seccionesDeServicios(CEO, { aqui: "cotizaciones" }).map((x) => x.href)).toEqual(["/erp/servicios", "/erp/servicios?vista=abiertos", undefined]);
    expect(ids(seccionesDeComercial(CEO, { aqui: "cotizaciones" }))).toEqual(["prospectos", "ventas", "cotizaciones", "clientes"]);
  });

  it("Servicios: quien no gestiona solo tiene sus tickets; quien gestiona, también las cotizaciones", () => {
    expect(ids(seccionesDeServicios(CEO, { aqui: "servicios", gestion: false }))).toEqual(["mios"]);
    expect(ids(seccionesDeServicios(CEO, { aqui: "servicios", conMios: true }))).toEqual(["clientes", "abiertos", "mios", "cotizaciones"]);
  });

  it("si la empresa le esconde Cotizaciones, la pestaña no sale en ninguna sala", () => {
    const ocultos = new Set(["erp-cotizaciones"]);
    expect(ids(seccionesDeProyectos(CEO, { aqui: "proyectos", ocultos }))).not.toContain("cotizaciones");
    expect(ids(seccionesDeServicios(CEO, { aqui: "servicios", ocultos }))).not.toContain("cotizaciones");
    expect(ids(seccionesDeComercial(CEO, { aqui: "operativo", ocultos }))).not.toContain("cotizaciones");
  });
});

describe("renglón sobre el título y ancho de la pantalla", () => {
  it("sale de la ruta: área y módulo, sin repetir cuando se llaman igual", () => {
    expect(rotuloDeRuta("/erp/proyectos")).toBe("Proyectos");
    expect(rotuloDeRuta("/erp/ventas")).toMatch(/^Comercial · /);
    expect(rotuloDeRuta("/erp/no-existe-jamas")).toBeNull();
    expect(rotuloDeRuta(null)).toBeNull();
  });

  it("las portadas van en la columna; las fichas y capturas, a todo el ancho", () => {
    expect(vaEnColumna("/erp/ventas/")).toBe(true);
    expect(vaEnColumna("/erp/ventas?vista=embudo")).toBe(true);
    expect(vaEnColumna("/erp/servicios/cotizaciones")).toBe(true);
    expect(vaEnColumna("/erp/proyectos/25")).toBe(false);
    expect(vaEnColumna(undefined)).toBe(false);
  });
});
