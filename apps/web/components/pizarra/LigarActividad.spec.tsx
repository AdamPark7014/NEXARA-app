import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ opciones: vi.fn(), ligar: vi.fn() }));
vi.mock("@/lib/ligar-actividad-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/ligar-actividad-api")>()),
  opcionesParaLigar: api.opciones,
  ligarActividad: api.ligar,
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t" }) }));

import LigarActividad from "./LigarActividad";

const OPCIONES = {
  actual: { destino: "INTERNO", projectId: null, clientId: null, clienteFinalId: null, clase: "administrativa" },
  soloAdministrativa: false,
  proyectos: [
    { id: 50, nombre: "Planta Tlaxcala", cliente: "ANFORA", estado: "ACTIVE" },
    { id: 51, nombre: "Renovación CCTV", cliente: "IPADE", estado: "ACTIVE" },
  ],
  clientesServicio: [],
  clientesComerciales: [{ id: 8, nombre: "Hotel Centro" }],
  clientesDelPadron: [{ salesClientId: 70, nombre: "Bodega Norte" }],
  soloProyectosPropios: false,
};

/**
 * Adam (17-12-2026): «falta asignarla a un proyecto o servicio y operativa o administrativa… que salgan proyectos o
 * clientes o ninguno»; «en traslados es muy importante que pongas de qué servicio o proyecto, o si es solo de oficina».
 */
describe("Ligar una actividad", () => {
  beforeEach(() => {
    api.opciones.mockReset().mockResolvedValue(OPCIONES);
    api.ligar.mockReset().mockResolvedValue({});
  });

  it("busca el proyecto por su nombre o por su cliente y lo liga como de campo", async () => {
    const listo = vi.fn();
    render(<LigarActividad actividadId={7} titulo="Traslado Tlaxcala" onCerrar={vi.fn()} onListo={listo} />);
    fireEvent.click(await screen.findByRole("button", { name: "Proyecto" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar proyecto o cliente" }), { target: { value: "anfora" } });
    const lista = screen.getByRole("radiogroup", { name: "Proyectos" });
    expect(within(lista).getAllByRole("radio")).toHaveLength(1);
    fireEvent.click(within(lista).getByRole("radio", { name: /Planta Tlaxcala/ }));
    fireEvent.click(screen.getByRole("button", { name: "De campo" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.ligar).toHaveBeenCalledWith("t", 7, { destino: "PROYECTO", projectId: 50, clase: "campo" }));
    expect(listo).toHaveBeenCalled();
  });

  it("interna (oficina) no pide cliente y no deja elegir de campo", async () => {
    render(<LigarActividad actividadId={7} titulo="Acomodar almacén" onCerrar={vi.fn()} onListo={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Interna" }));
    expect(screen.getByRole("button", { name: "De campo" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.ligar).toHaveBeenCalledWith("t", 7, { destino: "INTERNO", clase: "administrativa" }));
  });

  it("sin elegir proyecto no deja guardar y lo dice", async () => {
    render(<LigarActividad actividadId={7} titulo="x" onCerrar={vi.fn()} onListo={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Proyecto" }));
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByText("Elige el proyecto.")).toBeInTheDocument();
  });

  it("sin clientes de servicio lo dice en vez de una lista vacía", async () => {
    render(<LigarActividad actividadId={7} titulo="x" onCerrar={vi.fn()} onListo={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cliente de servicio" }));
    expect(screen.getByText(/Aún no hay clientes de servicio/)).toBeInTheDocument();
  });

  it("si la API dice que no, enseña su mensaje y no cierra", async () => {
    api.ligar.mockRejectedValue(new Error("Solo quien la tiene, quien la asignó o su jefe pueden decir de qué es esta actividad."));
    const listo = vi.fn();
    render(<LigarActividad actividadId={7} titulo="x" onCerrar={vi.fn()} onListo={listo} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cliente comercial" }));
    fireEvent.click(screen.getByRole("radio", { name: /Hotel Centro/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Solo quien la tiene/);
    expect(listo).not.toHaveBeenCalled();
  });

  it("los comerciales del padrón salen junto a los de Operativo y se ligan por su ficha", async () => {
    render(<LigarActividad actividadId={7} titulo="Entrega de 100 equipos" onCerrar={vi.fn()} onListo={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cliente comercial" }));
    const lista = screen.getByRole("radiogroup", { name: "Clientes comerciales" });
    expect(within(lista).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Bodega Norte", "Hotel Centro"]);
    fireEvent.click(within(lista).getByRole("radio", { name: /Bodega Norte/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(api.ligar).toHaveBeenCalledWith("t", 7, { destino: "COMERCIAL", salesClientId: 70, clase: "administrativa" }),
    );
  });

  it("el project manager fuera de la actividad solo ve Proyecto e Interna", async () => {
    api.opciones.mockResolvedValue({ ...OPCIONES, soloProyectosPropios: true, clientesComerciales: [], clientesDelPadron: [] });
    render(<LigarActividad actividadId={7} titulo="x" onCerrar={vi.fn()} onListo={vi.fn()} />);
    const grupo = await screen.findByRole("group", { name: "De qué es" });
    expect(within(grupo).getAllByRole("button").map((b) => b.textContent)).toEqual(["Proyecto", "Interna"]);
  });
});
