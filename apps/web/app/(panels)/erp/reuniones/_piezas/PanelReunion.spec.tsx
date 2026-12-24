import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getMeeting: vi.fn(),
  estadoGrabacion: vi.fn(),
  minutaParaLeer: vi.fn(),
  aprobarMinuta: vi.fn(),
  deshacerAprobacion: vi.fn(),
}));
vi.mock("@/lib/meetings-api", async (orig) => ({ ...(await orig<object>()), getMeeting: api.getMeeting }));
vi.mock("@/lib/grabacion-api", async (orig) => ({
  ...(await orig<object>()),
  estadoGrabacion: api.estadoGrabacion,
  minutaParaLeer: api.minutaParaLeer,
  aprobarMinuta: api.aprobarMinuta,
  deshacerAprobacion: api.deshacerAprobacion,
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 7, nombre: "Luis Aguilar", token: "jwt" } }) }));
vi.mock("@/components/asistente/Presencia", () => ({ default: () => null }));
vi.mock("@/components/llamadas/VideollamadaReunion", () => ({ default: () => null }));
vi.mock("@/components/llamadas/ResumenParaCliente", () => ({ default: () => null }));
vi.mock("@/components/llamadas/LlamadasProvider", () => ({ useLlamadas: () => null }));

import PanelReunion from "./PanelReunion";

const PERSONAS = [
  { id: 7, nombre: "Luis Aguilar" },
  { id: 8, nombre: "David Morales" },
  { id: 9, nombre: "Karen Elizalde" },
];
const acuerdo = (descripcion: string, responsable: { id: number; nombre: string } | null, asunto = "Biblioteca") => ({
  asunto,
  prioridad: "media",
  descripcion,
  responsable,
  fechaCompromiso: "2026-12-18",
  textoResponsable: responsable?.nombre ?? "alguien",
  responsableCandidatos: [],
});
const MINUTA = {
  temas: [],
  cifras: [],
  fuente: "transcripcion",
  asuntos: [
    { nombre: "Biblioteca", minutos: 20, resumen: "Va bien." },
    { nombre: "Bodega", minutos: 9, resumen: "Falta la fuente." },
  ],
  riesgos: [],
  acuerdos: [acuerdo("Mandar el diagrama", PERSONAS[1]), acuerdo("Cambiar la fuente", null, "Bodega")],
  lecciones: [],
  decisiones: [],
  pendientes: [],
  descripcion: "",
  seguimiento: [],
  tipoSugerido: null,
  participantes: [],
  proximosPasos: [],
  organizaciones: [],
  tituloSugerido: null,
  loMasImportante: ["El rack llega el lunes."],
  reunionAnterior: null,
  resumenEjecutivo: "La obra va al 80 %.",
  preguntasAbiertas: [],
};
const reunion = (conducir: boolean, x: object = {}) => ({
  id: 5,
  tipo: "REVISION_AVANCES",
  titulo: "Avance de obra",
  fecha: "2026-12-16T00:00:00.000Z",
  horaInicio: "09:00",
  estado: "REALIZADA",
  agenda: null,
  notas: null,
  asistentes: [{ userId: 7, asistio: true, user: { id: 7, nombre: "Luis Aguilar" } }],
  acuerdos: [],
  invitadosExternos: [],
  medio: "PERSONA",
  duracionMin: 34,
  minuta: "POR_APROBAR",
  enCurso: false,
  acceso: { conducir, videollamada: false, entrar: false },
  ...x,
});
const grabacion = (x: object = {}) => ({
  disponible: true,
  existe: true,
  estado: "LISTA",
  total: 3,
  listas: 3,
  pendientes: 0,
  conError: 0,
  ultima: 3,
  duracionMs: 2_040_000,
  palabras: 9,
  totalNotas: 0,
  notasDesde: 0,
  notas: [],
  minuta: MINUTA,
  minutaAt: `2026-12-16T16:00:00.${Math.floor(Math.random() * 900) + 100}Z`,
  error: null,
  usdIa: 0,
  acuerdosConfirmadosAt: null,
  repartirAt: null,
  aprobadaPor: null,
  reparto: null,
  ...x,
});
const pintar = () =>
  render(<PanelReunion token="jwt" id={5} hoy="2026-12-16" version="1" personas={PERSONAS} grabando={null} onGrabar={vi.fn()} onCambio={vi.fn()} />);
const aprobar = () => screen.findByRole("button", { name: "Aprobar y repartir" });

describe("la minuta por aprobar", () => {
  beforeEach(() => {
    Object.values(api).forEach((f) => f.mockReset());
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("quien la conduce no la aprueba si a un acuerdo le falta dueño: se abre ese acuerdo aunque esté en otro asunto", async () => {
    api.getMeeting.mockResolvedValue(reunion(true));
    api.estadoGrabacion.mockResolvedValue(grabacion());
    pintar();
    const boton = await aprobar();
    fireEvent.click(screen.getByRole("button", { name: /^Biblioteca/ }));
    expect(screen.queryByText("Cambiar la fuente")).toBeNull();
    fireEvent.click(boton);
    expect(await screen.findByText(/Falta a quién le toca/)).toBeTruthy();
    expect(screen.getByDisplayValue("Cambiar la fuente")).toBeTruthy();
    expect(api.aprobarMinuta).not.toHaveBeenCalled();
  });

  it("aprueba con lo corregido y se puede deshacer", async () => {
    api.getMeeting.mockResolvedValue(reunion(true));
    const g = grabacion();
    api.estadoGrabacion.mockResolvedValue(g);
    api.aprobarMinuta.mockResolvedValue({ ...g, repartirAt: new Date().toISOString(), reparto: { correo: true, resultado: null, incompleto: false } });
    api.deshacerAprobacion.mockResolvedValue(g);
    pintar();
    fireEvent.click(await aprobar());
    fireEvent.change(await screen.findByLabelText(/^A quién le toca/), { target: { value: "9" } });
    fireEvent.click(await aprobar());
    expect(await screen.findByText("Minuta aprobada")).toBeTruthy();
    const [, id, cuerpo] = api.aprobarMinuta.mock.calls[0];
    expect(id).toBe(5);
    expect(cuerpo.correo).toBe(true);
    expect(cuerpo.acuerdos.map((a: { descripcion: string; responsableId: number }) => [a.descripcion, a.responsableId])).toEqual([
      ["Mandar el diagrama", 8],
      ["Cambiar la fuente", 9],
    ]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Deshacer" })));
    expect(await aprobar()).toBeTruthy();
    // Lo corregido sigue ahí.
    expect(screen.getByText(/Karen/)).toBeTruthy();
  });

  it("quien no la conduce la lee como borrador, sin botones que el servidor le rechazaría", async () => {
    api.getMeeting.mockResolvedValue(reunion(false));
    api.minutaParaLeer.mockResolvedValue({
      existe: true,
      estado: "LISTA",
      duracionMs: 1,
      minuta: MINUTA,
      minutaAt: null,
      acuerdosConfirmadosAt: null,
      aprobadaPor: null,
    });
    pintar();
    expect(await screen.findByText(/falta que la apruebe quien conduce/)).toBeTruthy();
    expect(screen.getByText("El rack llega el lunes.")).toBeTruthy();
    expect(api.estadoGrabacion).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Aprobar y repartir" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Más de esta reunión" }));
    await waitFor(() => expect(screen.getByText("Descargar PDF")).toBeTruthy());
    for (const t of ["Editar la reunión", "Cancelar la reunión", "Volver a escribir la minuta"]) expect(screen.queryByText(t)).toBeNull();
  });
});
