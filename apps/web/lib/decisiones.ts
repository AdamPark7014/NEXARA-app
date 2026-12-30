/**
 * «Lo que me toca decidir» (plan a 10, 20-12-2026; ampliado el 21-12-2026 a todo lo que se aprueba): `GET me/decisiones`
 * trae lo que espera a quien abre la bandeja; la API ya filtró por permiso y quitó lo propio. Aprobar o rechazar usa las
 * rutas de siempre de cada módulo, que vuelven a revisar todo. Cada grupo dice con qué ruta se decide (`decision`): un
 * tipo de aprobación nuevo aparece y se decide sin tocar esta pantalla.
 */
import { erpFetch } from "@/lib/erp-api";

export type ElementoDecision = {
  id: number;
  titulo: string;
  detalle: string;
  /** Lo que cambia la decisión («Ocupado: lo tiene Ana»): va aparte y en ámbar, ya fuera de `detalle`. */
  alerta?: string | null;
  persona: string | null;
  avatarUrl?: string | null;
  monto: number | null;
  fecha: string | null;
  href: string;
  aprobable: boolean;
  motivoNo?: string | null;
  /** Lo que pasa al aprobar, cuando hay que confirmarlo antes (una baja cierra la cuenta). */
  confirmar?: string | null;
};

export type ClaveDecision =
  | "gastos"
  | "vehiculos"
  | "herramientas"
  | "materiales"
  | "cotizaciones"
  | "viaticos"
  | "ticketsViaticos"
  | "multas"
  | "firmas"
  | "rhSolicitudes"
  | "bajas"
  | "solicitudes"
  | "renovaciones"
  | "requisiciones"
  | "ordenesCompra"
  | "motivos"
  | "evidencias"
  | "cargos"
  | "correcciones"
  | "altas"
  | "incidencias";

export type RutaDecision = { metodo: "PATCH" | "POST"; ruta: string; cuerpo?: Record<string, unknown>; campoMotivo?: string };
export type ComoSeDecide = { aprobar: RutaDecision; rechazar: RutaDecision };

export type GrupoDecision = {
  clave: ClaveDecision;
  titulo: string;
  cantidad: number;
  importe: number | null;
  href: string;
  /** El verbo del botón que aprueba. API vieja: no viene. */
  accion?: string;
  decision?: ComoSeDecide | null;
  elementos: ElementoDecision[];
};

export type Decisiones = {
  grupos: GrupoDecision[];
  /** Lo que la API ya junta aquí (aunque hoy venga vacío): quien lo lee también de su módulo no lo suma otra vez. */
  cubre: ClaveDecision[];
};

/** Lo que cubría la API antes de decir `cubre`. */
const CUBRE_ANTES: ClaveDecision[] = ["gastos", "vehiculos", "herramientas", "cotizaciones"];

/** El detalle sin la alerta que ya se enseña aparte: la API la manda en los dos para las versiones que no la leen. */
export function sinAlerta(detalle: string, alerta?: string | null): string {
  if (!alerta) return detalle;
  return detalle === alerta ? "" : detalle.startsWith(`${alerta} · `) ? detalle.slice(alerta.length + 3) : detalle.replace(` · ${alerta}`, "");
}

export function leerDecisiones(r: { grupos?: GrupoDecision[]; cubre?: ClaveDecision[] } | null | undefined): Decisiones {
  return {
    grupos: Array.isArray(r?.grupos) ? r.grupos.map((g) => ({ ...g, titulo: conUnVerbo(g.titulo ?? ""), elementos: (g.elementos ?? []).map((e) => (e.alerta ? { ...e, detalle: sinAlerta(e.detalle ?? "", e.alerta) } : e)) })) : [],
    cubre: Array.isArray(r?.cubre) ? r.cubre : r ? CUBRE_ANTES : [],
  };
}

export async function cargarDecisiones(token: string): Promise<GrupoDecision[]> {
  return leerDecisiones(await erpFetch<{ grupos?: GrupoDecision[] }>("me/decisiones", token)).grupos;
}

/** Texto del botón principal cuando la API no lo dice. */
export const ACCION_DECISION: Partial<Record<ClaveDecision, string>> = {
  gastos: "Aprobar",
  vehiculos: "Aprobar",
  herramientas: "Aprobar",
  cotizaciones: "Revisar",
};

