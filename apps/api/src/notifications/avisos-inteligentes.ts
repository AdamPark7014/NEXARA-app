/**
 * Avisos inteligentes (Adam, 11-12-2026: «que sean notificaciones inteligentes… como las de Instagram, que en cuanto
 * respondes se quita… que solo muestre lo que no se ha hecho aún»).
 *
 * Dos reglas para toda la plataforma, sin depender de que cada módulo se acuerde:
 * 1. Lo meramente informativo no se genera para nadie (antes era opcional con «solo resumen»). La campanita queda
 *    para lo que pide algo: algo asignado, atrasado, por revisar o rechazado.
 * 2. Cuando llega el aviso que resuelve algo (se revisó la evidencia, se envió la cotización, ya arrancó la
 *    actividad, ya checó entrada), se borran los avisos pendientes de esa misma cosa, a todas las personas.
 *
 * Módulo puro (sin Nest ni Prisma).
 */
import { TIPOS_INFORMATIVOS } from './notification-noise.js';

/** Categorías que siempre llegan aunque su tipo parezca informativo (el propio resumen). */
const CATEGORIAS_SIEMPRE = new Set(['resumen-ceo']);

export type AvisoBasico = { type: unknown; priority?: string | null; category?: string | null };

/**
 * De los informativos del modo «solo resumen», estos sí piden algo a quien los recibe y se quedan:
 * evidencia por revisar (el revisor tiene que revisarla) y cotización que te pasaron (tienes que continuarla).
 */
const PIDEN_ALGO = new Set(['EVIDENCE_SUBMITTED', 'QUOTE_ASSIGNED']);

/** ¿Este aviso no se genera? Lo urgente y lo que pide algo sigue llegando. */
export function avisoSobra(aviso: AvisoBasico): boolean {
  if (aviso.priority === 'high') return false;
  if (aviso.category && CATEGORIAS_SIEMPRE.has(aviso.category)) return false;
  const tipo = String(aviso.type);
  return TIPOS_INFORMATIVOS.has(tipo) && !PIDEN_ALGO.has(tipo);
}

const PENDIENTES_RH: readonly string[] = [
  'RH_CAMBIO_PUESTO_PENDIENTE',
  'RH_CAMBIO_JEFE_PENDIENTE',
  'RH_AJUSTE_SUELDO_PENDIENTE',
  'RH_VACACIONES_PENDIENTE',
  'RH_PERMISO_PENDIENTE',
  'RH_SOLICITUD_ESCALADA',
];

/**
 * Qué avisos pendientes quita cada aviso de «ya quedó», sobre la misma cosa (`entityType` + `relatedEntityId`).
 * Solo se listan pares que de verdad comparten entidad (verificado en `notification-hierarchy.service.ts` y
 * `notifications.service.ts`).
 */
