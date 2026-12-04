/**
 * Inicio del director (dirección visual v2): las llamadas, cada una por separado.
 *
 * Cada bloque de la pantalla pide lo suyo y falla solo: una falla no tumba a las demás. Todo son endpoints
 * que ya existen y que la pantalla de cada módulo ya usa; aquí no se abre nada nuevo ni se cambia un permiso.
 *   · Esperan tu aprobación  → `workflow/my-pending` + la bandeja (`lib/bandeja.ts`), la misma de `/erp/approvals`.
 *   · Cifras                  → `cotizaciones/core` y `me/kpis/equipo` (periodo actual y anterior).
 *   · Equipo                  → `me/board` (hoy), con la lógica de «Para atender hoy» de la pizarra.
 *   · Actividad en vivo       → `activity-feed`, el mismo de «Actividad reciente» del centro de avisos.
 *   · Agenda de hoy           → `reuniones` del día.
 */
import { fetchActivityFeed, type ActivityFeedItem } from "@/lib/activity-feed-api";
import { armarBandeja, veBajas, type GrupoBandeja } from "@/lib/bandeja";
import { listarCotizaciones, type CotizacionRow } from "@/lib/cotizaciones-api";
import { erpFetch } from "@/lib/erp-api";
import { financeFetch } from "@/lib/finance-api";
import { construirEsperas, type Espera, type Rango } from "@/lib/inicio-reglas";
import { fetchKpisEquipo, type KpisEquipoResponse } from "@/lib/kpis-equipo";
import { listMeetings, type MeetingRow } from "@/lib/meetings-api";
import { fetchTeamBoard, type TeamBoardResponse } from "@/lib/team-board-api";
import { decideApproval, listMyPendingApprovals } from "@/lib/workflow-api";

const callado = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
const sinEnvoltura = (r: unknown) => (r && typeof r === "object" && "data" in (r as object) ? (r as { data: unknown }).data : r);

/** ¿El error es «no tienes permiso»? Así el bloque dice «sin acceso» en vez de ofrecer un «Reintentar» inútil. */
export function esSinPermiso(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  if (status === 403) return true;
  const raw = (e instanceof Error ? e.message : typeof e === "string" ? e : "").trim();
  if (!raw) return false;
  if (/^HTTP 403\b/.test(raw)) return true;
  try {
    const j = JSON.parse(raw) as { statusCode?: unknown };
    if (j?.statusCode === 403) return true;
  } catch {
    /* texto plano */
  }
  return /forbidden|no tienes permiso|no puede acceder/i.test(raw);
}

/**
 * Los grupos de la bandeja que no son una firma de flujo (evidencias, viáticos, solicitudes, bajas, cambios de
 * personal). Igual que el número del menú (`contarBandeja`): lo que no le toca a esta persona (403) o falla se
 * calla, y no entra el cálculo pesado de la nómina.
 */
export async function cargarGruposBandeja(
  token: string,
  quien: { roleKey?: string | null; isSuperAdmin?: boolean } = {},
): Promise<GrupoBandeja[]> {
  const bajas = veBajas(quien.roleKey, quien.isSuperAdmin);
  const [revisiones, solicitudes, viaticos, bajasPendientes, rhSolicitudes] = await Promise.all([
    callado(erpFetch<{ pendientes?: never[] }>("me/revisiones", token)),
    callado(erpFetch<{ received?: never[] }>("me/activity-requests", token)),
    callado(financeFetch("viatics", token).then((r) => sinEnvoltura(r))),
    bajas ? callado(erpFetch<unknown[]>("users/bajas?estado=PENDIENTE", token)) : Promise.resolve(null),
    callado(erpFetch<unknown[]>("hr/solicitudes-aprobacion/mis-pendientes", token)),
  ]);
  return armarBandeja({
    revisiones,
    solicitudes,
    viaticos: Array.isArray(viaticos) ? (viaticos as never[]) : null,
    bajasPendientes: Array.isArray(bajasPendientes) ? (bajasPendientes as never[]) : null,
    rhSolicitudes: Array.isArray(rhSolicitudes) ? (rhSolicitudes as never[]) : null,
  });
}

/** Todo lo que espera la firma. Si lo principal (las firmas de flujo) falla, el bloque falla; la bandeja nunca lo tumba. */
export async function cargarEsperas(
  token: string,
  quien: { roleKey?: string | null; isSuperAdmin?: boolean } = {},
): Promise<Espera[]> {
  const [workflow, grupos] = await Promise.all([listMyPendingApprovals(token), cargarGruposBandeja(token, quien)]);
  return construirEsperas(workflow, grupos);
}

/** Aprueba una firma de flujo; el servidor decide si esta persona puede (su mensaje se muestra tal cual si rechaza). */
export function aprobarEspera(token: string, aprobacionId: number) {
  return decideApproval(token, aprobacionId, "APPROVED");
}

export function cargarCotizaciones(token: string): Promise<CotizacionRow[]> {
  return listarCotizaciones(token);
}

export function cargarKpisPeriodo(token: string, rango: Rango): Promise<KpisEquipoResponse> {
  return fetchKpisEquipo(token, rango);
}

export function cargarEquipo(token: string): Promise<TeamBoardResponse> {
  return fetchTeamBoard(token);
}

export async function cargarActividadViva(token: string): Promise<ActivityFeedItem[]> {
  const r = await fetchActivityFeed(token, 40);
  return r.items ?? [];
}

export function cargarAgenda(token: string, hoy: string): Promise<MeetingRow[]> {
  return listMeetings(token, { desde: hoy, hasta: hoy });
}

/** Abre (o crea) el mensaje directo con la persona; devuelve el id del canal para ir a `/erp/chat?channel=`. */
export async function abrirMensajeDirecto(token: string, userId: number): Promise<number> {
  const ch = await erpFetch<{ id?: number } | null>("chat/dm", token, { method: "POST", body: JSON.stringify({ userId }) });
  const id = Number(ch?.id);
  if (!Number.isFinite(id) || id <= 0) throw new Error("No se pudo abrir la conversación.");
  return id;
}
