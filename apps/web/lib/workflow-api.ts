/**
 * NEXARA · Workflow / Aprobaciones — cliente API
 * ----------------------------------------------
 * Consume `apps/api/src/workflow/workflow.controller.ts`.
 * Usado por `/erp/approvals` (bandeja unificada de aprobaciones).
 */
import { buildApiUrl } from "@/lib/api-base";

export type WorkflowStepRow = {
  id: number;
  stepNumber: number;
  name: string;
  description?: string | null;
  approverRoleId?: number | null;
  approverUserId?: number | null;
  approverRole?: { nombre: string } | null;
  approverUser?: { nombre: string } | null;
};

export type WorkflowApprovalRow = {
  id: number;
  stepId: number;
  status: "PENDING" | "APPROVED" | "REJECTED";
  comments?: string | null;
  decidedById?: number | null;
  decidedAt?: string | null;
  createdAt: string;
  step?: WorkflowStepRow;
  decidedBy?: { id: number; nombre: string } | null;
  /** Si decidió un delegado: a nombre de quién (API v2, «Cuando no esté»). `null` cuando decidió por sí mismo. */
  enNombreDe?: { id: number; nombre: string } | null;
  enNombreDeId?: number | null;
  delegacionId?: number | null;
};

export type WorkflowInstanceRow = {
  id: number;
  entityId: number;
  entityType: string;
  currentStep: number;
  isComplete: boolean;
  isCancelled: boolean;
  startedAt: string;
  completedAt?: string | null;
  workflow: {
    name: string;
    entityType: string;
    steps?: WorkflowStepRow[];
  };
  startedBy?: { id: number; nombre: string; role?: { nombre: string } | null } | null;
  approvals?: WorkflowApprovalRow[];
};

/**
 * Approval pendiente con su instancia + cadena completa de pasos.
 * Estructura devuelta por `GET /workflow/my-pending` (versión enriquecida).
 */
export type PendingApproval = WorkflowApprovalRow & {
  instance: WorkflowInstanceRow;
  /** De qué es y de cuánto (el API lo arma por tipo de entidad). Ausente en API antiguos. */
  resumen?: ApprovalSummary | null;
  /** Si le llega por una delegación: a quién cubre y hasta cuándo. `null` (o ausente en API antiguos) = le toca por sí mismo. */
  delegadoDe?: { id: number; nombre: string; delegacionId: number; hasta: string } | null;
};

/** Resumen legible de lo que se aprueba: título, segunda línea e importe. */
export type ApprovalSummary = {
  titulo: string;
  detalle: string | null;
  /** `null` cuando el tipo no tiene importe (p. ej. cierre de actividad). */
  monto: number | null;
  moneda: string;
};

const apiFetch = async (path: string, token: string, init: RequestInit = {}) => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...((init.headers as Record<string, string>) || {}),
  };
  if (init.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(buildApiUrl(path), { ...init, headers });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      if (text) {
        try {
          const json = JSON.parse(text);
          message = json?.message ? (Array.isArray(json.message) ? json.message.join(", ") : String(json.message)) : text;
        } catch {
          message = text;
        }
      }
    } catch {
      // ignore parsing errors
    }
    throw new Error(message);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
};

/** Aprobaciones pendientes para el usuario logged-in. */
export const listMyPendingApprovals = async (token: string): Promise<PendingApproval[]> => {
  const data = await apiFetch("workflow/my-pending", token, { method: "GET" });
  return Array.isArray(data) ? (data as PendingApproval[]) : [];
};

/** Decide (aprobar/rechazar) un approval específico. */
export const decideApproval = async (
  token: string,
  approvalId: number,
  decision: "APPROVED" | "REJECTED",
  comments?: string,
): Promise<{ decided: boolean; complete?: boolean; cancelled?: boolean; nextStep?: number; enNombreDe?: { id: number; nombre: string } }> => {
  return apiFetch(`workflow/approvals/${approvalId}/decide`, token, {
    method: "POST",
    body: JSON.stringify({ decision, comments }),
  });
};

/** Obtiene una instancia completa (cadena + decisores). */
export const getWorkflowInstance = async (token: string, instanceId: number): Promise<WorkflowInstanceRow> => {
  return apiFetch(`workflow/instances/${instanceId}`, token, { method: "GET" });
};

