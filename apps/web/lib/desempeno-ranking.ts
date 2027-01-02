/**
 * Desempeño (rehecho el 14-12-2026, paquete H de la reestructura).
 * La regla vive en la API (`apps/api/src/desempeno`): aquí solo se lee y se presenta.
 */
import { erpFetch } from "@/lib/erp-api";

export const DESEMPENO_PATH = "/erp/desempeno";

export type Grupo = "campo" | "mandos";
export type Nivel = "ALTO" | "EN_TIEMPO" | "BAJO";
/** Lo terminado que no suma para el lugar, y por qué. El mismo texto que en las apps. */
export function noCuentan(r: { sinMedir?: number; sinPlan?: number } | null | undefined): string | null {
  const n = r?.sinMedir ?? 0;
  if (n <= 0) return null;
  // Un servidor anterior no manda `sinPlan`: se dicen las dos razones.
  const falta = r?.sinPlan === n ? "faltan horas planeadas" : r?.sinPlan === 0 ? "falta tiempo registrado" : "faltan horas planeadas o tiempo registrado";
  return n === 1 ? `1 terminada no cuenta para el lugar: le ${falta}.` : `${n} terminadas no cuentan para el lugar: les ${falta}.`;
}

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
  sinPlan?: number;
  horasPlan: number;
  horasReales: number;
};

export type Persona = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };

/** «En tiempo y forma»: en su día y con su evidencia completa (24-12-2026). */
export type Forma = "cumplida" | "observada" | "no_cumplida";
export type MotivoForma = "cierre" | "registrada" | "tarde" | "evidencia" | "devuelta";

export type ResumenForma = {
  total: number;
  hechas: number;
  enForma: number;
  enFormaPct: number | null;
  evidenciaPct: number | null;
  /** null también cuando quien mira no debe verlas (un compañero). */
  estrellas: number | null;
  calificadas: number;
  noCumplidas: number;
};

export type FormaActividad = {
  forma: Forma;
  motivos: MotivoForma[];
  detalle: string | null;
  evidencia: "completa" | "incompleta" | "no_aplica";
  estrellas: number | null;
};

export type Fila = {
  persona: Persona;
  lugar: number | null;
  resumen: Resumen;
  forma: ResumenForma;
  /** Puntos del índice contra el periodo anterior. */
  cambio: number | null;
  /** Su jefe, dirección, RH o la propia persona: ven estrellas y motivos. */
  veDetalle: boolean;
  soyYo: boolean;
};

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
  equipoForma: ResumenForma;
  /** Entra a este rango por tener gente ahí: solo salen los suyos. */
  soloMiGente: boolean;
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
  forma: FormaActividad | null;
};

export type HerramientaTarde = { id: number; nombre: string; dias: number; devuelta: boolean };

export type Detalle = {
  desde: string;
  hasta: string;
  persona: Persona;
  resumen: Resumen;
  forma: ResumenForma;
  jefe: string | null;
  veDetalle: boolean;
  lectura: string | null;
  herramientasTarde: HerramientaTarde[];
  actividades: ActividadMedida[];
};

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

/** Número de semana del año (ISO): «Semana 51». */
export function semanaDelAnio(desde: string): number {
  const d = dia(desde);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); // el jueves manda el año
  const jueves1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4, 12));
  jueves1.setUTCDate(jueves1.getUTCDate() + 3 - ((jueves1.getUTCDay() + 6) % 7));
  return 1 + Math.round((d.getTime() - jueves1.getTime()) / (7 * 86_400_000));
}

/** «14 al 20 de diciembre», «28 de diciembre al 3 de enero» o «Diciembre 2026». */
export function etiquetaLarga(p: Periodo, desde: string, hasta: string): string {
  const a = dia(desde);
  const b = dia(hasta);
  const mesA = MESES_LARGOS[a.getUTCMonth()]!;
  const mesB = MESES_LARGOS[b.getUTCMonth()]!;
  if (p === "mes") return `${mesA[0]!.toUpperCase()}${mesA.slice(1)} ${a.getUTCFullYear()}`;
  if (mesA === mesB) return `${a.getUTCDate()} al ${b.getUTCDate()} de ${mesB}`;
  return `${a.getUTCDate()} de ${mesA} al ${b.getUTCDate()} de ${mesB}`;
}

const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const LETRAS = ["D", "L", "M", "M", "J", "V", "S"];

export type ColumnaPeriodo = { id: string; corta: string; nombre: string; cumplidas: number; /** A tiempo y completas, pero su jefe aún no las revisa: en verde parecían aprobadas. */ porRevisar: number; observadas: number; noCumplidas: number };

/**
 * La semana día por día (sábado y domingo solo si hubo algo) o el mes semana por semana.
 * Lo que la API no pudo valorar no se pinta.
 */
