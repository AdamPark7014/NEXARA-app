import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { PreguntaPublica } from "@/lib/asistente-chat-api";

const api = vi.hoisted(() => ({ preguntasPublicas: vi.fn() }));
vi.mock("@/lib/asistente-chat-api", () => api);

import PreguntasSitio from "./PreguntasSitio";

const pregunta = (over: Partial<PreguntaPublica>): PreguntaPublica => ({
  id: 40,
  sesion: "visita-0001",
  pregunta: "¿Qué alcance tienen en mi ciudad para un proyecto de cámaras?",
  respuesta: "Trabajamos en Puebla y Ciudad de México, y llevamos proyectos a todo el país.",
  fueraDeTema: false,
  quiereCotizar: true,
  pagina: "/servicios",
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  ...over,
});

beforeEach(() => {
  api.preguntasPublicas.mockReset();
  api.preguntasPublicas.mockResolvedValue({
    mensajes: [pregunta({}), pregunta({ id: 39, pregunta: "¿Quién ganó el partido?", respuesta: "Solo puedo ayudarte con NEXARA.", fueraDeTema: true, quiereCotizar: false, pagina: "/" })],
    hayMas: true,
    hoy: 2,
  });
});

describe("lo que preguntan los visitantes del sitio", () => {
  it("enseña cada pregunta con lo que contestó el asistente, de la más nueva a la más vieja", async () => {
    render(<PreguntasSitio token="t" />);
    const filas = await screen.findAllByRole("listitem");
    expect(within(filas[0]).getByText(/Qué alcance tienen en mi ciudad/)).toBeInTheDocument();
    expect(within(filas[0]).getByText(/Trabajamos en Puebla y Ciudad de México/)).toBeInTheDocument();
    expect(within(filas[0]).getByText("Quiere cotizar")).toBeInTheDocument();
    expect(within(filas[1]).getByText("Fuera de tema")).toBeInTheDocument();
    // Desde qué página del sitio preguntó: la portada se dice «Inicio», no «/».
    expect(within(filas[0]).getByText(/Desde \/servicios/)).toBeInTheDocument();
    expect(within(filas[1]).getByText(/Desde Inicio/)).toBeInTheDocument();
    expect(screen.getByText(/Hoy van 2 preguntas/)).toBeInTheDocument();
    expect(api.preguntasPublicas).toHaveBeenCalledWith("t", null);
  });

  it("«Ver anteriores» trae las que siguen y las suma abajo", async () => {
    render(<PreguntasSitio token="t" />);
    await screen.findAllByRole("listitem");
    api.preguntasPublicas.mockResolvedValueOnce({ mensajes: [pregunta({ id: 30, pregunta: "¿Dan mantenimiento a redes?" })], hayMas: false, hoy: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Ver anteriores" }));
    expect(await screen.findByText(/Dan mantenimiento a redes/)).toBeInTheDocument();
    expect(api.preguntasPublicas).toHaveBeenLastCalledWith("t", 39);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Ver anteriores" })).toBeNull();
  });

  it("si hoy no ha preguntado nadie lo dice en palabras, sin contar ceros", async () => {
    api.preguntasPublicas.mockResolvedValue({ mensajes: [pregunta({ createdAt: "2026-12-10T18:00:00.000Z" })], hayMas: false, hoy: 0 });
    render(<PreguntasSitio token="t" />);
    await screen.findAllByRole("listitem");
    expect(screen.getByText(/Hoy todavía no pregunta nadie/)).toBeInTheDocument();
    expect(screen.queryByText(/Hoy van 0/)).toBeNull();
  });

  it("una sola pregunta hoy va en singular", async () => {
    api.preguntasPublicas.mockResolvedValue({ mensajes: [pregunta({})], hayMas: false, hoy: 1 });
    render(<PreguntasSitio token="t" />);
    await screen.findAllByRole("listitem");
    expect(screen.getByText(/Hoy va 1 pregunta\./)).toBeInTheDocument();
  });

  it("sin preguntas dice dónde se enciende el asistente del sitio", async () => {
    api.preguntasPublicas.mockResolvedValue({ mensajes: [], hayMas: false, hoy: 0 });
    render(<PreguntasSitio token="t" />);
    expect(await screen.findByText("Aún no hay preguntas del sitio")).toBeInTheDocument();
    expect(screen.getByText(/Parámetros › Asistente/)).toBeInTheDocument();
  });

  it("si no carga, lo dice y deja reintentar", async () => {
    api.preguntasPublicas.mockRejectedValueOnce(new Error("HTTP 500"));
    render(<PreguntasSitio token="t" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudieron cargar las preguntas/);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findAllByRole("listitem")).toHaveLength(2);
  });
});