/** Lista todas las instancias asociadas a una entidad concreta. */
export const listWorkflowInstancesForEntity = async (
  token: string,
  entityType: string,
  entityId: number,
): Promise<WorkflowInstanceRow[]> => {
  const data = await apiFetch(`workflow/entity/${encodeURIComponent(entityType)}/${entityId}`, token, { method: "GET" });
  return Array.isArray(data) ? (data as WorkflowInstanceRow[]) : [];
};

/* ──────────────────────────────────────────────────────────────────────
 *  Helpers de presentación
 * ────────────────────────────────────────────────────────────────────── */

const ENTITY_TYPE_LABEL: Record<string, string> = {
  PURCHASE_ORDER: "Compra",
  EXPENSE: "Gasto",
  VIATIC: "Viáticos",
  VIATICS: "Viáticos",
  QUOTE: "Cotización",
  COTIZACION: "Cotización",
  COTIZACION_MONTO: "Cotización (por monto)",
  DISCOUNT: "Descuento",
  HIRING: "Contratación",
  VACATION: "Vacaciones",
  CONTRACT: "Contrato",
  PROJECT: "Proyecto",
};

export const labelForEntityType = (entityType: string): string => {
  const upper = (entityType || "").toUpperCase();
  return ENTITY_TYPE_LABEL[upper] || entityType.charAt(0).toUpperCase() + entityType.slice(1).toLowerCase();
};

/** Normaliza un nombre de aprobador desde step (rol o usuario). */
export const stepApproverLabel = (step?: WorkflowStepRow | null): string => {
  if (!step) return "—";
  if (step.approverUser?.nombre) return step.approverUser.nombre;
  if (step.approverRole?.nombre) return step.approverRole.nombre;
  return step.name || "Aprobador";
};

const formatDateShort = (iso?: string | null): string | undefined => {
  if (!iso) return undefined;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return undefined;
    const today = new Date();
    const isSameDay =
      d.getFullYear() === today.getFullYear() &&
      d.getMonth() === today.getMonth() &&
      d.getDate() === today.getDate();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const isYesterday =
      d.getFullYear() === yesterday.getFullYear() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getDate() === yesterday.getDate();
    const time = d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
    if (isSameDay) return `Hoy ${time}`;
    if (isYesterday) return `Ayer ${time}`;
    return d.toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  } catch {
    return undefined;
  }
};

export type ApprovalChainStep = {
  rol: string;
  estado: "Aprobado" | "Pendiente" | "En espera" | "Rechazado";
  quien?: string;
  fecha?: string;
  isCurrent: boolean;
};

/** Genera la cadena visual (todos los pasos) a partir de la instancia. */
export const buildApprovalChain = (instance: WorkflowInstanceRow, currentApprovalId?: number): ApprovalChainStep[] => {
  const allSteps = instance.workflow?.steps ?? [];
  const approvalsByStepId = new Map<number, WorkflowApprovalRow>();
  for (const a of instance.approvals ?? []) {
    approvalsByStepId.set(a.stepId, a);
  }
  return allSteps.map((step) => {
    const approval = approvalsByStepId.get(step.id);
    const decidedDate = formatDateShort(approval?.decidedAt);
    let estado: ApprovalChainStep["estado"];
    if (approval?.status === "APPROVED") estado = "Aprobado";
    else if (approval?.status === "REJECTED") estado = "Rechazado";
    else if (approval?.status === "PENDING") estado = "Pendiente";
    else estado = "En espera";

    return {
      rol: stepApproverLabel(step),
      estado,
      quien: approval?.decidedBy?.nombre,
      fecha: decidedDate,
      isCurrent: approval?.id === currentApprovalId,
    };
  });
};

export const formatRequestedAt = (iso?: string | null): string => formatDateShort(iso) || "—";

