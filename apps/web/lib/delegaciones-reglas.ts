import type { Delegacion, EstadoDelegacion, MiFirma, PendingApproval, SemanaDeFirma, WorkflowApprovalRow } from "@/lib/workflow-api";

/**
 * Reglas de presentación de «Cuando no esté» (delegar aprobaciones) y «Tu firma» (lo que decidí por semana).
 * El contrato es `C:\dev\datos\capataz\nexara-apps\direccion-v2\API-v2.md`; las reglas de negocio (traslapes, permisos,
 * «nadie aprueba lo suyo») las hace cumplir el servidor: aquí solo se adelantan los errores de captura que no hace falta
 * viajar a la API para saber, con las mismas palabras que usa ella.
 */

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

type Dia = { a: number; m: number; d: number };

function leerDia(iso: string | null | undefined): Dia | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return null;
  const dia = { a: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  const f = new Date(Date.UTC(dia.a, dia.m - 1, dia.d));
  if (f.getUTCFullYear() !== dia.a || f.getUTCMonth() !== dia.m - 1 || f.getUTCDate() !== dia.d) return null;
  return dia;
}

const aMs = (d: Dia) => Date.UTC(d.a, d.m - 1, d.d);

/** «14 dic» (día de México, sin año). Un texto que no es fecha se devuelve igual. */
export function diaCorto(iso: string): string {
  const d = leerDia(iso);
  return d ? `${d.d} ${MESES[d.m - 1]}` : iso;
}

/** «7 – 14 dic» o «28 nov – 4 dic» (con año si cruza de año). */
export function rangoCorto(desde: string, hasta: string): string {
  const a = leerDia(desde);
  const b = leerDia(hasta);
  if (!a || !b) return `${desde} – ${hasta}`;
  if (a.a !== b.a) return `${a.d} ${MESES[a.m - 1]} ${a.a} – ${b.d} ${MESES[b.m - 1]} ${b.a}`;
  if (a.m === b.m) return a.d === b.d ? `${a.d} ${MESES[a.m - 1]}` : `${a.d} – ${b.d} ${MESES[b.m - 1]}`;
  return `${a.d} ${MESES[a.m - 1]} – ${b.d} ${MESES[b.m - 1]}`;
}

/** Hoy en México (AAAA-MM-DD): la fecha mínima de una delegación nueva. */
export function hoyMx(ahora: Date = new Date()): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
  return p;
}

/** Suma `n` días a un día AAAA-MM-DD (para sugerir «hasta»). */
export function sumarDias(iso: string, n: number): string {
  const d = leerDia(iso);
  if (!d) return iso;
  const f = new Date(aMs(d) + n * 86_400_000);
  return `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, "0")}-${String(f.getUTCDate()).padStart(2, "0")}`;
}

/** «Cubres a Luis · hasta el 14 dic»: la marca de lo que te llega por una delegación. `null` si te toca a ti. */
export function textoCubres(delegadoDe: PendingApproval["delegadoDe"] | undefined): string | null {
  if (!delegadoDe) return null;
  return `Cubres a ${delegadoDe.nombre} · hasta el ${diaCorto(delegadoDe.hasta)}`;
}

/** «Aprobó Sofía en nombre de Luis»; `null` cuando decidió quien le tocaba. */
export function textoEnNombreDe(a: Pick<WorkflowApprovalRow, "status" | "decidedBy" | "enNombreDe">): string | null {
  if (!a.enNombreDe || !a.decidedBy) return null;
  const verbo = a.status === "REJECTED" ? "Rechazó" : "Aprobó";
  return `${verbo} ${a.decidedBy.nombre} en nombre de ${a.enNombreDe.nombre}`;
}

export type TonoChip = "ok" | "warn" | "bad" | "info" | "brand" | undefined;

export function chipDeDelegacion(d: Pick<Delegacion, "estado" | "desde">): { texto: string; tono: TonoChip } {
  const estado: EstadoDelegacion = d.estado;
  switch (estado) {
    case "vigente":
      return { texto: "Vigente", tono: "ok" };
    case "programada":
      return { texto: `Empieza el ${diaCorto(d.desde)}`, tono: "info" };
    case "vencida":
      return { texto: "Terminó", tono: undefined };
    case "cancelada":
      return { texto: "Cancelada", tono: undefined };
  }
}

/** Solo lo programado o vigente se puede cancelar. */
export const sePuedeCancelar = (d: Pick<Delegacion, "estado">): boolean => d.estado === "programada" || d.estado === "vigente";

