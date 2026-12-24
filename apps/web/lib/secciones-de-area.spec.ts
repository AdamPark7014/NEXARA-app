import { describe, expect, it } from "vitest";
import { vaEnColumna } from "./ancho-de-ruta";
import { rotuloDeRuta } from "./rotulo-de-ruta";
import { seccionesDeComercial, seccionesDeProyectos } from "./secciones-de-area";

const CEO = { roleKey: "ceo", isSuperAdmin: true };
const VENDE = { roleKey: "vendedor" };
const RH = { roleKey: "rh" };
const ids = (s: { id: string }[]) => s.map((x) => x.id);

describe("secciones de cada área", () => {
  it("Proyectos: la pantalla que la pinta cambia aquí; la otra lleva dirección", () => {
    const enProyectos = seccionesDeProyectos(CEO, { aqui: "proyectos", cuentas: { proyectos: 6 } });
    expect(ids(enProyectos)).toEqual(["proyectos", "cotizaciones", "clientes"]);
    expect(enProyectos.map((x) => x.href)).toEqual([undefined, "/erp/cotizaciones", undefined]);
    expect(enProyectos.map((x) => x.count)).toEqual([6, undefined, undefined]);
    const enCotizaciones = seccionesDeProyectos(CEO, { aqui: "cotizaciones" });
    expect(enCotizaciones.map((x) => x.href)).toEqual(["/erp/proyectos", undefined, "/erp/proyectos?vista=clientes"]);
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
      "/erp/operativo?area=comercial&vista=clientes",
    ]);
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
    expect(vaEnColumna("/erp/proyectos/25")).toBe(false);
    expect(vaEnColumna(undefined)).toBe(false);
  });
});
