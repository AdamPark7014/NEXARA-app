import { erpFetch } from "@/lib/erp-api";

/**
 * Operativo (paquete C, 14-12-2026): lo que no es proyecto ni servicio.
 * Dos tipos y nada más: ventas sueltas a un cliente final (comercial) y tareas internas.
 * La regla vive en la API (`apps/api/src/operativo`); aquí solo se piden y se pintan.
 */
export type TipoOperativo = "comercial" | "tarea";
export type EstadoLista = "abiertas" | "terminadas";

export type PersonaCorta = { id: number; nombre: string; avatarUrl: string | null };

export type ActividadOperativa = {
  id: number;
  folio: string | null;
  titulo: string;
  estatus: string;
  abierta: boolean;
  tipo: TipoOperativo;
  entrega: string | null;
  terminada: string | null;
  minutos: number | null;
  responsable: PersonaCorta | null;
  clienteFinal: { id: number; nombre: string } | null;
  cotizacion: { id: number; folio: string; total: number; estado: string } | null;
};

export type ResumenOperativo = { comercialAbiertas: number; tareasAbiertas: number; clientesFinales: number };

export type ClienteFinalFila = {
  id: number;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  archivadoAt: string | null;
  updatedAt: string;
  ventas: number;
  cotizaciones: number;
};

export type ClienteFinalFicha = {
  id: number;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  rfc: string | null;
  notas: string | null;
  archivadoAt: string | null;
  actividades: Array<{ id: number; anNumber: string | null; titulo: string; estatus: string; abierta: boolean; fechaEntregaEsperada: string | null; responsable: PersonaCorta | null }>;
  cotizaciones: Array<{ id: number; quoteNumber: string; projectName: string | null; status: string; total: number; issueDate: string | null }>;
  documentos: Array<{ id: number; folio: string; titulo: string; tipo: string; estado: string; createdAt: string }>;
};

export type ClienteFinalDatos = { nombre: string; contacto?: string; telefono?: string; correo?: string; rfc?: string; notas?: string };

export type NuevaActividad = {
  tipo: TipoOperativo;
  titulo: string;
  descripcion?: string;
  responsableId: number;
  fecha: string;
  clienteFinalId?: number | null;
  cotizacionId?: number | null;
};

const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const resumenOperativo = (token: string) => erpFetch<ResumenOperativo>("operativo/resumen", token);

export const listarActividadesOperativas = (token: string, f: { tipo: TipoOperativo; estado: EstadoLista; buscar?: string }) =>
  erpFetch<ActividadOperativa[]>(`operativo/actividades${qs({ tipo: f.tipo, estado: f.estado, buscar: f.buscar?.trim() })}`, token);

export const crearActividadOperativa = (token: string, datos: NuevaActividad) =>
  erpFetch<{ id: number; folio: string | null }>("operativo/actividades", token, { method: "POST", body: JSON.stringify(datos) });

export const listarClientesFinales = (token: string, f: { buscar?: string; archivados?: boolean } = {}) =>
  erpFetch<ClienteFinalFila[]>(`operativo/clientes${qs({ buscar: f.buscar?.trim(), archivados: f.archivados ? "1" : undefined })}`, token);

export const obtenerClienteFinal = (token: string, id: number) => erpFetch<ClienteFinalFicha>(`operativo/clientes/${id}`, token);

export const crearClienteFinal = (token: string, datos: ClienteFinalDatos) =>
  erpFetch<{ id: number; nombre: string }>("operativo/clientes", token, { method: "POST", body: JSON.stringify(datos) });

export const editarClienteFinal = (token: string, id: number, datos: Partial<ClienteFinalDatos>) =>
  erpFetch<{ id: number; nombre: string }>(`operativo/clientes/${id}`, token, { method: "PATCH", body: JSON.stringify(datos) });

export const archivarClienteFinal = (token: string, id: number, archivar: boolean) =>
  erpFetch(`operativo/clientes/${id}/${archivar ? "archivar" : "reactivar"}`, token, { method: "POST" });

export type PersonaAsignable = { id: number; nombre: string };
export const listarAsignables = (token: string) => erpFetch<PersonaAsignable[]>("users/assignable", token);

/** «Hoy» en México como AAAA-MM-DD: la fecha por omisión de una venta o tarea nueva. */
export function hoyMexico(ahora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

/** «Vence hoy», «Venció hace 3 días», «Mañana», «Vie 19 dic»: la fecha de entrega como se lee en la fila. */
export function textoEntrega(iso: string | null, ahora = new Date()): { texto: string; vencida: boolean; hoy: boolean } | null {
  if (!iso) return null;
  const dia = iso.slice(0, 10);
  const hoy = hoyMexico(ahora);
  const dias = Math.round((Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000);
  if (dias === 0) return { texto: "Vence hoy", vencida: false, hoy: true };
  if (dias === 1) return { texto: "Mañana", vencida: false, hoy: false };
  if (dias === -1) return { texto: "Venció ayer", vencida: true, hoy: false };
  if (dias < 0) return { texto: `Venció hace ${-dias} días`, vencida: true, hoy: false };
  const f = new Date(`${dia}T12:00:00Z`);
  const texto = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(f).replace(/\./g, "");
  return { texto: texto.charAt(0).toUpperCase() + texto.slice(1), vencida: false, hoy: false };
}

export const pesos = (n: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);
