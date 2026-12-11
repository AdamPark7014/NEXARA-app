/**
 * Qué se graba en una reunión (Adam, 11-12-2026): «solo mi micrófono, solo el audio de la llamada
 * (un Meet) o los dos».
 *
 * - «mic»: el micrófono de siempre (`abrirMicrofono`).
 * - «llamada»: el audio de una pestaña o de la pantalla. El navegador pide elegir qué compartir y
 *   hay que dejar marcado «Compartir audio».
 * - «ambos»: micrófono y llamada mezclados en una sola pista.
 *
 * Detener la pista que se graba suelta todo lo de abajo (micrófono, pantalla y la mezcla).
 */

export type FuenteAudio = "mic" | "llamada" | "ambos";

export const FUENTES_AUDIO: { valor: FuenteAudio; etiqueta: string }[] = [
  { valor: "mic", etiqueta: "Mi micrófono" },
  { valor: "llamada", etiqueta: "La llamada" },
  { valor: "ambos", etiqueta: "Los dos" },
];

const CLAVE = "nx-reunion-fuente-audio";

export const SIN_AUDIO_COMPARTIDO =
  "No llegó audio de la llamada. Vuelve a elegir la pestaña o la pantalla y deja marcado «Compartir audio».";

export function fuenteGuardada(): FuenteAudio {
  try {
    const v = window.localStorage.getItem(CLAVE);
    return v === "llamada" || v === "ambos" ? v : "mic";
  } catch {
    return "mic";
  }
}

export function guardarFuente(f: FuenteAudio) {
  try {
    window.localStorage.setItem(CLAVE, f);
  } catch {
    /* sin almacenamiento: se elige cada vez */
  }
}

/** ¿El navegador deja grabar la llamada? (Chrome y Edge de escritorio sí; Safari y móviles no). */
export function llamadaDisponible(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
}

/** Al detener `pista`, también se detienen `otras` y se cierra la mezcla. */
export function atarLimpieza(pista: MediaStreamTrack, otras: MediaStreamTrack[], ctx?: { close: () => Promise<void> }) {
  const propia = pista.stop.bind(pista);
  pista.stop = () => {
    propia();
    for (const t of otras) if (t !== pista) t.stop();
    void ctx?.close().catch(() => undefined);
  };
}

/**
 * Pide al navegador el audio de una pestaña o pantalla. Devuelve la captura completa (con su video,
 * que no se graba) y su pista de audio; sin audio, suelta todo y lanza `SIN_AUDIO_COMPARTIDO`.
 */
export async function abrirLlamada(): Promise<{ captura: MediaStream; audio: MediaStreamTrack }> {
  const captura = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: true,
    // Chrome: ofrece el audio del sistema al compartir la pantalla completa.
    ...({ systemAudio: "include" } as Record<string, unknown>),
  } as DisplayMediaStreamOptions);
  const audio = captura.getAudioTracks()[0];
  if (!audio) {
    captura.getTracks().forEach((t) => t.stop());
    throw new Error(SIN_AUDIO_COMPARTIDO);
  }
  return { captura, audio };
}

/**
 * Arma el stream que se graba según la fuente. Primero se pide la pantalla (el navegador solo la
 * da en el mismo toque) y después, para «ambos», un micrófono propio de la mezcla.
 * `alTerminarLlamada` se llama si la persona deja de compartir a la mitad.
 */
export async function abrirFuente(
  fuente: Exclude<FuenteAudio, "mic">,
  opciones: { abrirMicrofono?: () => Promise<MediaStream | null>; alTerminarLlamada?: () => void } = {},
): Promise<MediaStream> {
  const { captura, audio } = await abrirLlamada();
  const video = captura.getVideoTracks();
  audio.addEventListener("ended", () => opciones.alTerminarLlamada?.());
  const microfono = fuente === "ambos" ? await opciones.abrirMicrofono?.().catch(() => null) : null;
  if (!microfono?.getAudioTracks().length) {
    atarLimpieza(audio, video);
    return new MediaStream([audio]);
  }
  const ctx = new AudioContext();
  void ctx.resume().catch(() => undefined);
  const destino = ctx.createMediaStreamDestination();
  ctx.createMediaStreamSource(new MediaStream([audio])).connect(destino);
  ctx.createMediaStreamSource(microfono).connect(destino);
  const mezcla = destino.stream.getAudioTracks()[0];
  atarLimpieza(mezcla, [audio, ...video, ...microfono.getTracks()], ctx);
  return new MediaStream([mezcla]);
}
