import { describe, expect, it } from "vitest";
import { atajosDeVertiente } from "./inicio-atajos";

const mods = (...ids: string[]) => ids.map((id) => ({ id, url: `/erp/${id}` }));

describe("atajosDeVertiente", () => {
  it("Proyectos lleva a Ventas y Cotizaciones solo si su puesto las tiene, a En obra si la abre, y siempre a Clientes", () => {
    expect(atajosDeVertiente("proyectos", mods("erp-proyectos", "erp-cotizaciones"), { veObra: true }).map((a) => a.label)).toEqual(["Cotizaciones", "En obra", "Clientes"]);
    const todos = atajosDeVertiente("proyectos", mods("erp-proyectos", "erp-ventas", "erp-cotizaciones"), { veObra: true });
    expect(todos.map((a) => [a.label, a.url])).toEqual([
      ["Ventas", "/erp/erp-ventas"],
      ["Cotizaciones", "/erp/erp-cotizaciones"],
      ["En obra", "/erp/proyectos/obra"],
      ["Clientes", "/erp/proyectos?vista=clientes"],
    ]);
  });

  // Barrido por perfil del 18-12-2026: Daniela (administrativa) tocaba «En obra» y caía en «No tienes acceso a Obra».
  it("sin permiso de Obra, Proyectos no ofrece «En obra»", () => {
    expect(atajosDeVertiente("proyectos", mods("erp-proyectos", "erp-cotizaciones")).map((a) => a.label)).toEqual(["Cotizaciones", "Clientes"]);
  });

  it("Servicios ofrece el alta solo a quien gestiona", () => {
    expect(atajosDeVertiente("servicios", mods("erp-servicios"), { gestiona: false }).map((a) => a.label)).toEqual(["Tickets", "Anteriores"]);
    expect(atajosDeVertiente("servicios", mods("erp-servicios"), { gestiona: true }).map((a) => a.label)).toEqual(["Alta de cliente", "Tickets", "Anteriores"]);
  });

  it("Operativo abre la lista del equipo ya filtrada, si ve la del equipo", () => {
    const a = atajosDeVertiente("operativo", mods("erp-operativo", "pizarra"));
    expect(a.map((x) => [x.label, x.url, x.cifra])).toEqual([
      ["De proyectos", "/erp/pizarra?vista=equipo&de=PROYECTO", "PROYECTO"],
      ["De servicios", "/erp/pizarra?vista=equipo&de=SERVICIO", "SERVICIO"],
      ["Traslados", "/erp/pizarra?vista=equipo&de=TRASLADO", "TRASLADO"],
      ["Tareas", "/erp/pizarra?vista=equipo&de=TAREA", "TAREA"],
    ]);
    expect(atajosDeVertiente("operativo", mods("erp-operativo"))).toEqual([]);
  });
});
