/**
 * Reglas del vigilante: cosas que SIEMPRE deben ser ciertas en los datos.
 *
 * Cada regla es un renglón: qué debe cumplirse, de qué tipo de registro habla y una consulta de SOLO LECTURA que
 * devuelve los `id` que la rompen. El vigilante las corre, cuenta y enseña; NO corrige nada. Corregir es otra etapa
 * (solo 6 de las 39 reglas admiten arreglo automático seguro, y cada una con su visto bueno).
 *
 * Los números (R3, R5…) son los del catálogo aprobado el 28-11-2026 (`revision-1-verificacion.md`). Aquí están las
 * primeras once, las que se pudieron comprobar contra producción en solo lectura ese día. El resto del catálogo está
 * en `reglas-vigilante-2.ts`. Una regla nueva entra igual: una fila más, con su consulta probada antes.
 *
 * REGLAS PARA ESCRIBIR UNA CONSULTA
 *   - Solo `SELECT`, texto fijo (sin datos de nadie pegados), una columna `id`, con `LIMIT` (lo pone el servicio).
 *   - Debe apoyarse en índices o en tablas chicas: corre con tope de tiempo y, si lo pasa, la regla sale «sin dato».
 *   - Nombres de tabla y columna tal cual en Postgres (`"Activity"`, `cotizaciones`).
 */
import type { ClaveTipo } from '../registros/tipos-registro.js';
import { REGLAS_VIGILANTE_2 } from './reglas-vigilante-2.js';

export type ReglaVigilante = {
  /** Número del catálogo (`R3`); con letra cuando una regla se parte en varias consultas (`R26a`). */
  id: string;
  area: 'actividades' | 'asistencia' | 'ventas' | 'personal' | 'almacen' | 'dinero' | 'vehiculos';
  /** Lo que debe ser cierto, en una línea y en español sencillo. */
  debe: string;
  /** A qué tipo de registro apuntan los `id` que devuelve (para abrirlos). */
  tipo: ClaveTipo | null;
  /** `SELECT … AS id` sin `LIMIT`. Devuelve una fila por registro que rompe la regla. */
  sql: string;
  /** Si se rompe, ¿alguien debe verlo hoy? */
  importante: boolean;
  /** ¿Admite arreglo automático seguro algún día? (Solo informativo: hoy nadie arregla.) */
  arregloSeguro: boolean;
  /**
   * `true` si la consulta solo mira una VENTANA DE TIEMPO QUE SE MUEVE (p. ej. `timestamp > now() - interval '60 days'`):
   * un registro roto que nadie corrige envejece, sale de la ventana y deja de aparecer sin estar arreglado. Los hallazgos
   * guardados de una regla así no se cierran por ausencia (ver `hallazgos-vigilante.ts`). NO es para los márgenes de
   * gracia (`createdAt < now() - interval '10 minutes'`): ahí el registro roto sigue saliendo mientras siga roto.
   */
  ventanaMovil?: boolean;
};

const ABIERTAS = `('Pendiente','Asignada','En Proceso','Rechazada')`;

