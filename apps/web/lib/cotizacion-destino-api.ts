import { erpFetch } from "@/lib/erp-api";

/**
 * Mandar una cotización la deja dentro de su destino: un proyecto, un cliente de servicio o un cliente final de
 * Operativo. En Cotizaciones se sigue viendo, en la sección de su destino (Adam, 30-12-2026).
 * `destino: null` la saca de ahí (deshacer un envío equivocado).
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
  /** Cliente final sin elegir: el propio de la cotización; si no está dado de alta, el servidor lo crea. */
  suCliente?: boolean;
};

export const mandarCotizacion = (token: string, id: number, d: DestinoElegido) =>
  erpFetch<{ id: number; destino: DestinoCotizacion | null; clienteFinalId?: number | null }>(`cotizaciones/${id}/destino`, token, { method: "POST", body: JSON.stringify(d) });

/** A dónde abrir después de mandarla: la pantalla del destino. */
export function rutaDelDestino(d: DestinoElegido): string {
  if (d.destino === "PROYECTO" && d.proyectoId) return `/erp/proyectos/${d.proyectoId}`;
  if (d.destino === "SERVICIO") return "/erp/servicios";
  if (d.destino === "OPERATIVO") return `/erp/operativo?area=comercial&vista=clientes${d.clienteFinalId ? `&cliente=${d.clienteFinalId}` : ""}`;
  return "/erp/cotizaciones";
}
