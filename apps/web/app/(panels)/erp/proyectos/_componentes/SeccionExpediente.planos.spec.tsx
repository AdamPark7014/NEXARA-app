import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SeccionExpediente, { fraseActividadDelDiseno } from "./SeccionExpediente";
import type { ExpedienteProyecto } from "@/lib/proyectos-api";

/**
 * Puntos 3.16 y 8.6 (Adam, 13-12-2026): el plano «tiene que verse dentro de cada proyecto» y «todo este tema
 * administrativo también se tiene que llevar»: junto al diseño se lee de qué actividad sale y su tiempo.
 */

const obtenerExpediente = vi.hoisted(() => vi.fn());
vi.mock("@/lib/proyectos-api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/proyectos-api")>();
  return { ...real, obtenerExpediente };
});

const BASE: ExpedienteProyecto = {
  proyectoId: 9,
  cotizaciones: { delProyecto: [], otrasDelCliente: [], conversion: { total: 0, aprobadas: 0, rechazadas: 0, abiertas: 0, porcentaje: null } },
  disenos: [],
  viaticos: [],
  vehiculos: [],
  herramientas: [],
  facturas: null,
  asistencias: [],
  gente: [],
  actividades: { total: 0, campo: 0, administrativas: 0 },
};
const diseno = { id: 40, nombre: "Bodega norte", estado: "borrador", cotizacionId: null, hechoPor: "Josué", updatedAt: "2026-12-15T18:00:00.000Z" };

beforeEach(() => obtenerExpediente.mockReset());

describe("fraseActividadDelDiseno", () => {
  it("dice la actividad, su estado y las horas reales contra las planeadas", () => {
    expect(fraseActividadDelDiseno({ id: 31, titulo: "Armar planos de la bodega", estatus: "En Proceso", horasPlan: 2, horasReales: 3.5 })).toBe(
      "Actividad: Armar planos de la bodega (En Proceso) · 3.5 h de 2 h planeadas",
    );
  });

  it("sin horas reales todavía, solo lo planeado", () => {
    expect(fraseActividadDelDiseno({ id: 31, titulo: "Armar planos", estatus: "Pendiente", horasPlan: 1, horasReales: 0 })).toBe(
      "Actividad: Armar planos (Pendiente) · 1 h planeada",
    );
  });

  it("sin horas de ningún tipo no inventa tiempos", () => {
    expect(fraseActividadDelDiseno({ id: 31, titulo: "Armar planos", estatus: "Pendiente", horasPlan: 0, horasReales: 0 })).toBe("Actividad: Armar planos (Pendiente)");
  });

  it("con horas reales y sin plan, solo las reales", () => {
    expect(fraseActividadDelDiseno({ id: 31, titulo: "Armar planos", estatus: "Finalizada", horasPlan: 0, horasReales: 1 })).toBe(
      "Actividad: Armar planos (Finalizada) · 1 h",
    );
  });

  it("sin actividad no dice nada", () => {
    expect(fraseActividadDelDiseno(null)).toBeNull();
    expect(fraseActividadDelDiseno(undefined)).toBeNull();
  });
});

describe("planos dentro del proyecto", () => {
  it("el diseño muestra la actividad de la que sale y su tiempo", async () => {
    obtenerExpediente.mockResolvedValue({
      ...BASE,
      disenos: [{ ...diseno, actividad: { id: 31, titulo: "Armar planos de la bodega", estatus: "En Proceso", horasPlan: 2, horasReales: 3.5 } }],
    });
    render(<SeccionExpediente proyectoId={9} token="t" vista="planos" />);

    const fila = (await screen.findByText("Bodega norte")).closest("li")!;
    expect(fila).toHaveTextContent("Actividad: Armar planos de la bodega (En Proceso) · 3.5 h de 2 h planeadas");
  });

  it("sin planos ni diseños dice de dónde salen, para que la pantalla vacía no sea un callejón", async () => {
    obtenerExpediente.mockResolvedValue(BASE);
    render(<SeccionExpediente proyectoId={9} token="t" vista="planos" />);

    const aviso = await screen.findByText(/Todavía no hay planos ni diseños de cámaras en este proyecto\./);
    expect(aviso).toHaveTextContent("Se dibujan en Diseño de cámaras y llegan aquí con «Mandar al proyecto».");
    expect(aviso).toHaveTextContent("Un plano en PDF también se sube en Documentos.");
  });

  it("un diseño sin actividad se ve como antes", async () => {
    obtenerExpediente.mockResolvedValue({ ...BASE, disenos: [diseno] });
    render(<SeccionExpediente proyectoId={9} token="t" vista="planos" />);

    const fila = (await screen.findByText("Bodega norte")).closest("li")!;
    expect(fila).not.toHaveTextContent("Actividad:");
    expect(fila).toHaveTextContent("Lo hizo Josué");
  });
});
