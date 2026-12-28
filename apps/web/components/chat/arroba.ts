import { toDisplay, userMentionToken } from "@/lib/chat-mentions";
import { ID_ASISTENTE } from "@/lib/asistente-chat-api";

/**
 * La @ como en WhatsApp (Adam, 27-12-2026): al escribirla salen de inmediato las personas de la conversación y, en los
 * grupos, Nexi hasta arriba. Solo personas y la IA; lo demás se liga desde «Adjuntar o ligar».
 * Mismas reglas que `ChatArroba` de Android y iOS.
 */
export type Mencionable = {
  id: number;
  nombre: string;
  puesto?: string | null;
  avatarUrl?: string | null;
  /** `false`: puede ver el canal abierto, pero todavía no está en él. */
  enGrupo?: boolean;
};

/** Lo que se escribió después de la @, en posiciones del texto visible. */
export type ConsultaArroba = { inicio: number; fin: number; texto: string };

export type SugerenciaArroba = { id: number; nombre: string; detalle: string; avatarUrl?: string | null };

const MAXIMO_BUSCADO = 40;

const plegar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** La @ que se está escribiendo justo antes del cursor, o `null`. Un correo o una persona ya elegida no cuentan. */
export function consultaArroba(markup: string, cursor: number): ConsultaArroba | null {
  const { text, mentions } = toDisplay(markup);
  const fin = Math.max(0, Math.min(cursor, text.length));
  const inicio = text.lastIndexOf("@", fin - 1);
  if (fin === 0 || inicio < 0) return null;
  if (mentions.some((m) => inicio >= m.start && inicio < m.end)) return null;
  if (inicio > 0 && !/[\s(¿¡]/.test(text[inicio - 1]!)) return null;
  const texto = text.slice(inicio + 1, fin);
  if (texto.length > MAXIMO_BUSCADO || texto.includes("\n") || /^\s/.test(texto)) return null;
  return { inicio, fin, texto };
}

/** Nexi primero (si se le puede arrobar aquí) y luego las personas; busca por cualquier palabra del nombre, sin acentos. */
export function sugerenciasArroba(texto: string, personas: readonly Mencionable[], nexi: string | null): SugerenciaArroba[] {
  const q = plegar(texto);
  const coincide = (nombre: string) => {
    const n = plegar(nombre);
    return !q || n.startsWith(q) || n.split(/\s+/).some((_, i, p) => p.slice(i).join(" ").startsWith(q));
  };
  const gente = personas
    .filter((p) => p.id > 0 && coincide(p.nombre))
    .map((p) => ({ id: p.id, nombre: p.nombre, detalle: p.enGrupo === false ? "No está en el grupo" : p.puesto?.trim() || "", avatarUrl: p.avatarUrl }));
  const conNexi = nexi != null && ["nexi", "asistente", "ia", "nexara"].some((n) => n.startsWith(q));
  return conNexi ? [{ id: ID_ASISTENTE, nombre: "Nexi", detalle: nexi }, ...gente] : gente;
}

export function tokenDeSugerencia(s: Pick<SugerenciaArroba, "id" | "nombre">): string {
  return userMentionToken(s.nombre, s.id);
}