export const RESUELVE: Readonly<Record<string, readonly string[]>> = {
  // Evidencias: en cuanto alguien revisa, el «por revisar» desaparece para todos los revisores.
  EVIDENCE_APPROVED: ['EVIDENCE_SUBMITTED'],
  EVIDENCE_REJECTED: ['EVIDENCE_SUBMITTED'],
  EVIDENCE_RESUBMIT_REQUESTED: ['EVIDENCE_SUBMITTED'],
  // Al volver a mandar evidencia, el rechazo anterior ya no es pendiente de quien la hizo.
  EVIDENCE_SUBMITTED: ['EVIDENCE_REJECTED', 'EVIDENCE_RESUBMIT_REQUESTED'],
  // Actividad: arrancó o terminó → ya no es «nueva» ni «por cerrar».
  ACTIVITY_STARTED: ['ACTIVITY_ASSIGNED'],
  ACTIVITY_COMPLETED: ['ACTIVITY_ASSIGNED', 'ACTIVITY_STARTED'],
  ACTIVITY_APPROVED: ['ACTIVITY_ASSIGNED', 'EVIDENCE_SUBMITTED'],
  // Cotización: salió, se firmó o la rechazaron → ya no está por vencer ni vencida sin enviar.
  QUOTE_SENT: ['QUOTE_EXPIRING', 'QUOTE_EXPIRED'],
  QUOTE_SIGNED: ['QUOTE_EXPIRING', 'QUOTE_EXPIRED', 'QUOTE_SENT'],
  QUOTE_REJECTED: ['QUOTE_EXPIRING', 'QUOTE_EXPIRED', 'QUOTE_SENT'],
  // Viáticos, herramientas y vehículos: la decisión quita la solicitud de la bandeja de quien decide.
  VIATICO_APPROVED: ['VIATICO_ASSIGNED'],
  VIATICO_REJECTED: ['VIATICO_ASSIGNED'],
  TOOL_APPROVED: ['TOOL_REQUESTED'],
  TOOL_REJECTED: ['TOOL_REQUESTED'],
  MATERIAL_APPROVED: ['MATERIAL_REQUESTED'],
  MATERIAL_REJECTED: ['MATERIAL_REQUESTED'],
  TOOL_RENEWAL_APPROVED: ['TOOL_RENEWAL_REQUESTED'],
  TOOL_RENEWAL_REJECTED: ['TOOL_RENEWAL_REQUESTED'],
  // Pasó al siguiente: la solicitud ya no es pendiente de quien firmó.
  VEHICLE_REQUEST_NEXT_STEP: ['VEHICLE_DELIVERY_REQUESTED'],
  VEHICLE_DELIVERY_APPROVED: ['VEHICLE_DELIVERY_REQUESTED', 'VEHICLE_REQUEST_NEXT_STEP'],
  VEHICLE_DELIVERY_REJECTED: ['VEHICLE_DELIVERY_REQUESTED', 'VEHICLE_REQUEST_NEXT_STEP'],
  // Un gasto por autorizar se avisa como aprobación pendiente (`notifyExpenseRequested`).
  EXPENSE_APPROVED: ['WORKFLOW_PENDING'],
  EXPENSE_REJECTED: ['WORKFLOW_PENDING'],
  PURCHASE_REQUISITION_APPROVED: ['PURCHASE_REQUISITION_CREATED'],
  PURCHASE_REQUISITION_REJECTED: ['PURCHASE_REQUISITION_CREATED'],
  PURCHASE_ORDER_APPROVED: ['PURCHASE_ORDER_CREATED'],
  PURCHASE_ORDER_REJECTED: ['PURCHASE_ORDER_CREATED'],
  RH_SOLICITUD_APROBADA: PENDIENTES_RH,
  RH_SOLICITUD_RECHAZADA: PENDIENTES_RH,
  // Escribió su versión, o ya se decidió: deja de pedírsela.
  INCIDENCIA_VERSION_RECIBIDA: ['INCIDENCIA_VERSION_PEDIDA'],
  INCIDENCIA_RESUELTA: ['INCIDENCIA_VERSION_PEDIDA', 'INCIDENCIA_VERSION_RECIBIDA'],
  BAJA_APROBADA: ['BAJA_PENDIENTE'],
  BAJA_RECHAZADA: ['BAJA_PENDIENTE'],
  VEHICLE_RENEWAL_APPROVED: ['VEHICLE_RENEWAL_REQUESTED'],
  VEHICLE_RENEWAL_REJECTED: ['VEHICLE_RENEWAL_REQUESTED'],
};

/** Los tipos pendientes que quita este aviso, o [] si no resuelve nada. */
export function pendientesQueResuelve(type: unknown): readonly string[] {
  return RESUELVE[String(type)] ?? [];
}

/**
 * Título del aviso de asignación (Adam, 11-12: «que diga Salvador Hernández se autoasignó el traslado a oficina»).
 * `quienAsigna` y `asignado` ya vienen como nombre legible.
 */
export function tituloAsignacion(p: {
  quienAsigna: string;
  asignado: string;
  actividad: string;
  autoasignada: boolean;
}): string {
  return p.autoasignada
    ? `${p.asignado} se autoasignó ${p.actividad}`
    : `${p.quienAsigna} le asignó ${p.actividad} a ${p.asignado}`;
}

/** Texto para la persona asignada. */
export function mensajeAsignacionParaAsignado(p: { quienAsigna: string; autoasignada: boolean }): string {
  return p.autoasignada ? 'Te la autoasignaste' : `${p.quienAsigna} te la asignó`;
}
