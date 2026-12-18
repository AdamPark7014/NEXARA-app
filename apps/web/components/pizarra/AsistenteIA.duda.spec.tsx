import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dudaPendiente, textoAclarado, type PropuestaActividad } from "@/lib/asistente-ia-api";

const api = vi.hoisted(() => ({
  estadoAsistente: vi.fn(),
  personasAsignables: vi.fn(),
  interpretar: vi.fn(),
  crearActividad: vi.fn(),
  sumarAlEquipo: vi.fn(),
}));
const ligar = vi.hoisted(() => ({ ligarActividad: vi.fn() }));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ token: "tok", user: { id: 1, email: "gerencia@nexara.com.mx", isSuperAdmin: true } }),
}));
vi.mock("@/components/DictadoBoton", () => ({ default: () => null }));
vi.mock("@/app/(panels)/erp/reuniones/OndaVoz", () => ({ default: () => null }));
vi.mock("@/lib/sales-api", async (original) => ({
  ...(await original<typeof import("@/lib/sales-api")>()),
  buscarClientesParecidos: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/ligar-actividad-api", async (original) => ({ ...(await original<typeof import("@/lib/ligar-actividad-api")>()), ...ligar }));
vi.mock("@/lib/asistente-ia-api", async (original) => ({ ...(await original<typeof import("@/lib/asistente-ia-api")>()), ...api }));

import AsistenteIA from "./AsistenteIA";

/** «Que Carolina tome curso»: la IA no sabe de qué. */
const curso: PropuestaActividad = {
  tipo: "tarea",
  tipoEtiqueta: "Tarea",
  razonTipo: "",
  resumen: "Tarea · Capacitación para Carolina Pérez hoy 10:00",
  titulo: "Tomar curso",
  textoResponsable: "Carolina",
  responsable: { id: 8, nombre: "Carolina Pérez" },
  responsableCandidatos: [],
  textoCliente: null,
  cliente: null,
  clienteCandidatos: [],
  sucursal: null,
  proyecto: null,
  proyectoCandidatos: [],
  fechaInicio: "2026-12-18T16:00:00.000Z",
  agenda: { dia: "2026-12-18", hora: "10:00", hasta: null, horaDicha: false },
  duracionMin: 60,
  duracionOrigen: "dicha",
  prioridad: "Media",
  encargo: null,
  indicaciones: null,
  duda: "¿De qué es el curso, quién lo da o a quién se le da, y para qué es?",
  destino: "INTERNO",
  destinoEtiqueta: "Interna (sin proyecto ni cliente)",
  faltantes: ["aclaración"],
  avisos: ["Falta claridad: ¿De qué es el curso, quién lo da o a quién se le da, y para qué es?"],
  payload: {
    titulo: "Tomar curso",
    coreKind: "tarea",
    ticketType: "OTRO",
    ticketTypeCustom: "Capacitación",
    creadoPorId: 1,
    responsableId: 8,
    prioridad: "Media",
    tiempoEstimadoMin: 60,
    fechaInicio: "2026-12-18T16:00:00.000Z",
    fechaEntregaEsperada: "2026-12-18T16:00:00.000Z",
    fechaMaxima: "2026-12-18T16:00:00.000Z",
  },
};

const cursoClaro: PropuestaActividad = {
  ...curso,
  titulo: "Tomar curso de Hik-Connect para técnicos",
  duda: null,
  faltantes: [],
  avisos: [],
  payload: { ...curso.payload, titulo: "Tomar curso de Hik-Connect para técnicos" },
};

describe("dudaPendiente y textoAclarado", () => {
  it("la pregunta sigue abierta hasta que se responde o el título ya dice de qué es", () => {
    expect(dudaPendiente(curso, {})).toBe(curso.duda);
    expect(dudaPendiente(curso, { titulo: "Curso" })).toBe(curso.duda);
    expect(dudaPendiente(curso, { titulo: "Curso de Hik-Connect para técnicos" })).toBeNull();
    expect(dudaPendiente(cursoClaro, {})).toBeNull();
  });

  it("lo que se vuelve a mandar lleva a la persona, la actividad y la respuesta", () => {
    expect(textoAclarado(curso, "de Hik-Connect para los técnicos")).toBe("Que Carolina Pérez: Tomar curso — de Hik-Connect para los técnicos");
    expect(textoAclarado(curso, "de Excel", true)).toBe("Tomar curso — de Excel");
  });
});

describe("AsistenteIA no deja crear una actividad ambigua (Adam, 18-12-2026)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.estadoAsistente.mockResolvedValue({ disponible: true, modelo: "claude-haiku-5-5" });
    api.personasAsignables.mockResolvedValue([{ id: 8, nombre: "Carolina Pérez", email: "soporte@nexara.com.mx" }]);
    api.crearActividad.mockResolvedValue({ id: 501, anNumber: "AN-0501" });
    api.sumarAlEquipo.mockResolvedValue({});
  });

  it("enseña la pregunta, bloquea Confirmar y al responder vuelve a interpretar solo esa tarjeta", async () => {
    api.interpretar
      .mockResolvedValueOnce({ propuestas: [curso], aclaracion: null, uso: null, opciones: { clientes: [], proyectos: [] } })
      .mockResolvedValueOnce({ propuestas: [cursoClaro], aclaracion: null, uso: null, opciones: { clientes: [], proyectos: [] } });
    const usuario = userEvent.setup();
    render(<AsistenteIA />);
    await usuario.type(await screen.findByLabelText("Instrucción para la IA"), "que Carolina tome curso");
    await usuario.click(screen.getByRole("button", { name: /Preparar actividades/ }));

    expect(await screen.findByText(/Antes de crearla: ¿De qué es el curso/)).toBeInTheDocument();
    expect(screen.getByText(/Responde la pregunta de arriba/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirmar/ })?.hasAttribute("disabled") ?? true).toBe(true);

    await usuario.type(screen.getByLabelText("Tu respuesta"), "de Hik-Connect para los técnicos");
    await usuario.click(screen.getByRole("button", { name: "Responder" }));

    await waitFor(() => expect(api.interpretar).toHaveBeenCalledTimes(2));
    expect(api.interpretar.mock.calls[1][1]).toBe("Que Carolina Pérez: Tomar curso — de Hik-Connect para los técnicos");
    expect(await screen.findByText("Tomar curso de Hik-Connect para técnicos")).toBeInTheDocument();
    expect(screen.queryByText(/Antes de crearla/)).toBeNull();
    expect(screen.getByText(/Queda en: interna/)).toBeInTheDocument();
  });

  it("un levantamiento para un cliente comercial se liga a él al crearla", async () => {
    const comercial: PropuestaActividad = {
      ...cursoClaro,
      titulo: "Levantamiento de cámaras para Catastro de Cholula",
      clienteComercial: { id: 40, nombre: "Catastro Municipal de Cholula" },
      destino: "COMERCIAL",
      payload: { ...cursoClaro.payload, titulo: "Levantamiento de cámaras para Catastro de Cholula", ticketTypeCustom: "Levantamiento" },
    };
    api.interpretar.mockResolvedValueOnce({ propuestas: [comercial], aclaracion: null, uso: null, opciones: { clientes: [], proyectos: [] } });
    const usuario = userEvent.setup();
    render(<AsistenteIA />);
    await usuario.type(await screen.findByLabelText("Instrucción para la IA"), "que Carolina haga levantamiento para catastro de cholula");
    await usuario.click(screen.getByRole("button", { name: /Preparar actividades/ }));
    expect(await screen.findByText(/Queda en: cliente comercial «Catastro Municipal de Cholula»/)).toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: /Confirmar/ }));
    await waitFor(() => expect(ligar.ligarActividad).toHaveBeenCalledWith("tok", 501, { destino: "COMERCIAL", clienteFinalId: 40 }));
  });
});
