import { erpFetch } from "@/lib/erp-api";
import type { DestinoProspecto, ProspectoFila, ProspectoMandado, PuedesMandar } from "@/lib/operativo-api";

/**
 * Ventas (`/erp/ventas`, puntos 9.1 y 9.2): prospectos y embudo de quien vende.
 * La regla vive en la API (`apps/api/src/crm`); aquí solo se piden y se pintan.
 */
export type VistaVentas = "mios" | "sin_dueno" | "equipo";
export type EstadoProspectos = "abiertos" | "perdidos" | "convertidos";

export type TipoSeguimiento = "llamada" | "whatsapp" | "correo" | "visita" | "reunion" | "otro";
/** El siguiente contacto con un prospecto o una oportunidad. */
export type Seguimiento = { id: number; tipo: TipoSeguimiento; cuando: string; nota: string | null };
export type Vendedor = { id: number; nombre: string; avatarUrl?: string | null };

export type ProspectoVenta = ProspectoFila & { movido: string; mio: boolean; seguimiento?: Seguimiento | null };
export type ProspectosVenta = { veEquipo: boolean; puedes: PuedesMandar; filas: ProspectoVenta[] };

export type ResumenVentas = {
  prospectosMios: number;
  prospectosSinDueno: number;
  oportunidades: number;
  valorAbierto: number;
  /** Seguimientos de hoy o atrasados. */
  seguimientosHoy?: number;
  veEquipo: boolean;
  /** Lo mismo de todo el equipo; solo para quien lo ve. */
  equipo?: { prospectos: number; oportunidades: number; valorAbierto: number; seguimientosHoy: number } | null;
};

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
  lleva: Vendedor | null;
  mia: boolean;
  seguimiento?: Seguimiento | null;
};
export type ColumnaEmbudo = { etapa: string; etiqueta: string; cuantas: number; total: number; esperado: number; oportunidades: OportunidadTarjeta[] };
/** Un prospecto que todavía no es oportunidad: primera columna del embudo. */
export type ProspectoTarjeta = {
  id: number;
  quien: string;
  mensaje: string | null;
  estado: string;
  correo: string | null;
  telefono: string | null;
  creado: string;
  lleva: Vendedor | null;
  mio: boolean;
  seguimiento: Seguimiento | null;
};
export type Embudo = {
  veEquipo: boolean;
  abierto: { cuantas: number; total: number; esperado: number };
  columnas: ColumnaEmbudo[];
  nuevos?: { cuantos: number; prospectos: ProspectoTarjeta[] };
  /** Las ganadas del mes en curso. */
  ganadas?: { cuantas: number; total: number; oportunidades: OportunidadTarjeta[] };
};

/** Un seguimiento de hoy o atrasado, con a quién buscar. */
export type SeguimientoPendiente = Seguimiento & {
  quien: string;
  de: string | null;
  telefono: string | null;
  correo: string | null;
  prospectoId: number | null;
  oportunidadId: number | null;
  lleva: Vendedor | null;
  mio: boolean;
};
export type SeguimientoNuevo = { tipo: TipoSeguimiento; cuando: string; nota?: string };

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

export const listarSeguimientos = (token: string, f: { vista: VistaVentas }) =>
  erpFetch<{ filas: SeguimientoPendiente[] }>(`crm/seguimientos${qs({ vista: f.vista })}`, token);

export const programarSeguimiento = (token: string, datos: SeguimientoNuevo & ({ prospectoId: number } | { oportunidadId: number })) =>
  erpFetch<{ id: number }>("crm/seguimientos", token, cuerpo(datos));

export const seguimientoHecho = (token: string, id: number, datos: { resultado: string; siguiente: SeguimientoNuevo | null }) =>
  erpFetch<{ id: number; siguiente: number | null }>(`crm/seguimientos/${id}/hecho`, token, cuerpo(datos));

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

// ── Seguimientos ──────────────────────────────────────────────────────────────

export const TIPOS_SEGUIMIENTO = [
  { id: "llamada", etiqueta: "Llamada", verbo: "Llamar" },
  { id: "whatsapp", etiqueta: "WhatsApp", verbo: "WhatsApp" },
  { id: "correo", etiqueta: "Correo", verbo: "Correo" },
  { id: "visita", etiqueta: "Visita", verbo: "Visita" },
  { id: "reunion", etiqueta: "Reunión", verbo: "Reunión" },
  { id: "otro", etiqueta: "Otro", verbo: "Seguir" },
] as const satisfies ReadonlyArray<{ id: TipoSeguimiento; etiqueta: string; verbo: string }>;

