/** Vacaciones y permisos: cliente de `ausencias` y sus formatos. La regla (quién decide, qué días cuentan) es del API. */
import { erpFetch } from "@/lib/erp-api";
import { diaLargo, sumarDias } from "@/lib/horarios-api";

export const AUSENCIAS_PATH = "/erp/ausencias";

export type TipoAusencia = "VACATION" | "PERSONAL" | "UNPAID" | "SICK" | "BEREAVEMENT" | "MATERNITY" | "PATERNITY";

export type Ausencia = {
  id: number;
  userId: number;
  tipo: TipoAusencia;
  etiqueta: string;
  estado: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  desde: string;
  hasta: string;
  dias: number;
  horaDesde: string | null;
  horaHasta: string | null;
  motivo: string | null;
  motivoRechazo: string | null;
  decidio: string | null;
  puedeDecidir: boolean;
};

export type PersonaAusencias = {
  id: number;
  nombre: string;
  puesto: string | null;
  avatarUrl: string | null;
  /** 0 domingo … 6 sábado, como los da el API. */
  diasLaborables: number[];
  puedeAsignar: boolean;
};

export type CalendarioAusencias = {
  desde: string;
  hasta: string;
  hoy: string;
  administra: boolean;
  festivos: Array<{ fecha: string; nombre: string }>;
  personas: PersonaAusencias[];
  ausencias: Ausencia[];
  /** Lo contestado hace poco que quien mira todavía puede regresar a pendiente. */
  decididas?: Ausencia[];
  pendientes: number;
};

export type MisAusencias = { hoy: string; vacacionesDelAnio: number; proximas: Ausencia[]; anteriores: Ausencia[] };
export type ResultadoAsignar = {
  creadas: unknown[];
  omitidos: Array<{ userId: number; nombre: string; fecha: string; motivo: string }>;
};

export const TIPOS: Array<{ id: TipoAusencia; nombre: string; nota: string }> = [
  { id: "VACATION", nombre: "Vacaciones", nota: "Cuentan como justificadas y se pagan." },
  { id: "PERSONAL", nombre: "Permiso con goce", nota: "Falta justificada, se paga." },
  { id: "UNPAID", nombre: "Permiso sin goce", nota: "Falta justificada, no se paga." },
  { id: "SICK", nombre: "Incapacidad", nota: "Por enfermedad, justificada." },
  { id: "BEREAVEMENT", nombre: "Luto", nota: "Falta justificada, se paga." },
  { id: "MATERNITY", nombre: "Maternidad", nota: "Falta justificada." },
  { id: "PATERNITY", nombre: "Paternidad", nota: "Falta justificada, se paga." },
];

export const ESTADO_AUSENCIA = {
  PENDING: { texto: "Por autorizar", tono: "warning" },
  APPROVED: { texto: "Autorizado", tono: "success" },
  REJECTED: { texto: "No autorizado", tono: "danger" },
  CANCELLED: { texto: "Cancelado", tono: "neutral" },
} as const;

const enviar = <T,>(token: string, ruta: string, body: unknown = {}) =>
  erpFetch<T>(`ausencias/${ruta}`, token, { method: "POST", body: JSON.stringify(body) });

export const calendarioAusencias = (token: string, desde: string, hasta: string) =>
  erpFetch<CalendarioAusencias>(`ausencias/calendario?${new URLSearchParams({ desde, hasta })}`, token);
export const misAusencias = (token: string) => erpFetch<MisAusencias>("ausencias/mias", token);
export const solicitarAusencia = (
  token: string,
  b: { tipo: TipoAusencia; desde: string; hasta: string; horaDesde?: string; horaHasta?: string; motivo: string },
) => enviar<{ id: number }>(token, "solicitar", b);
export const asignarAusencias = (
  token: string,
  b: { tipo: TipoAusencia; asignaciones: Array<{ userId: number; fechas: string[] }>; horaDesde?: string; horaHasta?: string; motivo?: string },
) => enviar<ResultadoAsignar>(token, "asignar", b);
export const quitarAusencias = (token: string, b: { userId: number; fechas: string[] }) => enviar<{ quitadas: string[] }>(token, "quitar", b);
export const decidirAusencia = (token: string, id: number, aprobar: boolean, motivo?: string) =>
  enviar(token, `${id}/decidir`, { aprobar, motivo });
export const cancelarAusencia = (token: string, id: number) => enviar(token, `${id}/cancelar`);

const enUtc = (f: string) => new Date(`${f}T12:00:00Z`);
const MES_CORTO = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const MES_ANIO = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const mesCorto = (f: string) => MES_CORTO.format(enUtc(f)).replace(".", "");

/** 0 domingo … 6 sábado. */
export const diaSemana = (f: string) => enUtc(f).getUTCDay();

/** «Diciembre 2026» */
export function tituloMes(mes: string): string {
  const t = MES_ANIO.format(enUtc(`${mes}-01`)).replace(" de ", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function sumarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1, 12)).toISOString().slice(0, 7);
}

/** Los días de `AAAA-MM`. */
export function diasDelMes(mes: string): string[] {
  const dias: string[] = [];
  for (let f = `${mes}-01`; f.startsWith(mes); f = sumarDias(f, 1)) dias.push(f);
  return dias;
}

/** «28 dic» · «28 al 31 dic» · «30 dic al 4 ene» */
export function rangoCorto(desde: string, hasta: string): string {
  const a = Number(desde.slice(8));
  const b = Number(hasta.slice(8));
  if (desde === hasta) return `${a} ${mesCorto(desde)}`;
  return desde.slice(0, 7) === hasta.slice(0, 7) ? `${a} al ${b} ${mesCorto(hasta)}` : `${a} ${mesCorto(desde)} al ${b} ${mesCorto(hasta)}`;
}

/** Días sueltos en palabras: «28 al 31 dic, 4 ene». */
export function fechasEnPalabras(fechas: string[]): string {
  const orden = [...new Set(fechas)].sort();
  const tramos: Array<[string, string]> = [];
  for (const f of orden) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && sumarDias(ultimo[1], 1) === f) ultimo[1] = f;
    else tramos.push([f, f]);
  }
  return tramos.map(([a, b]) => rangoCorto(a, b)).join(", ");
}

/** «Lunes 28, de 16:00 a 18:00» · «28 al 31 dic · 4 días» */
export function cuandoEs(a: Pick<Ausencia, "desde" | "hasta" | "dias" | "horaDesde" | "horaHasta">): string {
  if (a.horaDesde && a.horaHasta) {
    const d = diaLargo(a.desde);
    return `${d.charAt(0).toUpperCase()}${d.slice(1)} ${mesCorto(a.desde)}, de ${a.horaDesde} a ${a.horaHasta}`;
  }
  return `${rangoCorto(a.desde, a.hasta)} · ${a.dias} ${a.dias === 1 ? "día" : "días"}`;
}
