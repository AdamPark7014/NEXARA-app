/**
 * NEXARA · Reportes: contrato con `GET exports/reportes` (qué puede descargar cada quien y lo último que descargó),
 * la descarga del archivo y los periodos de la pantalla. Qué le toca a cada puesto lo decide el servidor.
 */
import { buildApiUrl } from "@/lib/api-base";
import { errorDelRango } from "@/lib/contabilidad-hoy";
import { erpFetch } from "@/lib/erp-api";
import { withTenantHeaders } from "@/lib/tenant";

export type ClaveReporte =
  | "actividades"
  | "asistencia"
  | "indicadores"
  | "evidencias"
  | "viaticos"
  | "vehiculos"
  | "cotizaciones"
  | "proyectos"
  | "facturas"
  | "clientes"
  | "usuarios";
export type FormatoReporte = "xlsx" | "pdf";
export type FichaReporte = {
  clave: ClaveReporte;
  titulo: string;
  descripcion: string;
  formatos: FormatoReporte[];
  /** `false`: sale como está hoy, sin fechas. */
  conPeriodo: boolean;
  /** Cuántos días caben en un archivo (los que llevan fotos). */
  topeDias?: number;
};
export type DescargaReciente = { clave: ClaveReporte; titulo: string; desde: string | null; hasta: string | null; formato: FormatoReporte; at: string };
export type PantallaReportes = { reportes: FichaReporte[]; recientes: DescargaReciente[]; hoy: string };
export type Fechas = { desde: string; hasta: string };

export const NOMBRE_FORMATO: Record<FormatoReporte, string> = { xlsx: "Excel", pdf: "PDF" };

export const cargarReportes = (token: string) => erpFetch<PantallaReportes>("exports/reportes", token);

/** El nombre que puso el servidor; sin él, uno que se entienda en la carpeta de descargas. */
export function nombreDelArchivo(cabecera: string | null, respaldo: string): string {
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cabecera ?? "");
  if (!m) return respaldo;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

export async function pedirReporte(
  token: string,
  clave: ClaveReporte,
  formato: FormatoReporte,
  fechas: Fechas | null,
): Promise<{ archivo: Blob; nombre: string }> {
  const q = new URLSearchParams({ ...(fechas ?? {}), formato });
  const res = await fetch(buildApiUrl(`exports/reportes/${clave}?${q}`), {
    credentials: "include",
    headers: withTenantHeaders({ Authorization: `Bearer ${token}` }),
  });
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || `HTTP ${res.status}`);
  const respaldo = `${clave}${fechas ? `-${fechas.desde}-a-${fechas.hasta}` : ""}.${formato}`;
  return { archivo: await res.blob(), nombre: nombreDelArchivo(res.headers.get("Content-Disposition"), respaldo) };
}

/* ── Periodos ───────────────────────────────────────────────────────────── */

export type PeriodoRapido = "semana" | "mes" | "anterior" | "trimestre" | "anio";
export const PERIODOS_RAPIDOS: ReadonlyArray<{ id: PeriodoRapido; nombre: string }> = [
  { id: "semana", nombre: "Esta semana" },
  { id: "mes", nombre: "Este mes" },
  { id: "anterior", nombre: "Mes anterior" },
  { id: "trimestre", nombre: "Último trimestre" },
  { id: "anio", nombre: "Este año" },
];

const DIA_MS = 86_400_000;
const dia = (v: string) => Date.parse(`${v}T00:00:00Z`);
const texto = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** El primer día del mes que está `atras` meses antes, y el último si se pide. */
const primero = (hoy: string, atras: number) => texto(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1 - atras, 1));

export function fechasDe(p: PeriodoRapido, hoy: string): Fechas {
  switch (p) {
    case "semana":
      return { desde: texto(dia(hoy) - ((new Date(dia(hoy)).getUTCDay() + 6) % 7) * DIA_MS), hasta: hoy };
    case "mes":
      return { desde: primero(hoy, 0), hasta: hoy };
    case "anterior":
      return { desde: primero(hoy, 1), hasta: texto(dia(primero(hoy, 0)) - DIA_MS) };
    // Los últimos tres meses contando este: cabe en los reportes que llevan fotos.
    case "trimestre":
      return { desde: primero(hoy, 2), hasta: hoy };
    case "anio":
      return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy };
  }
}

