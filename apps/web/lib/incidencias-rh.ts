/**
 * Incidencias y sanciones (maqueta del 24-12-2026). Qué procede, qué puede hacer cada quien y cómo se lee cada una lo
 * dice el servidor (`hr/incidencias/tablero`, `me/incidencias`); aquí solo se pinta y se pide.
 */
import { buildApiUrl } from "@/lib/api-base";
import { erpFetch } from "@/lib/erp-api";
import { withTenantHeaders } from "@/lib/tenant";

export const RUTA_INCIDENCIAS = "/erp/hr/incidencias";
export const RUTA_MIS_INCIDENCIAS = "/erp/mis-incidencias";

export type ClaveSituacion = "POR_DECIDIR" | "CON_DIRECCION" | "CERRADA";
export type Medida = "SOLO_REGISTRO" | "LLAMADA_ATENCION" | "DESCUENTO" | "JUSTIFICADA" | "SIN_EFECTO";
export type TonoSituacion = "warning" | "info" | "success" | "neutral" | "danger";

export type IncidenciaFila = {
  id: number;
  titulo: string;
  /** `AAAA-MM-DD`. */
  fecha: string;
  tipo: string;
  asunto: string | null;
  origen: string;
  /** «la levantó Almacén». */
  levanto: string;
  cantidad: number | null;
  monto: number | null;
  persona: { id: number; nombre: string; avatarUrl: string | null; puesto: string | null; jefe: string | null };
  situacion: { clave: ClaveSituacion; texto: string; tono: TonoSituacion };
  versionPedida: boolean;
  conVersion: boolean;
};

export type OpcionQueProcede = { clave: Exclude<Medida, "SIN_EFECTO">; titulo: string; texto: string; noProcede: string | null; causa?: "DIA_NO_TRABAJADO" | "ADEUDO" };

export type IncidenciaDetalle = IncidenciaFila & {
  hechos: Array<{ at: string | null; dia: string; titulo: string; texto: string | null }>;
  en90Dias: number;
  delMismoTipo: number;
  version: { pedidaAt: string | null; texto: string | null; at: string | null };
  decision: {
    clave: Medida;
    nota: string | null;
    por: string | null;
    at: string | null;
    causa: string | null;
    montoPropuesto: number | null;
    direccion: { estado: string; por: string | null; at: string | null } | null;
  } | null;
  /** Lo que escribió Dirección cuando no autorizó y la regresó. */
  notaAnterior: string | null;
  justificanteUrl: string | null;
  medida: { id: number; estado: string; pdfUrl: string | null } | null;
  cargo: { id: number; estado: string } | null;
  laVen: string[];
  puede: {
    decidir: boolean;
    pedirVersion: boolean;
    autorizar: boolean;
    reabrir: boolean;
    cargoPorPerdida: boolean;
    editar: boolean;
    escribirVersion: boolean;
  };
  /** Quien la abre es Dirección: el descuento que decide ya queda autorizado. */
  autoriza: boolean;
  opciones: OpcionQueProcede[];
};

export type TableroIncidencias = {
  /** `AAAA-MM`. */
  mes: string;
  acceso: { decide: boolean; autoriza: boolean; yo: number; /** Las bajas son solo de Recursos Humanos y Dirección General. */ bajas: "AUTORIZA" | "PIDE" | null };
  cifras: { delMes: number; conDireccion: number; personas: number; expedientesIncompletos: number };
  incidencias: IncidenciaFila[];
};

export type MisIncidencias = { mes: string; tieneGente: boolean; gestiona: boolean; mias: IncidenciaFila[]; equipo: IncidenciaFila[] };

export type PersonaRh = { id: number; nombre: string; avatarUrl: string | null; puesto: string | null; falta: string[]; incidencias90: number };

/** `rh`: el módulo completo. `propias`: lo mío y lo de mi gente. */
export type Fuente = "rh" | "propias";
const BASE: Record<Fuente, string> = { rh: "hr/incidencias", propias: "me/incidencias" };

const enviar = <T>(token: string, ruta: string, cuerpo: unknown = {}, method = "POST") => erpFetch<T>(ruta, token, { method, body: JSON.stringify(cuerpo) });

