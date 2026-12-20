/**
 * «Lo que me toca decidir» (plan a 10, 20-12-2026): `GET me/decisiones` trae gastos, préstamos de vehículo,
 * herramienta y cotizaciones por revisar que esperan a quien abre la bandeja; la API ya filtró por permiso y quitó
 * lo propio. Aprobar o rechazar usa las rutas de siempre de cada módulo, que vuelven a revisar todo.
 */
import { erpFetch } from "@/lib/erp-api";

export type ElementoDecision = {
  id: number;
  titulo: string;
  detalle: string;
  persona: string | null;
  monto: number | null;
  fecha: string | null;
  href: string;
  aprobable: boolean;
  motivoNo?: string | null;
};

export type ClaveDecision = "gastos" | "vehiculos" | "herramientas" | "cotizaciones";

export type GrupoDecision = {
  clave: ClaveDecision;
  titulo: string;
  cantidad: number;
  importe: number | null;
  href: string;
  elementos: ElementoDecision[];
};

export async function cargarDecisiones(token: string): Promise<GrupoDecision[]> {
  const r = await erpFetch<{ grupos?: GrupoDecision[] }>("me/decisiones", token);
  return Array.isArray(r?.grupos) ? r.grupos : [];
}

/** Texto del botón principal de cada grupo. */
export const ACCION_DECISION: Record<ClaveDecision, string> = {
  gastos: "Autorizar",
  vehiculos: "Aprobar",
  herramientas: "Aprobar",
  cotizaciones: "Revisar",
};

/** Ruta y cuerpo de la decisión, por grupo. Rechazar siempre lleva motivo. */
export function rutaDecision(
  clave: ClaveDecision,
  id: number,
  accion: "aprobar" | "rechazar",
  motivo?: string,
): { path: string; method: "PATCH" | "POST"; body: Record<string, unknown> } | null {
  switch (clave) {
    case "gastos":
      return { path: `expenses/${id}/approve`, method: "PATCH", body: { action: accion === "aprobar" ? "approve" : "reject", note: motivo } };
    case "vehiculos":
      return { path: `vehicles/${id}/approve`, method: "PATCH", body: { action: accion === "aprobar" ? "approve" : "reject", note: motivo } };
    case "herramientas":
      return accion === "aprobar"
        ? { path: `tool-requests/${id}/approve`, method: "POST", body: {} }
        : { path: `tool-requests/${id}/reject`, method: "POST", body: { adminNotes: motivo ?? "" } };
    default:
      return null;
  }
}

export async function decidir(
  token: string,
  clave: ClaveDecision,
  id: number,
  accion: "aprobar" | "rechazar",
  motivo?: string,
): Promise<void> {
  const r = rutaDecision(clave, id, accion, motivo);
  if (!r) throw new Error("Esto se decide abriéndolo.");
  await erpFetch(r.path, token, { method: r.method, body: JSON.stringify(r.body) });
}
