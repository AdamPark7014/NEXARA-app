/**
 * Material del almacén para una persona (Adam, 25-12-2026): se pide y se aprueba, o se asigna ya apartado; se entrega,
 * se comprueba en qué se usó y lo que sobra regresa. La regla vive en `apps/api/src/warehouse/material`.
 */
import { apiRequest } from "@/lib/api-base";
import type { Tone } from "@/components/base";
import { leerRespuesta } from "@/lib/asignaciones-api";

export type EstatusMaterial = "PENDIENTE" | "APARTADO" | "ENTREGADO" | "POR_DEVOLVER" | "CERRADO" | "RECHAZADO" | "CANCELADO";
type Quien = { id: number; nombre: string; avatarUrl: string | null };

export type RenglonMaterial = {
  id: number;
  productId: number;
  nombre: string;
  sku: string | null;
  /** «m», «pz» o la del catálogo. */
  unidad: string;
  imagenUrl: string | null;
  pedida: number;
  apartada: number | null;
  usada: number | null;
  devuelta: number | null;
};

export type SolicitudMaterial = {
  id: number;
  estatus: EstatusMaterial;
  usuario: Quien;
  asignadoPor: Quien | null;
  motivoRechazo: string | null;
  creadoAt: string;
  entregadoAt: string | null;
  comprobadoAt: string | null;
  paraCuando: string | null;
  nota: string | null;
  actividad: { id: number; folio: string | null; titulo: string } | null;
  /** «Proyecto · Cámaras Plantel Norte», «Operativo»… */
  para: string | null;
  entregaFotos: string[];
  comprobacionFotos: string[];
  comprobacionNota: string | null;
  items: RenglonMaterial[];
  /** Cuánto hay libre de cada artículo; solo viene en lo que está por aprobar. */
  disponibles?: Record<string, number>;
};

export type ArticuloMaterial = { productId: number; nombre: string; sku: string | null; unidad: string; imagenUrl: string | null; disponible: number };
export type PedidoMaterial = {
  usuarioId?: number;
  items: Array<{ productId: number; cantidad: number }>;
  actividadId?: number;
  destino?: string;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
  paraCuando?: string;
  nota?: string;
};

export const ESTATUS_MATERIAL: Record<EstatusMaterial, { texto: string; tono: Tone }> = {
  PENDIENTE: { texto: "Por aprobar", tono: "warning" },
  APARTADO: { texto: "Apartado", tono: "info" },
  ENTREGADO: { texto: "Por comprobar", tono: "warning" },
  POR_DEVOLVER: { texto: "Por regresar", tono: "warning" },
  CERRADO: { texto: "Comprobado", tono: "success" },
  RECHAZADO: { texto: "Rechazado", tono: "danger" },
  CANCELADO: { texto: "Cancelado", tono: "neutral" },
};

export const MAX_FOTOS_MATERIAL = 6;

/** Solo lo que va por metro admite fracciones. */
export const admiteFraccion = (unidad: string) => unidad === "m";

/** «12.5» o «12,5» → 12.5. `null` si no es una cantidad que se pueda surtir. */
export function cantidadDe(texto: string, unidad: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const n = Number(limpio);
  return admiteFraccion(unidad) || Number.isInteger(n) ? n : null;
}

export const conUnidad = (n: number, unidad: string) => `${n.toLocaleString("es-MX", { maximumFractionDigits: 2 })} ${unidad}`;

/** Lo que falta por regresar de un renglón. */
export const sobraDe = (r: Pick<RenglonMaterial, "apartada" | "usada">) => Math.max(0, Math.round(((r.apartada ?? 0) - (r.usada ?? r.apartada ?? 0)) * 100) / 100);

/** Cómo va un renglón, en una línea. */
export function comoVaRenglon(r: RenglonMaterial): string {
  const u = r.unidad;
  if (r.apartada == null) return conUnidad(r.pedida, u);
  if (r.apartada === 0) return `pidió ${conUnidad(r.pedida, u)}, no se surtió`;
  const base = r.apartada < r.pedida ? `${conUnidad(r.apartada, u)} de ${conUnidad(r.pedida, u)}` : conUnidad(r.apartada, u);
  if (r.usada == null) return base;
  const sobra = sobraDe(r);
  if (r.devuelta) return `${base} · usó ${conUnidad(r.usada, u)}, regresó ${conUnidad(r.devuelta, u)}`;
  return sobra ? `${base} · usó ${conUnidad(r.usada, u)}, regresa ${conUnidad(sobra, u)}` : `${base} · se usó todo`;
}

export type AccionMaterial = "aprobar" | "rechazar" | "entregar" | "recibir" | "comprobar" | "cancelar";

/** Qué puede hacer quien mira, en el estado en que va. La API lo vuelve a revisar. */
export function accionesDe(x: Pick<SolicitudMaterial, "estatus" | "usuario">, yo: { id: number; opera: boolean }): AccionMaterial[] {
  const esMio = x.usuario.id === yo.id;
  const a: AccionMaterial[] = [];
  if (x.estatus === "PENDIENTE" && yo.opera && !esMio) a.push("aprobar", "rechazar");
  if (x.estatus === "PENDIENTE" && esMio) a.push("cancelar");
  if (x.estatus === "APARTADO" && yo.opera) a.push("entregar", "cancelar");
  if (x.estatus === "ENTREGADO" && esMio) a.push("comprobar");
  if (x.estatus === "POR_DEVOLVER" && yo.opera) a.push("recibir");
  return a;
}

const json = (cuerpo: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
const RUTA = "stock/material";

async function lista<T>(ruta: string, fallo: string): Promise<T[]> {
  const r = await leerRespuesta<T[]>(await apiRequest(ruta), fallo);
  return Array.isArray(r) ? r : [];
}

export const buscarMaterial = (q: string) => lista<ArticuloMaterial>(`${RUTA}/catalogo?q=${encodeURIComponent(q)}`, "No se pudo buscar en el almacén");
export const miMaterial = () => lista<SolicitudMaterial>(`${RUTA}/mio`, "No se pudo cargar tu material");
export const materialDeTodos = (ver: "abiertas" | "todas") => lista<SolicitudMaterial>(`${RUTA}?ver=${ver}`, "No se pudo cargar el material");

export const pedirMaterial = async (d: PedidoMaterial) => leerRespuesta<SolicitudMaterial>(await apiRequest(RUTA, json(d)), "No se pudo enviar la solicitud");
export const asignarMaterial = async (d: PedidoMaterial) => leerRespuesta<SolicitudMaterial>(await apiRequest(`${RUTA}/asignar`, json(d)), "No se pudo asignar el material");

export type CantidadPorRenglon = Array<{ id: number; cantidad: number }>;

export async function moverMaterial(
  id: number,
  accion: AccionMaterial,
  d: { items?: CantidadPorRenglon; motivo?: string; nota?: string; fotos?: File[] } = {},
): Promise<SolicitudMaterial> {
  let init: RequestInit;
  if (d.fotos) {
    const form = new FormData();
    if (d.items) form.append("items", JSON.stringify(d.items));
    if (d.nota?.trim()) form.append("nota", d.nota.trim());
    for (const f of d.fotos.slice(0, MAX_FOTOS_MATERIAL)) form.append("fotos", f);
    init = { method: "POST", body: form };
  } else {
    init = json({ items: d.items, motivo: d.motivo });
  }
  return leerRespuesta<SolicitudMaterial>(await apiRequest(`${RUTA}/${id}/${accion}`, init), "No se pudo guardar");
}
