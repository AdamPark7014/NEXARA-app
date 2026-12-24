/**
 * Proyectos en Core: el proyecto completo (plan, alcance, requerimientos, equipo y documentos).
 *
 * Espejo en la web de `apps/api/src/projects/proyectos-profesional.*`. El avance y la salud los
 * calcula el servidor al leer; aquí solo se pintan. Toda mutación devuelve el proyecto completo,
 * así que la pantalla reemplaza su estado con la respuesta y no hace una segunda lectura.
 *
 * Las etiquetas viven aquí para no repetir cadenas sueltas en cada pantalla. Las del estado y del
 * papel en el equipo copian `proyecto-estado.ts` de la API, que es la fuente.
 */
import type { HiloCobro, HiloFactura } from "./hilo-negocio";
import { buildApiUrl } from "@/lib/api-base";
import { getActiveCompanyId } from "@/lib/tenant";
import type { PeriodoActividad } from "@/lib/actividad-periodo";

// ---------------------------------------------------------------------------
// Vocabulario
// ---------------------------------------------------------------------------

export const ESTADOS_PROYECTO = ["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"] as const;
export type EstadoProyecto = (typeof ESTADOS_PROYECTO)[number];

export const ESTADO_PROYECTO_LABEL: Record<EstadoProyecto, string> = {
  PLANNED: "Planeado",
  ACTIVE: "En curso",
  ON_HOLD: "En pausa",
  COMPLETED: "Terminado",
  CANCELLED: "Cancelado",
};

export function etiquetaEstado(valor?: string | null): string {
  return valor && valor in ESTADO_PROYECTO_LABEL ? ESTADO_PROYECTO_LABEL[valor as EstadoProyecto] : "Sin estado";
}

export type SaludProyecto =
  | "SIN_PLAN"
  | "PLANEADO"
  | "EN_TIEMPO"
  | "EN_RIESGO"
  | "RETRASADO"
  | "TERMINADO"
  | "CANCELADO"
  | "INCOMPLETO";

export type Tono = "neutral" | "info" | "ok" | "alerta" | "peligro";

export const SALUD_TONO: Record<SaludProyecto, Tono> = {
  SIN_PLAN: "neutral",
  PLANEADO: "info",
  EN_TIEMPO: "ok",
  EN_RIESGO: "alerta",
  RETRASADO: "peligro",
  TERMINADO: "ok",
  CANCELADO: "neutral",
  INCOMPLETO: "neutral",
};

export const ESTADO_TONO: Record<EstadoProyecto, Tono> = {
  PLANNED: "info",
  ACTIVE: "ok",
  ON_HOLD: "alerta",
  COMPLETED: "neutral",
  CANCELLED: "neutral",
};

export const ESTADOS_HITO = ["PENDIENTE", "EN_CURSO", "CUMPLIDO", "CANCELADO"] as const;
export type EstadoHito = (typeof ESTADOS_HITO)[number];
export const ESTADO_HITO_LABEL: Record<EstadoHito, string> = {
  PENDIENTE: "Pendiente",
  EN_CURSO: "En curso",
  CUMPLIDO: "Cumplida",
  CANCELADO: "Cancelada",
};

/** Las tres caras del alcance, con el mismo vocabulario que la cotización. */
export const TIPOS_ALCANCE = ["ENTREGABLE", "EXCLUSION", "SUPUESTO"] as const;
export type TipoAlcance = (typeof TIPOS_ALCANCE)[number];
export const TIPO_ALCANCE_LABEL: Record<TipoAlcance, string> = {
  ENTREGABLE: "Qué entregamos",
  EXCLUSION: "Qué no incluye",
  SUPUESTO: "De qué partimos",
};
export const TIPO_ALCANCE_AYUDA: Record<TipoAlcance, string> = {
  ENTREGABLE: "Lo que el cliente recibe al final, como equipos instalados, planos y memoria técnica.",
  EXCLUSION: "Lo que queda fuera para que no haya malentendidos, como obra civil, licencias o energía.",
  SUPUESTO: "Lo que damos por hecho para poder cumplir, como acceso al sitio, horario y canalización.",
};

export const ESTADOS_REQUERIMIENTO = ["PENDIENTE", "EN_PROCESO", "CUMPLIDO", "NO_APLICA"] as const;
export type EstadoRequerimiento = (typeof ESTADOS_REQUERIMIENTO)[number];
export const ESTADO_REQUERIMIENTO_LABEL: Record<EstadoRequerimiento, string> = {
  PENDIENTE: "Pendiente",
  EN_PROCESO: "En proceso",
  CUMPLIDO: "Listo",
  NO_APLICA: "No aplica",
};

