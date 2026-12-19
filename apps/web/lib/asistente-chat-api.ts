/**
 * Nexi del chat interno (API `chat/asistente`). Tres maneras de hablarle:
 *
 *  - Chat privado «Nexi» (`modo: "privado"`): fijado arriba de la lista. La conversación se guarda y
 *    solo la ve esa persona.
 *  - `@asistente` en un canal (`modo: "grupo"`): el mensaje se publica como cualquiera y el asistente contesta a la
 *    vista del grupo solo lo que todos pueden ver; lo personal llega en privado, con el porqué.
 *  - Sin `modo` (web y apps anteriores): contesta en privado y no publica ni guarda nada.
 *
 * Casi todo lo contesta el código con la base (pendientes, jornada, folios, cómo hago…); solo lo demás va a la IA.
 * «Asígnale a…» trae propuestas que se crean solo al confirmar, con `POST /activities` y los permisos de siempre.
 */
import { buildApiUrl } from "@/lib/api-base";

/** Pastilla `[@Nexi](user:0)` (o la vieja `[@Asistente]`) o `@nexi` / `@asistente` escrito a mano (mismo patrón que el API). */
export const MENCION_ASISTENTE = /\[@?(?:asistente|nexi)[^\]]*\]\(user:0\)|(^|\s)@(?:asistente|nexi)\b/i;

/** Id de la «persona» Asistente en el autocompletado de `@` (no es un usuario real: el API no avisa a nadie). */
export const ID_ASISTENTE = 0;

export type PropuestaChat = {
  resumen: string;
  titulo: string;
  responsable: string | null;
  cuando: string | null;
  faltantes: string[];
  avisos: string[];
  payload: Record<string, unknown>;
};

export type ModoAsistente = "privado" | "grupo";

export type RespuestaAsistenteChat = {
  intencion: string;
  fuente: "codigo" | "ia";
  texto: string;
  sugerencias: string[];
  accion: { tipo: "crear-actividades"; propuestas: PropuestaChat[] } | null;
  // Solo vienen cuando se pregunta con `modo`.
  /** Id de la respuesta en la conversación privada (`null` si no se guardó). */
  id?: number | null;
  /** En un grupo: la respuesta se publicó en el canal (viene en `mensaje`). */
  publicado?: boolean;
  privado?: boolean;
  /** Por qué no se publicó en el grupo. */
  aviso?: string | null;
  /** El mensaje publicado en el grupo, igual que llega por el socket. */
  mensaje?: unknown;
  /** A quién preguntarle cuando el asistente no tiene el dato. */
  contacto?: { id: number; nombre: string; motivo: "jefe" | "rh" } | null;
  /** De dónde salió una respuesta de la IA. */
  base?: "plataforma" | "empresa" | "oficio" | "datos" | null;
  /** Un archivo que hizo Nexi (el PDF de un informe). También viene como liga al final de `texto`. */
  archivo?: { url: string; nombre: string } | null;
};

/** La liga del PDF que Nexi deja al final de su respuesta: `[Informe-IPADE-2026-12-19.pdf](/uploads/chat/…)`. */
const LIGA_ARCHIVO = /\[([^\]\n]+\.pdf)\]\((\/uploads\/[^)\s]+)\)/i;

/** Separa el PDF del texto para pintarlo como archivo (sirve igual para la conversación guardada). */
export function separarArchivo(texto: string): { texto: string; archivo: { url: string; nombre: string } | null } {
  const m = LIGA_ARCHIVO.exec(texto ?? "");
  if (!m) return { texto, archivo: null };
  return { texto: texto.replace(m[0], "").replace(/\n{2,}/g, "\n").trim(), archivo: { nombre: m[1]!, url: m[2]! } };
}

