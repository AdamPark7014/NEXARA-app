/**
 * Mesa de clientes dentro del Chat (Adam, 16-12-2026): cada prospecto que deja sus datos en el asistente del sitio
 * abre un hilo en el canal «Prospectos». El hilo es la conversación interna de quien lo atiende: lo ven gerencia y
 * quien gerencia agregue. Al prospecto se le contesta por WhatsApp, con un toque. La API (`chat/mesa-clientes`)
 * decide quién ve cada hilo; aquí solo se pinta.
 */
import { buildApiUrl } from "@/lib/api-base";

export const SLUG_MESA = "mesa-clientes";

export function esMesaDeClientes(slug: string | null | undefined): boolean {
  return slug === SLUG_MESA;
}

export type PersonaMesa = { id: number; nombre: string | null; puesto: string | null; gerencia: boolean };

export type HiloMesa = {
  leadId: number;
  audienciaId: number;
  nombre: string;
  /** Ya viene legible («222 123 4567»). */
  telefono: string | null;
  correo: string | null;
  /** Liga `wa.me` con el saludo escrito; `null` si el teléfono no sirve para WhatsApp. */
  whatsapp: string | null;
  estado: string | null;
  creado: string | null;
  personas: PersonaMesa[];
  ultimo: { texto: string; cuando: string; de: string | null } | null;
};

export type ListaMesa = { canalId: number | null; lleva: boolean; hilos: HiloMesa[] };

export type MensajeMesa = {
  id: number;
  texto: string;
  cuando: string;
  asistente: boolean;
  autor: { id: number | null; nombre: string | null; avatarUrl: string | null };
};

export type PersonalMesa = { id: number; nombre: string | null; puesto: string | null };

async function pedir<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    credentials: "include",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) {
    const texto = await res.text().catch(() => "");
    let mensaje = texto;
    try {
      const j = JSON.parse(texto) as { message?: string | string[] };
      mensaje = Array.isArray(j.message) ? j.message.join(" ") : j.message || texto;
    } catch {
      /* el cuerpo no era JSON */
    }
    throw new Error(mensaje || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export const listaMesa = (token: string) => pedir<ListaMesa>(token, "chat/mesa-clientes");

export const mensajesMesa = (token: string, leadId: number) => pedir<{ mensajes: MensajeMesa[] }>(token, `chat/mesa-clientes/${leadId}/mensajes`);

export const escribirMesa = (token: string, leadId: number, texto: string) =>
  pedir<MensajeMesa>(token, `chat/mesa-clientes/${leadId}/mensajes`, { method: "POST", body: JSON.stringify({ texto: texto.trim() }) });

export const personalMesa = (token: string) => pedir<PersonalMesa[]>(token, "chat/mesa-clientes/personal");

export const agregarPersonaMesa = (token: string, leadId: number, userId: number) =>
  pedir<{ ok: true }>(token, `chat/mesa-clientes/${leadId}/personas`, { method: "POST", body: JSON.stringify({ userId }) });

export const quitarPersonaMesa = (token: string, leadId: number, userId: number) =>
  pedir<{ ok: true }>(token, `chat/mesa-clientes/${leadId}/personas/${userId}`, { method: "DELETE" });

export const dePila = (nombre: string | null) => (nombre ?? "").trim().split(/\s+/)[0] || "Alguien";

/** Quién atiende al prospecto. Gerencia está en todos los hilos: no cuenta como quien atiende. */
export function quienAtiende(h: Pick<HiloMesa, "personas">): { texto: string; asignado: boolean } {
  const atienden = h.personas.filter((p) => !p.gerencia).map((p) => dePila(p.nombre));
  if (!atienden.length) return { texto: "Sin asignar", asignado: false };
  if (atienden.length === 1) return { texto: `Atiende ${atienden[0]}`, asignado: true };
  if (atienden.length === 2) return { texto: `Atienden ${atienden[0]} y ${atienden[1]}`, asignado: true };
  return { texto: `Atienden ${atienden[0]} y ${atienden.length - 1} más`, asignado: true };
}

export function contactoDe(h: Pick<HiloMesa, "telefono" | "correo">): string {
  return h.telefono || h.correo || "Sin datos de contacto";
}

export function inicialesDe(nombre: string | null | undefined): string {
  const partes = (nombre ?? "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return partes.slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

/** Lo último del hilo, en una línea para la fila de la lista. */
export function resumenDeUltimo(h: Pick<HiloMesa, "ultimo">): string {
  if (!h.ultimo) return "Sin notas todavía";
  const linea = h.ultimo.texto.split("\n")[0]!.trim();
  if (h.ultimo.de && h.ultimo.de !== "Asistente NEXARA") return `${dePila(h.ultimo.de)}: ${linea}`;
  // La ficha del asistente (`fichaDeProspecto` en la API) repite el nombre que la fila ya trae: se queda en de dónde llegó.
  if (linea.startsWith("Prospecto nuevo desde el sitio")) return "Nuevo, llegó del sitio";
  if (linea.endsWith("volvió a escribir desde el sitio.")) return "Volvió a escribir desde el sitio";
  return linea;
}
