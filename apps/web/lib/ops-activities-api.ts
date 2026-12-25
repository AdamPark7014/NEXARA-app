import { buildApiUrl } from "@/lib/api-base";
import { sinActividades } from "@/lib/platform-accounts";

import type { ActivityEvidenceDetail } from "@/lib/evidence-display";
import type { Aceptacion, Semaforo } from "@/lib/actividad-tiempos";
import type { PeriodoActividad } from "@/lib/actividad-periodo";

export type ActivityDetail = {
  id: number;
  /**
   * La versión del registro, tal cual llegó. Al guardar la edición se manda como `versionEsperada`
   * (edición simultánea, lib/edicion-simultanea.ts). Sin ella no se manda nada y el guardado queda como siempre.
   */
  updatedAt?: string | null;
  anNumber: string;
  titulo: string;
  descripcion?: string | null;
  indicaciones?: string | null;
  estatus: string;
  prioridad?: string | null;
  ticketType?: string | null;
  ticketTypeCustom?: string | null;
  /** «Sistema» del trabajo (cámaras, control de acceso… u «Otro: texto», 20-12). */
  sistema?: string | null;
  workType?: string | null;
  /** Tipo Core (tarea|proyecto|obra|servicio|comercial). */
  coreKind?: string | null;
  /** Se hace en escritorio: sin llegada al sitio ni fotos de entrada y salida. */
  deEscritorio?: boolean;
  /** Encargo: ejecucion | despacho (en despacho el LEAD solo reparte). */
  assignmentCharge?: string | null;
  /** BASICA | ESTANDAR | COMPLEJA | CRITICA (al asignar) y la que sugirió la IA. */
  complejidad?: string | null;
  complejidadSugerida?: string | null;
  /** Tiempo estándar (§8): lo que se contó, el destino, el traslado, el total y su desglose. */
  unidades?: { clave: string; cantidad: number } | null;
  destino?: { direccion: string; lat: number; lng: number } | null;
  trasladoMin?: number | null;
  trasladoModo?: string | null;
  tiempoEstandarMin?: number | null;
  estandarDesglose?: Array<{ concepto: string; minutos: number }> | null;
  estandarCambiadoMotivo?: string | null;
  projectId?: number | null;
  project?: { id: number; title: string } | null;
  branchName?: string | null;
  branchAddress?: string | null;
  branchCity?: string | null;
  branchState?: string | null;
  fechaAsignacion?: string;
  fechaInicio?: string | null;
  fechaEntregaEsperada?: string | null;
  fechaFinalizacion?: string | null;
  /** Sello ACS Acceso General → Ops */
  acsEnteredAt?: string | null;
  acsExitedAt?: string | null;
  acsLeftSite?: boolean | null;
  acsEntryDoor?: string | null;
  acsEnteredByUser?: { id: number; nombre: string } | null;
  responsable?: { id: number; nombre: string; avatarUrl?: string | null } | null;
  creador?: { id: number; nombre: string } | null;
  client?: {
    id: number;
    name: string;
    salesClients?: Array<{ id: number; name: string }>;
  } | null;
  activityEvidence?: ActivityEvidenceDetail | null;
  evidencias?: Array<{ id: number; tipo?: string; descripcion?: string; url?: string }>;
  assignees?: Array<{
    id: number;
    userId?: number;
    rol?: string;
    horasPlan?: number | string | null;
    horasReales?: number | string | null;
    acsEnteredAt?: string | null;
    acsExitedAt?: string | null;
    acsLeftSite?: boolean | null;
    acsEntryDoor?: string | null;
    retiradoAt?: string | null;
    user?: { id: number; nombre: string; email?: string };
    /** Contrato del 18-09 (opcional: una API anterior no lo manda). */
    aceptacion?: Aceptacion;
    motivoRechazo?: string | null;
    semaforo?: Semaforo;
    minutosAtraso?: number | null;
    minutosParaVencer?: number | null;
    motivoSemaforo?: "inicio" | "tope" | "plan" | null;
    minutosPlan?: number | null;
    minutosReales?: number | null;
    excedida?: boolean;
    inicioRealAt?: string | null;
    finRealAt?: string | null;
    saltoPrioridad?: boolean;
    /** Sesiones de trabajo (API nueva; opcional): su reloj corre o está en pausa, quién y por qué. */
    enCurso?: boolean;
    enPausa?: boolean;
    pausaTipo?: "FIN" | "PAUSA" | "SALIDA" | "TOPE_12H" | "CORTE_DIA" | null;
    pausadaAt?: string | null;
    pausadaPor?: { id: number; nombre: string } | null;
    motivoPausa?: string | null;
    sesionAbiertaDesde?: string | null;
  }>;
  /** Resumen de tiempos de la actividad (responsable o primero del equipo). */
  semaforo?: Semaforo | null;
  minutosAtraso?: number | null;
  minutosParaVencer?: number | null;
  motivoSemaforo?: "inicio" | "tope" | "plan" | null;
  minutosPlan?: number | null;
  minutosReales?: number | null;
  /** Cuánto dijo quien la ejecutó que tomó de verdad. */
  tiempoDichoMin?: number | null;
  /** Se le pregunta a quien la ejecutó: ya terminó y su reloj es largo o no cuadra con el plan. */
  preguntarTiempo?: boolean;
  excedida?: boolean;
  fechaMaxima?: string | null;
  tiempoEstimadoMin?: number | null;
  tiempoMaximoMin?: number | null;
  slaAlertedAt?: string | null;
  clientFeedback?: string | null;
  branchLatitude?: number | string | null;
  branchLongitude?: number | string | null;
  /** Cancelación documentada (solo superiores, con motivo). */
  cancelReason?: string | null;
  cancelledAt?: string | null;
  cancelledById?: number | null;
  cancelledBy?: { id: number; nombre: string } | null;
  /** Último incumplimiento: vigente si el estatus es «No cumplida»; historial si ya se reprogramó. */
  incumplimiento?: Incumplimiento | null;
  /** Periodo de varios días (días `AAAA-MM-DD`); la API manda también `periodo` ya calculado. */
  periodoInicio?: string | null;
  periodoFin?: string | null;
  periodo?: PeriodoActividad | null;
  /** Etapa del cronograma que ejecuta. */
  projectMilestoneId?: number | null;
  projectMilestone?: { id: number; name: string } | null;
};