export function columnasDelPeriodo(p: Periodo, desde: string, hasta: string, actividades: Array<Pick<ActividadMedida, "dia" | "forma"> & { estatus?: string }>): ColumnaPeriodo[] {
  const cols: ColumnaPeriodo[] = [];
  const donde = new Map<string, ColumnaPeriodo>();
  for (let d = dia(desde); iso(d) <= hasta; d.setUTCDate(d.getUTCDate() + 1)) {
    const clave = iso(d);
    const dow = d.getUTCDay();
    if (p === "semana") {
      const c = { id: clave, corta: LETRAS[dow]!, nombre: `${DIAS_LARGOS[dow]} ${d.getUTCDate()}`, cumplidas: 0, porRevisar: 0, observadas: 0, noCumplidas: 0 };
      cols.push(c);
      donde.set(clave, c);
      continue;
    }
    if (!cols.length || dow === 1) {
      cols.push({ id: clave, corta: String(d.getUTCDate()), nombre: `semana del ${d.getUTCDate()}`, cumplidas: 0, porRevisar: 0, observadas: 0, noCumplidas: 0 });
    }
    donde.set(clave, cols[cols.length - 1]!);
  }
  for (const a of actividades) {
    const c = donde.get(a.dia);
    if (!c || !a.forma) continue;
    if (a.forma.forma === "cumplida" && a.estatus === "Por Validar") c.porRevisar++;
    else if (a.forma.forma === "cumplida") c.cumplidas++;
    else if (a.forma.forma === "observada") c.observadas++;
    else c.noCumplidas++;
  }
  const total = (c: ColumnaPeriodo) => c.cumplidas + c.porRevisar + c.observadas + c.noCumplidas;
  if (p === "mes") return cols;
  return cols.filter((c) => total(c) > 0 || (c.corta !== "S" && c.corta !== "D"));
}

export type MotivoDelPeriodo = { clave: MotivoForma | "despues"; titulo: string; sub: string; actividades: ActividadMedida[] };

const TITULO_MOTIVO: Record<MotivoDelPeriodo["clave"], [string, string]> = {
  cierre: ["Se cerró sola al terminar la jornada", "Se cerraron solas al terminar la jornada"],
  registrada: ["Su jefe la registró como no cumplida", "Su jefe las registró como no cumplidas"],
  tarde: ["Se entregó tarde", "Se entregaron tarde"],
  evidencia: ["Quedó sin su evidencia completa", "Quedaron sin su evidencia completa"],
  devuelta: ["Tiene la evidencia devuelta", "Tienen la evidencia devuelta"],
  despues: ["Tardó más de lo planeado", "Tardaron más de lo planeado"],
};

/** «jueves y viernes», «lunes, martes y jueves»; en un mes, las fechas. */
function enQueDias(acts: ActividadMedida[]): string {
  const dias = [...new Set(acts.map((a) => a.dia))].sort();
  const mismos = dias.length > 1 && dia(dias[dias.length - 1]!).getTime() - dia(dias[0]!).getTime() >= 7 * 86_400_000;
  const nombres = dias.slice(0, 4).map((d) => (mismos ? `${dia(d).getUTCDate()} ${MESES[dia(d).getUTCMonth()]}` : DIAS_LARGOS[dia(d).getUTCDay()]!));
  if (dias.length > 4) return `En ${dias.length} días distintos`;
  const ultimo = nombres.pop()!;
  const texto = nombres.length ? `${nombres.join(", ")} y ${ultimo}` : ultimo;
  return `${texto[0]!.toUpperCase()}${texto.slice(1)}`;
}

/** Lo que bajó el periodo, de lo que más pesa a lo que menos. Una actividad puede salir en dos renglones. */
export function motivosDelPeriodo(actividades: ActividadMedida[]): MotivoDelPeriodo[] {
  const orden: MotivoDelPeriodo["clave"][] = ["cierre", "registrada", "tarde", "evidencia", "devuelta", "despues"];
  return orden
    .map((clave) => {
      const acts = actividades.filter((a) => (clave === "despues" ? a.resultado === "BAJO" : a.forma?.motivos.includes(clave)));
      const causas = clave === "registrada" ? [...new Set(acts.map((a) => a.forma?.detalle).filter(Boolean))] : [];
      const sub = acts.length ? [enQueDias(acts), ...causas.slice(0, 2)].join(" · ") : "";
      return { clave, titulo: TITULO_MOTIVO[clave][acts.length === 1 ? 0 : 1], sub, actividades: acts };
    })
    .filter((m) => m.actividades.length)
    .sort((a, b) => b.actividades.length - a.actividades.length);
}

/** Color de un porcentaje: verde desde 90, ámbar desde 80. */
export function tonoPct(pct: number | null): "success" | "warning" | "danger" | "neutral" {
  if (pct == null) return "neutral";
  return pct >= 90 ? "success" : pct >= 80 ? "warning" : "danger";
}

export function textoCambio(cambio: number): string {
  return cambio === 0 ? "igual" : `${cambio > 0 ? "+" : "−"}${Math.abs(cambio)}`;
}

export const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? nombre;
