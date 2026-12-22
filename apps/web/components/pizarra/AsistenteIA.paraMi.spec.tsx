import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PropuestaActividad } from "@/lib/asistente-ia-api";

/**
 * Fila 3.17 (Adam, 13-12-2026): «hay autoasignación de actividades y hoy en día no pueden autoasignarse las actividades
 * con IA». Quien no tiene gente a cargo recibe `paraMi` de la API: dicta lo que va a hacer y la tarjeta sale a su nombre.
 */
const api = vi.hoisted(() => ({
  estadoAsistente: vi.fn(),
  personasAsignables: vi.fn(),
  interpretar: vi.fn(),
  crearActividad: vi.fn(),
  crearMiActividad: vi.fn(),
  sumarAlEquipo: vi.fn(),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ token: "tok", user: { id: 61, nombre: "Antonio Hernández Ruiz", email: "antonio.hernandez@nexara.com.mx", isSuperAdmin: false } }),
}));
vi.mock("@/components/DictadoBoton", () => ({ default: () => null }));
vi.mock("@/app/(panels)/erp/reuniones/OndaVoz", () => ({ default: () => null }));
const buscarClientesParecidos = vi.hoisted(() => vi.fn());
vi.mock("@/lib/sales-api", async (original) => ({
  ...(await original<typeof import("@/lib/sales-api")>()),
  buscarClientesParecidos,
}));
const extra = vi.hoisted(() => ({ definirCamposEvidencia: vi.fn(), definirRequisitos: vi.fn() }));
vi.mock("@/lib/evidencia-campos", async (original) => ({
  ...(await original<typeof import("@/lib/evidencia-campos")>()),
  definirCamposEvidencia: extra.definirCamposEvidencia,
}));
vi.mock("@/lib/herramientas-checklist", async (original) => ({
  ...(await original<typeof import("@/lib/herramientas-checklist")>()),
  definirRequisitos: extra.definirRequisitos,
}));
vi.mock("@/lib/asistente-ia-api", async (original) => ({ ...(await original<typeof import("@/lib/asistente-ia-api")>()), ...api }));

import AsistenteIA from "./AsistenteIA";

const mia: PropuestaActividad = {
  tipo: "tarea",
  tipoEtiqueta: "Tarea",
  razonTipo: "",
  resumen: "Tarea · Instalación para Antonio Hernández Ruiz en Banorte hoy 11:00",
  titulo: "Instalar 3 cámaras en Banorte",
  textoResponsable: null,
  responsable: { id: 61, nombre: "Antonio Hernández Ruiz" },
  responsableCandidatos: [],
  textoCliente: "Banorte",
  cliente: { id: 2, nombre: "Banorte" },
  clienteCandidatos: [],
  sucursal: null,
  proyecto: null,
  proyectoCandidatos: [],
  fechaInicio: "2026-12-16T17:00:00.000Z",
  agenda: { dia: "2026-12-16", hora: "11:00", hasta: null, horaDicha: true },
  duracionMin: 180,
  prioridad: "Media",
  encargo: "ejecucion",
  indicaciones: "Alcance: 3 cámaras, antes, en progreso y después.",
  faltantes: [],
  avisos: [],
  payload: {
    titulo: "Instalar 3 cámaras en Banorte",
    indicaciones: "Alcance: 3 cámaras, antes, en progreso y después.",
    coreKind: "tarea",
    ticketType: "OTRO",
    ticketTypeCustom: "Instalación",
    creadoPorId: 61,
    responsableId: 61,
    assignmentCharge: "ejecucion",
    clientId: 2,
    prioridad: "Media",
    tiempoEstimadoMin: 180,
    fechaInicio: "2026-12-16T17:00:00.000Z",
    fechaEntregaEsperada: "2026-12-16T17:00:00.000Z",
    fechaMaxima: "2026-12-16T17:00:00.000Z",
  },
};

