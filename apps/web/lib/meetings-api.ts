/**
 * NEXARA · Ritmo operativo — cliente API
 * ---------------------------------------
 * Consume `apps/api/src/meetings/meetings.controller.ts`.
 * Usado por `/erp/reuniones`.
 *
 * Quién puede hacer qué lo decide la matriz de URLs del backend: todo el
 * personal lee y mueve sus propios acuerdos; convocar y registrar acuerdos
 * ajenos es de quien conduce la reunión. La UI esconde lo que no toca, pero
 * el permiso real se comprueba en el servidor.
 */
import { buildApiUrl } from "@/lib/api-base";
import { triggerBlobDownload } from "@/lib/file-download";
import { ROLES, type RoleKey } from "@/lib/rbac";
import type { ActaPropuesta } from "@/lib/acta-ia";

/**
 * Roles que conducen la reunión: convocan, cierran y registran acuerdos ajenos.
 *
 * Espeja `MEETINGS_LEAD_URL_RULES` del backend, que es quien decide de verdad.
 * Aquí sólo sirve para no enseñar un botón que va a devolver 403 — si esta
 * lista se desincroniza, el servidor sigue negando.
 */
export const MEETING_LEAD_ROLES: RoleKey[] = [
  ROLES.SUPER_ADMIN,
  ROLES.CEO,
  ROLES.ARQUITECTO,
  ROLES.DIR_OPERACIONES,
  ROLES.DIR_ADMIN,
  ROLES.COORD_ADMIN,
  ROLES.COORD_OPERACIONES,
  ROLES.COORD_VENTAS,
  ROLES.LIDER_DISENO,
  ROLES.RH,
  ROLES.ENC_SOPORTE,
];

export const canLeadMeetings = (roleKey: RoleKey | null | undefined): boolean =>
  Boolean(roleKey && MEETING_LEAD_ROLES.includes(roleKey));

export const MEETING_TYPES = [
  "DIARIA",
  "PLANEACION_SEMANAL",
  "REVISION_AVANCES",
  "CIERRE_SEMANAL",
  "EXTRAORDINARIA",
] as const;
export type MeetingType = (typeof MEETING_TYPES)[number];

export type MeetingStatus = "PROGRAMADA" | "REALIZADA" | "CANCELADA";
export type AgreementKind = "ACUERDO" | "LECCION" | "RIESGO";
export type AgreementStatus = "PENDIENTE" | "EN_PROCESO" | "CUMPLIDO" | "CANCELADO";

export const MEETING_TYPE_LABEL: Record<MeetingType, string> = {
  DIARIA: "Reunión diaria",
  PLANEACION_SEMANAL: "Planeación semanal",
  REVISION_AVANCES: "Revisión de avances",
  CIERRE_SEMANAL: "Junta de cierre",
  EXTRAORDINARIA: "Extraordinaria",
};

/** El día de la semana que le toca a cada ritmo, según el organigrama. */
export const MEETING_TYPE_CADENCE: Record<MeetingType, string> = {
  DIARIA: "Todos los días · 10:00",
  PLANEACION_SEMANAL: "Lunes",
  REVISION_AVANCES: "Miércoles",
  CIERRE_SEMANAL: "Viernes",
  EXTRAORDINARIA: "Cuando haga falta",
};

export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  PROGRAMADA: "Programada",
  REALIZADA: "Realizada",
  CANCELADA: "Cancelada",
};

export const AGREEMENT_KIND_LABEL: Record<AgreementKind, string> = {
  ACUERDO: "Acuerdo",
  LECCION: "Lección aprendida",
  RIESGO: "Riesgo",
};

export const AGREEMENT_STATUS_LABEL: Record<AgreementStatus, string> = {
  PENDIENTE: "Pendiente",
  EN_PROCESO: "En proceso",
  CUMPLIDO: "Cumplido",
  CANCELADO: "Cancelado",
};

export type UserBrief = { id: number; nombre: string; email?: string | null; avatarUrl?: string | null };

export type ActivityBrief = { id: number; anNumber: string; titulo: string; estatus?: string | null };

export type Agreement = {
  id: number;
  meetingId: number;
  tipo: AgreementKind;
  descripcion: string;
  estado: AgreementStatus;
  responsableId?: number | null;
  responsable?: UserBrief | null;
  fechaCompromiso?: string | null;
  cumplidoAt?: string | null;
  activityId?: number | null;
  activity?: ActivityBrief | null;
  createdAt: string;
  /** Calculado por el backend al leer, no almacenado. */
  vencido: boolean;
  diasVencido: number;
  /** Su actividad ya se terminó, aunque nadie marcó el acuerdo. */
  cumplidoPorActividad?: boolean;
  meeting?: { id: number; titulo: string; tipo: MeetingType; fecha: string } | null;
};