export const ROLES_EQUIPO = [
  "RESPONSABLE",
  "COORDINADOR",
  "INGENIERO",
  "INSTALADOR",
  "ADMINISTRATIVO",
  "APOYO",
] as const;
export type RolEquipo = (typeof ROLES_EQUIPO)[number];
export const ROL_EQUIPO_LABEL: Record<RolEquipo, string> = {
  RESPONSABLE: "Responsable",
  COORDINADOR: "Coordinador",
  INGENIERO: "Ingeniero",
  INSTALADOR: "Instalador",
  ADMINISTRATIVO: "Administrativo",
  APOYO: "Apoyo",
};

export const TIPOS_DOCUMENTO = ["PLANO", "ACTA", "CONTRATO", "COTIZACION", "MINUTA", "REPORTE", "OTRO"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];
export const TIPO_DOCUMENTO_LABEL: Record<TipoDocumento, string> = {
  PLANO: "Plano",
  ACTA: "Acta",
  CONTRATO: "Contrato",
  COTIZACION: "Cotización",
  MINUTA: "Minuta",
  REPORTE: "Reporte",
  OTRO: "Otro",
};

/** Lo que acepta la API por subida: 10 archivos de hasta 25 MB. */
export const MAX_ARCHIVOS_POR_SUBIDA = 10;
export const MAX_BYTES_POR_ARCHIVO = 25 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Formas de respuesta
// ---------------------------------------------------------------------------

export type Persona = {
  id: number;
  nombre: string;
  email?: string | null;
  avatarUrl?: string | null;
  puesto?: string | null;
};

export type ResumenProyecto = {
  salud: SaludProyecto;
  etiqueta: string;
  enRiesgo: boolean;
  diasDeRetraso: number;
  diasRestantes: number | null;
  hitosVencidos: number;
  motivo: string;
  avance: {
    total: number;
    cerradas: number;
    finalizadas: number;
    abiertas: number;
    porcentaje: number | null;
    origen: "actividades" | "hitos" | "ninguno" | "incompleto";
  };
  requerimientos: { total: number; cumplidos: number; pendientes: number; porcentaje: number | null };
  estadoEtiqueta: string;
  completitud?: {
    completo: boolean;
    nivel: "FICHA" | "PLAN" | "LISTO";
    fichaOk: boolean;
    planOk: boolean;
    listoOk: boolean;
    faltantes: Array<{ clave: string; etiqueta: string; ayuda: string }>;
  };
};

/** Campos de cabecera que comparten la fila de la lista y el detalle. */
type CabeceraProyecto = {
  id: number;
  title: string;
  description?: string | null;
  objective?: string | null;
  scopeSummary?: string | null;
  projectType?: string | null;
  siteCount?: number | null;
  status: EstadoProyecto;
  vendorId: number;
  responsableId?: number | null;
  clientId: number;
  startDate?: string | null;
  endDate?: string | null;
  actualStartDate?: string | null;
  actualEndDate?: string | null;
  budgetAmount?: number | null;
  /** El servidor quitó los montos: quien mira no tiene «Ver precios». Se muestra «Confidencial». */
  montosOcultos?: boolean;
  currency?: string | null;
  cotizacionId?: number | null;
  cancelReason?: string | null;
  /** Origen externo (ej. «NAS») y ruta de la carpeta en esa fuente. */
  fuente?: string | null;
  fuenteRef?: string | null;
  createdAt?: string;
  updatedAt?: string;
  vendor?: Persona | null;
  responsable?: Persona | null;
  resumen: ResumenProyecto;
};

export type ProyectoFila = CabeceraProyecto & {
  client?: { id: number; name: string } | null;
  cotizacion?: { id: number; quoteNumber: string } | null;
  documentosCount: number;
  equipoCount: number;
  hitosCount: number;
  proximoHito?: { id: number; name: string; plannedDate?: string | null; status: string } | null;
};

export type HitoProyecto = {
  id: number;
  name: string;
  description?: string | null;
  orden: number;
  plannedDate?: string | null;
  actualDate?: string | null;
  responsableId?: number | null;
  responsable?: Persona | null;
  status: EstadoHito;
};

export type RenglonAlcance = {
  id: number;
  kind: TipoAlcance;
  titulo: string;
  detalle?: string | null;
  orden: number;
  origenClave?: string | null;
};

export type Requerimiento = {
  id: number;
  titulo: string;
  detalle?: string | null;
  orden: number;
  responsableId?: number | null;
  responsable?: Persona | null;
  status: EstadoRequerimiento;
  dueDate?: string | null;
  completedAt?: string | null;
};

export type MiembroEquipo = {
  id: number;
  userId: number;
  role: RolEquipo;
  rolEtiqueta?: string;
  notas?: string | null;
  assignedAt?: string;
  user: Persona;
};

export type DocumentoProyecto = {
  id: number;
  kind: TipoDocumento;
  nombre: string;
  fileUrl: string;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  createdAt: string;
  uploadedBy?: Persona | null;
};

