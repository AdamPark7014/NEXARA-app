import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaneacionProyecto } from "@/lib/proyectos-api";

const api = vi.hoisted(() => ({
  obtenerPlaneacion: vi.fn(),
  guardarPlaneacion: vi.fn(),
  guardarReparto: vi.fn(),
}));
vi.mock("@/lib/proyectos-api", async (original) => ({ ...(await original<object>()), ...api }));

import SeccionPlaneacion from "./SeccionPlaneacion";

/**
 * El veredicto del plan no se adelanta al trabajo: un proyecto recién planeado, con cero horas,
 * no es «Eficiente (-100 %)», y uno a la mitad dice cuánto lleva en vez de calificarlo.
 */
const PLAN = {
  proyectoId: 7, tienePlan: true, partidas: [{ concepto: "Cámaras", cantidad: 40, horasPorUnidad: 1.5 }], sugeridas: [],
  personas: 2, jornada: 8, diasPorSemana: 6, turno: "DIA", foraneo: false, requiere: [], horasPersona: 60, horasPorPersona: 30,
  diasDeTrabajo: 4, semanasDeTrabajo: 1, horasMinimas: 54, horasMaximas: 66, horasAsignadas: 0, horasReales: 0,
  rendimiento: { estado: "SIN_HORAS", desviacionPct: null, usadoPct: 0 }, fechaEsperada: null, reparto: null,
} as unknown as PlaneacionProyecto;

const con = (rendimiento: unknown) => ({ ...PLAN, rendimiento }) as unknown as PlaneacionProyecto;

describe("Planeación: veredicto del plan", () => {
  beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));

  it("sin horas trabajadas dice que aún no hay horas, sin calificar ni porcentaje", async () => {
    api.obtenerPlaneacion.mockResolvedValue(PLAN);
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);

    expect(await screen.findByText("Sin horas todavía")).toBeInTheDocument();
    expect(screen.queryByText(/Eficiente/)).toBeNull();
    expect(screen.queryByText(/-100/)).toBeNull();
  });

  it("a medio proyecto dice cuánto lleva de las horas del plan", async () => {
    api.obtenerPlaneacion.mockResolvedValue(con({ estado: "EN_CURSO", desviacionPct: null, usadoPct: 30 }));
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);

    expect(await screen.findByText("En curso: lleva 30 % de las horas")).toBeInTheDocument();
  });

  it("cerrado o pasado de horas conserva el veredicto con su desviación", async () => {
    api.obtenerPlaneacion.mockResolvedValue(con({ estado: "DEFICIENTE", desviacionPct: 25, usadoPct: 125 }));
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);

    expect(await screen.findByText("Deficiente (+25 %)")).toBeInTheDocument();
  });

  it("contra una API anterior, que aún manda «Eficiente» con cero horas, tampoco lo califica", async () => {
    api.obtenerPlaneacion.mockResolvedValue(con({ estado: "EFICIENTE", desviacionPct: -100 }));
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);

    expect(await screen.findByText("Sin horas todavía")).toBeInTheDocument();
    expect(screen.queryByText(/Eficiente/)).toBeNull();
  });
});
