import { buildApiUrl, getApiAssetOrigin } from "@/lib/api-base";
import type { ViaticoLiquidacion } from "@/lib/viatics-api";
import type { DecisionViatico } from "./DetalleViatico";

/** Un viático como lo pinta la pantalla: lo que manda `GET viatics`, con el motivo en `concepto`. */
export interface Viatico {
  id: number;
  puedeDecidir?: DecisionViatico | null;
  concepto?: string;
  motivo?: string;
  montoSolicitado?: number;
  estatus?: string;
  fechaSolicitud?: string;
  comprobante?: string;
  ticketEvidenciaUrl?: string;
  /** La transferencia o el recibo del depósito. */
  comprobantePagoUrl?: string | null;
  categoria?: string;
  /** SOLICITUD (la pide el usuario) | ASIGNACION (la asigna un mando). */
  origen?: string;
  usuario?: { id: number; nombre: string; email?: string; avatarUrl?: string | null };
  actividad?: { id: number; titulo?: string; anNumber?: string } | null;
  project?: { id: number; name?: string } | null;
  vehicle?: { id: number; nombre?: string; placas?: string | null } | null;
  projectId?: number | null;
  vehicleId?: number | null;
  destino?: string | null;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
  foraneo?: boolean | null;
  cargo?: { destino?: string | null; nombre?: string | null } | null;
  asignadoPor?: { id: number; nombre?: string } | null;
  contabilidadRef?: string;
  approvalStep?: number;
  approvalTrail?: unknown;
  repartos?: {
    id: number;
    actividadId: number;
    monto: number | string;
    nota?: string | null;
    actividad?: { id: number; anNumber?: string; titulo?: string } | null;
  }[];
  montoAprobado?: number | string | null;
  montoComprobado?: number | string | null;
  /** Por depositar: lo que la nómina ya le devolvió y lo que falta. Solo vienen si hubo algo. */
  pagadoPorNomina?: number;
  porDepositar?: number;
  liquidacion?: ViaticoLiquidacion;
}

export const folioViatico = (id: number) => `V-${String(id).padStart(4, "0")}`;

export async function pedir(path: string, token: string): Promise<unknown> {
  const res = await fetch(buildApiUrl(path), { headers: { Authorization: `Bearer ${token}` } });
  const texto = await res.text().catch(() => "");
  if (!res.ok) throw new Error(texto || `HTTP ${res.status}`);
  return texto ? JSON.parse(texto) : null;
}

/** Una lista de la API, venga suelta o dentro de `data`. */
export async function pedirLista<T>(path: string, token: string): Promise<T[]> {
  const d = (await pedir(path, token)) as T[] | { data?: T[] } | null;
  return Array.isArray(d) ? d : (d?.data ?? []);
}

export function urlDeArchivo(path?: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${getApiAssetOrigin().replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}