export type ActividadDeProyecto = {
  id: number;
  anNumber?: string | null;
  titulo?: string | null;
  estatus?: string | null;
  prioridad?: string | null;
  branchName?: string | null;
  branchNumber?: string | null;
  fechaInicio?: string | null;
  fechaEntregaEsperada?: string | null;
  fechaFinalizacion?: string | null;
  responsable?: Persona | null;
  /** Periodo de ejecución y etapa que ejecuta (si se programó desde el proyecto). */
  periodoInicio?: string | null;
  periodoFin?: string | null;
  projectMilestoneId?: number | null;
  periodo?: PeriodoActividad | null;
  fechaMaxima?: string | null;
  /** Semáforo de la API, si lo trae la fila (gana sobre el cálculo local). */
  semaforo?: string | null;
  minutosAtraso?: number | null;
  minutosParaVencer?: number | null;
  motivoSemaforo?: string | null;
};

// ---------------------------------------------------------------------------
// Programar actividades del proyecto
// ---------------------------------------------------------------------------

export type ActividadProgramada = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  sitio: string | null;
  responsableId: number;
  periodo: PeriodoActividad | null;
};

/** Una etapa del cronograma con el periodo que le toca (propuesta de la API). */
export type EtapaPropuesta = {
  hitoId: number;
  nombre: string;
  descripcion: string | null;
  estado: EstadoHito;
  responsableId: number | null;
  inicio: string;
  fin: string;
  dias: number;
  /** Su fecha planeada quedaba antes de que terminara la anterior: se recorrió. */
  ajustada: boolean;
  programadas: ActividadProgramada[];
  sugerida: boolean;
};

export type PropuestaProgramacion = {
  proyecto: {
    id: number;
    title: string;
    status: EstadoProyecto;
    inicio: string | null;
    fin: string | null;
    siteCount: number | null;
    responsableId: number | null;
    /** Hoy según el servidor (día de México): los días anteriores no se programan. */
    hoy?: string;
  };
  etapas: EtapaPropuesta[];
};

export type EtapaAProgramar = {
  hitoId: number;
  inicio: string;
  fin: string;
  responsableId: number;
  apoyoIds?: number[];
  titulo?: string;
  indicaciones?: string;
};

export type ResultadoProgramacion = {
  creadas: Array<ActividadProgramada & { hitoId: number }>;
  /** Lo que no se creó: lo que ya existía, o los días que ya pasaron (`activityId` es null en ese caso). */
  omitidas: Array<{ hitoId: number; sitio: string | null; motivo: string; activityId: number | null }>;
  /** Días que no se pudieron crear (los demás sí): al repetir con las mismas fechas se crean solo estos. */
  fallidas?: Array<{ hitoId: number; sitio: string | null; dia: string; motivo: string }>;
  /** La actividad SÍ se creó (va en `creadas`), pero no se pudo sumar a esa persona de apoyo. */
  apoyosFallidos?: Array<{ activityId: number; userId: number; motivo: string }>;
  proyecto: ProyectoDetalle;
};

export type ProyectoDetalle = CabeceraProyecto & {
  /** Qué le toca a quien abre la ficha: gestionarla y ver su dinero. Una API vieja no lo manda. */
  miPapel?: { gestiona: boolean; veDinero: boolean };
  client?: {
    id: number;
    name: string;
    contactEmail?: string | null;
    contactPhone?: string | null;
    salesClients?: Array<{ id: number }>;
  } | null;
  salesProject?: { id: number; name: string; status: string } | null;
  cotizacion?: {
    id: number;
    quoteNumber: string;
    status?: string | null;
    total?: number | null;
    currency?: string | null;
    folioEnviado?: string | null;
    aceptadaVia?: string | null;
    aceptadaAt?: string | null;
  } | null;
  /** De las facturas de su cotización: la misma cadena que se ve en la cotización. */
  factura?: HiloFactura | null;
  cobro?: HiloCobro | null;
  milestones: HitoProyecto[];
  scopeItems: RenglonAlcance[];
  requirements: Requerimiento[];
  members: MiembroEquipo[];
  documents: DocumentoProyecto[];
  activities: ActividadDeProyecto[];
};

// ---------------------------------------------------------------------------
// Llamadas
// ---------------------------------------------------------------------------

