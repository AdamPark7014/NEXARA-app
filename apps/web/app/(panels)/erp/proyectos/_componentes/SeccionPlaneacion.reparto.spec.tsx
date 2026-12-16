import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaneacionProyecto } from "@/lib/proyectos-api";

const api = vi.hoisted(() => ({
  obtenerPlaneacion: vi.fn(),
  guardarPlaneacion: vi.fn(),
  guardarReparto: vi.fn(),
}));
vi.mock("@/lib/proyectos-api", async (original) => ({ ...(await original<object>()), ...api }));

import SeccionPlaneacion from "./SeccionPlaneacion";

/** Punto 3.5: debajo del plan del proyecto va el reparto por persona; se guarda aparte del plan. */
const persona = (userId: number, nombre: string, cantidad: number) => ({
  userId, nombre, partidas: [{ concepto: "Cámaras", cantidad, horas: cantidad * 1.5, porDia: cantidad / 10 }],
  horas: cantidad * 1.5, horasPorDia: (cantidad * 1.5) / 10, pasaLaJornada: false,
});
const PLAN = {
  proyectoId: 7, tienePlan: true, partidas: [{ concepto: "Cámaras", cantidad: 40, horasPorUnidad: 1.5 }], sugeridas: [],
  personas: 2, jornada: 8, diasPorSemana: 6, turno: "DIA", foraneo: false, requiere: [], horasPersona: 60, horasPorPersona: 30,
  diasDeTrabajo: 4, semanasDeTrabajo: 1, horasMinimas: 54, horasMaximas: 66, horasAsignadas: 0, horasReales: 0,
  rendimiento: { estado: "SIN_PLAN", desviacionPct: null }, fechaEsperada: null,
  reparto: {
    origen: "PAREJO", dias: 10, personas: [persona(11, "Pedro", 20), persona(12, "Juan", 20)],
    partidas: [{ concepto: "Cámaras", cantidad: 40, repartido: 40, falta: 0 }], completo: true,
  },
} as unknown as PlaneacionProyecto;

describe("Planeación con reparto por persona", () => {
  beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));

  it("con plan guardado enseña el reparto debajo, fuera del formulario del plan", async () => {
    api.obtenerPlaneacion.mockResolvedValue(PLAN);
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);

    const campo = await screen.findByRole("spinbutton", { name: "Cámaras de Pedro" });
    expect(campo.closest("form")).toBeNull();
    expect(screen.getByRole("button", { name: "Guardar planeación" }).closest("form")).not.toBeNull();
  });

  it("al guardar el reparto la pantalla queda con lo que devuelve la API y no guarda el plan", async () => {
    api.obtenerPlaneacion.mockResolvedValue(PLAN);
    api.guardarReparto.mockResolvedValue({
      ...PLAN,
      reparto: { ...PLAN.reparto!, origen: "AJUSTADO", personas: [persona(11, "Pedro", 30), persona(12, "Juan", 10)] },
    });
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);
    fireEvent.change(await screen.findByRole("spinbutton", { name: "Cámaras de Pedro" }), { target: { value: "30" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cámaras de Juan" }), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar reparto" }));

    expect(await screen.findByText(/Ajustado por quien lleva el proyecto/)).toBeInTheDocument();
    await waitFor(() => expect((screen.getByRole("spinbutton", { name: "Cámaras de Pedro" }) as HTMLInputElement).value).toBe("30"));
    expect(api.guardarPlaneacion).not.toHaveBeenCalled();
  });

  it("guardar el reparto no borra lo que se estaba escribiendo en el plan sin guardar", async () => {
    api.obtenerPlaneacion.mockResolvedValue(PLAN);
    api.guardarReparto.mockResolvedValue({ ...PLAN, reparto: { ...PLAN.reparto!, origen: "AJUSTADO" } });
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);
    const personas = (await screen.findByRole("spinbutton", { name: "Personas" })) as HTMLInputElement;
    fireEvent.change(personas, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar reparto" }));

    expect(await screen.findByText("Reparto guardado.")).toBeInTheDocument();
    expect(personas.value).toBe("5");
  });

  it("sin plan guardado todavía no hay reparto", async () => {
    api.obtenerPlaneacion.mockResolvedValue({ ...PLAN, tienePlan: false, partidas: [], reparto: null });
    render(<SeccionPlaneacion proyectoId={7} token="jwt" puedeEditar />);

    await screen.findByRole("button", { name: "Guardar planeación" });
    expect(screen.queryByText("Reparto por persona")).toBeNull();
  });
});
