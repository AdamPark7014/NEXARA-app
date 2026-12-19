import { buildApiUrl } from "@/lib/api-base";
import { erpFetch } from "@/lib/erp-api";
import { withTenantHeaders } from "@/lib/tenant";

/**
 * Documentos (paquete E, 14-12-2026): cartas, oficios, informes y constancias con la misma portada y formato
 * que las cotizaciones. Cada documento va ligado a un proyecto, a un cliente de servicio, a un cliente final de
 * Operativo o queda como interno. La regla vive en `apps/api/src/documentos`.
 */
export const TIPOS_DOCUMENTO = ["CARTA", "OFICIO", "INFORME", "CONSTANCIA", "CONTRATO", "OTRO"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];
export const NOMBRE_TIPO: Record<TipoDocumento, string> = {
  CARTA: "Carta",
  OFICIO: "Oficio",
  INFORME: "Informe técnico",
  CONSTANCIA: "Constancia",
  CONTRATO: "Contrato",
  OTRO: "Otro",
};

export const DESTINOS_DOCUMENTO = ["PROYECTO", "SERVICIO", "OPERATIVO", "INTERNO"] as const;
export type DestinoDocumento = (typeof DESTINOS_DOCUMENTO)[number];
export const NOMBRE_DESTINO: Record<DestinoDocumento, string> = {
  PROYECTO: "Proyecto",
  SERVICIO: "Servicio",
  OPERATIVO: "Cliente final",
  INTERNO: "Interno",
};

export type EstadoDocumento = "BORRADOR" | "EMITIDO";

export type Autor = { id: number; nombre: string; avatarUrl: string | null; puesto: string | null };

export type DocumentoFila = {
  id: number;
  folio: string;
  tipo: TipoDocumento;
  titulo: string;
  destinatario: string | null;
  estado: EstadoDocumento;
  destino: DestinoDocumento;
  updatedAt: string;
  emitidoAt: string | null;
  proyecto: { id: number; title: string } | null;
  clienteFinal: { id: number; nombre: string } | null;
  servicioClienteId: number | null;
  autor: Autor | null;
};

export type DocumentoFicha = DocumentoFila & {
  atencion: string | null;
  cuerpo: string;
  servicioTicketId: number | null;
  createdById: number;
  servicio: string | null;
};

export type DocumentoDatos = {
  tipo: TipoDocumento;
  titulo: string;
  destinatario: string;
  atencion: string;
  cuerpo: string;
  destino: DestinoDocumento;
  proyectoId: number | null;
  servicioClienteId: number | null;
  servicioTicketId: number | null;
  clienteFinalId: number | null;
};

export type OpcionesDocumento = {
  proyectos: Array<{ id: number; titulo: string; cliente: string | null; terminado: boolean }>;
  clientesFinales: Array<{ id: number; nombre: string }>;
};

/** Lo que publica el módulo Servicios para elegir a quién va algo (GET /servicios/opciones). */
export type OpcionesServicio = {
  clientes: Array<{ id: number; nombre: string; prefijo?: string | null }>;
  tickets: Array<{ id: number; folio: string; titulo: string; clienteId: number }>;
};

const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const listarDocumentos = (
  token: string,
  f: { destino?: DestinoDocumento | null; estado?: EstadoDocumento | null; buscar?: string; mios?: boolean } = {},
) =>
  erpFetch<DocumentoFila[]>(
    `documentos${qs({ destino: f.destino, estado: f.estado, buscar: f.buscar?.trim(), mios: f.mios ? "1" : null })}`,
    token,
  );

export const obtenerDocumento = (token: string, id: number) => erpFetch<DocumentoFicha>(`documentos/${id}`, token);

export const opcionesDocumento = (token: string) => erpFetch<OpcionesDocumento>("documentos/opciones", token);

/** Servicios es de otro módulo: si todavía no está en este servidor, el selector solo no aparece. */
export async function opcionesServicio(token: string): Promise<OpcionesServicio | null> {
  try {
    return await erpFetch<OpcionesServicio>("servicios/opciones", token);
  } catch {
    return null;
  }
}

export const crearDocumento = (token: string, datos: DocumentoDatos) =>
  erpFetch<{ id: number; folio: string }>("documentos", token, { method: "POST", body: JSON.stringify(datos) });

export const guardarDocumento = (token: string, id: number, datos: DocumentoDatos) =>
  erpFetch<{ id: number; folio: string }>(`documentos/${id}`, token, { method: "PATCH", body: JSON.stringify(datos) });

export const emitirDocumento = (token: string, id: number) => erpFetch(`documentos/${id}/emitir`, token, { method: "POST" });

export const eliminarDocumento = (token: string, id: number) => erpFetch(`documentos/${id}`, token, { method: "DELETE" });

export const urlPdfDocumento = (id: number) => buildApiUrl(`documentos/${id}/pdf`);

/** El PDF tal como saldría, sin guardar: la vista previa del editor. */
export async function vistaPreviaDocumento(token: string, datos: DocumentoDatos, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(buildApiUrl("documentos/vista-previa"), {
    method: "POST",
    credentials: "include",
    headers: withTenantHeaders({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" }),
    body: JSON.stringify(datos),
    signal,
  });
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || `No se pudo armar la vista previa (HTTP ${res.status})`);
  return res.blob();
}

export const DOCUMENTO_VACIO: DocumentoDatos = {
  tipo: "CARTA",
  titulo: "",
  destinatario: "",
  atencion: "",
  cuerpo: "",
  destino: "INTERNO",
  proyectoId: null,
  servicioClienteId: null,
  servicioTicketId: null,
  clienteFinalId: null,
};

/** Lo que falta para guardar, en palabras: el botón se queda apagado y la pista lo dice. */
export function faltaParaGuardar(d: DocumentoDatos): string | null {
  if (d.titulo.trim().length < 4) return "escribe el asunto";
  if (d.destino === "PROYECTO" && !d.proyectoId) return "elige el proyecto";
  if (d.destino === "SERVICIO" && !d.servicioClienteId) return "elige el cliente de servicio";
  if (d.destino === "OPERATIVO" && !d.clienteFinalId) return "elige el cliente final";
  if (d.cuerpo.trim().length < 10) return "escribe el contenido";
  return null;
}

export function aDatos(f: DocumentoFicha): DocumentoDatos {
  return {
    tipo: f.tipo,
    titulo: f.titulo,
    destinatario: f.destinatario ?? "",
    atencion: f.atencion ?? "",
    cuerpo: f.cuerpo ?? "",
    destino: f.destino,
    proyectoId: f.proyecto?.id ?? null,
    servicioClienteId: f.servicioClienteId,
    servicioTicketId: f.servicioTicketId,
    clienteFinalId: f.clienteFinal?.id ?? null,
  };
}

/** A qué va ligado, en una frase corta para la fila. */
export function ligaDe(f: Pick<DocumentoFila, "destino" | "proyecto" | "clienteFinal"> & { servicio?: string | null }): string {
  if (f.destino === "PROYECTO") return f.proyecto?.title ?? "Proyecto";
  if (f.destino === "OPERATIVO") return f.clienteFinal?.nombre ?? "Cliente final";
  if (f.destino === "SERVICIO") return f.servicio ?? "Cliente de servicio";
  return "Interno";
}