/** Mensaje legible de un error de Nest: `{ message }` en español (p. ej. el 403 de alcance). */
function mensajeDeError(payload: unknown, status: number): string {
  if (payload && typeof payload === "object" && "message" in (payload as Record<string, unknown>)) {
    const message = (payload as { message: unknown }).message;
    if (Array.isArray(message) && message.length) return message.map(String).join(", ");
    if (typeof message === "string" && message.trim()) {
      // Los guards de rol hablan en jerga («Tu rol (x) no puede acceder a POST /api/…»);
      // el 403 de alcance de equipo, en cambio, ya viene redactado para la persona.
      if (status === 403 && /^Tu rol \(|No user in request|^Forbidden/i.test(message)) {
        return "Tu puesto no tiene permiso para hacer esto en proyectos.";
      }
      return message;
    }
  }
  if (typeof payload === "string" && payload.trim() && !/<html|<!doctype/i.test(payload)) return payload;
  if (status === 403) return "Tu puesto no tiene permiso para hacer esto en proyectos.";
  if (status === 404) return "No encontramos el proyecto.";
  return `No se pudo completar la operación (error ${status}).`;
}

async function pedir<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const esFormulario = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const empresa = getActiveCompanyId();
  const res = await fetch(buildApiUrl(path), {
    ...init,
    credentials: "include",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body && !esFormulario ? { "Content-Type": "application/json" } : {}),
      // La empresa activa, igual que `apiRequest`: sin ella, quien cambia de empresa ve «Proyecto no encontrado».
      ...(empresa != null ? { "X-Company-Id": String(empresa) } : {}),
      ...((init?.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  const texto = await res.text();
  let payload: unknown = null;
  if (texto) {
    try {
      payload = JSON.parse(texto);
    } catch {
      payload = texto;
    }
  }
  // El estado y el cuerpo quedan en el error: el 409 de edición simultánea trae `codigo` y `actual` (lib/edicion-simultanea.ts).
  if (!res.ok) throw Object.assign(new Error(mensajeDeError(payload, res.status)), { status: res.status, cuerpo: payload });
  return payload as T;
}

function json(method: string, body?: unknown): RequestInit {
  return body === undefined ? { method } : { method, body: JSON.stringify(body) };
}

/** `clientId` es el del cliente de operación (`SalesClient.serviceClientId`): los proyectos de un cliente. */
export function listarProyectos(token: string, filtros?: { incluirCancelados?: boolean; clientId?: number }) {
  const qs = new URLSearchParams();
  if (filtros?.incluirCancelados) qs.set("incluirCancelados", "1");
  if (filtros?.clientId) qs.set("clientId", String(filtros.clientId));
  const query = qs.toString();
  return pedir<ProyectoFila[]>(`proyectos${query ? `?${query}` : ""}`, token);
}

/** El archivo de proyectos: planeados o en pausa que pasaron su fecha de fin (Adam, 18-12-2026). */
export function listarArchivoProyectos(token: string) {
  return pedir<ProyectoFila[]>("proyectos?archivo=1&incluirCancelados=1", token);
}

/** Lo regresa a la lista. Si su fecha de fin ya pasó, la API pide la nueva (`fin`, AAAA-MM-DD). */
export function reactivarProyecto(token: string, id: number, fin?: string) {
  return pedir<{ id: number; title: string; reactivado: boolean }>(`proyectos/${id}/reactivar`, token, json("POST", fin ? { fin } : {}));
}

/**
 * Quién es cliente actual y quién anterior (puntos 2.3 y 2.7). Se lee con `leerSituaciones` de
 * `lib/clientes-de-proyecto.ts`, que ignora lo que no sea una situación.
 */
export function situacionClientesDeProyecto(token: string) {
  return pedir<unknown>("proyectos/clientes/situacion", token);
}

export function obtenerProyecto(token: string, id: number) {
  return pedir<ProyectoDetalle>(`proyectos/${id}`, token);
}

export type ActividadSinProyecto = { id: number; anNumber: string; titulo: string; fechaInicio: string | null; fechaEntregaEsperada: string | null };
export function actividadesSinProyecto(token: string, id: number) {
  return pedir<ActividadSinProyecto[]>(`proyectos/${id}/actividades-sin-proyecto`, token);
}
export function ligarActividades(token: string, id: number, activityIds: number[]) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/ligar-actividades`, token, json("POST", { activityIds }));
}

export type NuevoHito = {
  name: string;
  plannedDate?: string | null;
  responsableId?: number | null;
  description?: string;
  orden?: number;
};

export type NuevoRenglonAlcance = { kind: TipoAlcance; titulo: string; detalle?: string; orden?: number };

export type NuevoRequerimiento = {
  titulo: string;
  detalle?: string;
  responsableId?: number | null;
  dueDate?: string | null;
  orden?: number;
};

export type NuevoMiembro = {
  userId: number;
  role?: RolEquipo;
  notas?: string;
  /** Proyectos de los que sale al entrar a este (punto 3.10). Solo quien lleva el proyecto o dirección. */
  moverDe?: number[];
};

export type CrearProyecto = {
  title: string;
  clientId: number;
  responsableId?: number;
  projectType?: string;
  description?: string;
  objective?: string;
  scopeSummary?: string;
  siteCount?: number;
  startDate?: string;
  endDate?: string;
  budgetAmount?: number;
  currency?: string;
  cotizacionId?: number;
  importarAlcanceDeCotizacion?: boolean;
  status?: EstadoProyecto;
  milestones?: NuevoHito[];
  scopeItems?: NuevoRenglonAlcance[];
  requirements?: NuevoRequerimiento[];
  members?: NuevoMiembro[];
};

/** Alta completa en una sola llamada: identidad, fechas, cronograma, alcance y equipo. */
export function crearProyecto(token: string, datos: CrearProyecto) {
  return pedir<ProyectoDetalle>("proyectos", token, json("POST", datos));
}

export type ActualizarProyecto = Partial<{
  title: string;
  description: string | null;
  objective: string | null;
  scopeSummary: string | null;
  projectType: string;
  siteCount: number | null;
  responsableId: number | null;
  startDate: string | null;
  endDate: string | null;
  actualStartDate: string | null;
  actualEndDate: string | null;
  budgetAmount: number | null;
  currency: string;
  cotizacionId: number | null;
  /** El `updatedAt` del proyecto que se cargó: si otra persona lo cambió después, la API responde 409 (edición simultánea). */
  versionEsperada: string;
}>;

export function actualizarProyecto(token: string, id: number, datos: ActualizarProyecto) {
  return pedir<ProyectoDetalle>(`proyectos/${id}`, token, json("PATCH", datos));
}

/** Cancelar exige motivo; terminar acepta la fecha real de entrega (si no, hoy). */
export function cambiarEstadoProyecto(
  token: string,
  id: number,
  datos: { status: EstadoProyecto; cancelReason?: string; actualEndDate?: string },
) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/estado`, token, json("PATCH", datos));
}

/** Actividad que nace del proyecto: cliente y proyecto se heredan. */
export type PasoConActividad = "levantamiento" | "planos" | "cronologia" | "cierre";

export function crearActividadDeProyecto(
  token: string,
  id: number,
  datos: { titulo: string; responsableId: number; fecha?: string; indicaciones?: string; paso?: PasoConActividad; tipoClave?: string; sistema?: string },
) {
  return pedir<{ id: number }>(`operational-projects/${id}/activities`, token, {
    method: "POST",
    body: JSON.stringify(datos),
  });
}

/** Qué documentar en un paso, redactado por la IA para este proyecto (Adam, 18-12-2026). No crea nada. */
export function indicacionesDePaso(token: string, id: number, paso: PasoConActividad, nota?: string) {
  return pedir<{ titulo: string; indicaciones: string[]; conIa: boolean }>(
    `operational-projects/${id}/pasos/${paso}/indicaciones`,
    token,
    { method: "POST", body: JSON.stringify({ nota: nota?.trim() || null }) },
  );
}

export function agregarHito(token: string, id: number, datos: NuevoHito) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/hitos`, token, json("POST", datos));
}

export function actualizarHito(
  token: string,
  id: number,
  hitoId: number,
  datos: Partial<{
    name: string;
    description: string | null;
    orden: number;
    plannedDate: string | null;
    actualDate: string | null;
    responsableId: number | null;
    status: EstadoHito;
  }>,
) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/hitos/${hitoId}`, token, json("PATCH", datos));
}

