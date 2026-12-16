/**
 * Cómo se lee la bandeja de soporte del Asistente NEXARA (pantalla `/erp/chat/asistente`): nombres y tonos de cada
 * veredicto, filtros, cuentas y fechas. Puro, sin React: la pantalla solo pinta lo que sale de aquí.
 */
import type { CasoSoporte, EstadoCaso, IntentoCaso } from "./asistente-chat-api";

export type TonoVeredicto = "danger" | "warning" | "info" | "success" | "brand" | "neutral";
export type FiltroTipo = "todo" | "falla" | "sugerencia";

type Veredicto = { etiqueta: string; tono: TonoVeredicto; /** Qué significa, para quien lo ve por primera vez. */ explica: string };

const VEREDICTOS: Record<string, Veredicto> = {
  "falla-servidor": {
    etiqueta: "Falla de la plataforma",
    tono: "danger",
    explica: "El servidor recibió el intento y contestó con un error suyo. Es de la plataforma, no de la persona.",
  },
  "sin-rastro": {
    etiqueta: "Sin rastro en el servidor",
    tono: "warning",
    explica: "No hay registro ni intento de esa persona a esa hora. Puede ser la app antes de enviar, la señal o que no se hizo.",
  },
  rechazado: {
    etiqueta: "Lo detuvo una regla",
    tono: "info",
    explica: "El intento llegó y una regla de la plataforma lo rechazó. El asistente ya le dijo cuál.",
  },
  registrado: {
    etiqueta: "Sí quedó registrado",
    tono: "success",
    explica: "El registro existe. El asistente ya le dijo a qué hora quedó.",
  },
  mejora: { etiqueta: "Idea de mejora", tono: "brand", explica: "Una idea para trabajar mejor. Queda aquí para que decidas si se hace." },
  "quita-control": {
    etiqueta: "Pide quitar un control",
    tono: "neutral",
    explica: "Pedía quitar un control (ubicación, fotos, revisiones). El asistente le explicó por qué existe y no lo pasó como mejora.",
  },
};

export function veredictoDe(veredicto: string): Veredicto {
  return VEREDICTOS[veredicto] ?? { etiqueta: veredicto || "Sin clasificar", tono: "neutral", explica: "" };
}

const TEMAS: Record<string, string> = {
  asistencia: "Asistencia",
  evidencia: "Evidencias",
  actividad: "Actividades",
  viaticos: "Viáticos",
  cotizacion: "Cotizaciones",
  app: "La app",
  otro: "Plataforma",
};

export const temaDe = (tema: string) => TEMAS[tema] ?? "Plataforma";

export function filtrarCasos(casos: ReadonlyArray<CasoSoporte>, estado: EstadoCaso, tipo: FiltroTipo): CasoSoporte[] {
  return casos.filter((c) => c.estado === estado && (tipo === "todo" || c.tipo === tipo));
}

/** Cuentas por estado y, dentro del estado elegido, por tipo (lo que pintan las pestañas y los chips). */
export function contarCasos(casos: ReadonlyArray<CasoSoporte>, estado: EstadoCaso) {
  const cuenta = { nuevo: 0, atendido: 0, descartado: 0, todo: 0, falla: 0, sugerencia: 0 };
  for (const c of casos) {
    if (c.estado in cuenta) cuenta[c.estado] += 1;
    if (c.estado !== estado) continue;
    cuenta.todo += 1;
    if (c.tipo === "sugerencia") cuenta.sugerencia += 1;
    else cuenta.falla += 1;
  }
  return cuenta;
}

const ZONA = "America/Mexico_City";
const horaMx = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const diaMx = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const fechaMx = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short" });

/** «hace 12 min», «hoy 07:05», «ayer 16:40» o «10 dic 16:40», siempre en hora de México. */
export function cuandoFue(iso: string, ahora: Date = new Date()): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "";
  const minutos = Math.floor((ahora.getTime() - fecha.getTime()) / 60_000);
  if (minutos < 1) return "hace un momento";
  if (minutos < 60) return `hace ${minutos} min`;
  const hora = horaMx.format(fecha);
  const dia = diaMx.format(fecha);
  if (dia === diaMx.format(ahora)) return `hoy ${hora}`;
  if (dia === diaMx.format(new Date(ahora.getTime() - 86_400_000))) return `ayer ${hora}`;
  return `${fechaMx.format(fecha).replace(/\./g, "")} ${hora}`;
}

/** Un intento de la bitácora, de corrido: qué pidió y qué le contestó el servidor. */
export function lineaDeIntento(i: IntentoCaso): { hora: string; pidio: string; resultado: string; ok: boolean } {
  const pidio = `${i.metodo} ${i.ruta}`;
  if (i.ok) return { hora: i.hora, pidio, resultado: "Aceptado", ok: true };
  const estado = i.httpStatus ?? "Rechazado";
  const porque = i.mensaje || (typeof i.httpStatus === "number" && i.httpStatus >= 500 ? "Error del servidor" : i.codigo) || null;
  return { hora: i.hora, pidio, resultado: porque ? `${estado} · ${porque}` : String(estado), ok: false };
}
