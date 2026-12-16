import { erpFetch } from "@/lib/erp-api";
import type { DestinoProspecto, ProspectoFila, ProspectoMandado, PuedesMandar } from "@/lib/operativo-api";

/**
 * Ventas (`/erp/ventas`, puntos 9.1 y 9.2): prospectos y embudo de quien vende.
 * La regla vive en la API (`apps/api/src/crm`); aquí solo se piden y se pintan.
 */
export type VistaVentas = "mios" | "sin_dueno" | "equipo";
export type EstadoProspectos = "abiertos" | "perdidos" | "convertidos";

export type ProspectoVenta = ProspectoFila & { movido: string; mio: boolean };
export type ProspectosVenta = { veEquipo: boolean; puedes: PuedesMandar; filas: ProspectoVenta[] };

export type ResumenVentas = { prospectosMios: number; prospectosSinDueno: number; oportunidades: number; valorAbierto: number; veEquipo: boolean };

export type OportunidadTarjeta = {
  id: number;
  titulo: string;
  valor: number;
  probabilidad: number;
  cierre: string | null;
  movida: string;
  quien: string;
  correo: string | null;
  telefono: string | null;
  lleva: { id: number; nombre: string } | null;
  mia: boolean;
};
export type ColumnaEmbudo = { etapa: string; etiqueta: string; cuantas: number; total: number; esperado: number; oportunidades: OportunidadTarjeta[] };
export type Embudo = { veEquipo: boolean; abierto: { cuantas: number; total: number; esperado: number }; columnas: ColumnaEmbudo[] };

export type ProspectoNuevo = { nombre: string; empresa: string; telefono: string; correo: string; origen: string; notas: string };
export const PROSPECTO_VACIO: ProspectoNuevo = { nombre: "", empresa: "", telefono: "", correo: "", origen: "recomendacion", notas: "" };

const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};
const cuerpo = (datos: unknown) => ({ method: "POST", body: JSON.stringify(datos) });

export const resumenVentas = (token: string) => erpFetch<ResumenVentas>("crm/resumen", token);

export const listarProspectosVenta = (token: string, f: { vista: VistaVentas; estado: EstadoProspectos; buscar: string }) =>
  erpFetch<ProspectosVenta>(`crm/prospectos${qs({ vista: f.vista, estado: f.estado, buscar: f.buscar.trim() })}`, token);

export const crearProspectoVenta = (token: string, datos: ProspectoNuevo) => erpFetch<{ id: number }>("crm/prospectos", token, cuerpo(datos));

export const tomarProspecto = (token: string, id: number) => erpFetch<{ id: number }>(`crm/prospectos/${id}/tomar`, token, { method: "POST" });

export const cambiarProspecto = (token: string, id: number, datos: { accion: "calificar" | "perder" | "reabrir"; motivo?: string }) =>
  erpFetch<{ id: number; estado: string }>(`crm/prospectos/${id}`, token, { method: "PATCH", body: JSON.stringify(datos) });

export const convertirProspecto = (token: string, id: number, datos: { titulo: string; valor: number; cierre: string }) =>
  erpFetch<{ id: number }>(`crm/prospectos/${id}/oportunidad`, token, cuerpo(datos));

export const mandarProspectoVenta = (token: string, id: number, datos: { destino: DestinoProspecto; clienteId: number; titulo: string }) =>
  erpFetch<ProspectoMandado>(`crm/prospectos/${id}/mandar`, token, cuerpo(datos));

export const verEmbudo = (token: string, f: { vista: VistaVentas }) => erpFetch<Embudo>(`crm/embudo${qs({ vista: f.vista })}`, token);

export const cambiarOportunidad = (token: string, id: number, datos: { etapa?: string; motivo?: string; titulo?: string; valor?: number; cierre?: string | null }) =>
  erpFetch<{ id: number; etapa: string | null }>(`crm/oportunidades/${id}`, token, { method: "PATCH", body: JSON.stringify(datos) });

// ── Textos ────────────────────────────────────────────────────────────────────

const ESTADO_PROSPECTO: Record<string, string> = { NEW: "Nuevo", NURTURING: "En seguimiento", QUALIFIED: "Calificado", LOST: "Perdido", CONVERTED: "Convertido" };
export const etiquetaEstadoProspecto = (estado: string): string => ESTADO_PROSPECTO[estado] ?? estado;

/** Los orígenes que elige el vendedor al dar de alta (mismos que valida la API). */
export const ORIGENES_PROSPECTO = [
  { id: "recomendacion", etiqueta: "Recomendación" },
  { id: "visita", etiqueta: "Visita" },
  { id: "llamada", etiqueta: "Llamada" },
  { id: "redes", etiqueta: "Redes sociales" },
  { id: "evento", etiqueta: "Evento" },
  { id: "cliente_actual", etiqueta: "Cliente actual" },
  { id: "otro", etiqueta: "Otro" },
] as const;

/** De dónde llegó: lo que eligió el vendedor, o «Sitio web» para lo que entra por el formulario público. */
export function etiquetaOrigen(origen: string | null | undefined): string {
  const o = String(origen ?? "").trim();
  if (!o) return "Sin origen";
  const conocido = ORIGENES_PROSPECTO.find((x) => x.id === o);
  if (conocido) return conocido.etiqueta;
  if (/contact|web|sitio|nexara\.com/i.test(o)) return "Sitio web";
  return o;
}

/** A dónde se puede mover una oportunidad: las cinco etapas, ganarla o perderla. */
export const DESTINOS_DE_ETAPA = [
  { id: "DISCOVERY", etiqueta: "Primer contacto" },
  { id: "QUALIFICATION", etiqueta: "Levantamiento" },
  { id: "PROPOSAL", etiqueta: "Cotización enviada" },
  { id: "NEGOTIATION", etiqueta: "Negociación" },
  { id: "CLOSING", etiqueta: "Por cerrar" },
  { id: "WON", etiqueta: "Ganada" },
  { id: "LOST", etiqueta: "Perdida" },
] as const;

/** Lo que falta para guardar un prospecto, con las mismas reglas del servidor. `null` = se puede guardar. */
export function faltaEnProspecto(d: Pick<ProspectoNuevo, "nombre" | "empresa" | "telefono" | "correo">): string | null {
  if (!d.nombre.trim() && !d.empresa.trim()) return "escribe el nombre de la persona o de la empresa";
  const correo = d.correo.trim();
  const telefono = d.telefono.trim();
  if (!correo && !telefono) return "deja un teléfono o un correo";
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) return "el correo no se ve bien escrito";
  if (telefono && telefono.replace(/\D/g, "").length < 7) return "el teléfono lleva al menos 7 dígitos";
  return null;
}

const diaMes = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso)).replace(/\./g, "");

/** «Cierra 20 ene», «Debió cerrar 10 dic» o «Sin fecha de cierre». */
export function textoCierre(iso: string | null, ahora = new Date()): { texto: string; vencida: boolean } {
  if (!iso) return { texto: "Sin fecha de cierre", vencida: false };
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
  const vencida = iso.slice(0, 10) < hoy;
  return { texto: `${vencida ? "Debió cerrar" : "Cierra"} ${diaMes(iso)}`, vencida };
}