export function borrarHito(token: string, id: number, hitoId: number) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/hitos/${hitoId}`, token, json("DELETE"));
}

export function agregarAlcance(token: string, id: number, datos: NuevoRenglonAlcance) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/alcance`, token, json("POST", datos));
}

export function actualizarAlcance(
  token: string,
  id: number,
  itemId: number,
  datos: Partial<{ kind: TipoAlcance; titulo: string; detalle: string | null; orden: number }>,
) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/alcance/${itemId}`, token, json("PATCH", datos));
}

export function borrarAlcance(token: string, id: number, itemId: number) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/alcance/${itemId}`, token, json("DELETE"));
}

/** Idempotente: cada bloque de la cotización trae su clave y no se duplica. */
export function importarAlcanceDeCotizacion(token: string, id: number) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/alcance/importar-cotizacion`, token, json("POST"));
}

export function agregarRequerimiento(token: string, id: number, datos: NuevoRequerimiento) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/requerimientos`, token, json("POST", datos));
}

export function actualizarRequerimiento(
  token: string,
  id: number,
  reqId: number,
  datos: Partial<{
    titulo: string;
    detalle: string | null;
    orden: number;
    responsableId: number | null;
    status: EstadoRequerimiento;
    dueDate: string | null;
  }>,
) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/requerimientos/${reqId}`, token, json("PATCH", datos));
}

export function borrarRequerimiento(token: string, id: number, reqId: number) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/requerimientos/${reqId}`, token, json("DELETE"));
}

