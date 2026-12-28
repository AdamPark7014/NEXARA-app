/**
 * Mensajes de video y stickers propios. Un mensaje es una cosa u otra por la carpeta donde lo guardó el servidor
 * (`apps/api/src/chat/medios-chat.ts`), igual que en las apps.
 */
import { buildApiUrl } from "@/lib/api-base";
import type { Attachment } from "./types";

export const VIDEO_SEGUNDOS = 60;
export const NOMBRE_STICKER = "sticker.webp";

export type StickerPropio = { id: number; url: string };

export const esMensajeDeVideo = (url: string | null | undefined) => Boolean(url?.startsWith("/uploads/chat/videos/"));
export const esSticker = (url: string | null | undefined) => Boolean(url?.startsWith("/uploads/chat/stickers/"));

export const stickerComoAdjunto = (s: StickerPropio): Attachment => ({ url: s.url, name: NOMBRE_STICKER, mime: "image/webp", size: 0 });

/** El formato en que graba este navegador. MP4 primero: el iPhone no reproduce WebM. `null` = no puede grabar. */
export function formatoDeVideo(): string | null {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  return ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

async function mandarFormulario(ruta: string, token: string, form: FormData) {
  const res = await fetch(buildApiUrl(ruta), { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  if (!res.ok) throw new Error(await res.text().catch(() => `HTTP ${res.status}`));
  return res.json();
}

export function subirVideo(token: string, video: Blob, duracionMs: number): Promise<Attachment> {
  const form = new FormData();
  form.append("file", video, video.type.includes("mp4") ? "mensaje-de-video.mp4" : "mensaje-de-video.webm");
  form.append("medio", "video");
  form.append("duracionMs", String(Math.max(1, Math.round(duracionMs))));
  return mandarFormulario("chat/upload", token, form);
}

/** Centro del cuadro (0 a 1) y lado como parte del lado corto de la foto. */
export type Recorte = { x: number; y: number; lado: number; forma: "cuadro" | "circulo" };

export function crearSticker(token: string, foto: File, r: Recorte): Promise<StickerPropio> {
  const form = new FormData();
  form.append("file", foto);
  for (const [k, v] of Object.entries(r)) form.append(k, String(v));
  return mandarFormulario("chat/stickers", token, form);
}

/** El centro del cuadro sin salirse de la foto. */
export function centrar(r: Recorte, ancho: number, alto: number): Recorte {
  const corto = Math.min(ancho, alto) * r.lado;
  const dentro = (c: number, total: number) => Math.min(Math.max(c, corto / 2 / total), 1 - corto / 2 / total);
  return { ...r, x: dentro(r.x, ancho), y: dentro(r.y, alto) };
}

export const reloj = (segundos: number) => `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, "0")}`;