export const iguales = (a: Fechas, b: Fechas) => a.desde === b.desde && a.hasta === b.hasta;
export const diasDe = (f: Fechas) => Math.round((dia(f.hasta) - dia(f.desde)) / DIA_MS) + 1;

/** El tope de cualquier reporte (el servidor no acepta más). */
export const TOPE_DIAS = 366;

/** Lo que hay que corregir en unas fechas escritas a mano, o `null` si están bien. */
export function errorDeFechas(f: Fechas): { campo: "desde" | "hasta"; mensaje: string } | null {
  const mal = errorDelRango({ from: f.desde, to: f.hasta });
  if (mal) return { campo: mal.campo === "from" ? "desde" : "hasta", mensaje: mal.mensaje };
  return diasDe(f) > TOPE_DIAS ? { campo: "hasta", mensaje: "El periodo puede ser de hasta un año." } : null;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const corto = (v: string) => MESES[Number(v.slice(5, 7)) - 1].slice(0, 3);
const num = (v: string) => Number(v.slice(8));

/** «1 al 24 dic», «3 nov al 5 dic», «24 dic». El año solo cuando no es el de hoy. */
export function fechasLegibles(f: Fechas, hoy: string): string {
  const anio = (v: string) => (v.slice(0, 4) === hoy.slice(0, 4) ? "" : ` ${v.slice(0, 4)}`);
  const fin = `${num(f.hasta)} ${corto(f.hasta)}${anio(f.hasta)}`;
  if (f.desde === f.hasta) return fin;
  if (f.desde.slice(0, 7) === f.hasta.slice(0, 7)) return `${num(f.desde)} al ${fin}`;
  const inicio = `${num(f.desde)} ${corto(f.desde)}${f.desde.slice(0, 4) === f.hasta.slice(0, 4) ? "" : anio(f.desde) || ` ${f.desde.slice(0, 4)}`}`;
  return `${inicio} al ${fin}`;
}

/** Como se dice de corrido en «Descargas recientes»: «diciembre», «2025», «1 al 24 dic»; sin fechas, `null`. */
export function periodoDicho(desde: string | null, hasta: string | null, hoy: string): string | null {
  if (!desde || !hasta) return null;
  const f = { desde, hasta };
  const mesEntero = desde.slice(0, 7) === hasta.slice(0, 7) && desde.endsWith("-01") && texto(dia(hasta) + DIA_MS).endsWith("-01");
  if (mesEntero) return `${MESES[Number(desde.slice(5, 7)) - 1]}${desde.slice(0, 4) === hoy.slice(0, 4) ? "" : ` ${desde.slice(0, 4)}`}`;
  if (desde.endsWith("-01-01") && hasta === `${desde.slice(0, 4)}-12-31`) return desde.slice(0, 4);
  return fechasLegibles(f, hoy);
}

const ZONA = "America/Mexico_City";
const diaMx = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: ZONA });

/** Cuándo se descargó: «11:20», «ayer» o «14 dic». */
export function cuandoFue(at: string, ahora: Date = new Date()): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const el = diaMx(d);
  const hoy = diaMx(ahora);
  if (el === hoy) return d.toLocaleTimeString("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hourCycle: "h23" });
  if (el === texto(dia(hoy) - DIA_MS)) return "ayer";
  return fechasLegibles({ desde: el, hasta: el }, hoy);
}

/** Los que coinciden con lo escrito, sin fijarse en acentos ni mayúsculas. */
export function filtrarReportes(reportes: FichaReporte[], busqueda: string): FichaReporte[] {
  const llano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const palabras = llano(busqueda).split(/\s+/).filter(Boolean);
  if (!palabras.length) return reportes;
  return reportes.filter((r) => {
    const donde = llano(`${r.titulo} ${r.descripcion} ${r.formatos.map((f) => NOMBRE_FORMATO[f]).join(" ")}`);
    return palabras.every((p) => donde.includes(p));
  });
}
