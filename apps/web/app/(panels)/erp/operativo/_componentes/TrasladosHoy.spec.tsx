import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok" }) }));
const api = vi.hoisted(() => ({ fetchTrasladosDeHoy: vi.fn() }));
vi.mock("@/lib/traslados-equipo-api", async (original) => ({
  ...(await original<typeof import("@/lib/traslados-equipo-api")>()),
  ...api,
}));

import TrasladosHoy from "./TrasladosHoy";
import type { TrasladoEquipo, TrasladosDeHoy } from "@/lib/traslados-equipo-api";

const fila = (over: Partial<TrasladoEquipo>): TrasladoEquipo => ({
  activityId: 1,
  trayectoId: 1,
  persona: { id: 20, nombre: "Iván Camargo", avatarUrl: null },
  titulo: "Traslado a Clínica Santa Fe",
  destino: "Clínica Santa Fe",
  proyecto: "CCTV Clínica Santa Fe",
  cliente: null,
  tipo: "IDA",
  modo: "TRANSPORTE",
  estado: "en_ruta",
  salioAt: "2026-12-16T16:10:00.000Z",
  llegoAt: null,
  llegadaEstimadaAt: "2026-12-16T16:42:00.000Z",
  estimadoMin: 32,
  minutos: 19,
  aTiempo: null,
  pasos: [
    { tipo: "CAMINAR", minutos: 4, metros: 280, texto: "Camina a la parada «11 Sur»" },
    { tipo: "CAMION", minutos: 22, metros: 6500, texto: "Ruta 72 hacia Reforma", paradas: 9 },
  ],
  km: 7.4,
  pasaje: 8.5,
  desvioMaxM: null,
  ...over,
});

const respuesta = (traslados: TrasladoEquipo[], over: Partial<TrasladosDeHoy["resumen"]> = {}): TrasladosDeHoy => ({
  fecha: "2026-12-16",
  resumen: {
    todos: traslados.length,
    enRuta: 1,
    fueraDeRuta: 1,
    porSalir: 1,
    llegaron: 0,
    pasajesHoy: 34,
    llegadasATiempoMes: 92,
    ...over,
  },
  traslados,
  reglas: { desvioMetros: 300, tarifa: 8.5 },
});

describe("TrasladosHoy", () => {
  beforeEach(() => api.fetchTrasladosDeHoy.mockReset());

  it("dice las cifras del día, cada traslado con su proyecto y las reglas de Parámetros", async () => {
    api.fetchTrasladosDeHoy.mockResolvedValue(
      respuesta([
        fila({
          activityId: 2,
          persona: { id: 21, nombre: "Israel Ramos", avatarUrl: null },
          estado: "fuera_de_ruta",
          desvioMaxM: 420,
          proyecto: "Acceso Agencia Automotriz",
        }),
        fila({}),
        fila({
          activityId: 3,
          persona: { id: 22, nombre: "Carolina Juárez", avatarUrl: null },
          estado: "por_salir",
          salioAt: null,
          llegadaEstimadaAt: null,
          modo: null,
          pasos: [],
          pasaje: null,
        }),
      ]),
    );
    render(<TrasladosHoy />);
    const cifras = await screen.findByRole("group", { name: "Traslados de hoy en cifras" });
    expect(within(cifras).getByText("en traslado ahora")).toBeTruthy();
    expect(within(cifras).getByText("$34.00")).toBeTruthy();
    expect(within(cifras).getByText("92 %")).toBeTruthy();

    const lista = screen.getByRole("list", { name: "Traslados" });
    const renglones = within(lista).getAllByRole("listitem");
    expect(within(renglones[0]).getByText("Israel Ramos")).toBeTruthy();
    expect(within(renglones[0]).getByText("Fuera de ruta")).toBeTruthy();
    expect(within(renglones[0]).getByText("Se salió hasta 420 m de la ruta. Ya le avisamos en su teléfono.")).toBeTruthy();
    expect(within(renglones[1]).getByText("Camión · salió 10:10 · llega 10:42")).toBeTruthy();
    expect(within(renglones[1]).getByText("CCTV Clínica Santa Fe")).toBeTruthy();
    expect(within(renglones[2]).getByText("Por salir")).toBeTruthy();

    expect(screen.getByText(/Fuera de ruta es estar a más de 300 m del camino/)).toBeTruthy();
    expect(screen.getByText(/nunca fuera de jornada/)).toBeTruthy();
  });

  it("la ruta del traslado se abre con sus pasos y el pasaje dice a qué proyecto va", async () => {
    api.fetchTrasladosDeHoy.mockResolvedValue(respuesta([fila({})]));
    render(<TrasladosHoy />);
    const boton = await screen.findByRole("button", { name: /Ver la ruta de Iván Camargo/ });
    expect(screen.queryByText("Ruta 72 hacia Reforma")).toBeNull();
    fireEvent.click(boton);
    expect(screen.getByText("Ruta 72 hacia Reforma")).toBeTruthy();
    expect(screen.getByText("9 paradas · 22 min")).toBeTruthy();
    expect(screen.getByText("$8.50 al proyecto CCTV Clínica Santa Fe. Entra como viático de Iván: lo confirma al llegar.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir la actividad" }).getAttribute("href")).toBe("/erp/actividades/1");
  });

  it("los filtros dejan solo ese estado", async () => {
    api.fetchTrasladosDeHoy.mockResolvedValue(
      respuesta([
        fila({}),
        fila({
          activityId: 2,
          persona: { id: 21, nombre: "Israel Ramos", avatarUrl: null },
          estado: "fuera_de_ruta",
        }),
      ]),
    );
    render(<TrasladosHoy />);
    await screen.findByText("Israel Ramos");
    fireEvent.click(screen.getByRole("button", { name: /Fuera de ruta/ }));
    expect(screen.queryByText("Iván Camargo")).toBeNull();
    expect(screen.getByText("Israel Ramos")).toBeTruthy();
  });

  it("sin traslados hoy lo dice claro", async () => {
    api.fetchTrasladosDeHoy.mockResolvedValue(
      respuesta([], {
        enRuta: 0,
        fueraDeRuta: 0,
        porSalir: 0,
        pasajesHoy: 0,
        llegadasATiempoMes: null,
      }),
    );
    render(<TrasladosHoy />);
    expect(await screen.findByText("Nadie tiene traslados hoy")).toBeTruthy();
  });

  it("si falla, lo dice y deja reintentar", async () => {
    api.fetchTrasladosDeHoy.mockRejectedValueOnce(new Error("caído")).mockResolvedValueOnce(respuesta([fila({})]));
    render(<TrasladosHoy />);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Iván Camargo")).toBeTruthy();
  });
});