export const cargarTablero = (token: string, mes?: string) => erpFetch<TableroIncidencias>(`hr/incidencias/tablero${mes ? `?mes=${mes}` : ""}`, token);
export const cargarMias = (token: string, mes?: string) => erpFetch<MisIncidencias>(`me/incidencias${mes ? `?mes=${mes}` : ""}`, token);
export const cargarPersonal = (token: string) => erpFetch<{ personas: PersonaRh[] }>("hr/incidencias/personal", token).then((r) => r.personas);
export const abrirIncidencia = (token: string, id: number, fuente: Fuente) => erpFetch<IncidenciaDetalle>(`${BASE[fuente]}/${id}`, token);

export type Decidir = { medida: Medida; nota?: string; monto?: number; causa?: string };
export const decidirIncidencia = (token: string, id: number, d: Decidir) => enviar<IncidenciaDetalle>(token, `hr/incidencias/${id}/decidir`, d);
export const responderDescuento = (token: string, id: number, accion: "autorizar" | "rechazar", motivo?: string) =>
  enviar<IncidenciaDetalle>(token, `hr/incidencias/${id}/direccion`, { accion, motivo });
export const pedirVersion = (token: string, id: number) => enviar<IncidenciaDetalle>(token, `hr/incidencias/${id}/pedir-version`);
export const reabrirIncidencia = (token: string, id: number) => enviar<IncidenciaDetalle>(token, `hr/incidencias/${id}/reabrir`);
export const escribirVersion = (token: string, id: number, texto: string) => enviar<IncidenciaDetalle>(token, `me/incidencias/${id}/version`, { texto });

// ─── Registrar, corregir, importar y pasar a la nómina ───────────────────────

export const TIPOS_INCIDENCIA = [
  { clave: "RETARDO", nombre: "Retardo", unidad: "Minutos" },
  { clave: "FALTA_INJUSTIFICADA", nombre: "Falta injustificada", unidad: "Días" },
  { clave: "FALTA_JUSTIFICADA", nombre: "Falta justificada", unidad: "Días" },
  { clave: "PERMISO_CON_GOCE", nombre: "Permiso con goce", unidad: "Días" },
  { clave: "PERMISO_SIN_GOCE", nombre: "Permiso sin goce", unidad: "Días" },
  { clave: "INCAPACIDAD", nombre: "Incapacidad", unidad: "Días" },
  { clave: "VACACIONES", nombre: "Vacaciones", unidad: "Días" },
  { clave: "HORAS_EXTRA", nombre: "Horas extra", unidad: "Horas" },
  { clave: "BONO", nombre: "Bono", conMonto: true },
  { clave: "DESCUENTO", nombre: "Descuento", conMonto: true },
  { clave: "PRESTAMO", nombre: "Préstamo", conMonto: true },
  { clave: "OTRO", nombre: "Otra" },
] as const satisfies ReadonlyArray<{ clave: string; nombre: string; unidad?: string; conMonto?: boolean }>;

/** Las que pueden quedar esperando a que alguien decida qué procede; lo demás es un dato de nómina. */
const SE_DECIDEN: ReadonlySet<string> = new Set(["RETARDO", "FALTA_INJUSTIFICADA", "OTRO"]);
export const seDecide = (tipo: string) => SE_DECIDEN.has(tipo);

export function nombreDeTipo(tipo: string): string {
  const hallado = TIPOS_INCIDENCIA.find((t) => t.clave === tipo)?.nombre;
  if (hallado) return hallado;
  const limpio = tipo.toLowerCase().replace(/_/g, " ");
  return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

export type DatosIncidencia = {
  userId: number;
  fecha: string;
  tipo: string;
  concepto: string;
  cantidad?: string | null;
  monto?: string | null;
  justificanteUrl?: string | null;
  porDecidir?: boolean;
};

export const registrarIncidencia = (token: string, d: DatosIncidencia) => enviar<{ id: number; fecha: string }>(token, "hr/incidencias", d);
export const corregirIncidencia = (token: string, id: number, d: Omit<DatosIncidencia, "userId" | "porDecidir">) =>
  enviar<{ id: number }>(token, `hr/incidencias/${id}`, d, "PATCH");

export type ResultadoImportar = { creadas: number; noReconocidas: Array<{ fila: number; id?: string; nombre?: string; motivo: string }> };

export async function importarIncidencias(token: string, archivo: File): Promise<ResultadoImportar> {
  const cuerpo = new FormData();
  cuerpo.append("file", archivo);
  const res = await fetch(buildApiUrl("hr/incidencias/importar"), {
    method: "POST",
    credentials: "include",
    headers: withTenantHeaders({ Authorization: `Bearer ${token}` }),
    body: cuerpo,
  });
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || `HTTP ${res.status}`);
  const r = (await res.json()) as Partial<ResultadoImportar>;
  return { creadas: Number(r.creadas ?? 0), noReconocidas: r.noReconocidas ?? [] };
}