describe("AsistenteIA · solo para quien escribe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buscarClientesParecidos.mockResolvedValue([]);
    api.estadoAsistente.mockResolvedValue({ disponible: false, paraMi: true, modelo: "claude-haiku-5-5" });
    api.interpretar.mockResolvedValue({
      propuestas: [mia],
      aclaracion: null,
      uso: { modelo: "claude-haiku-5-5", tokensEntrada: 900, tokensSalida: 120, usdAprox: 0.0001 },
      yo: { id: 61, nombre: "Antonio Hernández Ruiz", email: "antonio.hernandez@nexara.com.mx", horaEntrada: "08:00" },
      opciones: { clientes: [{ id: 2, nombre: "Banorte" }], proyectos: [], sucursales: [] },
    });
    api.crearMiActividad.mockResolvedValue({ id: 500, anNumber: "AN-0500" });
  });

  async function preparar() {
    const usuario = userEvent.setup();
    render(<AsistenteIA />);
    await usuario.type(await screen.findByLabelText("Instrucción para la IA"), "voy a instalar 3 cámaras en Banorte a las 11");
    await usuario.click(screen.getByRole("button", { name: /Preparar actividades/ }));
    await screen.findByText("Alcance: 3 cámaras, antes, en progreso y después.");
    return usuario;
  }

  it("le aparece el asistente, dice que es solo para él y no pide la lista de personas", async () => {
    render(<AsistenteIA />);
    expect(await screen.findByLabelText("Instrucción para la IA")).toBeInTheDocument();
    expect(screen.getByText("Asignarme con IA")).toBeInTheDocument();
    expect(screen.getByText(/Solo para ti/)).toBeInTheDocument();
    expect(api.personasAsignables).not.toHaveBeenCalled();
  });

  it("la tarjeta sale a su nombre y no deja cambiar lo que el alta propia no guarda", async () => {
    await preparar();
    expect(screen.getByText("Antonio Hernández Ruiz", { selector: "div" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar Responsable" })).toBeNull();
    // El tiempo y la entrega de una autoasignación los fija el sistema desde el título.
    expect(screen.queryByRole("button", { name: "Editar Tiempo" })).toBeNull();
    expect(screen.getByText("Lo fija el sistema")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar Complejidad" })).toBeNull();
    for (const renglon of ["Ayudantes", "Herramientas", "Cupo", "Encargo"]) {
      expect(screen.queryByText(renglon, { selector: "span" })).toBeNull();
    }
    // Lo demás se corrige como siempre.
    expect(screen.getByRole("button", { name: "Editar Cuándo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar Indicaciones" })).toBeInTheDocument();
  });

  it("al confirmar la crea como actividad propia: sin equipo, sin campos y sin herramientas", async () => {
    const usuario = await preparar();
    await usuario.click(screen.getByRole("button", { name: /^Confirmar/ }));
    await waitFor(() => expect(api.crearMiActividad).toHaveBeenCalledTimes(1));
    expect(api.crearMiActividad.mock.calls[0][0]).toBe("tok");
    expect(api.crearMiActividad.mock.calls[0][1]).toMatchObject({ titulo: "Instalar 3 cámaras en Banorte", responsableId: 61, clientId: 2 });
    expect(api.crearActividad).not.toHaveBeenCalled();
    expect(api.sumarAlEquipo).not.toHaveBeenCalled();
    expect(extra.definirCamposEvidencia).not.toHaveBeenCalled();
    expect(extra.definirRequisitos).not.toHaveBeenCalled();
    expect(await screen.findByText(/AN-0500/)).toBeInTheDocument();
  });
});

/** Adam, 22-12-2026: «que todos puedan asignar con AI sus actividades». Quien reparte a su equipo también se asigna lo suyo. */
describe("AsistenteIA · quien reparte también se asigna lo suyo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buscarClientesParecidos.mockResolvedValue([]);
    api.estadoAsistente.mockResolvedValue({ disponible: true, modelo: "claude-haiku-5-5" });
    api.personasAsignables.mockResolvedValue([{ id: 5, nombre: "Bruno Lara", email: "bruno@ejemplo.mx", horaEntrada: "08:00" }]);
    api.interpretar.mockResolvedValue({
      propuestas: [mia],
      aclaracion: null,
      preguntas: [],
      mensaje: null,
      uso: { modelo: "claude-haiku-5-5", tokensEntrada: 900, tokensSalida: 120, usdAprox: 0.0001 },
      yo: { id: 61, nombre: "Antonio Hernández Ruiz", email: "antonio.hernandez@nexara.com.mx", horaEntrada: "08:00" },
      opciones: { recibe: { "61": ["tarea"], "5": ["tarea"] }, clientes: [{ id: 2, nombre: "Banorte" }], proyectos: [], sucursales: [] },
    });
    api.crearActividad.mockResolvedValue({ id: 501, anNumber: "AN-0501" });
  });

  it("su actividad sale a su nombre, se puede cambiar de persona y se crea como ejecución", async () => {
    const usuario = userEvent.setup();
    render(<AsistenteIA />);
    await usuario.type(await screen.findByLabelText("Instrucción para la IA"), "voy a instalar 3 cámaras en Banorte a las 11");
    await usuario.click(screen.getByRole("button", { name: /Preparar actividades/ }));
    await usuario.click(await screen.findByRole("button", { name: "Editar Responsable" }));
    const lista = screen.getByRole("combobox", { name: /Responsable/ });
    expect([...lista.querySelectorAll("option")].map((o) => o.textContent)).toEqual(expect.arrayContaining(["Antonio Hernández Ruiz", "Bruno Lara"]));
    await usuario.click(screen.getByRole("button", { name: /^Confirmar/ }));
    await waitFor(() => expect(api.crearActividad).toHaveBeenCalledTimes(1));
    expect(api.crearActividad.mock.calls[0][1]).toMatchObject({ responsableId: 61, creadoPorId: 61, assignmentCharge: "ejecucion" });
    expect(api.crearMiActividad).not.toHaveBeenCalled();
  });
});