export type ViaticoRow = {
  id: number;
  montoSolicitado: number | string;
  motivo?: string | null;
  estatus: string;
  fechaSolicitud?: string;
  actividadId?: number | null;
  User?: { nombre?: string };
  /** Partes del gasto cuando el viaje cubrió varias actividades. */
  repartos?: { id: number; actividadId: number; monto: number | string; nota?: string | null }[];
  liquidacion?: {
    entregado: number;
    comprobado: number | null;
    saldo: number | null;
    estado: "SIN_COMPROBAR" | "CUADRADO" | "POR_DEVOLVER" | "POR_REEMBOLSAR";
  };
  /** Lo que carga esta actividad: su parte del reparto, o el total si no hay. */
  montoEnEstaActividad?: number;
};

async function apiFetch<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    credentials: "include",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    throw new Error(await res.text().catch(() => `HTTP ${res.status}`));
  }
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (null as T);
}

export function getActivity(token: string, id: number) {
  return apiFetch<ActivityDetail>(`activities/${id}`, token);
}

/**
 * Viáticos que carga esta actividad.
 *
 * Además de los que cuelgan de ella, entran los repartidos que le imputan una
 * parte: un viaje que cubrió dos servicios paga gasolina para los dos, y la
 * segunda actividad se veía «sin viáticos» aunque estuviera pagando la mitad.
 */
export async function listViaticsForActivity(token: string, activityId: number) {
  const data = await apiFetch<ViaticoRow[] | { data: ViaticoRow[] }>("viatics", token);
  const rows = Array.isArray(data) ? data : (data?.data ?? []);
  return rows
    .filter(
      (v) =>
        Number(v.actividadId) === activityId ||
        (v.repartos ?? []).some((p) => Number(p.actividadId) === activityId),
    )
    .map((v) => {
      const parte = (v.repartos ?? []).find((p) => Number(p.actividadId) === activityId);
      return {
        ...v,
        montoEnEstaActividad:
          (v.repartos?.length ?? 0) > 0
            ? Number(parte?.monto ?? 0)
            : Number(v.montoSolicitado) || 0,
      };
    });
}

