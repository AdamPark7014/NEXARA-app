import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ListaActividades from "./ListaActividades";
import type { RenglonActividad } from "@/lib/actividades-lista";

/**
 * Puntos 6.2 y 6.3 (Adam, 13-12-2026): «así como son las actividades de tipo de campo… pues están las comerciales o
 * las que son de oficina. Hay que separar esto, pero por proyecto, por servicio». La lista del equipo se puede ver
 * solo de campo, solo administrativas o por vertiente, con el mismo buscador y filtro de persona.
 */
const r = (id: number, titulo: string, o: Partial<RenglonActividad> = {}): RenglonActividad => ({
  id, titulo, linea: "Luis le asignó a Genaro", estado: "Pendiente", tono: "neutral", personas: [{ id: 1, nombre: "Genaro" }], href: `/erp/actividades/${id}`, peso: 3, ...o,
});

const RENGLONES = [
  r(1, "Instalar cámaras", { clase: "campo", vertiente: "PROYECTO", deQueEs: "PROYECTO" }),
  r(2, "Cotizar CCTV", { clase: "administrativa", vertiente: "PROYECTO", deQueEs: "PROYECTO" }),
  r(3, "Buscar licitaciones", { clase: "administrativa", vertiente: "OPERATIVO", deQueEs: "TAREA" }),
  r(4, "Preventivo", { clase: "campo", vertiente: "SERVICIO", deQueEs: "SERVICIO" }),
  r(5, "Traslado Tlaxcala", { clase: "campo", vertiente: "PROYECTO", deQueEs: "TRASLADO" }),
];

function montar(renglones: RenglonActividad[] = RENGLONES) {
  render(<ListaActividades renglones={renglones} cargando={false} error={null} onReintentar={vi.fn()} vacio="Nada abierto hoy" etiqueta="Actividades de hoy" />);
}
const titulos = () => within(screen.getByRole("list", { name: "Actividades de hoy" })).getAllByRole("listitem").map((li) => li.querySelector("span")!.textContent);
const queVer = () => screen.getByRole("combobox", { name: "Qué actividades ver" });

describe("lista de actividades: campo, administrativas y vertiente", () => {
  it("ofrece ver todas, de campo, administrativas o por vertiente, con cuántas hay de cada una", () => {
    montar();

    expect([...queVer().querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "Todas (5)",
      "De campo (3)",
      "Administrativas (2)",
      "Proyecto (2)",
      "Servicio (1)",
      "Traslado (1)",
      "Tarea (1)",
    ]);
    expect([...queVer().querySelectorAll("optgroup")].map((g) => g.getAttribute("label"))).toEqual(["Tipo de trabajo", "De qué es"]);
  });

  // Adam (16-12-2026): «que si se desglosen por proyecto o servicio o traslados o tareas».
  it("cada renglón dice si es de campo y de qué es; un traslado se separa de su proyecto", () => {
    montar();
    fireEvent.change(queVer(), { target: { value: "TRASLADO" } });
    expect(titulos()).toEqual(["Traslado Tlaxcala"]);
    const renglon = within(screen.getByRole("list", { name: "Actividades de hoy" })).getByRole("listitem");
    expect(within(renglon).getByText("De campo")).toBeInTheDocument();
    expect(within(renglon).getByText("Traslado")).toBeInTheDocument();
  });

  // Desde el Inicio: «Traslados 4» abre la lista ya filtrada.
  it("puede abrir ya filtrada por tipo", () => {
    render(<ListaActividades renglones={RENGLONES} cargando={false} error={null} onReintentar={vi.fn()} vacio="Nada" etiqueta="Actividades de hoy" verInicial="TRASLADO" />);
    expect(titulos()).toEqual(["Traslado Tlaxcala"]);
    expect((queVer() as HTMLSelectElement).value).toBe("TRASLADO");
  });

  it("con una API que aún no dice «de qué es», lo deduce de la vertiente", () => {
    montar([r(1, "Buscar licitaciones", { clase: "administrativa", vertiente: "OPERATIVO" })]);
    fireEvent.change(queVer(), { target: { value: "TAREA" } });
    expect(titulos()).toEqual(["Buscar licitaciones"]);
  });

  it("al elegir «Administrativas» solo quedan esas", () => {
    montar();
    fireEvent.change(queVer(), { target: { value: "administrativa" } });

    expect(titulos()).toEqual(["Cotizar CCTV", "Buscar licitaciones"]);
  });

  it("al elegir una vertiente solo quedan las de ahí", () => {
    montar();
    fireEvent.change(queVer(), { target: { value: "SERVICIO" } });

    expect(titulos()).toEqual(["Preventivo"]);
  });

  it("si el filtro deja la lista vacía lo dice y deja volver a todas con un botón", () => {
    montar([r(1, "Instalar cámaras", { clase: "campo", vertiente: "PROYECTO" })]);
    fireEvent.change(queVer(), { target: { value: "administrativa" } });

    expect(screen.getByText("Nada coincide con la búsqueda")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver todas" }));
    expect(titulos()).toEqual(["Instalar cámaras"]);
    expect((queVer() as HTMLSelectElement).value).toBe("todas");
  });

  it("con una API vieja (renglones sin clase) no ofrece el filtro", () => {
    montar([r(1, "Instalar cámaras"), r(2, "Cotizar CCTV")]);

    expect(screen.queryByRole("combobox", { name: "Qué actividades ver" })).toBeNull();
    expect(titulos()).toEqual(["Instalar cámaras", "Cotizar CCTV"]);
  });
});
