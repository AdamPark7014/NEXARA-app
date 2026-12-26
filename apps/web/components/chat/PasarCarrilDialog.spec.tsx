import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Carril } from "@/lib/sala-cliente";
import type { Message } from "./types";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("./chat-utils", async (original) => ({ ...(await original<typeof import("./chat-utils")>()), apiFetch }));

import PasarCarrilDialog from "./PasarCarrilDialog";

const CARRILES: Carril[] = [
  { id: 1, tipo: "CLIENTE", clave: "cliente", nombre: "Cliente directo", externa: true, miembros: 3 },
  { id: 2, tipo: "EQUIPO", clave: "campo", nombre: "Campo", externa: false, miembros: 4 },
  { id: 3, tipo: "EQUIPO", clave: "administracion", nombre: "Administración", externa: false, miembros: 2 },
];
const MENSAJE = { id: 50, channelId: 9, authorId: 6, audienciaId: 2, body: "ya quedo la camara", reactions: [], replyCount: 0 } as unknown as Message;

function abrir() {
  const onHecho = vi.fn();
  render(<PasarCarrilDialog mensaje={MENSAJE} carriles={CARRILES} token="t" onCerrar={vi.fn()} onHecho={onHecho} />);
  return onHecho;
}
const elegir = (nombre: RegExp) => {
  fireEvent.click(screen.getByLabelText("A qué carril"));
  fireEvent.click(screen.getByRole("option", { name: nombre }));
};
const cuerpo = (i: number) => JSON.parse(String(apiFetch.mock.calls[i]![2].body));

describe("Pasar a otro carril", () => {
  beforeEach(() => apiFetch.mockReset());

  it("no ofrece el carril donde ya está, y entre carriles del equipo mueve sin pedir texto", async () => {
    apiFetch.mockResolvedValueOnce({ modo: "mueve", via: "original", texto: "x", original: "x", adjunto: null, motivos: [] });
    apiFetch.mockResolvedValueOnce({ modo: "mueve", mensaje: { ...MENSAJE, audienciaId: 3 } });
    const onHecho = abrir();
    fireEvent.click(screen.getByLabelText("A qué carril"));
    expect(screen.queryByRole("option", { name: /Campo/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: /Administración/ }));
    expect(await screen.findByText(/Se mueve con sus respuestas/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    expect(cuerpo(1)).toEqual({ audienciaId: 3 });
  });

  it("al cliente sale el texto revisado; si el guardia avisa, no se envía hasta confirmarlo", async () => {
    apiFetch.mockResolvedValueOnce({ modo: "copia", via: "ia", texto: "La cámara ya quedó.", original: "ya quedo la camara", adjunto: "foto.jpg", motivos: [] });
    apiFetch.mockResolvedValueOnce({ motivos: [{ clave: "dinero", texto: "Lleva un importe", fragmento: "$500" }] });
    apiFetch.mockResolvedValueOnce({ modo: "copia", mensaje: { ...MENSAJE, id: 51, audienciaId: 1 } });
    const onHecho = abrir();
    elegir(/Cliente directo/);
    const caja = await screen.findByLabelText(/^Lo que verá el cliente/);
    expect((caja as HTMLTextAreaElement).value).toBe("La cámara ya quedó.");
    fireEvent.change(caja, { target: { value: "La cámara ya quedó. Son $500" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText(/Lleva un importe/)).toBeTruthy();
    expect(apiFetch).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Enviar así" }));
    await waitFor(() => expect(onHecho).toHaveBeenCalled());
    expect(cuerpo(2)).toEqual({ audienciaId: 1, texto: "La cámara ya quedó. Son $500", conAdjunto: false, confirmarGuardia: true });
  });

  it("si la IA dice que es del equipo, lo avisa y no deja mandar vacío; se puede usar el original", async () => {
    apiFetch.mockResolvedValueOnce({ modo: "copia", via: "interno", texto: "", original: "ya quedo la camara", adjunto: null, motivos: [] });
    abrir();
    elegir(/Cliente directo/);
    expect(await screen.findByText(/Parece un mensaje solo del equipo/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Usar el texto original" }));
    expect((screen.getByRole("button", { name: "Enviar" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
