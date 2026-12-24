import type { QueEs } from "@/components/base/DeQue";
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
/** Con qué etiqueta sale en las listas. */
export const QUE_ES: Record<DestinoDocumento, QueEs> = { PROYECTO: "PROYECTO", SERVICIO: "SERVICIO", OPERATIVO: "CLIENTE", INTERNO: "INTERNO" };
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
  /** Nombre del cliente de servicio. */
  servicio?: string | null;
  autor: Autor | null;
};

/** Lo que la API de verdad le deja hacer con este documento a quien lo abre: de aquí salen los botones. */
export type AccesoDocumento = { editar: boolean; emitir: boolean; eliminar: boolean; corregir: boolean };

export type ResumenDocumentos = { todos: number; mios: number; destinos: Record<DestinoDocumento, number> };

export type DocumentoFicha = DocumentoFila & {
  atencion: string | null;
  cuerpo: string;
  servicioTicketId: number | null;
  createdById: number;
  servicio: string | null;
  acceso?: AccesoDocumento;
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
  f: { destino?: DestinoDocumento | null; estado?: EstadoDocumento | null; buscar?: string; mios?: boolean; limite?: number } = {},
) =>
  erpFetch<DocumentoFila[]>(
    `documentos${qs({ destino: f.destino, estado: f.estado, buscar: f.buscar?.trim(), mios: f.mios ? "1" : null, limite: f.limite })}`,
    token,
  );

/** Cuántos hay de cada uno con el mismo estado y la misma búsqueda. */
export const resumenDocumentos = (token: string, f: { estado?: EstadoDocumento | null; buscar?: string } = {}) =>
  erpFetch<ResumenDocumentos>(`documentos/resumen${qs({ estado: f.estado, buscar: f.buscar?.trim() })}`, token);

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

export const guardarDocumento = (token: string, id: number, datos: Partial<DocumentoDatos>) =>
  erpFetch<{ id: number; folio: string }>(`documentos/${id}`, token, { method: "PATCH", body: JSON.stringify(datos) });

export const emitirDocumento = (token: string, id: number) => erpFetch(`documentos/${id}/emitir`, token, { method: "POST" });

export const eliminarDocumento = (token: string, id: number) => erpFetch(`documentos/${id}`, token, { method: "DELETE" });

/** El PDF como lo recibe el cliente, con su portada. */
export async function pdfDocumento(token: string, id: number): Promise<Blob> {
  const res = await fetch(buildApiUrl(`documentos/${id}/pdf`), { credentials: "include", headers: withTenantHeaders({ Authorization: `Bearer ${token}` }) });
  if (!res.ok) throw new Error(`No se pudo abrir el PDF (HTTP ${res.status})`);
  return res.blob();
}

/** El PDF tal como saldría, sin guardar: la vista previa del editor. */
export async function vistaPreviaDocumento(token: string, datos: DocumentoDatos & { folio?: string }, signal?: AbortSignal): Promise<Blob> {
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

export type BloqueDocumento = { tipo: "titulo" | "parrafo" | "vineta"; texto: string };

/** Cómo se lee lo escrito, igual que el PDF (`documentos-reglas.ts`): `## ` es apartado, `- ` viñeta y lo demás, párrafos. */
export function bloquesDelCuerpo(cuerpo: string): BloqueDocumento[] {
  const bloques: BloqueDocumento[] = [];
  let parrafo: string[] = [];
  const cerrar = () => {
    if (parrafo.length) bloques.push({ tipo: "parrafo", texto: parrafo.join(" ").replace(/\s+/g, " ").trim() });
    parrafo = [];
  };
  for (const crudo of cuerpo.split(/\r?\n/)) {
    const linea = crudo.trim();
    const titulo = /^#{1,3}\s+(.+)$/.exec(linea);
    const vineta = /^[-•*]\s+(.+)$/.exec(linea);
    if (!linea || titulo || vineta) cerrar();
    if (titulo) bloques.push({ tipo: "titulo", texto: titulo[1]!.trim() });
    else if (vineta) bloques.push({ tipo: "vineta", texto: vineta[1]!.trim() });
    else if (linea) parrafo.push(linea);
  }
  cerrar();
  return bloques;
}

/**
 * Pone o quita «## » o «- » en los renglones marcados: quien escribe no tiene que saberse los signos. Devuelve el texto y
 * qué queda marcado.
 */
export function conSigno(texto: string, inicio: number, fin: number, signo: "## " | "- "): { texto: string; inicio: number; fin: number } {
  const desde = texto.lastIndexOf("\n", inicio - 1) + 1;
  const hasta = texto.indexOf("\n", Math.max(fin, desde)) < 0 ? texto.length : texto.indexOf("\n", Math.max(fin, desde));
  const renglones = texto.slice(desde, hasta).split("\n");
  const yaLoTienen = renglones.every((r) => !r.trim() || r.startsWith(signo)) && renglones.some((r) => r.trim());
  const nuevos = renglones
    .map((r) => {
      const limpio = r.replace(/^\s*(#{1,3}|[-•*])\s+/, "");
      return yaLoTienen || (!r.trim() && renglones.length > 1) ? limpio : signo + limpio;
    })
    .join("\n");
  return { texto: texto.slice(0, desde) + nuevos + texto.slice(hasta), inicio: renglones.length > 1 ? desde : desde + nuevos.length, fin: desde + nuevos.length };
}

/** Enter en una viñeta abre la siguiente; en una vacía, la quita. `null` = que Enter haga lo de siempre. */
export function enterEnVineta(texto: string, inicio: number, fin: number): { texto: string; inicio: number; fin: number } | null {
  const desde = texto.lastIndexOf("\n", inicio - 1) + 1;
  const antes = texto.slice(desde, inicio);
  if (!antes.startsWith("- ")) return null;
  if (!antes.slice(2).trim()) return { texto: texto.slice(0, desde) + texto.slice(fin), inicio: desde, fin: desde };
  const pos = inicio + 3;
  return { texto: `${texto.slice(0, inicio)}\n- ${texto.slice(fin)}`, inicio: pos, fin: pos };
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
  if (f.destino === "PROYECTO") return f.proyecto?.title ?? "Proyecto borrado";
  if (f.destino === "OPERATIVO") return f.clienteFinal?.nombre ?? "Cliente borrado";
  if (f.destino === "SERVICIO") return f.servicio ?? "Cliente de servicio";
  return "Interno";
}