export type Attendee = {
  id: number;
  userId: number;
  asistio: boolean;
  user?: UserBrief | null;
};

/** En qué va la minuta (lo calcula la API: `apps/api/src/meetings/tablero.ts`). `null`: no tiene. */
export type EstadoMinuta = "GRABANDO" | "SIN_CONCLUIR" | "ESCRIBIENDO" | "POR_APROBAR" | "REPARTIENDO" | "APROBADA" | "ERROR" | "A_MANO";
export type MedioReunion = "VIDEO" | "LLAMADA" | "PERSONA";
export type PersonaReunion = { id: number; nombre: string; avatarUrl: string | null };

export type MeetingRow = {
  id: number;
  tipo: MeetingType;
  titulo: string;
  fecha: string;
  horaInicio?: string | null;
  estado: MeetingStatus;
  agenda?: string | null;
  notas?: string | null;
  facilitador?: UserBrief | null;
  realizadaAt?: string | null;
  asistentes: number;
  acuerdos: number;
  /** De qué es la reunión (10.2): proyecto, cliente de servicio, cliente final o interna. */
  deQueEs?: DeQueEs;
  // Desde el 24-12-2026: en qué va la minuta, por dónde fue, cuánto duró y quién estuvo.
  minuta?: EstadoMinuta | null;
  medio?: MedioReunion;
  duracionMin?: number | null;
  enCurso?: boolean;
  llamadaId?: number | null;
  /** «CLIENTE» si fue la llamada de un cliente: solo esa lleva resumen para él. */
  origenLlamada?: string | null;
  personas?: PersonaReunion[];
  /** Cuántos invitados de fuera hay. */
  deFuera?: number;
};

/** Lo que está pasando ahora: una videollamada abierta, una llamada o una junta que se graba. */
export type AhoraReunion = {
  id: number;
  titulo: string;
  horaInicio: string | null;
  convoco: string | null;
  medio: MedioReunion;
  /** Desde cuándo; `null` mientras solo suena. */
  desde: string | null;
  llamadaId: number | null;
  sonando: boolean;
  grabando: boolean;
  dentro: PersonaReunion[];
  faltan: Array<PersonaReunion & { sonando: boolean }>;
  esperando: Array<{ participanteId: number; nombre: string; empresa: string | null }>;
  salaCodigo: string | null;
  yoDentro: boolean;
  puede: { entrar: boolean; timbrar: boolean; admitir: boolean };
};

export type TableroReuniones = {
  /** Hoy en México, `AAAA-MM-DD`. */
  hoy: string;
  acceso: { convocar: boolean };
  cifras: { reunionesHoy: number; llamadasAtendidasHoy: number; minutasPorAprobar: number; acuerdosAbiertos: number };
  ahora: AhoraReunion[];
  /** De hoy en adelante, por día y hora. */
  agenda: MeetingRow[];
};

export type AcuerdoAbierto = Agreement & {
  mio: boolean;
  puede: { mover: boolean; abrirReunion: boolean; crearActividad: boolean };
};

export type DestinoReunion = "PROYECTO" | "SERVICIO" | "COMERCIAL" | "INTERNA";
export type DeQueEs = { destino: DestinoReunion; id: number | null; nombre: string | null; etiqueta: string };
export type PedidoDeQueEs = { destino: DestinoReunion; id?: number | null };
export type OpcionesDeQueEs = {
  proyectos: Array<{ id: number; nombre: string; cliente: string | null }>;
  clientesServicio: Array<{ id: number; nombre: string }>;
  clientesFinales: Array<{ id: number; nombre: string }>;
};

export const DESTINO_REUNION_LABEL: Record<DestinoReunion, string> = {
  INTERNA: "Interna",
  PROYECTO: "De un proyecto",
  SERVICIO: "De un cliente de servicio",
  COMERCIAL: "De un cliente final",
};

/** Invitado de fuera (Adam, 11-12-2026): no tiene cuenta en la plataforma. */
export type InvitadoExterno = {
  nombre: string;
  empresa: string | null;
  puesto: string | null;
  correo: string | null;
  /** Cliente invitado con su cuenta principal (lo pone el servidor; entra desde su portal). */
  clienteId?: number;
};