/** La primera tanda. La lista completa que corre el vigilante es `REGLAS_VIGILANTE` (al final del archivo). */
const REGLAS_VIGILANTE_1: readonly ReglaVigilante[] = [
  {
    id: 'R3', area: 'actividades', tipo: 'Activity', importante: false, arregloSeguro: true,
    debe: 'Toda actividad Finalizada tiene su fecha de finalización.',
    sql: `SELECT id, "companyId" FROM "Activity" WHERE "deletedAt" IS NULL AND estatus = 'Finalizada' AND "fechaFinalizacion" IS NULL`,
  },
  {
    id: 'R5', area: 'actividades', tipo: 'Activity', importante: true, arregloSeguro: false,
    debe: 'El folio de actividad (AN) no se repite dentro de una empresa.',
    sql: `SELECT min(id) AS id, "companyId" FROM "Activity" GROUP BY "companyId", "anNumber" HAVING count(*) > 1`,
  },
  {
    id: 'R6', area: 'actividades', tipo: 'Activity', importante: false, arregloSeguro: true,
    debe: 'El responsable de una actividad abierta es también su líder vigente en el equipo.',
    sql: `SELECT a.id, a."companyId" FROM "Activity" a WHERE a."deletedAt" IS NULL AND a.estatus IN ('Pendiente','Asignada','En Proceso','Rechazada','Por Validar') AND NOT EXISTS (SELECT 1 FROM activity_assignees s WHERE s."activityId" = a.id AND s."userId" = a."responsableId" AND s.rol = 'LEAD' AND s."retiradoAt" IS NULL)`,
  },
  {
    id: 'R13', area: 'asistencia', tipo: null, importante: true, arregloSeguro: false, ventanaMovil: true,
    debe: 'La salida de un día no es anterior a su entrada.',
    sql: `SELECT s.id, s."companyId" FROM "Attendance" e JOIN "Attendance" s ON s."companyId" = e."companyId" AND s."userId" = e."userId" AND s."workDate" = e."workDate" AND s.type = 'salida' WHERE e.type = 'entrada' AND s.timestamp < e.timestamp AND e.timestamp > now() - interval '60 days'`,
  },
  {
    id: 'R34', area: 'ventas', tipo: 'ServiceClient', importante: false, arregloSeguro: false,
    debe: 'Un cliente activo no está repetido en el padrón con el mismo nombre.',
    sql: `SELECT min(id) AS id, "companyId" FROM service_clients WHERE "isActive" = true GROUP BY "companyId", lower(regexp_replace(trim(name), ' +', ' ', 'g')) HAVING count(*) > 1`,
  },
  {
    id: 'R7', area: 'actividades', tipo: 'Activity', importante: true, arregloSeguro: false,
    debe: 'Ninguna actividad abierta tiene un responsable dado de baja.',
    sql: `SELECT a.id, a."companyId" FROM "Activity" a JOIN "User" u ON u.id = a."responsableId" WHERE a."deletedAt" IS NULL AND a.estatus IN ('Pendiente','Asignada','En Proceso','Rechazada','Por Validar') AND u."isActive" = false`,
  },
  {
    id: 'R8', area: 'actividades', tipo: 'Activity', importante: false, arregloSeguro: false,
    debe: 'Toda actividad abierta tiene tiempo estimado, tiempo estándar y fecha de entrega.',
    sql: `SELECT id, "companyId" FROM "Activity" WHERE "deletedAt" IS NULL AND estatus IN ${ABIERTAS} AND ("tiempoEstimadoMin" IS NULL OR "tiempoEstandarMin" IS NULL OR ("fechaEntregaEsperada" IS NULL AND "fechaMaxima" IS NULL AND "periodoFin" IS NULL))`,
  },
  {
    id: 'R11', area: 'asistencia', tipo: null, importante: true, arregloSeguro: true,
    debe: 'Nadie tiene una jornada abierta de antes de ayer (la de ayer puede ser un turno de noche que sigue en curso).',
    // Un turno de noche entra de noche y sigue abierto hasta la mañana siguiente: solo se marca lo abierto de antes de ayer.
    sql: `SELECT id, "companyId" FROM "AttendanceDay" WHERE "isOpen" = true AND date < ((now() AT TIME ZONE 'America/Mexico_City')::date - 1)`,
  },
  {
    id: 'R24', area: 'ventas', tipo: 'Cotizacion', importante: false, arregloSeguro: true,
    debe: 'Una cotización enviada cuyo último día de vigencia ya terminó queda Vencida.',
    // «Válida hasta el 18» incluye todo el 18 en México: se compara el día, no el instante (igual que `vigenciaTerminada`).
    sql: `SELECT id, "companyId" FROM cotizaciones WHERE "deletedAt" IS NULL AND status = 'SENT' AND "validUntil"::date < (now() AT TIME ZONE 'America/Mexico_City')::date`,
  },
  {
    id: 'R36', area: 'personal', tipo: 'User', importante: true, arregloSeguro: true,
    debe: 'Activo y estado de RH de una persona dicen lo mismo (Baja = inactivo).',
    sql: `SELECT id FROM "User" WHERE ("isActive" = false AND coalesce("estadoRRHH", 'Activo') <> 'Baja') OR ("isActive" = true AND "estadoRRHH" = 'Baja')`,
  },
  {
    id: 'R38', area: 'personal', tipo: 'User', importante: true, arregloSeguro: false,
    debe: 'Nadie es su propio jefe.',
    sql: `SELECT id FROM "User" WHERE "managerId" = id`,
  },
];

export const REGLAS_VIGILANTE: readonly ReglaVigilante[] = [...REGLAS_VIGILANTE_1, ...REGLAS_VIGILANTE_2];

/** Lo único que puede traer una consulta del vigilante. Se comprueba en una prueba y antes de correrla. */
export function esConsultaSegura(sql: string): boolean {
  const texto = sql.trim();
  if (!/^select\s/i.test(texto)) return false;
  if (/;|--|\/\*/.test(texto)) return false;
  if (/\b(insert|update|delete|drop|alter|truncate|grant|revoke|create|copy|call|do|vacuum|set|lock|into)\b/i.test(texto)) return false;
  if (/\blimit\b/i.test(texto)) return false; // el LIMIT lo pone el servicio
  return true;
}
