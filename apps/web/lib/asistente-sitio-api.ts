/**
 * Asistente NEXARA de la página pública (clientes). Habla con `/api/asistente-publico`, que no pide sesión ni lee
 * nada de la plataforma: contesta con lo publicado en el sitio, nunca da precios y, para cotizar, pide nombre y
 * WhatsApp. Nace apagado; con `/?asistente=1` se puede revisar antes de encenderlo (vista previa).
 */
import { buildApiUrl } from "@/lib/api-base";

export type EnlaceAsistente = { href: string; etiqueta: string };

export type EstadoAsistenteSitio =
  | { activo: false }
  | {
      activo: true;
      vistaPrevia: boolean;
      nombre: string;
      saludo: string;
      sugerencias: string[];
      whatsapp: string;
      aviso: string;
    };

export type RespuestaAsistenteSitio = {
  fuente: "codigo" | "ia";
  texto: string;
  enlace: EnlaceAsistente | null;
  pedirDatos: boolean;
  sugerencias: string[];
  fueraDeTema: boolean;
  limite: boolean;
};

export type MensajeSitio = {
  id: string;
  de: "visitante" | "asistente";
  texto: string;
  enlace?: EnlaceAsistente | null;
};

/** Cuánto espera el panel una respuesta (la IA tiene 9 s y un reintento). */
export const ESPERA_ASISTENTE_SITIO_MS = 25_000;
/** Turnos que viajan como contexto: los últimos, sin el saludo. */
const TURNOS = 6;

export class ErrorAsistenteSitio extends Error {
  constructor(
    message: string,
    readonly estado: number,
  ) {
    super(message);
  }
}

async function pedir<T>(ruta: string, init: RequestInit, esperaMs = ESPERA_ASISTENTE_SITIO_MS): Promise<T> {
  const corte = new AbortController();
  const reloj = window.setTimeout(() => corte.abort(), esperaMs);
  try {
    const res = await fetch(buildApiUrl(ruta), { ...init, signal: corte.signal, headers: { "Content-Type": "application/json", ...init.headers } });
    const cuerpo = (await res.json().catch(() => null)) as (T & { message?: unknown }) | null;
    if (!res.ok) {
      const mensaje = typeof cuerpo?.message === "string" ? cuerpo.message : "";
      throw new ErrorAsistenteSitio(mensaje, res.status);
    }
    return cuerpo as T;
  } finally {
    window.clearTimeout(reloj);
  }
}

export function estadoAsistenteSitio(vistaPrevia: boolean): Promise<EstadoAsistenteSitio> {
  return pedir<EstadoAsistenteSitio>(`asistente-publico/estado${vistaPrevia ? "?vista=1" : ""}`, { method: "GET" }, 8_000);
}

/** Lo que viaja como contexto: los últimos turnos de la visita, en el formato del servidor. */
export function historialPara(mensajes: ReadonlyArray<MensajeSitio>): Array<{ rol: "visitante" | "asistente"; texto: string }> {
  return mensajes
    .filter((m) => m.id !== "saludo")
    .slice(-TURNOS)
    .map((m) => ({ rol: m.de, texto: m.texto }));
}

export function preguntarAsistenteSitio(d: {
  texto: string;
  sesion: string;
  pagina: string;
  historial: ReadonlyArray<MensajeSitio>;
  vistaPrevia: boolean;
}): Promise<RespuestaAsistenteSitio> {
  return pedir<RespuestaAsistenteSitio>("asistente-publico", {
    method: "POST",
    body: JSON.stringify({
      texto: d.texto,
      sesion: d.sesion,
      pagina: d.pagina,
      historial: historialPara(d.historial),
      ...(d.vistaPrevia ? { vistaPrevia: true } : {}),
    }),
  });
}

export function dejarDatosAsistenteSitio(d: {
  nombre: string;
  telefono: string;
  sesion: string;
  pagina: string;
  vistaPrevia: boolean;
  /** Campo trampa: una persona no lo ve; si llega lleno, el servidor no crea nada. */
  sitio: string;
}): Promise<{ ok: true; texto: string }> {
  return pedir<{ ok: true; texto: string }>("asistente-publico/contacto", {
    method: "POST",
    body: JSON.stringify({
      nombre: d.nombre,
      telefono: d.telefono,
      sesion: d.sesion,
      pagina: d.pagina,
      sitio: d.sitio,
      ...(d.vistaPrevia ? { vistaPrevia: true } : {}),
    }),
  });
}

/** WhatsApp con lo último que preguntó, para seguir la conversación con una persona. */
export function whatsappDesdeAsistente(base: string, mensajes: ReadonlyArray<MensajeSitio>): string {
  const ultima = [...mensajes].reverse().find((m) => m.de === "visitante")?.texto ?? "";
  const texto = ultima ? `Hola NEXARA, vengo del asistente del sitio. ${ultima.slice(0, 280)}` : "Hola NEXARA, me interesa información.";
  return `${base}?text=${encodeURIComponent(texto)}`;
}

/** Identificador de la visita (no de la persona): hila sus preguntas en la bitácora. */
export function nuevaSesion(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