export type MeetingDetail = Omit<MeetingRow, "asistentes" | "acuerdos"> & {
  facilitadorId?: number | null;
  /** Lo que de verdad le toca a quien mira (lo dice la API, no el nombre del rol). */
  acceso?: { conducir: boolean; videollamada: boolean; entrar: boolean };
  asistentes: Attendee[];
  invitadosExternos?: InvitadoExterno[];
  acuerdos: Agreement[];
  /** Videollamada (16-12-2026): a la hora les suena a todos; `salaCodigo` es el link de los de fuera. */
  videollamada?: boolean;
  salaCodigo?: string | null;
};

export type MyAgreements = { total: number; vencidos: number; acuerdos: Agreement[] };

async function apiFetch<T = unknown>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...((init.headers as Record<string, string>) || {}),
  };
  if (init.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";

  const res = await fetch(buildApiUrl(path), { ...init, headers });
  const text = await res.text();

  if (!res.ok) {
    // El backend explica el porqué (p. ej. "Un acuerdo necesita responsable").
    // Perder ese mensaje y mostrar "HTTP 400" dejaría a quien lo usa sin saber
    // qué corregir.
    let message = `HTTP ${res.status}`;
    try {
      const json = JSON.parse(text);
      if (json?.message) {
        message = Array.isArray(json.message) ? json.message.join(", ") : String(json.message);
      }
    } catch {
      if (text) message = text;
    }
    throw new Error(message);
  }

  return (text ? JSON.parse(text) : null) as T;
}

// ── Reuniones ─────────────────────────────────────────────────────────────

export const listMeetings = async (
  token: string,
  filters?: { tipo?: string; estado?: string; desde?: string; hasta?: string; proyecto?: number; cliente?: number; clienteFinal?: number },
): Promise<MeetingRow[]> => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filters ?? {})) if (v) q.set(k, String(v));
  const suffix = q.toString() ? `?${q}` : "";
  const data = await apiFetch<MeetingRow[]>(`reuniones${suffix}`, token);
  return Array.isArray(data) ? data : [];
};

export const opcionesDeQueEs = (token: string) => apiFetch<OpcionesDeQueEs>("reuniones/de-que-es/opciones", token);

export const getMeeting = (token: string, id: number) =>
  apiFetch<MeetingDetail>(`reuniones/${id}`, token);

