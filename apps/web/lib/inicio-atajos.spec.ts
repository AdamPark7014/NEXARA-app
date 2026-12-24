import { describe, expect, it } from "vitest";
import { atajosDeVertiente } from "./inicio-atajos";

const mods = (...ids: string[]) => ids.map((id) => ({ id, url: `/erp/${id}` }));

/** Las cuatro áreas (Adam, 18-12-2026): Proyectos, Servicios, Comercial y Operativo, cada una con lo suyo. */
describe("atajosDeVertiente", () => {
  it("Proyectos: sus actividades y cotizaciones, En obra si la abre y siempre Clientes; Ventas ya es de Comercial", () => {
    const todos = atajosDeVertiente("proyectos", mods("erp-proyectos", "erp-ventas", "erp-cotizaciones", "pizarra"), { veObra: true });
    expect(todos.map((a) => [a.label, a.url])).toEqual([
      ["Actividades", "/erp/pizarra?vista=equipo&de=PROYECTO"],
      ["Cotizaciones", "/erp/erp-cotizaciones"],
      ["En obra", "/erp/proyectos/obra"],
      ["Clientes", "/erp/proyectos?vista=clientes"],
    ]);
  });

  // Barrido por perfil del 18-12-2026: Daniela (administrativa) tocaba «En obra» y caía en «No tienes acceso a Obra».
  it("sin permiso de Obra, Proyectos no ofrece «En obra»", () => {
    expect(atajosDeVertiente("proyectos", mods("erp-proyectos", "erp-cotizaciones")).map((a) => a.label)).toEqual(["Cotizaciones", "Clientes"]);
  });

  it("Servicios: alta y anteriores solo a quien gestiona (a los demás la API se los niega), clientes, tickets, actividades y cotizaciones", () => {
    expect(atajosDeVertiente("servicios", mods("erp-servicios"), { gestiona: false }).map((a) => a.label)).toEqual(["Clientes", "Tickets"]);
    expect(atajosDeVertiente("servicios", mods("erp-servicios", "pizarra", "erp-cotizaciones"), { gestiona: true }).map((a) => a.label)).toEqual([
      "Alta de cliente",
      "Clientes",
      "Tickets",
      "Anteriores",
      "Actividades",
      "Cotizaciones",
    ]);
  });

  it("Comercial: clientes finales, ventas, prospectos y cotizaciones, cada uno en su pestaña", () => {
    const a = atajosDeVertiente("comercial", mods("erp-operativo", "erp-cotizaciones"));
    expect(a.map((x) => [x.label, x.url])).toEqual([
      ["Clientes finales", "/erp/erp-operativo?vista=clientes"],
      ["Ventas", "/erp/erp-operativo?vista=comercial"],
      ["Prospectos", "/erp/erp-operativo?vista=prospectos"],
      ["Cotizaciones", "/erp/erp-cotizaciones"],
    ]);
  });

  it("Operativo: solo lo interno (tareas, traslados, administrativo), sin «De proyectos» ni «De servicios»", () => {
    const a = atajosDeVertiente("operativo", mods("erp-operativo", "pizarra"));
    expect(a.map((x) => [x.label, x.url, x.cifra])).toEqual([
      ["Tareas", "/erp/erp-operativo?vista=tarea", "tareasAbiertas"],
      ["Traslados", "/erp/erp-operativo?vista=traslados", "TRASLADO"],
      ["Administrativo", "/erp/pizarra?vista=equipo&de=TAREA", "TAREA"],
    ]);
    expect(atajosDeVertiente("operativo", mods("mis-actividades"))).toEqual([]);
  });
});