export type ActivityTeamMember = {
  id: number;
  rol?: string;
  horasPlan?: number | string | null;
  horasReales?: number | string | null;
  user?: { id: number; nombre: string; email?: string };
};

export type ActivityMaterialRow = {
  id: number;
  quantity: number | string;
  movementType: string;
  totalCost?: number | string | null;
  createdAt: string;
  product?: { id: number; sku?: string; name?: string };
};

export type ActivityTimelineEvent = {
  id: string;
  at: string;
  kind: string;
  title: string;
  subtitle?: string;
  icon: string;
};

export function listActivityTeam(token: string, activityId: number) {
  return apiFetch<ActivityTeamMember[]>(`activities/${activityId}/team`, token);
}

export function addActivityTeamMember(
  token: string,
  activityId: number,
  body: { userId: number; rol?: "LEAD" | "TECNICO" | "APOYO"; indicaciones?: string },
) {
  return apiFetch<ActivityTeamMember>(`activities/${activityId}/team`, token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function listActivityMaterials(token: string, activityId: number) {
  return apiFetch<{ movimientos: ActivityMaterialRow[]; costoTotal: number }>(
    `activities/${activityId}/materiales`,
    token,
  );
}

export function listActivityTimeline(token: string, activityId: number) {
  return apiFetch<{ events: ActivityTimelineEvent[] }>(`activities/${activityId}/timeline`, token);
}

/**
 * «Pasar a otro compañero»: solo superiores de quien la tiene y con motivo (mín. 10). Quien entra
 * continúa con su propia evidencia; quien sale queda retirado con su avance guardado.
 */
export function reassignActivity(
  token: string,
  activityId: number,
  body: { aUsuarioId: number; deUsuarioId?: number; motivo: string; retirarAnterior?: boolean },
) {
  return apiFetch<{ reassigned: boolean }>(`activities/${activityId}/reasignar`, token, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** Cuánto tomó de verdad: solo quien la ejecutó. Enseña a los tiempos; no toca reloj, KPI ni nómina. */
export function decirTiempoActividad(token: string, activityId: number, minutos: number) {
  return apiFetch<{ tiempoDichoMin: number; preguntarTiempo: boolean }>(`activities/${activityId}/tiempo-dicho`, token, {
    method: "POST",
    body: JSON.stringify({ minutos }),
  });
}

/** Cancelar con motivo (mín. 10): solo superiores de quien la ejecuta. */
export function cancelActivity(token: string, activityId: number, motivo: string) {
  return apiFetch<ActivityDetail>(`activities/${activityId}/cancelar`, token, {
    method: "POST",
    body: JSON.stringify({ motivo }),
  });
}

/** Registrar que no se cumplió, con causa y observaciones (mín. 10): solo superiores de quien la ejecuta. */
export function registrarIncumplimiento(token: string, activityId: number, causa: string, observaciones: string) {
  return apiFetch<ActivityDetail>(`activities/${activityId}/no-cumplida`, token, {
    method: "POST",
    body: JSON.stringify({ causa, observaciones }),
  });
}

/** Reabrir una no cumplida con fecha nueva (ISO) y motivo. El incumplimiento queda registrado. */
export function reprogramarNoCumplida(token: string, activityId: number, fecha: string, motivo: string) {
  return apiFetch<ActivityDetail>(`activities/${activityId}/reprogramar`, token, {
    method: "POST",
    body: JSON.stringify({ fecha, motivo }),
  });
}

/** No cumplida que quien pregunta puede reprogramar, con la fecha que se propone (siguiente día laborable, misma hora). */
export type NoCumplidaPorReprogramar = {
  id: number;
  titulo: string;
  fecha: string | null;
  responsable: { id: number; nombre: string; avatarUrl: string | null } | null;
  causa: string | null;
  causaEtiqueta: string | null;
  registradoAt: string | null;
  fechaSugerida: string | null;
};

export function fetchNoCumplidasPorReprogramar(token: string, dias = 14) {
  return apiFetch<{ dias: number; total: number; items: NoCumplidaPorReprogramar[] }>(
    `activities/no-cumplidas/por-reprogramar?dias=${dias}`,
    token,
  );
}

/** Reprograma varias con un motivo. `fecha` vacía = siguiente día laborable a la hora de cada una; `AAAA-MM-DD` = ese día. */
export function reprogramarNoCumplidasEnLote(token: string, ids: number[], motivo: string, fecha?: string) {
  return apiFetch<{
    reprogramadas: number;
    fallidas: number;
    resultados: Array<{ id: number; ok: boolean; fecha?: string; error?: string }>;
  }>("activities/no-cumplidas/reprogramar-lote", token, {
    method: "POST",
    body: JSON.stringify({ ids, motivo, ...(fecha ? { fecha } : {}) }),
  });
}

/** Registro de incumplimiento (cierre de jornada sin entrega o registro de un superior). */
export type Incumplimiento = {
  id: number;
  origen: "CIERRE_JORNADA" | "MANUAL";
  causa: string;
  causaEtiqueta: string;
  observaciones: string | null;
  limite: string | null;
  registradoAt: string;
  /** null = el sistema, al cierre de la jornada. */
  registradoPor: { id: number; nombre: string } | null;
  pendientes: Array<{ id: number; nombre: string }>;
  reprogramadaAt: string | null;
  reprogramadaPara: string | null;
  reprogramadaPor: { id: number; nombre: string } | null;
  motivoReprogramacion: string | null;
};

export type CausaIncumplimiento = { clave: string; etiqueta: string };

export type ActivitySuperiorActions = {
  estatus: string;
  cerrada: boolean;
  puedeCancelar: boolean;
  puedePasar: boolean;
  /** Personas cuyo trabajo puede pasar a otro compañero quien consulta. */
  personas: Array<{ userId: number; nombre: string; rol: string; responsable: boolean; ejecuta: boolean }>;
  motivoMinimo: number;
  /** Puede registrarla como no cumplida (sigue abierta) o reabrirla con fecha nueva (ya no cumplida). */
  puedeRegistrarIncumplimiento?: boolean;
  puedeReprogramar?: boolean;
  causasIncumplimiento?: CausaIncumplimiento[];
};

export function getActivitySuperiorActions(token: string, activityId: number) {
  return apiFetch<ActivitySuperiorActions>(`activities/${activityId}/acciones`, token);
}

/** Mensaje legible de un error de la API (Nest manda `{ message }`). */
export function apiErrorMessage(e: unknown, fallback: string): string {
  const raw = e instanceof Error ? e.message : "";
  try {
    const parsed = JSON.parse(raw) as { message?: string | string[] };
    if (Array.isArray(parsed.message)) return parsed.message.join(", ");
    if (typeof parsed.message === "string" && parsed.message.trim()) return parsed.message;
  } catch {
    /* texto plano */
  }
  return raw.trim() || fallback;
}

export type DispatchActivityCard = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  prioridad?: string | null;
  branchName?: string | null;
  branchCity?: string | null;
  fechaEntregaEsperada?: string | null;
  overdue: boolean;
  responsable?: { id: number; nombre: string; avatarUrl?: string | null } | null;
  client?: { id: number; name: string } | null;
};

export type DispatchTechnicianLoad = {
  id: number;
  nombre: string;
  activas: number;
  enCurso: number;
  completadasHoy: number;
};

export type DispatchBoard = {
  columns: {
    pendiente: DispatchActivityCard[];
    en_curso: DispatchActivityCard[];
    por_validar: DispatchActivityCard[];
    completadas_hoy: DispatchActivityCard[];
  };
  technicians: DispatchTechnicianLoad[];
  assignableUsers: Array<{ id: number; nombre: string }>;
  generatedAt: string;
};

export function getDispatchBoard(token: string) {
  return apiFetch<DispatchBoard>("activities/dispatch-board", token);
}

export type ClientTicketRequestRow = {
  id: number;
  description: string;
  urgency: string;
  status: string;
  dueAt?: string | null;
  branchName?: string | null;
  branchNumber?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  client?: { id: number; name: string } | null;
  latitud?: number | null;
  longitud?: number | null;
  activityId?: number | null;
  requestType?: "ISSUE" | "PREVENTIVE_INVENTORY";
};

export type OperationalProjectRow = {
  id: number;
  title: string;
  status: string;
  client: { id: number; name: string };
  /** Ventana planeada del proyecto: de aquí sale el periodo por omisión de sus actividades. */
  startDate?: string | null;
  endDate?: string | null;
};

export function listApprovedTicketRequests(token: string) {
  return apiFetch<ClientTicketRequestRow[]>("client-ticket-requests?status=APPROVED", token);
}

export function getTicketRequest(token: string, id: number) {
  return apiFetch<ClientTicketRequestRow>(`client-ticket-requests/${id}`, token);
}

export function listOperationalProjects(token: string) {
  return apiFetch<OperationalProjectRow[]>("operational-projects", token);
}

/** Clientes de Servicios (solo nombre) para quien no ve el padrón, como un técnico que registra su correctivo. */
export function listServiceClientsForActivity(token: string) {
  return apiFetch<Array<{ id: number; name: string; serviceClientId: number }>>("activities/clientes-de-servicio", token);
}

/** Clientes finales para una actividad comercial de quien no ve el padrón: solo nombre; al crear van en `clienteFinalId`. */
export function listCommercialClientsForActivity(token: string) {
  return apiFetch<Array<{ clienteFinalId: number; name: string }>>("activities/clientes-comerciales", token);
}

export async function listAssignableUsers(token: string) {
  const users = await apiFetch<AssignableUserOption[]>("users/assignable", token);
  // Safety net: dirección/plataforma y RH no reciben actividades.
  return users.filter((u) => !sinActividades(u));
}

export type AssignableUserOption = {
  id: number;
  nombre: string;
  email?: string;
  roleKey?: string | null;
  role?: { nombre: string };
  /** `HH:MM` de su entrada (10:00 salvo que tenga otra); null = sin horario. */
  horaEntrada?: string | null;
};

export function fetchNextAnNumber(token: string) {
  return apiFetch<{ next?: string }>("activities/next-an", token);
}

/** Traslados (Adam, 16-12-2026): el título propone su proyecto; la regla vive en la API. */
export type PropuestaDeTraslado = {
  esTraslado: boolean;
  /** `traslados.exigir_destino`: sin proyecto, el traslado no se guarda. */
  exigir: boolean;
  propuesta: { proyectoId: number | null; clienteId: number; cliente: string; porque: string; texto: string } | null;
};

export function fetchPropuestaDeTraslado(token: string, titulo: string, indicaciones = "") {
  const extra = indicaciones ? `&indicaciones=${encodeURIComponent(indicaciones.slice(0, 1000))}` : "";
  return apiFetch<PropuestaDeTraslado>(`activities/traslado-propuesta?titulo=${encodeURIComponent(titulo)}${extra}`, token);
}

export function createActivity(token: string, payload: Record<string, unknown>) {
  return apiFetch<{ id: number }>("activities", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateActivity(token: string, id: number, payload: Record<string, unknown>) {
  return apiFetch<ActivityDetail>(`activities/${id}`, token, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** Borrado lógico. El API responde 403 si quien llama no es el usuario 1. */
export function deleteActivity(token: string, id: number) {
  return apiFetch<{ id: number; anNumber: string | null; deleted: true }>(`activities/${id}`, token, {
    method: "DELETE",
  });
}

export function assignTicketRequest(token: string, requestId: number, activityId: number) {
  return apiFetch(`client-ticket-requests/${requestId}/assign`, token, {
    method: "PATCH",
    body: JSON.stringify({ activityId }),
  });
}

export function closeTicketRequest(token: string, requestId: number) {
  return apiFetch(`client-ticket-requests/${requestId}/status`, token, {
    method: "PATCH",
    body: JSON.stringify({ status: "CLOSED" }),
  });
}