export type EstadoAsistenteChat = {
  disponible: boolean;
  /** Hay IA para lo que las reglas no contestan. */
  ia: boolean;
  /** El chat privado está encendido (Parámetros › Asistente). */
  privado: boolean;
  /** `@asistente` en los canales está encendido. */
  grupos: boolean;
  /** Preguntas abiertas (las que van a la IA) por persona y día, y las que le quedan hoy. */
  tope: number;
  restantes: number;
  /** Puede escribir los textos de la empresa (dirección y Recursos Humanos). */
  administra: boolean;
  /** Solo para quien ve la bandeja de soporte (dirección y quien administra la plataforma): casos que esperan. */
  soporte?: { nuevos: number };
  /** Preguntas de un toque según lo que hace quien entra (18-12-2026). Un API anterior no las manda. */
  paraEmpezar?: string[];
  /** El saludo de la conversación vacía, también según su perfil. */
  bienvenida?: string;
};

export type MensajeAsistente = {
  id: number;
  rol: "persona" | "asistente";
  texto: string;
  fuente: string | null;
  intencion: string | null;
  /** Se preguntó con una mención en este canal y se contestó en privado. */
  canalId: number | null;
  createdAt: string;
};

export type AmbitoTexto = "PERSONAL" | "CLIENTES";
export type AudienciaTexto = "TODOS" | "JEFES" | "RH" | "DIRECCION";

/** Un texto que la empresa le da al asistente: una política, una regla, una respuesta para clientes. */
export type TextoAsistente = {
  id: number;
  ambito: AmbitoTexto;
  titulo: string;
  contenido: string;
  audiencia: AudienciaTexto;
  activo: boolean;
  updatedAt?: string;
};

export type PreguntaPublica = {
  id: number;
  sesion: string;
  pregunta: string;
  respuesta: string;
  fueraDeTema: boolean;
  quiereCotizar: boolean;
  pagina: string | null;
  createdAt: string;
};

/** Lo que la web espera como mucho: el API corta la IA a los ~16 s (8 s × 2 intentos). */
export const ESPERA_ASISTENTE_MS = 25_000;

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

export function estadoAsistente(token: string) {
  return pedir<EstadoAsistenteChat>(token, "chat/asistente/estado");
}

/**
 * Pregunta al asistente. Sin `modo` es la de siempre (respuesta privada, sin guardar). Con `"privado"` va a su chat
 * privado (el canal no cuenta); con `"grupo"` es una mención en `channelId` y puede publicarse ahí.
 */
