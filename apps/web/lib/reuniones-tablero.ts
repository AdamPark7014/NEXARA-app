/**
 * Lo que se lee en la pantalla de Reuniones (maqueta del 24-12-2026), sin React: el día de cada renglón, su línea de
 * apoyo, su insignia y los filtros de las minutas. Las fechas de una reunión son un día (medianoche UTC) y «hoy» lo dice
 * la API en hora de México.
 */
import type { Tone } from "@/components/base";
import { primerNombre } from "@/lib/celebraciones";
import type { Minuta } from "@/lib/grabacion-api";
import type { FilaHistorial } from "@/lib/llamadas-api";
import type { AhoraReunion, MedioReunion, MeetingRow } from "@/lib/meetings-api";
import { contar } from "@/lib/plural";

const DIA_MS = 24 * 3600_000;
export const claveDia = (iso: string | null | undefined): string => String(iso ?? "").slice(0, 10);
const sumar = (clave: string, dias: number) => new Date(Date.parse(`${clave}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);

const fmt = (clave: string, opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-MX", { ...opciones, timeZone: "UTC" })
    .format(new Date(`${clave}T00:00:00Z`))
    .replace(/[.,]/g, "")
    .replace(/ de /g, " ");
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «vie 18 dic». */
export const diaCorto = (clave: string): string => fmt(clave, { weekday: "short", day: "numeric", month: "short" });

/** «Hoy», «Mañana», «Ayer» o «Jueves 17 dic» (con año si no es el de hoy). */
export function rotuloDia(clave: string, hoy: string): string {
  if (clave === hoy) return "Hoy";
  if (clave === sumar(hoy, 1)) return "Mañana";
  if (clave === sumar(hoy, -1)) return "Ayer";
  return mayuscula(fmt(clave, { weekday: "long", day: "numeric", month: "short", ...(clave.slice(0, 4) !== hoy.slice(0, 4) ? { year: "numeric" } : {}) }));
}

/** «9:00» a partir de «09:00». */
export const horaCorta = (hora: string | null | undefined): string => (hora ? hora.replace(/^0(?=\d)/, "") : "");

export type GrupoDeDia<T> = { clave: string; titulo: string; filas: T[] };
export function porDia<T extends { fecha: string }>(filas: T[], hoy: string): GrupoDeDia<T>[] {
  const grupos: GrupoDeDia<T>[] = [];
  for (const f of filas) {
    const clave = claveDia(f.fecha);
    const g = grupos.find((x) => x.clave === clave);
    if (g) g.filas.push(f);
    else grupos.push({ clave, titulo: rotuloDia(clave, hoy), filas: [f] });
  }
  return grupos;
}

const MEDIO: Record<MedioReunion, string> = { VIDEO: "Videollamada", LLAMADA: "Llamada", PERSONA: "En persona" };
export const textoMedio = (m: MedioReunion | undefined): string => MEDIO[m ?? "PERSONA"];

/** La línea de apoyo de un renglón: «En persona · 34 min · 6 personas», «Timbra a 6 personas en su app a las 17:00». */
export function lineaDeFila(r: MeetingRow, hoy: string, ahora?: AhoraReunion | null): string {
  const medio = textoMedio(r.medio);
  if (ahora) return [medio, ahora.llamadaId ? `${ahora.dentro.length} dentro` : contar(r.asistentes, "persona")].join(" · ");
  const clave = claveDia(r.fecha);
  const deQue = r.deQueEs && r.deQueEs.destino !== "INTERNA" ? r.deQueEs.nombre : null;
  if (r.estado === "PROGRAMADA" && clave >= hoy) {
    if (clave === hoy && r.medio === "VIDEO" && r.horaInicio) return `Timbra a ${contar(r.asistentes, "persona")} en su app a las ${horaCorta(r.horaInicio)}`;
    return [medio, contar(r.asistentes, "persona"), deQue ?? (r.facilitador ? `la convocó ${primerNombre(r.facilitador.nombre)}` : null)]
      .filter(Boolean)
      .join(" · ");
  }
  return [medio, r.duracionMin ? `${r.duracionMin} min` : null, contar(r.asistentes, "persona"), deQue].filter(Boolean).join(" · ");
}

export type Insignia = { texto: string; tono: Tone };
export function insigniaDeFila(r: Pick<MeetingRow, "estado" | "minuta" | "enCurso" | "fecha">, hoy: string): Insignia {
  if (r.estado === "CANCELADA") return { texto: "Cancelada", tono: "neutral" };
  if (r.enCurso) return { texto: "En curso", tono: "success" };
  switch (r.minuta) {
    case "POR_APROBAR":
      return { texto: "Minuta por aprobar", tono: "warning" };
    case "REPARTIENDO":
      return { texto: "Repartiéndose", tono: "info" };
    case "ESCRIBIENDO":
      return { texto: "Escribiendo la minuta", tono: "info" };
    case "SIN_CONCLUIR":
      return { texto: "Sin concluir", tono: "warning" };
    case "ERROR":
      return { texto: "Minuta con error", tono: "danger" };
    case "APROBADA":
    case "A_MANO":
      return { texto: "Minuta lista", tono: "success" };
    default:
  }
  const clave = claveDia(r.fecha);
  if (r.estado === "PROGRAMADA") {
    if (clave === sumar(hoy, 1)) return { texto: "Mañana", tono: "neutral" };
    return clave >= hoy ? { texto: "Programada", tono: "info" } : { texto: "Sin cerrar", tono: "neutral" };
  }
  return { texto: "Sin minuta", tono: "neutral" };
}

// ── Pestaña Minutas ─────────────────────────────────────────────────────

export type FiltroMinutas = "todas" | "por-aprobar" | "por-terminar" | "listas" | "sin-minuta";
export const FILTROS_MINUTAS: Array<{ id: FiltroMinutas; label: string; pasa: (r: MeetingRow) => boolean }> = [
  { id: "todas", label: "Todas", pasa: () => true },
  { id: "por-aprobar", label: "Por aprobar", pasa: (r) => r.estado !== "CANCELADA" && (r.minuta === "POR_APROBAR" || r.minuta === "REPARTIENDO") },
  {
    id: "por-terminar",
    label: "Por terminar",
    pasa: (r) => r.estado !== "CANCELADA" && (r.minuta === "SIN_CONCLUIR" || r.minuta === "ERROR" || r.minuta === "ESCRIBIENDO" || r.minuta === "GRABANDO"),
  },
  { id: "listas", label: "Listas", pasa: (r) => r.minuta === "APROBADA" || r.minuta === "A_MANO" },
  { id: "sin-minuta", label: "Sin minuta", pasa: (r) => r.estado !== "CANCELADA" && !r.minuta },
];

const plano = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Por título, de qué fue, quién la condujo o quién estuvo. */
export function buscarReuniones(filas: MeetingRow[], texto: string): MeetingRow[] {
  const q = plano(texto.trim());
  if (!q) return filas;
  return filas.filter((r) =>
    plano([r.titulo, r.deQueEs?.nombre, r.facilitador?.nombre, ...(r.personas ?? []).map((p) => p.nombre)].filter(Boolean).join(" ")).includes(q),
  );
}

/** La reunión que conviene ver primero: una minuta por aprobar, lo que está pasando o lo que sigue. */
export function primeraQueImporta(agenda: MeetingRow[]): MeetingRow | null {
  return (
    agenda.find((r) => r.minuta === "POR_APROBAR" && r.estado !== "CANCELADA") ??
    agenda.find((r) => r.enCurso) ??
    agenda.find((r) => r.estado === "PROGRAMADA") ??
    agenda[0] ??
    null
  );
}

// ── La minuta ───────────────────────────────────────────────────────────

export type AsuntoDeMinuta = { nombre: string; resumen: string; minutos: number | null };

/** Cada empresa o proyecto que se trató; las minutas viejas no los traen y se sacan de sus temas. */
export function asuntosDe(m: Minuta): AsuntoDeMinuta[] {
  const lista: AsuntoDeMinuta[] = [];
  for (const a of [
    ...(m.asuntos ?? []),
    ...m.temas.map((t) => ({ nombre: t.asunto ?? "", resumen: "", minutos: null })),
    ...m.acuerdos.map((x) => ({ nombre: x.asunto ?? "", resumen: "", minutos: null })),
  ]) {
    if (a.nombre && !lista.some((x) => x.nombre.toLowerCase() === a.nombre.toLowerCase()))
      lista.push({ nombre: a.nombre, resumen: a.resumen, minutos: a.minutos ?? null });
  }
  return lista;
}

export const mismoAsunto = (a: string | null | undefined, b: string | null | undefined): boolean => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/** Lo que dice «Escuchar»: el resumen, lo más importante y los acuerdos. */
export function guionDeVoz(titulo: string, m: Minuta, acuerdos: Array<{ descripcion: string; quien: string | null }>): string {
  const punto = (t: string) => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
  return [
    punto(titulo),
    punto(m.resumenEjecutivo || ""),
    ...(m.loMasImportante.length ? ["Lo más importante.", ...m.loMasImportante.map(punto)] : []),
    ...(acuerdos.length ? ["Acuerdos.", ...acuerdos.map((a) => punto(a.quien ? `${primerNombre(a.quien)}: ${a.descripcion}` : a.descripcion))] : []),
  ]
    .filter((t) => t !== ".")
    .join(" ");
}

// ── Pestaña Llamadas ────────────────────────────────────────────────────

const enMexico = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-MX", { ...o, timeZone: "America/Mexico_City" }).format(new Date(iso));
/** El día de una llamada en México, `AAAA-MM-DD`. */
export const diaDeLlamada = (iso: string): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date(iso));
export const horaDeLlamada = (iso: string): string => horaCorta(enMexico(iso, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));

/** «6 min», «1 h 5 min», «40 s». */
export function duracionDe(seg: number | null): string | null {
  if (seg == null) return null;
  if (seg < 60) return `${seg} s`;
  const min = Math.round(seg / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}

export const viva = (f: Pick<FilaHistorial, "estado">): boolean => f.estado === "SONANDO" || f.estado === "EN_CURSO" || f.estado === "RECEPCION";

/** De quién es la llamada: la reunión, el cliente o los demás que estuvieron. */
export function tituloDeLlamada(f: FilaHistorial, yo: number): string {
  if (f.origen === "REUNION") return f.reunion ?? "Videollamada de una reunión";
  if (f.origen === "CLIENTE") return `Llamada de ${f.cliente ?? "un cliente"}`;
  const otros = f.personas.filter((p) => p.userId !== yo).map((p) => p.nombre);
  if (otros.length === 0) return "Llamada";
  if (otros.length <= 2) return otros.join(" y ");
  return `${primerNombre(otros[0])}, ${primerNombre(otros[1])} y ${otros.length - 2} más`;
}

/** «Videollamada · 6 min», «Contestó NEXARA · la tomó Carolina · 6 min». */
export function lineaDeLlamada(f: FilaHistorial): string {
  const tomo = f.origen === "CLIENTE" ? f.personas.find((p) => p.rol !== "CLIENTE" && (p.estado === "DENTRO" || p.estado === "SALIO")) : null;
  return [
    f.origen === "CLIENTE" ? "Contestó NEXARA" : f.video ? "Videollamada" : "Llamada",
    tomo ? `la tomó ${primerNombre(tomo.nombre)}` : null,
    duracionDe(f.duracionSeg),
    f.ticketFolio,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function insigniaDeLlamada(f: FilaHistorial, hoy: string): Insignia {
  if (viva(f)) return { texto: f.estado === "EN_CURSO" ? "En curso" : "Sonando", tono: f.estado === "EN_CURSO" ? "success" : "info" };
  if (!f.contestadaAt) return { texto: f.origen === "CLIENTE" ? "Perdida" : "Sin contestar", tono: f.origen === "CLIENTE" ? "danger" : "warning" };
  return insigniaDeFila({ estado: "REALIZADA", minuta: f.minuta ?? null, enCurso: false, fecha: f.inicio }, hoy);
}

export type FiltroLlamadas = "todas" | "sin-contestar" | "clientes" | "equipo";
export const FILTROS_LLAMADAS: Array<{ id: FiltroLlamadas; label: string; pasa: (f: FilaHistorial) => boolean }> = [
  { id: "todas", label: "Todas", pasa: () => true },
  { id: "sin-contestar", label: "Sin contestar", pasa: (f) => !viva(f) && !f.contestadaAt },
  { id: "clientes", label: "De clientes", pasa: (f) => f.origen === "CLIENTE" },
  { id: "equipo", label: "Del equipo", pasa: (f) => f.origen !== "CLIENTE" },
];
