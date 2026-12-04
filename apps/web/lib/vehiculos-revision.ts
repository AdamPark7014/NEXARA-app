/**
 * Reglas de pantalla de la bandeja «Revisión» de vehículos (`/erp/vehiculos/revision`). La regla de
 * negocio vive en la API (`apps/api/src/vehicles/danos-vehiculo.service.ts`); aquí solo cómo se ve.
 */
import type { EstatusIncidencia, Severidad } from "@/lib/vehiculos-captura";

export const ESTATUS_INCIDENCIA_LEGIBLE: Record<EstatusIncidencia, string> = {
  ABIERTA: "Abierta",
  EN_REPARACION: "En reparación",
  CERRADA: "Cerrada",
};

/** Abierta → en reparación → cerrada. Cerrada no avanza. */
export function siguienteEstatus(e: EstatusIncidencia): EstatusIncidencia | null {
  if (e === "ABIERTA") return "EN_REPARACION";
  if (e === "EN_REPARACION") return "CERRADA";
  return null;
}

export function tonoSeveridad(sv: Severidad): "warning" | "danger" | "neutral" {
  if (sv === "grave") return "danger";
  if (sv === "media") return "warning";
  return "neutral";
}

/** «1,250.50», «$1250» o vacío → número o `null`. Negativos y basura → `null`. */
export function aMontoOpcional(texto: string): number | null {
  const limpio = String(texto ?? "").replace(/[$,\s]/g, "");
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}
