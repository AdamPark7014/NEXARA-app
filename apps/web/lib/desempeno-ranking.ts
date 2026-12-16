/**
 * Desempeño (rehecho el 14-12-2026, paquete H de la reestructura).
 * La regla vive en la API (`apps/api/src/desempeno`): aquí solo se lee y se presenta.
 */
import { erpFetch } from "@/lib/erp-api";

export const DESEMPENO_PATH = "/erp/desempeno";

export type Grupo = "campo" | "mandos";
export type Nivel = "ALTO" | "EN_TIEMPO" | "BAJO";
export type Resultado = "ALTO" | "EN_TIEMPO" | "BAJO" | "NO_CUMPLIDA" | "SIN_PLAN" | "SIN_TIEMPO";

export type Resumen = {
  indice: number | null;
  nivel: Nivel | null;
  medidas: number;
  alto: number;
  enTiempo: number;
  bajo: number;
  noCumplidas: number;
  sinMedir: number;
  horasPlan: number;
  horasReales: number;
};

export type Persona = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };

export type Fila = { persona: Persona; lugar: number | null; resumen: Resumen; soyYo: boolean };

export type Ranking = {
  desde: string;
  hasta: string;
  grupo: Grupo;
  grupos: Array<{ id: Grupo; titulo: string; quienes: string }>;
  minimoMedidas: number;
  /** ±% del plan que es «en tiempo» con las reglas vigentes (Parámetros › Desempeño). */
  holguraPct?: number;
  comoSeCalcula: string[];
  equipo: Resumen;
  filas: Fila[];
  generadoAt: string;
};

export type ActividadMedida = {
  id: number;
  folio: string;
  titulo: string;
  dia: string;
  estatus: string;
  resultado: Resultado;
  desviacionPct: number | null;
  planMin: number | null;
  realMin: number | null;
};

export type Detalle = { desde: string; hasta: string; persona: Persona; resumen: Resumen; actividades: ActividadMedida[] };

export type Periodo = "semana" | "mes";

export function fetchRanking(token: string, r: { desde: string; hasta: string }, grupo?: Grupo | null): Promise<Ranking> {
  const q = new URLSearchParams({ desde: r.desde, hasta: r.hasta });
  if (grupo) q.set("grupo", grupo);
  return erpFetch<Ranking>(`desempeno?${q}`, token);
}

export function fetchDetalle(token: string, userId: number, r: { desde: string; hasta: string }): Promise<Detalle> {
  return erpFetch<Detalle>(`desempeno/persona/${userId}?${new URLSearchParams(r)}`, token);
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const dia = (s: string) => new Date(`${s}T12:00:00Z`);

/** Hoy en México, `AAAA-MM-DD`. */
export function hoyMx(ahora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(ahora);
}

/** El periodo que contiene `ref`: semana de lunes a domingo o el mes. */
export function periodoDe(p: Periodo, ref: string): { desde: string; hasta: string } {
  const d = dia(ref);
  if (p === "mes") {
    const ini = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 12));
    const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12));
    return { desde: iso(ini), hasta: iso(fin) };
  }
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const fin = new Date(d);
  fin.setUTCDate(fin.getUTCDate() + 6);
  return { desde: iso(d), hasta: iso(fin) };
}

/** El periodo anterior (−1) o siguiente (+1). */
export function moverPeriodo(p: Periodo, desde: string, paso: -1 | 1): { desde: string; hasta: string } {
  const d = dia(desde);
  if (p === "mes") d.setUTCMonth(d.getUTCMonth() + paso);
  else d.setUTCDate(d.getUTCDate() + 7 * paso);
  return periodoDe(p, iso(d));
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «7 – 13 dic», «28 dic – 3 ene» o «diciembre 2026». */
export function etiquetaPeriodo(p: Periodo, desde: string, hasta: string): string {
  const a = dia(desde);
  const b = dia(hasta);
  if (p === "mes") return `${MESES_LARGOS[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
  if (a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()} – ${b.getUTCDate()} ${MESES[b.getUTCMonth()]}`;
  return `${a.getUTCDate()} ${MESES[a.getUTCMonth()]} – ${b.getUTCDate()} ${MESES[b.getUTCMonth()]}`;
}

export function diaCorto(s: string): string {
  const d = dia(s);
  const dias = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  return `${dias[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}

export const NIVEL: Record<Nivel, { label: string; tone: "success" | "info" | "warning" }> = {
  ALTO: { label: "Alto", tone: "success" },
  EN_TIEMPO: { label: "En tiempo", tone: "info" },
  BAJO: { label: "Bajo", tone: "warning" },
};

export const RESULTADO: Record<Resultado, { label: string; tone: "success" | "info" | "warning" | "danger" | "neutral" }> = {
  ALTO: { label: "Antes del plan", tone: "success" },
  EN_TIEMPO: { label: "En tiempo", tone: "info" },
  BAJO: { label: "Después del plan", tone: "warning" },
  NO_CUMPLIDA: { label: "No cumplida", tone: "danger" },
  SIN_PLAN: { label: "Sin horas planeadas", tone: "neutral" },
  SIN_TIEMPO: { label: "Sin tiempo registrado", tone: "neutral" },
};

/** «2 h 30 min», «45 min». */
export function minutos(m: number | null): string {
  if (m == null) return "—";
  const r = Math.round(m);
  const h = Math.floor(r / 60);
  const mm = r % 60;
  if (!h) return `${mm} min`;
  return mm ? `${h} h ${mm} min` : `${h} h`;
}

/** Ancho de la barra: el índice entre 50 y 150 se reparte en 0–100 %. */
export function anchoBarra(indice: number | null): number {
  if (indice == null) return 0;
  return Math.max(4, Math.min(100, indice - 50));
}

/** Lectura corta de una fila: «8 actividades · 1 no cumplida». */
export function lecturaFila(r: Resumen): string {
  const partes = [`${r.medidas} ${r.medidas === 1 ? "actividad" : "actividades"}`];
  if (r.noCumplidas) partes.push(`${r.noCumplidas} no ${r.noCumplidas === 1 ? "cumplida" : "cumplidas"}`);
  return partes.join(" · ");
}
