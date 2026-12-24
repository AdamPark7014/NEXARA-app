import { erpFetch } from "@/lib/erp-api";

/**
 * Cotizaciones solo guarda borradores (paquete C, 14-12-2026). Cuando una cotización se manda, sale de la lista
 * y vive en su destino: un proyecto, un cliente de servicio o un cliente final de Operativo.
 * `destino: null` la regresa a Cotizaciones (deshacer un envío equivocado).
 */
export type DestinoCotizacion = "PROYECTO" | "SERVICIO" | "OPERATIVO";

export const NOMBRE_DESTINO_COTIZACION: Record<DestinoCotizacion, string> = {
  PROYECTO: "Proyecto",
  SERVICIO: "Cliente de servicio",
  OPERATIVO: "Cliente final",
};

export type DestinoElegido = {
  destino: DestinoCotizacion | null;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
  clienteFinalId?: number | null;
};

export const mandarCotizacion = (token: string, id: number, d: DestinoElegido) =>
  erpFetch<{ id: number; destino: DestinoCotizacion | null }>(`cotizaciones/${id}/destino`, token, { method: "POST", body: JSON.stringify(d) });

/** A dónde abrir después de mandarla: la pantalla del destino. */
export function rutaDelDestino(d: DestinoElegido): string {
  if (d.destino === "PROYECTO" && d.proyectoId) return `/erp/proyectos/${d.proyectoId}`;
  if (d.destino === "SERVICIO") return "/erp/servicios";
  if (d.destino === "OPERATIVO") return `/erp/operativo?area=comercial&vista=clientes${d.clienteFinalId ? `&cliente=${d.clienteFinalId}` : ""}`;
  return "/erp/cotizaciones";
}
