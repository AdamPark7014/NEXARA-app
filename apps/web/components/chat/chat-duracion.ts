/**
 * Duración de una nota de voz (API v2: `duracionMs` al subir, al crear el mensaje y en cada mensaje).
 * Las notas viejas no la traen: se lee del nombre del archivo (`nota-de-voz-<marca>-<N>s.m4a`), como siempre.
 */

/** Tope del servidor: una hora. */
export const DURACION_MAX_MS = 3_600_000;

/** Una duración que el servidor aceptaría (entero de ms, de 1 a una hora) o `null`. */
export function duracionValida(ms: unknown): number | null {
  const n = typeof ms === "string" && ms.trim() !== "" ? Number(ms) : ms;
  if (typeof n !== "number" || !Number.isFinite(n) || !Number.isInteger(n)) return null;
  return n >= 1 && n <= DURACION_MAX_MS ? n : null;
}

/** «nota-de-voz-1733300000000-7s.m4a» → 7000. Sin esa forma, `null`. */
export function duracionDeNombre(nombre: string | null | undefined): number | null {
  const m = /^nota-de-voz-\d+-(\d+)s\b/i.exec(String(nombre ?? "").trim());
  return m ? duracionValida(Number(m[1]) * 1000) : null;
}

/** La duración de un mensaje: la que guardó la API; si no vino, la del nombre; si tampoco, `null` (el audio la dirá al cargar). */
export function duracionDeMensaje(m: { duracionMs?: number | null; attachmentName?: string | null }): number | null {
  return duracionValida(m.duracionMs) ?? duracionDeNombre(m.attachmentName);
}

/**
 * Lee cuánto dura un archivo de audio en el navegador (metadatos, sin reproducirlo). `null` si no es audio, no se puede
 * leer o tarda más de 4 s: subir el archivo nunca debe depender de esto.
 */
export function leerDuracionDeArchivo(archivo: File): Promise<number | null> {
  if (typeof window === "undefined" || typeof Audio === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return Promise.resolve(null);
  }
  return new Promise((resolver) => {
    const url = URL.createObjectURL(archivo);
    const audio = new Audio();
    let listo = false;
    const terminar = (ms: number | null) => {
      if (listo) return;
      listo = true;
      clearTimeout(reloj);
      audio.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolver(ms);
    };
    const reloj = setTimeout(() => terminar(null), 4000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => terminar(Number.isFinite(audio.duration) ? duracionValida(Math.round(audio.duration * 1000)) : null);
    audio.onerror = () => terminar(null);
    audio.src = url;
  });
}