export function agregarMiembro(token: string, id: number, datos: NuevoMiembro) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/equipo`, token, json("POST", datos));
}

/** Otro proyecto vivo donde ya está la persona que se quiere sumar (punto 3.10). */
export type OtroProyectoDePersona = {
  proyectoId: number;
  titulo: string;
  cliente: string | null;
  estado: string;
  /** Falta contra una API anterior. */
  inicioPlaneado?: string | null;
  finPlaneado: string | null;
  /** Sus fechas se cruzan con las de este proyecto; `null` si falta alguna fecha. Falta contra una API anterior. */
  seCruza?: boolean | null;
  actividadesAbiertas: number;
  /** Está en el equipo de aquel proyecto: de ahí sale si se le trae a este. */
  enEquipo?: boolean;
  /** Lleva aquel proyecto: no se le puede sacar de ahí. */
  esResponsable?: boolean;
  /** Días de jornada que se recorre aquel proyecto si sale; `null` si no tiene plan con qué calcularlo. */
  diasDeAtrasoSiSale: number | null;
};

export type OcupacionDePersona = {
  userId: number;
  ocupado: boolean;
  /** Traerla de otro proyecto solo lo hace quien lleva este, o dirección. Falta contra una API anterior. */
  puedesTraerla?: boolean;
  /** Cuántos de esos proyectos caen en las mismas fechas que este. Falta contra una API anterior. */
  cruces?: number;
  proyectos: OtroProyectoDePersona[];
};

/** En qué otros proyectos está una persona antes de sumarla a este. */
export function ocupacionDePersona(token: string, id: number, userId: number) {
  return pedir<OcupacionDePersona>(`proyectos/${id}/ocupacion/${userId}`, token);
}

export function actualizarMiembro(
  token: string,
  id: number,
  userId: number,
  datos: Partial<{ role: RolEquipo; notas: string | null }>,
) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/equipo/${userId}`, token, json("PATCH", datos));
}