/** Ruta del panel para abrir la entidad asociada a una aprobación. */
export function entityApprovalHref(entityType: string, entityId: number): string | null {
  const t = (entityType || "").toUpperCase();
  switch (t) {
    case "PURCHASE_ORDER":
      return `/erp/procurement?tab=orders&id=${entityId}`;
    case "PURCHASE_REQUISITION":
    case "REQUISITION":
      return `/erp/procurement?tab=requisitions&id=${entityId}`;
    case "EXPENSE":
      return `/erp/finance/expenses?highlight=${entityId}`;
    case "VIATIC":
    case "VIATICS":
      return `/erp/finance/viatics?highlight=${entityId}`;
    case "QUOTE":
    case "COTIZACION":
    case "COTIZACION_MONTO":
      // Core ya tiene la cotización en /erp: el CEO la abre desde su bandeja para revisar costo y margen.
      return `/erp/cotizaciones/${entityId}`;
    case "PROJECT":
    case "SALES_PROJECT":
      return `/crm/projects/${entityId}`;
    case "OPPORTUNITY":
      return `/crm/opportunities/${entityId}`;
    case "HIRING":
      return `/ops/recruiting`;
    case "CONTRACT":
    case "MAINTENANCE_CONTRACT":
      return `/ops/maintenance/contracts`;
    default:
      return null;
  }
}

/* ─── «Cuando no esté»: delegación de aprobaciones (API v2) ─────────────────────────────────────────── */

export type EstadoDelegacion = "programada" | "vigente" | "vencida" | "cancelada";

export type Delegacion = {
  id: number;
  delegador: { id: number; nombre: string };
  delegado: { id: number; nombre: string };
  /** Días de México, AAAA-MM-DD, ambos inclusive. */
  desde: string;
  hasta: string;
  motivo: string;
  estado: EstadoDelegacion;
  canceladaAt: string | null;
  canceladaPorId: number | null;
  creadaAt: string;
};

export type MisDelegaciones = { hoy: string; dadas: Delegacion[]; recibidas: Delegacion[] };

/** Mis delegaciones: las que di y las que me dieron. Con `historial` también lo vencido o cancelado de 90 días. */
export const listarMisDelegaciones = async (token: string, historial = false): Promise<MisDelegaciones> => {
  const data = (await apiFetch(`workflow/delegaciones/mias${historial ? "?historial=1" : ""}`, token, { method: "GET" })) as Partial<MisDelegaciones> | null;
  return { hoy: data?.hoy ?? "", dadas: data?.dadas ?? [], recibidas: data?.recibidas ?? [] };
};

/** A quién le puedo ceder mis aprobaciones: solo personas activas que sí pueden aprobar (sin mí), ya ordenadas. */
export const listarCandidatosDelegacion = async (token: string): Promise<Array<{ id: number; nombre: string | null }>> => {
  const data = await apiFetch("workflow/delegaciones/candidatos", token, { method: "GET" });
  return Array.isArray(data) ? data : [];
};

/** Cede mis aprobaciones a `delegadoId` entre dos días. Repetir lo mismo devuelve la que ya existe (doble toque). */
export const crearDelegacion = async (
  token: string,
  cuerpo: { delegadoId: number; desde: string; hasta: string; motivo: string },
): Promise<Delegacion> => {
  return apiFetch("workflow/delegaciones", token, { method: "POST", body: JSON.stringify(cuerpo) });
};

/** Cancela una delegación (quien la dio, quien la recibió o la dirección). */
export const cancelarDelegacion = async (token: string, id: number): Promise<Delegacion> => {
  return apiFetch(`workflow/delegaciones/${id}/cancelar`, token, { method: "POST" });
};

/* ─── «Tu firma»: lo que decidí, por semana (API v2) ────────────────────────────────────────────────── */

export type SemanaDeFirma = {
  /** El lunes de la semana (AAAA-MM-DD) y su domingo. */
  semana: string;
  hasta: string;
  aprobadas: number;
  rechazadas: number;
  montoAprobado: number;
  montoRechazado: number;
  sinMonto: number;
  otraMoneda: number;
  enNombreDe: number;
  personasDestrabadas: number;
  esperaPromedioHoras: number | null;
};

export type MiFirma = {
  desde: string;
  hasta: string;
  /** Hoy solo `["workflow"]`: lo aprobado por rutas directas (gastos, viáticos…) todavía no entra. */
  fuentes: string[];
  truncado: boolean;
  semanas: SemanaDeFirma[];
  totales: Omit<SemanaDeFirma, "semana" | "hasta"> & { semana?: string; hasta?: string };
};

export const cargarMiFirma = async (token: string, rango?: { desde?: string; hasta?: string }): Promise<MiFirma> => {
  const q = new URLSearchParams();
  if (rango?.desde) q.set("desde", rango.desde);
  if (rango?.hasta) q.set("hasta", rango.hasta);
  return apiFetch(`workflow/mi-firma${q.toString() ? `?${q.toString()}` : ""}`, token, { method: "GET" });
};