export type FormularioDelegacion = { delegadoId: number | null; desde: string; hasta: string; motivo: string };

/**
 * El primer error de captura, con las palabras del servidor, o `null` si se puede mandar. No sustituye al servidor
 * (traslapes y permisos los decide él): solo evita el viaje por un campo vacío o una fecha imposible.
 */
export function errorDelegacion(f: FormularioDelegacion, hoy: string): string | null {
  if (!f.delegadoId) return "Elige a quién le delegas tus aprobaciones.";
  const a = leerDia(f.desde);
  const b = leerDia(f.hasta);
  if (!a || !b) return "Indica desde y hasta con una fecha válida (AAAA-MM-DD).";
  if (f.desde < hoy) return "La delegación no puede empezar en el pasado.";
  if (aMs(b) < aMs(a)) return "La fecha final no puede ser anterior a la inicial.";
  const dias = Math.round((aMs(b) - aMs(a)) / 86_400_000) + 1;
  if (dias > 90) return "Una delegación dura máximo 90 días; renuévala al terminar.";
  const motivo = f.motivo.trim();
  if (motivo.length < 3 || motivo.length > 300) return "Escribe el motivo (de 3 a 300 caracteres).";
  return null;
}

/** Días que dura una delegación (ambos extremos incluidos). */
export function diasDeDelegacion(desde: string, hasta: string): number {
  const a = leerDia(desde);
  const b = leerDia(hasta);
  if (!a || !b) return 0;
  return Math.round((aMs(b) - aMs(a)) / 86_400_000) + 1;
}

/* ─── Tu firma ─────────────────────────────────────────────────────────── */

const pesos = (n: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);

/** «30 nov – 6 dic»: la semana de lunes a domingo. */
export const etiquetaDeSemana = (s: Pick<SemanaDeFirma, "semana" | "hasta">): string => rangoCorto(s.semana, s.hasta);

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("es-MX")} ${n === 1 ? uno : varios}`;

/** Lo que una semana (o el rango entero) dice en una frase: «Aprobaste 12 y rechazaste 2 · $184,500.50». */
export function fraseDeFirma(s: Pick<SemanaDeFirma, "aprobadas" | "rechazadas" | "montoAprobado">): string {
  if (s.aprobadas === 0 && s.rechazadas === 0) return "Sin decisiones";
  const partes = [`Aprobaste ${s.aprobadas.toLocaleString("es-MX")}`];
  if (s.rechazadas > 0) partes.push(`rechazaste ${s.rechazadas.toLocaleString("es-MX")}`);
  const base = partes.length === 2 ? `${partes[0]} y ${partes[1]}` : partes[0]!;
  return s.montoAprobado > 0 ? `${base} · ${pesos(s.montoAprobado)}` : base;
}

/** Las líneas de apoyo de una semana: gente destrabada, espera media, lo hecho en nombre de otros. */
export function detalleDeFirma(s: Pick<SemanaDeFirma, "personasDestrabadas" | "esperaPromedioHoras" | "enNombreDe" | "sinMonto" | "otraMoneda">): string[] {
  const l: string[] = [];
  if (s.personasDestrabadas > 0) l.push(`Destrabaste a ${plural(s.personasDestrabadas, "persona", "personas")}`);
  if (s.esperaPromedioHoras != null) {
    const h = s.esperaPromedioHoras;
    l.push(h < 1 ? "Esperaban menos de 1 h en promedio" : `Esperaban ${h.toLocaleString("es-MX", { maximumFractionDigits: 1 })} h en promedio`);
  }
  if (s.enNombreDe > 0) l.push(`${plural(s.enNombreDe, "en nombre de otra persona", "en nombre de otras personas")}`);
  if (s.otraMoneda > 0) l.push(`${plural(s.otraMoneda, "en otra moneda (no suma)", "en otra moneda (no suman)")}`);
  return l;
}

/** La semana con decisiones más reciente (la lista llega de la más vieja a la más nueva). */
export function semanasConDecisiones(f: Pick<MiFirma, "semanas">): SemanaDeFirma[] {
  return f.semanas.filter((s) => s.aprobadas + s.rechazadas > 0);
}

/** Alto relativo (0–1) de la barra de cada semana, contra la semana con más decisiones. */
export function alturasDeSemanas(semanas: readonly Pick<SemanaDeFirma, "aprobadas" | "rechazadas">[]): number[] {
  const total = semanas.map((s) => s.aprobadas + s.rechazadas);
  const max = Math.max(0, ...total);
  return total.map((t) => (max > 0 ? t / max : 0));
}
