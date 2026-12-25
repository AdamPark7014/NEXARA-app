/**
 * Asignar sin solicitud: qué puede asignar quien mira, a quién y a qué actividad (Adam, 25-12-2026). La regla vive en
 * `apps/api/src/asignaciones`; aquí solo se consume, igual para vehículo, viático, herramienta y material.
 */
import { apiRequest, parseResponseJson } from "@/lib/api-base";

export type PuedeAsignar = { vehiculo: boolean; viatico: boolean; herramienta: boolean; material: boolean };
export type PersonaAsignable = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };
export type ActividadAsignable = { id: number; folio: string; titulo: string; fecha: string | null; de: string | null; proyectoId: number | null };
export type OpcionesAsignar = { puede: PuedeAsignar; personas: PersonaAsignable[] };

export const NADA_QUE_ASIGNAR: PuedeAsignar = { vehiculo: false, viatico: false, herramienta: false, material: false };

export async function leerRespuesta<T>(res: Response, fallo: string): Promise<T> {
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    const msg = Array.isArray(j?.message) ? j.message.join(", ") : j?.message;
    throw Object.assign(new Error(typeof msg === "string" && msg ? msg : fallo), { status: res.status });
  }
  return (await parseResponseJson<T>(res)) as T;
}

export async function fetchOpcionesAsignar(): Promise<OpcionesAsignar> {
  const r = await leerRespuesta<OpcionesAsignar>(await apiRequest("asignaciones/opciones"), "No se pudo cargar el personal");
  return { puede: r?.puede ?? NADA_QUE_ASIGNAR, personas: r?.personas ?? [] };
}

export async function fetchActividadesDe(usuarioId: number): Promise<ActividadAsignable[]> {
  const r = await leerRespuesta<ActividadAsignable[]>(
    await apiRequest(`asignaciones/personas/${usuarioId}/actividades`),
    "No se pudieron cargar sus actividades",
  );
  return Array.isArray(r) ? r : [];
}
