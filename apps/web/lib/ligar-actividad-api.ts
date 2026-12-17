/**
 * «Ligar» una actividad (Adam, 17-12-2026): de qué proyecto, cliente de servicio o cliente comercial es, o si es
 * interna (oficina), y si es de campo o administrativa. La regla vive en la API (`donde-vive.ts`).
 */
import { erpFetch } from "@/lib/erp-api";
import type { ClaseActividad } from "@/lib/team-board-api";

export type DestinoActividad = "PROYECTO" | "SERVICIO" | "COMERCIAL" | "INTERNO";

export type OpcionesLigar = {
  actual: { destino: DestinoActividad; projectId: number | null; clientId: number | null; clienteFinalId: number | null; clase: ClaseActividad };
  soloAdministrativa: boolean;
  proyectos: Array<{ id: number; nombre: string; cliente: string | null; estado: string }>;
  clientesServicio: Array<{ id: number; nombre: string }>;
  clientesComerciales: Array<{ id: number; nombre: string }>;
  /** Comerciales del padrón sin cliente final todavía: se ligan con `salesClientId` (la API lo crea). */
  clientesDelPadron?: Array<{ salesClientId: number; nombre: string }>;
  /** Quien lleva un proyecto pero no está en la actividad: solo la jala a su proyecto o la saca a interna. */
  soloProyectosPropios?: boolean;
};

export type PedidoLigar = {
  destino: DestinoActividad;
  projectId?: number | null;
  clientId?: number | null;
  clienteFinalId?: number | null;
  salesClientId?: number | null;
  clase?: ClaseActividad | null;
};

export function opcionesParaLigar(token: string, actividadId: number): Promise<OpcionesLigar> {
  return erpFetch<OpcionesLigar>(`activities/${actividadId}/ligar`, token);
}

export function ligarActividad(token: string, actividadId: number, pedido: PedidoLigar): Promise<unknown> {
  return erpFetch(`activities/${actividadId}/ligar`, token, { method: "POST", body: JSON.stringify(pedido) });
}

/** De campo solo se puede con un proyecto o un cliente de servicio, y nunca en una cotización o un plano. */
export function admiteCampo(destino: DestinoActividad, soloAdministrativa: boolean): boolean {
  return !soloAdministrativa && (destino === "PROYECTO" || destino === "SERVICIO");
}
