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

export type ResumenOperativo = { comercialAbiertas: number; tareasAbiertas: number; clientesFinales: number; clientesArchivados?: number; prospectos?: number };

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
  /** Lo más reciente con él. Las cotizaciones que esta persona no puede ver no cuentan. */
  ultimo?: UltimoMovimiento | null;
};

export type UltimoMovimiento = { que: "venta" | "cotizacion"; fecha: string; estado: string };

/** Uno que ya existe y se parece al que se quiere dar de alta. */
export type ClienteFinalParecido = { id: number; nombre: string; contacto: string | null; archivado: boolean; porque: string; seguro: boolean };

export type ClienteFinalFicha = {
  id: number;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  rfc: string | null;
  notas: string | null;
  archivadoAt: string | null;
  createdAt: string;
  actividades: Array<{
    id: number;
    anNumber: string | null;
    titulo: string;
    estatus: string;
    abierta: boolean;
    /** `false`: cancelada. Se ve, pero no cuenta como venta. */
    cuenta?: boolean;
    fechaEntregaEsperada: string | null;
    fechaFinalizacion?: string | null;
    responsable: PersonaCorta | null;
  }>;
  cotizaciones: Array<{ id: number; quoteNumber: string; projectName: string | null; status: string; total: number; issueDate: string | null; sentAt?: string | null }>;
  documentos: Array<{ id: number; folio: string; titulo: string; tipo: string; estado: string; createdAt: string; emitidoAt?: string | null }>;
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

export const parecidosDeClienteFinal = (token: string, f: { nombre: string; rfc?: string }) =>
  erpFetch<ClienteFinalParecido[]>(`operativo/clientes/parecidos${qs({ nombre: f.nombre.trim(), rfc: f.rfc?.trim() })}`, token);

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

// ── Prospectos (punto 5.4) ───────────────────────────────────────────────────
// Quien escribe y ya es cliente se manda directo a un proyecto o a un ticket de servicio. La API decide
// a quién reconoce y quién puede mandarlo; aquí solo se pinta y se pide.

export type DestinoProspecto = "proyecto" | "servicio";
export type RazonCoincidencia = "correo" | "telefono" | "nombre" | "dominio";
export type ClienteReconocido = { vertiente: DestinoProspecto; id: number; nombre: string; por: RazonCoincidencia };

export type ProspectoFila = {
  id: number;
  nombre: string | null;
  empresa: string | null;
  correo: string | null;
  telefono: string | null;
  origen: string | null;
  estado: string;
  mensaje: string;
  creado: string;
  tomadoPor: { id: number; nombre: string } | null;
  yaEsCliente: ClienteReconocido[];
};

export type PuedesMandar = { proyecto: boolean; servicio: boolean };
export type ProspectosRespuesta = { puedes: PuedesMandar; filas: ProspectoFila[] };
export type ProspectoMandado = { destino: DestinoProspecto; id: number; folio: string | null; ruta: string };

export const listarProspectos = (token: string) => erpFetch<ProspectosRespuesta>("operativo/prospectos", token);

export const mandarProspecto = (token: string, id: number, datos: { destino: DestinoProspecto; clienteId: number; titulo: string }) =>
  erpFetch<ProspectoMandado>(`operativo/prospectos/${id}/mandar`, token, { method: "POST", body: JSON.stringify(datos) });

const RAZONES: Record<RazonCoincidencia, string> = {
  correo: "mismo correo",
  telefono: "mismo teléfono",
  nombre: "mismo nombre",
  dominio: "correo de la misma empresa",
};

/** Por qué creemos que ya es cliente, dicho con palabras. */
export const razonEnPalabras = (por: RazonCoincidencia): string => RAZONES[por] ?? "datos parecidos";

const TITULO_MAX = 80;

/** La primera frase de lo que escribió, como punto de partida para el título. Nunca corta una palabra. */
export function tituloSugerido(mensaje: string | null | undefined): string {
  const frase = String(mensaje ?? "")
    .trim()
    .split(/\n|(?<=[.!?…])\s/)[0]
    .replace(/[.!?…]+$/, "")
    .trim();
  if (frase.length <= TITULO_MAX) return frase;
  const corte = frase.lastIndexOf(" ", TITULO_MAX);
  return frase.slice(0, corte > 20 ? corte : TITULO_MAX).trim();
}

/** «Ana Ruiz · TaskUs», o lo que haya para nombrar a quien escribe. */
export function quienEs(p: Pick<ProspectoFila, "nombre" | "empresa" | "correo" | "telefono">): string {
  const nombres = [p.nombre, p.empresa].map((v) => v?.trim()).filter(Boolean);
  if (nombres.length) return nombres.join(" · ");
  return p.correo?.trim() || p.telefono?.trim() || "Sin nombre";
}

const sinAcentos = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** La búsqueda de la pantalla: nombre, empresa, correo o teléfono. */
export function filtrarProspectos(filas: ProspectoFila[], buscar: string): ProspectoFila[] {
  const q = sinAcentos(buscar.trim());
  if (!q) return filas;
  return filas.filter((p) => sinAcentos([p.nombre, p.empresa, p.correo, p.telefono].filter(Boolean).join(" ")).includes(q));
}

/** «15 dic»: el día en que escribió, en hora de México. */
export function diaCorto(iso: string): string {
  const f = new Date(iso);
  if (Number.isNaN(f.getTime())) return "";
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" }).format(f).replace(/\./g, "");
}

const COTIZACION_EN_PALABRAS: Record<string, string> = {
  DRAFT: "cotización en borrador",
  SENT: "cotización enviada",
  APPROVED: "cotización ganada",
  REJECTED: "cotización perdida",
  EXPIRED: "cotización vencida",
};

/** «última venta 12 dic», «cotización enviada 10 dic»: lo más reciente, dicho en su renglón. */
export function loUltimo(u: UltimoMovimiento | null | undefined): string | null {
  if (!u) return null;
  return `${u.que === "venta" ? "última venta" : (COTIZACION_EN_PALABRAS[u.estado] ?? "cotización")} ${diaCorto(u.fecha)}`;
}

/** «desde octubre», y con el año si no es este. */
export function desdeCuando(iso: string, ahora = new Date()): string {
  const f = new Date(iso);
  if (Number.isNaN(f.getTime())) return "";
  const parte = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat("es-MX", { ...o, timeZone: "America/Mexico_City" }).format(d);
  const mes = parte({ month: "long" }, f);
  const anio = parte({ year: "numeric" }, f);
  return anio === parte({ year: "numeric" }, ahora) ? `desde ${mes}` : `desde ${mes} de ${anio}`;
}

const TITULOS = new Set(["dr", "dra", "lic", "ing", "arq", "sr", "sra", "de", "del", "la", "las", "el", "los", "y"]);

/** Dos letras para su cuadro: «Consultorio Dra. Méndez» → CM. */
export function iniciales(nombre: string): string {
  const todas = nombre.trim().split(/\s+/).filter(Boolean);
  const utiles = todas.filter((p) => !TITULOS.has(p.toLowerCase().replace(/\./g, "")));
  const p = utiles.length ? utiles : todas;
  return (p.length > 1 ? p[0][0] + p[1][0] : (p[0] ?? "").slice(0, 2)).toUpperCase();
}