/** Los renglones con monto que RH capturó y que dirección todavía no pasa a la nómina de esa semana. */
export type PorPasar = { id: number; persona: string; concepto: string; tipo: string; monto: number };
const VAN_A_NOMINA: ReadonlySet<string> = new Set(["DESCUENTO", "FALTA_INJUSTIFICADA", "PRESTAMO"]);

export async function porPasarANomina(token: string, semana: string): Promise<PorPasar[]> {
  type Cruda = { id: number; tipo: string; concepto: string; estado: string; decision?: string | null; monto: string | number | null; user?: { nombre: string } };
  const filas = await erpFetch<Cruda[]>(`hr/incidencias?semana=${semana}`, token);
  return filas
    .filter((f) => f.estado === "REGISTRADA" && f.decision === "SOLO_REGISTRO" && VAN_A_NOMINA.has(f.tipo) && Number(f.monto) > 0)
    .map((f) => ({ id: f.id, persona: f.user?.nombre ?? "Sin nombre", concepto: f.concepto, tipo: f.tipo, monto: Number(f.monto) }));
}
export const pasarSemanaANomina = (token: string, semana: string) => enviar<{ aplicadas: number }>(token, "hr/incidencias/aplicar-semana", { semana });

// ─── Cómo se lee ──────────────────────────────────────────────────────────────

const ZONA = "America/Mexico_City";
export const hoyMx = (ahora = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(ahora);
const mediodia = (dia: string) => new Date(`${dia.slice(0, 10)}T12:00:00Z`);
const sinPunto = (t: string) => t.replace(/\./g, "");
const alInicio = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «Hoy», «Ayer», «Lun 14», o «Lun 14 nov» si es de otro mes. */
export function cuandoFue(dia: string, hoy = hoyMx()): string {
  if (dia === hoy) return "Hoy";
  const d = mediodia(dia);
  if (Math.round((mediodia(hoy).getTime() - d.getTime()) / 86_400_000) === 1) return "Ayer";
  const f = (o: Intl.DateTimeFormatOptions) => sinPunto(new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", ...o }).format(d));
  const mes = dia.slice(0, 7) === hoy.slice(0, 7) ? "" : ` ${f({ month: "short" })}${dia.slice(0, 4) === hoy.slice(0, 4) ? "" : ` ${dia.slice(0, 4)}`}`;
  return `${alInicio(f({ weekday: "short" }))} ${Number(dia.slice(8, 10))}${mes}`;
}

/** Un instante: «Hoy 9:30», «Mar 15 18:05». */
export function momento(iso: string, hoy = hoyMx()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hora = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${cuandoFue(hoyMx(d), hoy)} ${hora}`;
}

export function nombreDelMes(mes: string, hoy = hoyMx()): string {
  const [a, m] = mes.split("-").map(Number);
  const nombre = new Intl.DateTimeFormat("es-MX", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(a, m - 1, 15)));
  return alInicio(nombre) + (mes.slice(0, 4) === hoy.slice(0, 4) ? "" : ` ${a}`);
}

export function moverMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 15)).toISOString().slice(0, 7);
}

export const pesos = (n: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);

export const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? nombre;
/** «Ana Pérez» de un nombre completo: cabe junto a una fecha. */
export const nombreCorto = (nombre: string) => nombre.trim().split(/\s+/).slice(0, 2).join(" ");

/** «Israel, David y tú». */
export function enLista(nombres: string[]): string {
  if (nombres.length < 2) return nombres.join("");
  const ultimo = nombres[nombres.length - 1];
  return `${nombres.slice(0, -1).join(", ")} ${/^h?i(?!e)/i.test(ultimo) ? "e" : "y"} ${ultimo}`;
}
