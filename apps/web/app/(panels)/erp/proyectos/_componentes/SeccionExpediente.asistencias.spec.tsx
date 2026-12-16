import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SeccionExpediente from "./SeccionExpediente";
import type { ExpedienteProyecto } from "@/lib/proyectos-api";

/**
 * «Dentro del proyecto, por modulitos: … vehículos y préstamos … quién entró o salió … asistencias»
 * (Adam, lista del 14-12-2026, punto 3.12).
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

beforeEach(() => obtenerExpediente.mockReset());

describe("asistencias dentro del proyecto", () => {
  it("en Horas dice quién trabajó cada día, de qué hora a qué hora y cuánto", async () => {
    obtenerExpediente.mockResolvedValue({
      ...BASE,
      asistencias: [
        // 9:00 a 16:00 de México
        { dia: "2026-12-15", userId: 1, nombre: "Antonio", desde: "2026-12-15T15:00:00.000Z", hasta: "2026-12-15T22:00:00.000Z", minutos: 330, actividades: 2, enCurso: false },
        { dia: "2026-12-15", userId: 2, nombre: "Oscar", desde: "2026-12-15T16:00:00.000Z", hasta: null, minutos: 45, actividades: 1, enCurso: true },
      ],
    });
    render(<SeccionExpediente proyectoId={9} token="t" vista="gente" />);

    const antonio = (await screen.findByText("Antonio")).closest("li")!;
    expect(within(antonio).getByText(/15 dic 2026 · 09:00 a 16:00 · 2 actividades/)).toBeInTheDocument();
    expect(within(antonio).getByText("5 h 30 min")).toBeInTheDocument();
    const oscar = screen.getByText("Oscar").closest("li")!;
    expect(within(oscar).getByText(/desde las 10:00 · 1 actividad/)).toBeInTheDocument();
    expect(within(oscar).getByText("En curso")).toBeInTheDocument();
  });

  it("sin sesiones de trabajo lo dice en una línea", async () => {
    obtenerExpediente.mockResolvedValue(BASE);
    render(<SeccionExpediente proyectoId={9} token="t" vista="gente" />);
    expect(await screen.findByText("Todavía nadie ha registrado trabajo en las actividades de este proyecto.")).toBeInTheDocument();
  });
});

/**
 * «Su entrada a trabajar, su salida de trabajar, pero al mismo tiempo su entrada y salida del proyecto»
 * (Adam, 13-12-2026, punto 3.14).
 */
describe("entrada y salida del proyecto, aparte de la asistencia del día", () => {
  const fila = {
    dia: "2026-12-15", userId: 1, nombre: "Antonio", desde: "2026-12-15T16:00:00.000Z", hasta: "2026-12-15T22:00:00.000Z",
    minutos: 360, actividades: 1, enCurso: false,
    // Llegó al sitio 9:40, salió 16:00; su jornada general fue de 9:02 a 18:10.
    llegada: "2026-12-15T15:40:00.000Z", llegadaPor: "trayecto" as const, llegadaGps: null,
    salida: "2026-12-15T22:00:00.000Z", minutosEnSitio: 380,
    jornada: { entrada: "2026-12-15T15:02:00.000Z", salida: "2026-12-16T00:10:00.000Z" },
  };

  it("el renglón dice cuándo llegó y salió del proyecto y, aparte, su jornada del día", async () => {
    obtenerExpediente.mockResolvedValue({ ...BASE, asistencias: [fila] });
    render(<SeccionExpediente proyectoId={9} token="t" vista="gente" />);

    const antonio = (await screen.findByText("Antonio")).closest("li")!;
    expect(within(antonio).getByText(/15 dic 2026 · En el proyecto de 09:40 a 16:00 · 1 actividad/)).toBeInTheDocument();
    expect(within(antonio).getByText("Jornada del día: 09:02 a 18:10")).toBeInTheDocument();
    expect(within(antonio).getByText("6 h")).toBeInTheDocument();
  });

  it("quien sigue en el proyecto y no ha checado salida lo dice así", async () => {
    obtenerExpediente.mockResolvedValue({
      ...BASE,
      asistencias: [{ ...fila, hasta: null, salida: null, minutosEnSitio: null, enCurso: true, jornada: { entrada: fila.jornada.entrada, salida: null } }],
    });
    render(<SeccionExpediente proyectoId={9} token="t" vista="gente" />);

    const antonio = (await screen.findByText("Antonio")).closest("li")!;
    expect(within(antonio).getByText(/En el proyecto desde las 09:40/)).toBeInTheDocument();
    expect(within(antonio).getByText("Jornada del día: desde las 09:02")).toBeInTheDocument();
  });

  it("si ese día no checó entrada, lo dice en vez de inventar una hora", async () => {
    obtenerExpediente.mockResolvedValue({ ...BASE, asistencias: [{ ...fila, jornada: { entrada: null, salida: null } }] });
    render(<SeccionExpediente proyectoId={9} token="t" vista="gente" />);

    const antonio = (await screen.findByText("Antonio")).closest("li")!;
    expect(within(antonio).getByText("Sin checada de jornada ese día")).toBeInTheDocument();
  });
});

describe("herramienta prestada dentro del proyecto", () => {
  it("en Vehículos sale también la herramienta que se pidió para el proyecto", async () => {
    obtenerExpediente.mockResolvedValue({
      ...BASE,
      herramientas: [
        { id: 30, herramienta: "Ponchadora RJ45", modelo: "PRO-2", serie: "SN-42", persona: "Antonio", actividad: null, estatus: "IN_USE", desde: "2026-12-15T18:00:00.000Z", devolucionEsperada: "2026-12-17T18:00:00.000Z", devuelta: null },
      ],
    });
    render(<SeccionExpediente proyectoId={9} token="t" vista="vehiculos" />);

    const fila = (await screen.findByText("Ponchadora RJ45 · PRO-2")).closest("li")!;
    expect(within(fila).getByText(/Antonio/)).toBeInTheDocument();
    expect(within(fila).getByText("En uso")).toBeInTheDocument();
  });

  it("sin herramienta prestada no agrega un segundo «sin datos»", async () => {
    obtenerExpediente.mockResolvedValue(BASE);
    render(<SeccionExpediente proyectoId={9} token="t" vista="vehiculos" />);
    await screen.findByText("Ningún vehículo se ha prestado para este proyecto.");
    expect(screen.queryByText(/Herramienta prestada/)).not.toBeInTheDocument();
  });
});
