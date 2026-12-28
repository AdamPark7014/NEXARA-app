/**
 * Mensajes de video y stickers del chat (Adam, 27-12-2026: «como WhatsApp»). Los dos son un mensaje con adjunto; lo que
 * los distingue es la carpeta donde el servidor los guardó, no el nombre del archivo. Reglas puras; la web y las apps
 * usan las mismas carpetas para saber qué dibujar.
 */
export const CARPETA_VIDEOS = '/uploads/chat/videos/';
export const CARPETA_STICKERS = '/uploads/chat/stickers/';

/** Un minuto, más el segundo que tarda en cortar la grabadora. */
export const VIDEO_MAX_MS = 61_000;
export const VIDEO_MAX_BYTES = 20 * 1024 * 1024;
export const STICKERS_POR_PERSONA = 100;

const TIPOS_VIDEO: Record<string, string> = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm' };

const nombreEn = (carpeta: string, url: string | null | undefined) => {
  const m = /^(.*\/)([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec((url ?? '').trim());
  return m && m[1] === carpeta && !m[2]!.includes('..') ? m[2]! : null;
};

export const archivoDeVideo = (url: string | null | undefined): string | null => nombreEn(CARPETA_VIDEOS, url);
export const esMensajeDeVideo = (url: string | null | undefined): boolean => archivoDeVideo(url) != null;
export const esSticker = (url: string | null | undefined): boolean => nombreEn(CARPETA_STICKERS, url) != null;

/** Cómo se lee en la lista, en los avisos y al citarlo. `null` = es otro adjunto. */
export function etiquetaDeMedio(url: string | null | undefined): string | null {
  if (esSticker(url)) return 'Sticker';
  return esMensajeDeVideo(url) ? 'Mensaje de video' : null;
}

/**
 * Un mensaje que solo trae el adjunto se guarda como «Archivo: nombre». En la lista, un sticker y un mensaje de video se
 * leen por lo que son; sus nombres los pone siempre el servidor.
 */
export function sinNombreDeMedio(cuerpo: string): string {
  return cuerpo.replace(/Archivo: sticker\.webp$/, 'Sticker').replace(/Archivo: mensaje-de-video\.(mp4|mov|webm)$/, 'Mensaje de video');
}

export function tipoDeVideo(archivo: string): string {
  return TIPOS_VIDEO[archivo.slice(archivo.lastIndexOf('.')).toLowerCase()] ?? 'application/octet-stream';
}

/** La extensión según lo que el archivo ES, no según lo que dice llamarse. `null` = no es un video que se pueda ver. */
export function extensionDeVideo(b: Buffer): '.mp4' | '.mov' | '.webm' | null {
  if (b.length < 12) return null;
  if (b.readUInt32BE(0) === 0x1a45dfa3) return '.webm';
  if (b.toString('latin1', 4, 8) !== 'ftyp') return null;
  return b.toString('latin1', 8, 12) === 'qt  ' ? '.mov' : '.mp4';
}

export type FormaSticker = 'cuadro' | 'circulo' | 'libre';
export type Recorte = { x: number; y: number; lado: number; forma: FormaSticker };

/**
 * El cuadro que eligió la persona, en fracciones de la foto ya derecha: `x` y `y` de 0 a 1, `lado` como parte del lado
 * corto. Sin recorte se toma el centro. «libre» es una foto a la que ya se le quitó el fondo: va completa.
 */
export function leerRecorte(crudo: { x?: unknown; y?: unknown; lado?: unknown; forma?: unknown }): Recorte | null {
  const forma = crudo.forma == null || crudo.forma === '' ? 'cuadro' : crudo.forma;
  if (forma !== 'cuadro' && forma !== 'circulo' && forma !== 'libre') return null;
  const n = (v: unknown, porOmision: number) => (v == null || v === '' ? porOmision : Number(v));
  const x = n(crudo.x, 0.5);
  const y = n(crudo.y, 0.5);
  const lado = n(crudo.lado, 1);
  if (![x, y, lado].every(Number.isFinite) || x < 0 || x > 1 || y < 0 || y > 1 || lado < 0.05 || lado > 1) return null;
  return { x, y, lado, forma };
}

/** De fracciones a pixeles, siempre dentro de la foto. `x`, `y` son el centro del cuadro. */
export function cuadroEnPixeles(r: Recorte, ancho: number, alto: number) {
  const lado = Math.max(1, Math.round(Math.min(ancho, alto) * r.lado));
  const dentro = (centro: number, total: number) => Math.min(Math.max(0, Math.round(centro * total - lado / 2)), total - lado);
  return { left: dentro(r.x, ancho), top: dentro(r.y, alto), width: lado, height: lado };
}
