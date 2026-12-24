/**
 * Llamadas y videollamadas (`apps/api/src/llamadas`). Tres puertas:
 * - Personal (`/llamadas/**`, sesión del ERP).
 * - Portal del cliente (`/servicios/portal/llamadas/**`, token del portal): contesta la IA y lo pasa al área.
 * - Invitados con link (`/sala/:codigo/**`, sin sesión): esperan hasta que alguien de dentro los deja pasar.
 * El audio y el video van por nuestro propio servidor (LiveKit); aquí solo se pide el pase.
 */
import { buildApiUrl } from "@/lib/api-base";
import type { EstadoGrabacion, NotasGuardadas } from "@/lib/grabacion-api";
import type { EstadoMinuta } from "@/lib/meetings-api";

async function pedir<T>(token: string | null, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    credentials: token ? "include" : "omit",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...((init.headers as Record<string, string>) || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const json = JSON.parse(text);
      if (json?.message) message = Array.isArray(json.message) ? json.message.join(", ") : String(json.message);
    } catch {
      if (text) message = text;
    }
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return (text ? JSON.parse(text) : null) as T;
}

const post = (body?: unknown): RequestInit => ({ method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export type Carril = "SOPORTE" | "COMERCIAL" | "DIRECCION";
export type EstadoLlamada = "RECEPCION" | "SONANDO" | "EN_CURSO" | "TERMINADA" | "PERDIDA";
export type EstadoParticipante = "SONANDO" | "DENTRO" | "RECHAZO" | "NO_CONTESTO" | "SALIO" | "ESPERANDO";
export type RolParticipante = "ANFITRION" | "PERSONAL" | "CLIENTE" | "INVITADO";
export type Pase = { url: string; token: string };
export type Turno = { rol: "cliente" | "asistente"; texto: string };

export const ETIQUETA_CARRIL: Record<Carril, string> = {
  SOPORTE: "Soporte",
  COMERCIAL: "Clientes y cotizaciones",
  DIRECCION: "Dirección",
};

export type Llamada = {
  id: number;
  origen: "INTERNA" | "CLIENTE" | "REUNION";
  carril: Carril | null;
  estado: EstadoLlamada;
  video: boolean;
  motivo: string | null;
  ticketFolio: string | null;
  cliente: string | null;
  meetingId: number | null;
  contestadaAt: string | null;
  yo: { estado: EstadoParticipante; rol: RolParticipante; nota: string | null } | null;
  recepcion: Turno[];
  participantes: Array<{
    id: number;
    userId: number | null;
    nombre: string;
    puesto: string | null;
    foto: string | null;
    empresa: string | null;
    rol: RolParticipante;
    estado: EstadoParticipante;
  }>;
  pase: Pase | null;
};

/** Lo que llega por el socket cuando a uno le suena. */
export type Entrante = {
  id: number;
  origen: Llamada["origen"];
  carril: Carril | null;
  video: boolean;
  de: string;
  nota: string | null;
  ticketFolio: string | null;
  meetingId: number | null;
};

export type EstadoModulo = { activo: boolean; video: boolean; minuta: boolean; puedeConfigurar: boolean };

export type Tanda = { userIds: number[] };
export type ConfigLlamadas = {
  activo: boolean;
  iaRecepcion: boolean;
  minuta: boolean;
  invitadosPorLink: boolean;
  timbreSeg: number;
  carriles: Record<Carril, Tanda[]>;
};
export type VistaConfig = {
  config: ConfigLlamadas;
  personas: Array<{ id: number; nombre: string; puesto: string | null; avatarUrl: string | null; isActive: boolean }>;
  etiquetas: Record<Carril, string>;
  video: boolean;
  puedeEditar: boolean;
};

export type FilaHistorial = {
  id: number;
  origen: Llamada["origen"];
  carril: Carril | null;
  estado: EstadoLlamada;
  video: boolean;
  motivo: string | null;
  ticketFolio: string | null;
  cliente: string | null;
  meetingId: number | null;
  inicio: string;
  contestadaAt: string | null;
  terminadaAt: string | null;
  duracionSeg: number | null;
  /** Si fue la videollamada de una reunión, su título. */
  reunion?: string | null;
  minuta?: EstadoMinuta | null;
  /** Quien mira estuvo en ella (o le sonó). */
  yo?: boolean;
  personas: Array<{ userId?: number | null; foto?: string | null; nombre: string; rol: RolParticipante; estado: EstadoParticipante }>;
};

// ── Personal ─────────────────────────────────────────────────────────

export const llamadasApi = {
  estado: (t: string) => pedir<EstadoModulo>(t, "/llamadas/estado"),
  config: (t: string) => pedir<VistaConfig>(t, "/llamadas/config"),
  guardarConfig: (t: string, c: ConfigLlamadas) => pedir<VistaConfig>(t, "/llamadas/config", { method: "PUT", body: JSON.stringify(c) }),
  activas: (t: string) => pedir<Llamada[]>(t, "/llamadas/activas"),
  historial: (t: string, antesDe?: number) => pedir<FilaHistorial[]>(t, `/llamadas/historial${antesDe ? `?antesDe=${antesDe}` : ""}`),
  llamar: (t: string, userIds: number[], video: boolean) => pedir<Llamada>(t, "/llamadas", post({ userIds, video })),
  contestar: (t: string, id: number) => pedir<Llamada>(t, `/llamadas/${id}/contestar`, post()),
  rechazar: (t: string, id: number) => pedir<Llamada>(t, `/llamadas/${id}/rechazar`, post()),
  colgar: (t: string, id: number) => pedir<Llamada>(t, `/llamadas/${id}/colgar`, post()),
  sumar: (t: string, id: number, userId: number) => pedir<Llamada>(t, `/llamadas/${id}/sumar`, post({ userId })),
  pasar: (t: string, id: number, userId: number, modo: "presentar" | "directo", nota?: string) =>
    pedir<Llamada>(t, `/llamadas/${id}/pasar`, post({ userId, modo, nota })),
  pase: (t: string, id: number) => pedir<Pase>(t, `/llamadas/${id}/pase`),
  admitir: (t: string, id: number, participanteId: number, pasa: boolean) =>
    pedir<Llamada>(t, `/llamadas/${id}/invitados/${participanteId}`, post({ pasa })),
  videollamadaReunion: (t: string, meetingId: number, activa: boolean) =>
    pedir<{ id: number; videollamada: boolean; salaCodigo: string | null; link: string | null }>(
      t,
      `/llamadas/reuniones/${meetingId}/videollamada`,
      post({ activa }),
    ),
  /** «Timbrarle otra vez» a un convocado que no ha entrado. */
  timbrar: (t: string, meetingId: number, userId: number) => pedir<{ ok: true }>(t, `/llamadas/reuniones/${meetingId}/timbrar`, post({ userId })),
  entrarReunion: (t: string, meetingId: number) => pedir<Llamada>(t, `/llamadas/reuniones/${meetingId}/entrar`, post()),
  /** Una parte (~1 min) del audio mezclado de la llamada, para la minuta. */
  subirParte: (t: string, id: number, parte: number, meta: { inicioMs: number; duracionMs: number }, audio: Blob) => {
    const fd = new FormData();
    fd.append("parte", String(parte));
    fd.append("inicioMs", String(Math.round(meta.inicioMs)));
    fd.append("duracionMs", String(Math.round(meta.duracionMs)));
    fd.append("audio", audio, `parte-${parte}.${audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm"}`);
    return pedir<{ ok: boolean }>(t, `/llamadas/${id}/grabacion/partes`, { method: "POST", body: fd });
  },
  notas: (t: string, id: number) => pedir<EstadoGrabacion>(t, `/llamadas/${id}/grabacion`),
  /** Resumen corto para el cliente (desde la reunión de la llamada) y mandarlo a su sala. */
  resumenDeReunion: (t: string, meetingId: number) => pedir<ResumenCliente>(t, `/llamadas/reuniones/${meetingId}/resumen-cliente`),
  enviarResumen: (t: string, id: number, texto: string, confirmarGuardia: boolean) =>
    pedir<{ enviadoAt: string; mensajeId: number; carril: string }>(t, `/llamadas/${id}/resumen-cliente`, post({ texto, confirmarGuardia })),
  /** Clientes de servicio y cuáles son cuenta clave (pueden pedir a la gerencia). */
  cuentasClave: (t: string) => pedir<{ clientes: CuentaClave[]; puedeEditar: boolean }>(t, "/llamadas/cuentas-clave"),
  marcarCuentaClave: (t: string, clienteId: number, clave: boolean) =>
    pedir<{ id: number; cuentaClave: boolean }>(t, `/llamadas/cuentas-clave/${clienteId}`, { method: "PUT", body: JSON.stringify({ clave }) }),
  /** Las personas del equipo, para llamar, sumar o pasar. */
  colegas: (t: string) => pedir<Colega[]>(t, "/chat/colleagues?todos=1"),
  /** El equipo para «Agregar» y «Pasar»: con su área de llamadas y si ahora está en otra llamada. Sin uno mismo. */
  equipo: (t: string) => pedir<ColegaLlamada[]>(t, "/llamadas/colegas"),
  /**
   * «Invitar cliente» (18-12-2026): solo los clientes que puede invitar quien pregunta (dirección, quien lleva la cuenta
   * o quien ya lo atiende en su sala). Se invita la cuenta principal; le llega a su sala, a su correo y a su portal.
   */
  clientesInvitables: (t: string) => pedir<ClienteInvitable[]>(t, "/llamadas/clientes-invitables"),
  invitarClienteAReunion: (t: string, meetingId: number, clienteId: number) =>
    pedir<ClienteInvitado>(t, `/llamadas/reuniones/${meetingId}/clientes`, post({ clienteId })),
  invitarClienteALlamada: (t: string, id: number, clienteId: number) => pedir<ClienteInvitado>(t, `/llamadas/${id}/clientes`, post({ clienteId })),
};

export type ClienteInvitable = { clienteId: number; nombre: string; contacto: string | null; conPortal: boolean; conCorreo: boolean };
export type ClienteInvitado = { cliente: string; link: string; codigo: string; enSala: boolean; porCorreo: boolean };

/** Por dónde le llega la invitación, en palabras. */
export function comoLlegaInvitacion(c: Pick<ClienteInvitable, "conPortal" | "conCorreo">): string {
  if (c.conPortal) return "Le llega a su portal y a su correo";
  if (c.conCorreo) return "Le llega a su correo";
  return "Sin portal ni correo: comparte el enlace";
}

/** Lo que se le dice a quien invitó. */
export function avisoDeInvitacion(r: ClienteInvitado): string {
  if (r.enSala && r.porCorreo) return `Listo. ${r.cliente} ya tiene el enlace en su portal y en su correo.`;
  if (r.enSala) return `Listo. ${r.cliente} ya tiene el enlace en su portal.`;
  if (r.porCorreo) return `Listo. ${r.cliente} ya tiene el enlace en su correo.`;
  return `No se pudo avisar a ${r.cliente}. Compártele este enlace: ${r.link}`;
}

export type ResumenCliente = {
  llamadaId: number;
  meetingId: number | null;
  terminada: boolean;
  minuta: string | null;
  enviadoAt: string | null;
  borrador: string;
};
export type CuentaClave = { id: number; nombre: string; cuentaClave: boolean };
export type Colega = { id: number; nombre: string; email: string | null; avatarUrl: string | null };
export type ColegaLlamada = {
  id: number;
  nombre: string;
  puesto: string | null;
  avatarUrl: string | null;
  area: Carril | null;
  areaNombre: string | null;
  enLlamada: boolean;
};

// ── Portal del cliente ───────────────────────────────────────────────

export type LlamadaCliente = {
  id: number;
  estado: EstadoLlamada;
  carril: Carril | null;
  area: string | null;
  video: boolean;
  turnos: Turno[];
  atiende: Array<{ nombre: string; puesto: string | null; foto: string | null }>;
  pase: Pase | null;
  /** Lo que dice el orbe (solo en la respuesta a un turno). */
  respuesta?: string;
  /** Ofrecer los botones de área. */
  botones?: boolean;
};

export const portalLlamadasApi = {
  iniciar: (t: string) => pedir<LlamadaCliente>(t, "/servicios/portal/llamadas", post()),
  estado: (t: string, id: number) => pedir<LlamadaCliente>(t, `/servicios/portal/llamadas/${id}`),
  turnoTexto: (t: string, id: number, texto: string) => pedir<LlamadaCliente>(t, `/servicios/portal/llamadas/${id}/turno`, post({ texto })),
  turnoAudio: (t: string, id: number, audio: Blob) => {
    const fd = new FormData();
    fd.append("audio", audio, audio.type.includes("mp4") ? "turno.mp4" : "turno.webm");
    return pedir<LlamadaCliente>(t, `/servicios/portal/llamadas/${id}/turno`, { method: "POST", body: fd });
  },
  carril: (t: string, id: number, carril: Carril) => pedir<LlamadaCliente>(t, `/servicios/portal/llamadas/${id}/carril`, post({ carril })),
  colgar: (t: string, id: number) => pedir<LlamadaCliente>(t, `/servicios/portal/llamadas/${id}/colgar`, post()),
};

/** Videollamadas de hoy a las que está invitada la cuenta principal del cliente (`GET …/llamadas/estado`). */
export type InvitacionPortal = { codigo: string; titulo: string; hora: string | null; empezo: boolean; termino: boolean };
export type EntradaPortal = { participanteId: number; clave: string; codigo: string };

// ── Invitados con link ───────────────────────────────────────────────

/** La misma llave que lee `/sala/[codigo]`: con ella la página entra directo, sin pedir nombre ni esperar. */
const LLAVE_SALA = "nexara_sala_invitado";
export function recordarEntradaDeSala(e: EntradaPortal) {
  try {
    window.sessionStorage.setItem(LLAVE_SALA, JSON.stringify({ c: e.codigo.toUpperCase(), p: e.participanteId, k: e.clave }));
  } catch {
    /* modo privado: la página pedirá el nombre */
  }
}

export type SalaPublica = { titulo: string; fecha: string; hora: string | null; vigente: boolean; empezo: boolean; empresa: string };
export type EstadoInvitado = { estado: EstadoParticipante; terminada: boolean; url?: string; token?: string };

export const salaApi = {
  ver: (codigo: string) => pedir<SalaPublica>(null, `/sala/${encodeURIComponent(codigo)}`),
  entrar: (codigo: string, nombre: string, empresa: string) =>
    pedir<{ participanteId: number; clave: string; estado: EstadoParticipante }>(null, `/sala/${encodeURIComponent(codigo)}/entrar`, post({ nombre, empresa })),
  estado: (codigo: string, p: number, k: string) =>
    pedir<EstadoInvitado>(null, `/sala/${encodeURIComponent(codigo)}/estado?p=${p}&k=${encodeURIComponent(k)}`),
  salir: (codigo: string, p: number, k: string) => pedir<{ ok: true }>(null, `/sala/${encodeURIComponent(codigo)}/salir`, post({ p, k })),
};

/** «02:14» desde que contestaron. */
export function cronometro(desdeIso: string | null, ahora = Date.now()): string {
  if (!desdeIso) return "00:00";
  const s = Math.max(0, Math.floor((ahora - Date.parse(desdeIso)) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const dos = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${dos(m)}:${dos(ss)}` : `${dos(m)}:${dos(ss)}`;
}

/** Iniciales para el avatar cuando no hay foto. */
export function iniciales(nombre: string): string {
  const p = nombre.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[1]?.[0] ?? "" : "")).toUpperCase() || "·";
}

/** Las notas en vivo, juntas y sin repetir: lo que se decidió y lo que queda pendiente, lo más nuevo arriba. */
export function notasEnVivo(notas: NotasGuardadas[] | undefined, max = 8): string[] {
  const out: string[] = [];
  for (const n of [...(notas ?? [])].reverse()) {
    const t = n.notas;
    for (const x of [
      ...t.decisiones.map((d) => `Decisión: ${d}`),
      ...t.acuerdos.map((a) => `Acuerdo: ${a.que}${a.responsable ? ` (${a.responsable})` : ""}`),
      ...t.temas.flatMap((tm) => tm.puntos.slice(0, 2).map((p) => `${tm.titulo}: ${p}`)),
      ...t.pendientes.map((p) => `Pendiente: ${p}`),
    ]) {
      if (!out.includes(x)) out.push(x);
      if (out.length >= max) return out;
    }
  }
  return out;
}