/** Acta en PDF (minuta, acuerdos y transcripción); el nombre del archivo lo pone el servidor. */
/** Con `asunto`, solo la parte de esa empresa o proyecto de la minuta (una junta que pasó de ARTA a ACROBAT). */
export async function downloadMeetingPdf(token: string, id: number, asunto?: string | null): Promise<void> {
  const q = asunto ? `?asunto=${encodeURIComponent(asunto)}` : "";
  const res = await fetch(buildApiUrl(`reuniones/${id}/pdf${q}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || `HTTP ${res.status}`);
  const nombre = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `acta-reunion-${id}.pdf`;
  await triggerBlobDownload(await res.blob(), nombre, { mimeType: "application/pdf" });
}

export const createMeeting = (
  token: string,
  body: {
    tipo: MeetingType;
    titulo?: string;
    fecha: string;
    horaInicio?: string;
    agenda?: string;
    asistentes?: number[];
    deQueEs?: PedidoDeQueEs;
    /** Avisar a los convocados en su teléfono. */
    avisar?: boolean;
  },
) => apiFetch<MeetingDetail>("reuniones", token, { method: "POST", body: JSON.stringify(body) });

export const updateMeeting = (
  token: string,
  id: number,
  body: Partial<{
    titulo: string;
    fecha: string;
    horaInicio: string;
    agenda: string;
    notas: string;
    estado: MeetingStatus;
    deQueEs: PedidoDeQueEs;
    avisar: boolean;
  }>,
) => apiFetch<MeetingRow>(`reuniones/${id}`, token, { method: "PATCH", body: JSON.stringify(body) });

export const closeMeeting = (token: string, id: number, notas?: string) =>
  apiFetch<MeetingDetail>(`reuniones/${id}/cerrar`, token, {
    method: "POST",
    body: JSON.stringify({ notas }),
  });

export const setAttendance = (
  token: string,
  id: number,
  asistentes: Array<{ userId: number; asistio: boolean }>,
  /** A quien se suma a una reunión por venir le llega que lo convocaron. */
  avisar = false,
) =>
  apiFetch<Attendee[]>(`reuniones/${id}/asistencia`, token, {
    method: "PUT",
    body: JSON.stringify({ asistentes, avisar }),
  });

export const setInvitadosExternos = (token: string, id: number, invitados: InvitadoExterno[]) =>
  apiFetch<InvitadoExterno[]>(`reuniones/${id}/invitados`, token, {
    method: "PUT",
    body: JSON.stringify({ invitados }),
  });

// ── Acuerdos, lecciones y riesgos ─────────────────────────────────────────

export const addAgreement = (
  token: string,
  meetingId: number,
  body: {
    tipo?: AgreementKind;
    descripcion: string;
    responsableId?: number | null;
    fechaCompromiso?: string | null;
    activityId?: number | null;
    crearActividad?: boolean;
  },
) =>
  apiFetch<Agreement & AvisoDeActividad>(`reuniones/${meetingId}/acuerdos`, token, {
    method: "POST",
    body: JSON.stringify(body),
  });

export const updateAgreement = (
  token: string,
  meetingId: number,
  agreementId: number,
  body: Partial<{
    estado: AgreementStatus;
    descripcion: string;
    responsableId: number | null;
    fechaCompromiso: string | null;
    activityId: number | null;
  }>,
) =>
  apiFetch<Agreement>(`reuniones/${meetingId}/acuerdos/${agreementId}`, token, {
    method: "PATCH",
    body: JSON.stringify(body),
  });

/** Por qué no hay actividad: falló, o (`solicitada`) se le pidió al superior de quien solo agrega lo suyo. */
export type AvisoDeActividad = { avisoActividad?: string; solicitada?: boolean };

/** «Crear actividad» en un acuerdo que se guardó sin ella. */
export const actividadParaAcuerdo = (token: string, meetingId: number, agreementId: number) =>
  apiFetch<Agreement & AvisoDeActividad>(`reuniones/${meetingId}/acuerdos/${agreementId}/actividad`, token, { method: "POST" });

/** Los que siguen abiertos: los propios y los de las reuniones que se pueden ver. */
export const acuerdosAbiertos = (token: string) =>
  apiFetch<{ total: number; vencidos: number; acuerdos: AcuerdoAbierto[] }>("reuniones/acuerdos/abiertos", token);

export const tableroReuniones = (token: string) => apiFetch<TableroReuniones>("reuniones/tablero", token);

/** Lo que me toca a mí. Disponible para todo el personal. */
export const listMyAgreements = (token: string) =>
  apiFetch<MyAgreements>("reuniones/mis-acuerdos", token);

/** Avanzar un acuerdo propio; el backend rechaza los ajenos. */
export const updateMyAgreement = (token: string, agreementId: number, estado: AgreementStatus) =>
  apiFetch<Agreement>(`reuniones/mis-acuerdos/${agreementId}`, token, {
    method: "PATCH",
    body: JSON.stringify({ estado }),
  });

export const listOverdueAgreements = (token: string) =>
  apiFetch<{ total: number; acuerdos: Agreement[] }>("reuniones/acuerdos/vencidos", token);

export const listLessons = async (token: string, q?: string): Promise<Agreement[]> => {
  const suffix = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  const data = await apiFetch<Agreement[]>(`reuniones/lecciones${suffix}`, token);
  return Array.isArray(data) ? data : [];
};

// ── Presentación ──────────────────────────────────────────────────────────

/**
 * Fecha de una columna `@db.Date`.
 *
 * Llegan como medianoche UTC. Formatearlas con la zona local restaría horas y
 * mostraría el día anterior en México, así que se leen los componentes UTC.
 */
export const formatMeetingDate = (iso?: string | null): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};

/** Valor para un `<input type="date">` a partir de una fecha del backend. */
export const toDateInput = (iso?: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

/** Hoy en formato `AAAA-MM-DD`, en el calendario de quien mira. */
export const todayInput = (): string => {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
};

/** El tipo que toca hoy, para que convocar sea un clic. */
export const suggestedTypeForToday = (at: Date = new Date()): MeetingType => {
  switch (at.getDay()) {
    case 1:
      return "PLANEACION_SEMANAL";
    case 3:
      return "REVISION_AVANCES";
    case 5:
      return "CIERRE_SEMANAL";
    default:
      return "DIARIA";
  }
};

// ── Acta con IA ───────────────────────────────────────────────────────────

/** Propone minuta y acuerdos desde la transcripción. No guarda nada. */
export const proponerActa = (token: string, meetingId: number, transcripcion: string) =>
  apiFetch<ActaPropuesta>(`reuniones/${meetingId}/acta-ia`, token, {
    method: "POST",
    body: JSON.stringify({ transcripcion }),
  });