export function quitarMiembro(token: string, id: number, userId: number) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/equipo/${userId}`, token, json("DELETE"));
}

/** Sube hasta 10 archivos del mismo tipo. `nombre` solo aplica cuando va uno. */
export function subirDocumentos(
  token: string,
  id: number,
  archivos: File[],
  datos: { kind: TipoDocumento; nombre?: string },
) {
  const cuerpo = new FormData();
  for (const archivo of archivos) cuerpo.append("files", archivo);
  cuerpo.append("kind", datos.kind);
  if (archivos.length === 1 && datos.nombre?.trim()) cuerpo.append("nombre", datos.nombre.trim());
  return pedir<ProyectoDetalle>(`proyectos/${id}/documentos`, token, { method: "POST", body: cuerpo });
}

export function borrarDocumento(token: string, id: number, docId: number) {
  return pedir<ProyectoDetalle>(`proyectos/${id}/documentos/${docId}`, token, json("DELETE"));
}

/** Etapas con su periodo encadenado y lo que ya tienen programado. No crea nada. */
export function obtenerProgramacion(token: string, id: number) {
  return pedir<PropuestaProgramacion>(`proyectos/${id}/programacion`, token);
}

/** Crea de una vez una actividad por etapa (o por etapa × sitio), cada una con su periodo. */
export function programarActividades(
  token: string,
  id: number,
  datos: { porSitio?: boolean; etapas: EtapaAProgramar[] },
) {
  return pedir<ResultadoProgramacion>(`proyectos/${id}/programar-actividades`, token, json("POST", datos));
}

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------

export function formatoMoneda(valor: number | null | undefined, moneda = "MXN"): string {
  if (valor == null || Number.isNaN(Number(valor))) return "—";
  try {
    return Number(valor).toLocaleString("es-MX", { style: "currency", currency: moneda || "MXN" });
  } catch {
    return `${Number(valor).toLocaleString("es-MX")} ${moneda}`;
  }
}

/**
 * Fecha de calendario. Las fechas del proyecto viajan como medianoche UTC («2026-09-20»):
 * formatearlas en la zona de México las corre un día hacia atrás, así que se leen en UTC.
 */
export function formatoFecha(valor?: string | null, conAnio = true): string {
  if (!valor) return "—";
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "—";
  return fecha.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    ...(conAnio ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** Instante real (subida de un documento): este sí va en la hora local. */
export function formatoFechaHora(valor?: string | null): string {
  if (!valor) return "—";
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "—";
  return fecha.toLocaleString("es-MX", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatoTamano(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Expediente: lo que vive dentro del proyecto (Adam, 13-12-2026)
// ---------------------------------------------------------------------------

export type CotizacionDelProyecto = {
  id: number;
  folio: string;
  asunto: string | null;
  status: string;
  aprobada: boolean;
  origen: boolean;
  ligada: boolean;
  /** `null` cuando quien mira no ve precios. */
  subtotal: number | null;
  total: number | null;
  currency: string;
  hechaPor: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Factura a cliente del proyecto. Los montos llegan en `null` cuando quien mira no ve precios. */
export type FacturaDelProyecto = {
  id: number;
  folio: string;
  status: string;
  emitida: boolean;
  timbrada: boolean;
  esAnticipo: boolean;
  fecha: string;
  /** Por qué es de este proyecto: ligada directo, por su cotización o por su actividad. */
  liga: "directa" | "cotizacion" | "actividad";
  total: number | null;
  pagado: number | null;
  saldo: number | null;
  currency: string;
};

/** Un paso del flujo completo del proyecto (punto 3.1). Lo calcula el servidor con lo que ya existe; no lleva montos. */
export type PasoFlujoProyecto = {
  clave: "prospecto" | "levantamiento" | "cotizacion" | "aprobacion" | "planos" | "cronologia" | "cierre";
  titulo: string;
  /** `saltado`: un paso posterior ya se hizo y de este no quedó registro. `no_aplica`: se abrió sin prospecto. */
  estado: "hecho" | "actual" | "pendiente" | "saltado" | "no_aplica";
  /** Qué lo prueba o qué falta, en una frase. */
  detalle: string;
  /** La pestaña del proyecto donde se resuelve. */
  pestana: string;
};

export type FlujoProyecto = {
  pasos: PasoFlujoProyecto[];
  /** El paso que toca; `null` cuando ya se cerró o se canceló. */
  actual: PasoFlujoProyecto["clave"] | null;
  /** Ya es un proyecto anterior (cerrado o cancelado). */
  anterior: boolean;
  cancelado: boolean;
};

export type ActividadDelDiseno = { id: number; titulo: string; estatus: string; horasPlan: number; horasReales: number };

export type ExpedienteProyecto = {
  proyectoId: number;
  /** Puede faltar contra una API que aún no lo manda. */
  flujo?: FlujoProyecto;
  cotizaciones: {
    delProyecto: CotizacionDelProyecto[];
    otrasDelCliente: CotizacionDelProyecto[];
    conversion: { total: number; aprobadas: number; rechazadas: number; abiertas: number; porcentaje: number | null };
  };
  disenos: {
    id: number; nombre: string; estado: string; cotizacionId: number | null; hechoPor: string | null; updatedAt: string;
    /** La actividad de la que sale el diseño, con su tiempo (3.16, 8.6). */
    actividad?: ActividadDelDiseno | null;
  }[];
  viaticos: {
    id: number;
    persona: string | null;
    categoria: string | null;
    motivo: string | null;
    estatus: string;
    actividad: string | null;
    montoSolicitado: number | null;
    montoAprobado: number | null;
    montoComprobado: number | null;
    fecha: string;
  }[];
  vehiculos: {
    id: number;
    vehicleId: number | null;
    vehiculo: string | null;
    placas: string | null;
    actividad: string | null;
    persona: string | null;
    estatus: string;
    desde: string | null;
    hasta: string | null;
    km: number | null;
  }[];
  /** Herramienta pedida para el proyecto (propósito) o para una de sus actividades. */
  herramientas: {
    id: number;
    herramienta: string;
    modelo: string;
    serie: string;
    persona: string | null;
    actividad: string | null;
    estatus: string;
    desde: string | null;
    devolucionEsperada: string | null;
    devuelta: string | null;
  }[];
  /** Quién trabajó cada día en las actividades del proyecto (sesiones de trabajo). Lo más reciente primero. */
  asistencias: {
    /** Día de la empresa, `AAAA-MM-DD`. */
    dia: string;
    userId: number;
    nombre: string;
    desde: string;
    /** `null` mientras sigue trabajando. */
    hasta: string | null;
    minutos: number;
    actividades: number;
    enCurso: boolean;
    /**
     * Entrada y salida del proyecto, aparte de la asistencia del día (punto 3.14). Opcionales: un servidor
     * anterior no los manda y el renglón se queda con `desde` y `hasta`.
     */
    /** Cuándo llegó al proyecto: marcó su llegada al sitio o, sin trayecto, inició su primera actividad. */
    llegada?: string;
    llegadaPor?: "trayecto" | "actividad";
    llegadaGps?: { lat: number; lng: number } | null;
    /** `null` mientras sigue en el proyecto. */
    salida?: string | null;
    minutosEnSitio?: number | null;
    /** Su jornada general de ese día (checadas). Sin checada, los dos en `null`. */
    jornada?: { entrada: string | null; salida: string | null };
  }[];
  /** Facturas a clientes del proyecto. `null` = quien mira no ve facturas: la sección no se pinta. */
  facturas: {
    filas: FacturaDelProyecto[];
    resumen: { emitidas: number; facturado: number | null; cobrado: number | null; porCobrar: number | null };
  } | null;
  gente: { userId: number; nombre: string; actividades: number; abiertas: number; horasPlan: number; horasReales: number }[];
  actividades: { total: number; campo: number; administrativas: number };
};

/** Manda una cotización a este proyecto: sale de la lista de borradores de Cotizaciones. */
export function ligarCotizacionAlProyecto(token: string, cotizacionId: number, proyectoId: number) {
  return pedir<{ id: number; destino: string | null; a: string | null }>(`cotizaciones/${cotizacionId}/destino`, token, {
    method: "POST",
    body: JSON.stringify({ destino: "PROYECTO", proyectoId }),
  });
}

export function obtenerExpediente(token: string, id: number) {
  return pedir<ExpedienteProyecto>(`proyectos/${id}/expediente`, token);
}

// ---------------------------------------------------------------------------
// Planeación por horas (cantidades, personas y jornada; holgura de ±10 % de fábrica, ajustable en Parámetros)
// ---------------------------------------------------------------------------

export type PartidaPlan = { concepto: string; cantidad: number; horasPorUnidad: number; horas?: number };

export type PlaneacionProyecto = {
  proyectoId: number;
  tienePlan: boolean;
  partidas: PartidaPlan[];
  sugeridas: PartidaPlan[];
  personas: number;
  jornada: number;
  /** Parámetros › Proyectos. Opcionales: una API anterior a la ola del 15-12 no los manda y rigen 8 h, 12 h y ±10 %. */
  jornadaNormal?: number;
  jornadaMaxima?: number;
  holguraPct?: number;
  diasPorSemana: number;
  turno: "DIA" | "NOCHE";
  foraneo: boolean;
  requiere: string[];
  horasPersona: number;
  horasPorPersona: number;
  diasDeTrabajo: number;
  semanasDeTrabajo: number;
  horasMinimas: number;
  horasMaximas: number;
  horasAsignadas: number;
  horasReales: number;
  /**
   * `SIN_HORAS`: hay plan y nadie ha trabajado todavía. `EN_CURSO`: el proyecto sigue y va dentro de sus
   * horas; se califica al cerrar o en cuanto se pasa. `usadoPct`: horas trabajadas contra las del plan
   * (falta contra una API anterior).
   */
  rendimiento: {
    estado: "EFICIENTE" | "EN_TIEMPO" | "DEFICIENTE" | "SIN_PLAN" | "SIN_HORAS" | "EN_CURSO";
    desviacionPct: number | null;
    usadoPct?: number;
  };
  /** Punto 3.11. `null` sin plan o con el proyecto cerrado; falta contra una API que aún no lo manda. */
  fechaEsperada?: FechaEsperadaProyecto | null;
  /** Punto 3.5. `null` sin plan; falta contra una API que aún no lo manda. */
  reparto?: RepartoPlan | null;
};

/** El plan repartido por persona: el parejo que propone el sistema o el ajuste de quien lleva el proyecto. */
export type RepartoPlan = {
  origen: "PAREJO" | "AJUSTADO";
  /** Días de trabajo estipulados; con cero no hay «por día». */
  dias: number;
  personas: Array<{
    userId: number;
    nombre: string;
    partidas: Array<{ concepto: string; cantidad: number; horas: number; porDia: number | null }>;
    horas: number;
    horasPorDia: number | null;
    pasaLaJornada: boolean;
  }>;
  partidas: Array<{ concepto: string; cantidad: number; repartido: number; falta: number }>;
  completo: boolean;
};

export type GuardarReparto = { parejo?: boolean; reparto?: Array<{ userId: number; concepto: string; cantidad: number }> };

/** La fecha en que se termina lo que falta, con la gente y la jornada de hoy, contra el fin planeado. */
export type FechaEsperadaProyecto = {
  estado: "EN_FECHA" | "SE_ALARGA" | "SE_ACORTA" | "SIN_FECHA" | "SIN_PENDIENTE";
  /** AAAA-MM-DD. */
  fecha: string | null;
  diasDeTrabajoRestantes: number;
  finPlaneado: string | null;
  /** Días naturales contra el fin planeado: positivo se alarga, negativo se acorta. */
  diferenciaDias: number | null;
  /** Gente de campo que hay hoy en el equipo (o la del plan si aún no hay nadie). */
  personas: number;
  personasDelPlan: number;
};

export type GuardarPlaneacion = {
  foraneo: boolean;
  turno: "DIA" | "NOCHE";
  horasPorDia: number;
  personas: number;
  diasPorSemana?: number;
  partidas: { concepto: string; cantidad: number; horasPorUnidad: number }[];
};

export function obtenerPlaneacion(token: string, id: number) {
  return pedir<PlaneacionProyecto>(`proyectos/${id}/planeacion`, token);
}

export function guardarPlaneacion(token: string, id: number, datos: GuardarPlaneacion) {
  return pedir<PlaneacionProyecto>(`proyectos/${id}/planeacion`, token, { method: "PUT", body: JSON.stringify(datos) });
}

/** Ajuste del plan por persona; `parejo: true` vuelve al reparto parejo. Devuelve la planeación ya recalculada. */
export function guardarReparto(token: string, id: number, datos: GuardarReparto) {
  return pedir<PlaneacionProyecto>(`proyectos/${id}/planeacion/reparto`, token, { method: "PUT", body: JSON.stringify(datos) });
}