/**
 * Un solo verbo para decidir (27-12-2026, igual que en las apps): la API todavía dice «Autorizar» y «por autorizar» en algunos grupos
 * y las apps viejas lo leen así; aquí se enseña «Aprobar».
 */
export const conUnVerbo = (texto: string): string => texto.replace(/\bAutorizar\b/g, "Aprobar").replace(/\bautorizar\b/g, "aprobar");

export const accionDe = (g: Pick<GrupoDecision, "clave" | "accion">): string => (g.accion ? conUnVerbo(g.accion) : null) ?? ACCION_DECISION[g.clave] ?? "Aprobar";

/** Solo rutas de la propia API: relativas, sin salirse de ella y con el lugar del id. */
const RUTA_VALIDA = /^[a-z][a-z0-9-]*(\/[a-z0-9-]+)*\/\{id\}(\/[a-z0-9-]+)*$/;

const porAccion = (ruta: string): ComoSeDecide => ({
  aprobar: { metodo: "PATCH", ruta, cuerpo: { action: "approve" } },
  rechazar: { metodo: "PATCH", ruta, cuerpo: { action: "reject" }, campoMotivo: "note" },
});

/** Las de una API que todavía no manda `decision`. */
const COMO_ANTES: Partial<Record<ClaveDecision, ComoSeDecide>> = {
  gastos: porAccion("expenses/{id}/approve"),
  vehiculos: porAccion("vehicles/{id}/approve"),
  herramientas: {
    aprobar: { metodo: "POST", ruta: "tool-requests/{id}/approve", cuerpo: {} },
    rechazar: { metodo: "POST", ruta: "tool-requests/{id}/reject", cuerpo: {}, campoMotivo: "adminNotes" },
  },
};

/** Ruta y cuerpo de la decisión. Rechazar siempre lleva motivo. `null`: se decide abriéndolo. */
export function rutaDecision(
  grupo: Pick<GrupoDecision, "clave" | "decision">,
  id: number,
  accion: "aprobar" | "rechazar",
  motivo?: string,
): { path: string; method: "PATCH" | "POST"; body: Record<string, unknown> } | null {
  const como = (grupo.decision ?? COMO_ANTES[grupo.clave])?.[accion];
  if (!como || !RUTA_VALIDA.test(como.ruta) || (como.metodo !== "PATCH" && como.metodo !== "POST") || !Number.isInteger(id) || id <= 0) return null;
  return {
    path: como.ruta.replace("{id}", String(id)),
    method: como.metodo,
    body: { ...(como.cuerpo ?? {}), ...(accion === "rechazar" && como.campoMotivo ? { [como.campoMotivo]: motivo ?? "" } : {}) },
  };
}

/** Decide y devuelve lo que avise el servidor si ya estaba decidido así («Ya lo había autorizado Luis.»); si no, `null`. */
export async function decidir(
  token: string,
  grupo: Pick<GrupoDecision, "clave" | "decision">,
  id: number,
  accion: "aprobar" | "rechazar",
  motivo?: string,
): Promise<string | null> {
  const r = rutaDecision(grupo, id, accion, motivo);
  if (!r) throw new Error("Esto se decide abriéndolo.");
  const res = await erpFetch<{ avisoDecision?: unknown } | null>(r.path, token, { method: r.method, body: JSON.stringify(r.body) });
  return typeof res?.avisoDecision === "string" ? res.avisoDecision : null;
}

/** Cambios que pueden traer o quitar algo de «Te toca decidir» (`entity:updated`, modelos de Prisma). */
export const MODELOS_DE_DECISION: ReadonlySet<string> = new Set([
  "Viatico", "Expense", "VehicleControl", "ToolRequest", "ToolRenewal", "Cotizacion", "CotizacionParticipante", "Fine", "WorkflowApproval",
  "SolicitudAprobacionRh", "UserDeactivationRequest", "ActivityPeerRequest", "PurchaseRequisition", "MotivoAviso", "CargoPorPerdida",
  "ActivityEvidence", "SolicitudCorreccion", "IncidenciaPersonal",
]);
