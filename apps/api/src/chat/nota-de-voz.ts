import { esMensajeDeVideo } from './medios-chat.js';

/**
 * Duración de la nota de voz del chat. Antes viajaba solo dentro del nombre del archivo (`nota-de-voz-<ms>-<N>s.m4a`);
 * ahora quien sube el audio la manda como `duracionMs` y se guarda en el mensaje (`ChatMessage.duracionMs`).
 * Reglas puras (sin Nest ni Prisma) para probarlas solas.
 */

/** Tope de una nota de voz: una hora. Más que eso es un error del cliente, no una nota. */
export const DURACION_MAX_MS = 3_600_000;

export const EXTENSIONES_AUDIO = new Set(['.m4a', '.mp3', '.aac', '.wav', '.ogg', '.oga', '.opus', '.webm', '.amr', '.3gp', '.caf', '.flac']);

/** ¿Este nombre de archivo es un audio (una nota de voz o un audio adjunto)? */
export function esAdjuntoDeAudio(nombre: string | null | undefined): boolean {
  const limpio = (nombre ?? '').trim().toLowerCase();
  if (!limpio) return false;
  if (limpio.startsWith('nota-de-voz')) return true;
  const punto = limpio.lastIndexOf('.');
  return punto >= 0 && EXTENSIONES_AUDIO.has(limpio.slice(punto));
}

/**
 * `duracionMs` como llega del cliente (número, o texto en un formulario multipart). No venir (`undefined`, `null` o
 * texto vacío) es `null`. Debe ser un entero de 1 a una hora: lo demás es un error del cliente (400), no se adivina.
 */
export function leerDuracionMs(valor: unknown): { ok: true; valor: number | null } | { ok: false; error: string } {
  if (valor == null || (typeof valor === 'string' && valor.trim() === '')) return { ok: true, valor: null };
  const n = typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor.trim()) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > DURACION_MAX_MS) {
    return { ok: false, error: `duracionMs debe ser un entero de milisegundos entre 1 y ${DURACION_MAX_MS}.` };
  }
  return { ok: true, valor: n };
}

/** La duración que se guarda: solo si el adjunto es un audio o un mensaje de video; en cualquier otro, `null`. */
export function duracionParaGuardar(
  duracionMs: number | null,
  adjunto: { attachmentUrl?: string | null; attachmentName?: string | null },
): number | null {
  if (duracionMs == null || !adjunto.attachmentUrl) return null;
  if (esMensajeDeVideo(adjunto.attachmentUrl)) return duracionMs;
  const nombre = adjunto.attachmentName || adjunto.attachmentUrl.split('/').pop() || '';
  return esAdjuntoDeAudio(nombre) ? duracionMs : null;
}