export async function preguntarAsistente(token: string, texto: string, channelId: number | null, modo?: ModoAsistente) {
  const senal =
    typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(ESPERA_ASISTENTE_MS) : undefined;
  try {
    return await pedir<RespuestaAsistenteChat>(token, "chat/asistente", {
      method: "POST",
      body: JSON.stringify({ texto, ...(channelId != null && modo !== "privado" ? { channelId } : {}), ...(modo ? { modo } : {}) }),
      signal: senal,
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new Error("El asistente tardó demasiado en contestar: intenta de nuevo.");
    }
    throw e;
  }
}

/** Su conversación privada, del mensaje más viejo al más nuevo. `antesDe`: id del más viejo ya cargado. */
export function conversacionAsistente(token: string, antesDe?: number | null) {
  return pedir<{ mensajes: MensajeAsistente[]; hayMas: boolean }>(
    token,
    `chat/asistente/conversacion${antesDe ? `?antesDe=${antesDe}` : ""}`,
  );
}

export function borrarConversacionAsistente(token: string) {
  return pedir<{ borrados: number }>(token, "chat/asistente/conversacion", { method: "DELETE" });
}

// ── Textos de la empresa (dirección; Recursos Humanos, los del personal) ──

export function textosAsistente(token: string) {
  return pedir<{ ambitos: AmbitoTexto[]; tope: number; textos: TextoAsistente[] }>(token, "chat/asistente/conocimiento");
}

/** Con `id` edita (el ámbito no cambia al editar); sin `id` crea. */
export function guardarTextoAsistente(token: string, texto: Omit<TextoAsistente, "id" | "updatedAt"> & { id?: number }) {
  const { id, ambito, ...resto } = texto;
  return id
    ? pedir<TextoAsistente>(token, `chat/asistente/conocimiento/${id}`, { method: "PATCH", body: JSON.stringify(resto) })
    : pedir<TextoAsistente>(token, "chat/asistente/conocimiento", { method: "POST", body: JSON.stringify({ ambito, ...resto }) });
}

export function borrarTextoAsistente(token: string, id: number) {
  return pedir<{ ok: boolean }>(token, `chat/asistente/conocimiento/${id}`, { method: "DELETE" });
}

// ── Bandeja de soporte: lo que el personal reportó o sugirió y lo que el asistente encontró en los registros ──

export type EstadoCaso = "nuevo" | "atendido" | "descartado";

export type IntentoCaso = {
  hora: string;
  ruta: string;
  metodo: string;
  ok: boolean;
  httpStatus: number | null;
  codigo: string | null;
  mensaje: string | null;
  /** Qué falló y dónde, como lo anotó el servidor. Solo para quien lo arregla. */
  interno?: string | null;
};

/** Lo que el servidor guardó de esa persona ese día, tal como lo encontró el asistente. */
export type EvidenciaCaso = {
  dia: string;
  registros: Array<{ hora: string; texto: string; nota: string | null }>;
  intentos: IntentoCaso[];
  rechazos: Array<{ hora: string; motivo: string; detalle: string | null }>;
  general: { errores: number; personas: number };
  otrosReportes: number;
};

export type CasoSoporte = {
  id: number;
  tipo: "falla" | "sugerencia";
  tema: string;
  /** registrado | rechazado | falla-servidor | sin-rastro | mejora | quita-control */
  veredicto: string;
  /** Lo que la persona escribió. */
  texto: string;
  /** Lo que el asistente le contestó. */
  respuesta: string;
  resumen: string;
  evidencia: EvidenciaCaso | null;
  /** Lo que agregó cuando insistió. */
  detalle: string | null;
  insistio: boolean;
  /** Se le avisó a quien administra la plataforma. */
  avisado: boolean;
  estado: EstadoCaso;
  nota: string | null;
  createdAt: string;
  atendidoAt: string | null;
  persona: { id: number; nombre: string; puesto: string | null };
  /** El texto que «Copiar para Claude» pone en el portapapeles. */
  paraClaude: string;
};

/** Hasta 100 casos, los avisados primero. Los filtros son de la pantalla: así cambian al instante y con cuentas. */
export function casosSoporte(token: string) {
  return pedir<{ casos: CasoSoporte[]; nuevos: number }>(token, "chat/asistente/casos");
}

export function marcarCaso(token: string, id: number, estado: EstadoCaso, nota?: string) {
  const limpia = nota?.trim();
  return pedir<{ id: number; estado: EstadoCaso; nota: string | null; atendidoAt: string | null }>(token, `chat/asistente/casos/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ estado, ...(limpia ? { nota: limpia } : {}) }),
  });
}

/** Para dirección: lo que han preguntado los visitantes de la página pública. */
export function preguntasPublicas(token: string, antesDe?: number | null) {
  return pedir<{ mensajes: PreguntaPublica[]; hayMas: boolean; hoy: number }>(
    token,
    `chat/asistente/publico/conversaciones${antesDe ? `?antesDe=${antesDe}` : ""}`,
  );
}

/** Abre (o crea) el mensaje directo con esa persona: para el «Preguntarle a…» del asistente fuera del chat. */
export function abrirDirecto(token: string, userId: number) {
  return pedir<{ id: number }>(token, "chat/dm", { method: "POST", body: JSON.stringify({ userId }) });
}

export function crearActividadPropuesta(token: string, payload: Record<string, unknown>) {
  return pedir<{ id: number; anNumber?: string }>(token, "activities", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** La pregunta como se ve en el panel: sin la mención al asistente. */
export function preguntaVisible(markup: string): string {
  return String(markup ?? "")
    .replace(/\[@?(?:asistente|nexi)[^\]]*\]\(user:0\)/gi, " ")
    .replace(/(^|\s)@(?:asistente|nexi)\b[,:]?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
