import type { AutoApprovalContext } from '../workflow/auto-approval.service.js';

/** Catálogo de eventos de dominio publicados en el bus interno. */
export const DOMAIN_EVENTS = {
  AUTO_APPROVAL_EVALUATE: 'workflow.auto_approval.evaluate',
  ENTITY_CREATED: 'entity.created',
  ENTITY_UPDATED: 'entity.updated',
  /** Alguien checó su salida de jornada él mismo, incluyendo salidas por cierre automático a las 23:30 o registradas por un jefe. */
  ATTENDANCE_CHECKOUT: 'attendance.checkout',
  /** Alguien abrió su jornada (entrada propia o registrada por un jefe). */
  ATTENDANCE_CHECKIN: 'attendance.checkin',
  /** Llegó una ubicación «de ahora» del teléfono de alguien en jornada (se guarde o no como punto del recorrido). */
  GPS_PUNTO: 'gps.punto',
  /** Terminó un tramo en transporte al que la persona sí llegó: su pasaje va a viáticos. */
  TRASLADO_PASAJE: 'traslado.pasaje',
  /** El cliente firmó la cotización por su enlace: la venta sigue sola (proyecto). */
  COTIZACION_FIRMADA: 'cotizacion.firmada',
} as const;

export type CotizacionFirmada = { cotizacionId: number; companyId: number; autorId: number };

export type DomainEventName = (typeof DOMAIN_EVENTS)[keyof typeof DOMAIN_EVENTS];

export type EntityLifecyclePayload = {
  entityType: string;
  entityId: number;
  companyId?: number | null;
  userId?: number;
  action: 'created' | 'updated' | 'deleted';
  payload?: Record<string, unknown>;
};

export type SalidaDeJornada = {
  userId: number;
  companyId: number;
  /** Hora de la salida registrada. */
  at: Date;
  automatica?: boolean;
  porJefe?: boolean;
};

export type EntradaDeJornada = {
  userId: number;
  companyId: number;
  /** Hora de la entrada registrada. */
  at: Date;
};

export type DomainEventPayloads = {
  [DOMAIN_EVENTS.AUTO_APPROVAL_EVALUATE]: AutoApprovalContext;
  [DOMAIN_EVENTS.ENTITY_CREATED]: EntityLifecyclePayload;
  [DOMAIN_EVENTS.ENTITY_UPDATED]: EntityLifecyclePayload;
  [DOMAIN_EVENTS.ATTENDANCE_CHECKOUT]: SalidaDeJornada;
  [DOMAIN_EVENTS.ATTENDANCE_CHECKIN]: EntradaDeJornada;
};

export type DomainEventHandler<T = unknown> = (payload: T) => void | Promise<void>;
export type PuntoDeGps = {
  userId: number;
  companyId: number;
  lat: number;
  lng: number;
  /** Hora en que el teléfono midió el punto. */
  at: Date;
};

export type PasajeDeTraslado = {
  trayectoId: number;
  userId: number;
  companyId: number;
  activityId: number;
  tipo: 'IDA' | 'REGRESO';
  monto: number;
  /** google | tarifa | aproximado */
  fuente: string;
  abordajes: number;
};