const ZONA = "America/Mexico_City";
const diaISO = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
const horaMx = (d: Date) => new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
const diaSemana = (d: Date) => new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, weekday: "short", day: "numeric" }).format(d).replace(/[.,]/g, "");

export type TonoSeguimiento = "danger" | "warning" | "info" | "neutral";

/** «hoy», «mañana», «jue 17», «ayer», «hace 6 días»: contado en días de México. */
export function cuandoToca(iso: string, ahora = new Date()): { texto: string; dias: number } {
  const d = new Date(iso);
  const dias = diasEntre(diaISO(ahora), diaISO(d));
  if (dias === 0) return { texto: "hoy", dias };
  if (dias === 1) return { texto: "mañana", dias };
  if (dias === -1) return { texto: "ayer", dias };
  if (dias < 0) return { texto: `hace ${-dias} días`, dias };
  return { texto: dias < 7 ? diaSemana(d) : diaMes(`${diaISO(d)}T12:00:00.000Z`), dias };
}

/** La etiqueta de la tarjeta: «Llamar hoy», «Visita jue 17», «Seguir mañana», «Venció ayer». */
export function textoSeguimiento(s: Pick<Seguimiento, "tipo" | "cuando">, ahora = new Date()): { texto: string; tono: TonoSeguimiento } {
  const verbo = TIPOS_SEGUIMIENTO.find((t) => t.id === s.tipo)?.verbo ?? "Seguir";
  const { texto, dias } = cuandoToca(s.cuando, ahora);
  if (dias < 0) return { texto: `Venció ${texto}`, tono: "danger" };
  const tono: TonoSeguimiento = dias === 0 ? "danger" : dias === 1 ? "warning" : s.tipo === "visita" || s.tipo === "reunion" ? "info" : "neutral";
  return { texto: `${verbo} ${texto}`, tono };
}

/** La etiqueta de «Hoy te toca»: «Venció ayer», «Hoy 12:00 p.m.». */
export function textoVence(iso: string, ahora = new Date()): { texto: string; tono: TonoSeguimiento } {
  const { texto, dias } = cuandoToca(iso, ahora);
  if (dias < 0) return { texto: `Venció ${texto}`, tono: "danger" };
  const d = new Date(iso);
  const hora = horaMx(d);
  return { texto: dias === 0 ? `Hoy ${hora}` : texto, tono: d.getTime() < ahora.getTime() ? "warning" : "info" };
}

/** Del día y la hora que la persona eligió (en México) al instante que guarda la API. México va en UTC-6 todo el año. */
export const instanteMx = (dia: string, hora: string): string => new Date(`${dia}T${hora || "12:00"}:00-06:00`).toISOString();

/** El día de México, dentro de `n` días: los atajos «Mañana», «En 3 días». */
export const diaEn = (n: number, ahora = new Date()): string => diaISO(new Date(ahora.getTime() + n * 86_400_000));

/** «Ana Ruiz · Bodegas del Sur» se escribe con la empresa grande y la persona abajo. */
export function partesDeQuien(quien: string): { empresa: string; persona: string | null } {
  const [persona, ...resto] = quien.split(" · ");
  const empresa = resto.join(" · ").trim();
  return empresa ? { empresa, persona: persona!.trim() } : { empresa: quien, persona: null };
}

/** Las columnas del embudo aprobado: «Por cerrar» se junta con Negociación y se distingue con su etiqueta. */
export type ColumnaTablero = { id: string; titulo: string; etapas: readonly string[]; destino: string };
export const COLUMNAS_TABLERO: readonly ColumnaTablero[] = [
  { id: "nuevo", titulo: "Nuevo", etapas: ["DISCOVERY"], destino: "DISCOVERY" },
  { id: "levantamiento", titulo: "Levantamiento", etapas: ["QUALIFICATION"], destino: "QUALIFICATION" },
  { id: "cotizado", titulo: "Cotizado", etapas: ["PROPOSAL"], destino: "PROPOSAL" },
  { id: "negociacion", titulo: "Negociación", etapas: ["NEGOTIATION", "CLOSING"], destino: "NEGOTIATION" },
  { id: "ganado", titulo: "Ganado", etapas: ["WON"], destino: "WON" },
];
