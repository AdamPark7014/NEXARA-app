import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { centrar, esMensajeDeVideo, esSticker } from "./chat-medios";
import { vistaPreviaDeFila } from "./chat-visual";
import { GrabarVideo } from "./MensajeDeVideo";
import { CrearSticker, StickersPropios } from "./StickersPropios";

const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:prueba");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

class Grabadora {
  static isTypeSupported = (t: string) => t === "video/webm";
  state = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["v"]) }); this.onstop?.(); }
}

describe("Medios del Chat", () => {
  it("video y sticker se reconocen por su carpeta, y en la lista se leen por su nombre", () => {
    expect(esMensajeDeVideo("/uploads/chat/videos/1.mp4")).toBe(true);
    expect(esMensajeDeVideo("/uploads/chat/1.mp4")).toBe(false);
    expect(esSticker("/uploads/chat/stickers/1.webp")).toBe(true);
    expect(vistaPreviaDeFila("Archivo: mensaje-de-video.webm")).toEqual({ tipo: "video", texto: "Mensaje de video" });
    expect(vistaPreviaDeFila("Archivo: sticker.webp")).toEqual({ tipo: "texto", texto: "Sticker" });
  });

  it("el recorte no se sale de la foto", () => {
    expect(centrar({ x: 0, y: 1, lado: 0.5, forma: "cuadro" }, 1000, 500)).toMatchObject({ x: 0.125, y: 0.75 });
  });

  it("mis stickers: se mandan de un toque y se quitan con «Editar»", async () => {
    const pedir = vi.fn(async (_url: string, init?: RequestInit) => respuesta(init?.method === "DELETE" ? { ok: true } : { stickers: [{ id: 3, url: "/uploads/chat/stickers/a.webp" }] }));
    vi.stubGlobal("fetch", pedir);
    const enviar = vi.fn();
    render(<StickersPropios token="t" onEnviar={enviar} />);
    fireEvent.click(await screen.findByRole("button", { name: "Mandar mi sticker 1" }));
    expect(enviar).toHaveBeenCalledWith({ id: 3, url: "/uploads/chat/stickers/a.webp" });
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar mi sticker 1" }));
    await waitFor(() => expect(pedir.mock.calls.some(([u, i]) => String(u).endsWith("chat/stickers/3") && i?.method === "DELETE")).toBe(true));
    expect(screen.queryByRole("button", { name: "Mandar mi sticker 1" })).toBeNull();
  });

  it("crear: manda la forma y el recorte elegidos", async () => {
    const crear = vi.fn().mockResolvedValue(undefined);
    render(<CrearSticker foto={new File(["x"], "f.jpg", { type: "image/jpeg" })} onCrear={crear} onCerrar={vi.fn()} />);
    const img = screen.getByAltText("La foto que elegiste");
    Object.defineProperties(img, { naturalWidth: { value: 1000 }, naturalHeight: { value: 500 } });
    fireEvent.load(img);
    fireEvent.click(screen.getByRole("button", { name: "Círculo" }));
    fireEvent.keyDown(screen.getByRole("button", { name: /Parte de la foto/ }), { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Crear sticker" }));
    await waitFor(() => expect(crear).toHaveBeenCalledTimes(1));
    expect(crear.mock.calls[0]![0]).toMatchObject({ forma: "circulo", y: 0.5, lado: 0.9 });
    expect(crear.mock.calls[0]![0].x).toBeCloseTo(0.53);
  });

  it("sin permiso de cámara dice qué hacer y deja reintentar", async () => {
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" })) } });
    render(<GrabarVideo onEnviar={vi.fn()} onCerrar={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/permiso de cámara/);
    expect(screen.getByRole("button", { name: "Volver a intentar" })).toBeTruthy();
  });

  it("graba, enseña y manda; al terminar apaga la cámara", async () => {
    const parar = vi.fn();
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: parar }] }) } });
    vi.stubGlobal("MediaRecorder", Grabadora);
    const enviar = vi.fn().mockResolvedValue(true);
    const cerrar = vi.fn();
    render(<GrabarVideo onEnviar={enviar} onCerrar={cerrar} />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Grabar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Grabar" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(parar).toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(cerrar).toHaveBeenCalled());
    expect(enviar.mock.calls[0]![0].type).toBe("video/webm");
  });

  it("si la grabación salió sin imagen, lo dice y no deja mandarla", async () => {
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }) } });
    vi.stubGlobal("MediaRecorder", Grabadora);
    render(<GrabarVideo onEnviar={vi.fn()} onCerrar={vi.fn()} />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Grabar" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Grabar" }));
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    await screen.findByRole("button", { name: "Enviar" });
    // jsdom no decodifica: su `videoWidth` es 0, justo lo que da un archivo con puro sonido.
    fireEvent.loadedMetadata(document.querySelector("video[controls]")!);
    expect(screen.getByRole("alert").textContent).toMatch(/no alcanzó a grabar la imagen/);
    expect(screen.queryByRole("button", { name: "Enviar" })).toBeNull();
  });
});
