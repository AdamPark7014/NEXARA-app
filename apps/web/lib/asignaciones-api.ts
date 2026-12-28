/**
 * Asignar sin solicitud: qué puede asignar quien mira, a quién y a qué actividad (Adam, 25-12-2026). La regla vive en
 * `apps/api/src/asignaciones`; aquí solo se consume, igual para vehículo, viático, herramienta y material.
 */
import { apiRequest, parseResponseJson } from "@/lib/api-base";

export type PuedeAsignar = { vehiculo: boolean; viatico: boolean; herramienta: boolean; material: boolean };
export type PersonaAsignable = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };
export type ActividadAsignable = { id: number; folio: string; titulo: string; fecha: string | null; de: string | null; proyectoId: number | null; responsable?: string | null; terminada?: boolean };
/** `solicitarA`: a quién se le pide la actividad que falta (Adam, 28-12-2026). */
export type OpcionesAsignar = { puede: PuedeAsignar; personas: PersonaAsignable[]; solicitarA?: { id: number; nombre: string } | null };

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
  return { puede: r?.puede ?? NADA_QUE_ASIGNAR, personas: r?.personas ?? [], solicitarA: r?.solicitarA ?? null };
}

/** Para ligar un viático o un vehículo. La API decide si busca entre todas o solo entre las de quien pregunta. */
export async function buscarActividades(buscar: string, terminadas: boolean): Promise<ActividadAsignable[]> {
  const q = new URLSearchParams();
  if (buscar.trim()) q.set("buscar", buscar.trim());
  if (terminadas) q.set("terminadas", "1");
  const r = await leerRespuesta<ActividadAsignable[]>(await apiRequest(`asignaciones/actividades?${q}`), "No se pudieron cargar las actividades");
  return Array.isArray(r) ? r : [];
}

export type RecursoAsignado = { tipo: "viatico" | "herramienta" | "material"; id: number; titulo: string; detalle: string; estado: string; tono: "neutral" | "info" | "warning" | "success" | "danger" };

/** La API solo contesta a quien asigna viáticos, herramienta o material. */
export const leeLoAsignado = (p: PuedeAsignar) => p.viatico || p.herramienta || p.material;

export async function fetchRecursosDe(actividadId: number): Promise<RecursoAsignado[]> {
  const r = await leerRespuesta<RecursoAsignado[]>(await apiRequest(`asignaciones/actividades/${actividadId}/recursos`), "No se pudo cargar lo asignado");
  return Array.isArray(r) ? r : [];
}

export async function fetchActividadesDe(usuarioId: number): Promise<ActividadAsignable[]> {
  const r = await leerRespuesta<ActividadAsignable[]>(
    await apiRequest(`asignaciones/personas/${usuarioId}/actividades`),
    "No se pudieron cargar sus actividades",
  );
  return Array.isArray(r) ? r : [];
}
