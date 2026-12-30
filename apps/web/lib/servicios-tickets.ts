/**
 * Tickets de servicio en pantalla: qué insignia lleva cada tarjeta, en qué orden van y qué dejan pasar las fichas.
 * El tiempo límite, si va tarde y si vence hoy los decide la API (`servicios-reglas.ts`); aquí solo se dice en corto.
 */
import type { Tone } from "@/components/base";
import type { EstadoTicket, SucursalFila, TicketDetalle, TicketFila, UbicacionDeVisita, Visita } from "@/lib/servicios-api";

const MX = "America/Mexico_City";
const HORA = 3_600_000;

const limpio = (t: string) => t.replace(/[\u00a0\u202f]/g, " ");
const diaMx = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: MX });

/** «9:05 a.m.» en hora de México. */
export function hora12(iso: string | null | undefined): string {
  if (!iso) return "";
  return limpio(new Date(iso).toLocaleTimeString("es-MX", { timeZone: MX, hour: "numeric", minute: "2-digit", hour12: true }));
}

/** «hoy», «ayer» o «vie 18 dic». */
export function diaCorto(iso: string, ahora = new Date()): string {
  const d = new Date(iso);
  const dia = diaMx(d);
  if (dia === diaMx(ahora)) return "hoy";
  if (dia === diaMx(new Date(ahora.getTime() - 24 * HORA))) return "ayer";
  return limpio(d.toLocaleDateString("es-MX", { timeZone: MX, weekday: "short", day: "numeric", month: "short" })).replace(/[.,]/g, "");
}

/** «ayer 5:40 p.m.» */
export const cuandoCorto = (iso: string, ahora = new Date()) => `${diaCorto(iso, ahora)} ${hora12(iso)}`;

/** 1720 min → «1 d 4 h»; 95 → «1 h 35 min». */
export function tiempoDeCierre(minutos: number | null | undefined): string {
  if (minutos == null) return "—";
  const dias = Math.floor(minutos / 1440);
  const horas = Math.floor((minutos % 1440) / 60);
  if (dias) return horas ? `${dias} d ${horas} h` : `${dias} d`;
  if (horas) return minutos % 60 ? `${horas} h ${minutos % 60} min` : `${horas} h`;
  return `${minutos} min`;
}

type ConLimite = Pick<TicketFila, "estado" | "limite" | "vencido">;

/** Lo que dice la insignia de la tarjeta: primero lo que urge. */
export function plazoDeTicket(t: ConLimite, ahora = new Date()): { texto: string; tono: Tone } {
  if (t.estado === "RESUELTO") return { texto: "Espera visto bueno", tono: "info" };
  if (t.estado === "CERRADO") return { texto: "Cerrado", tono: "success" };
  if (t.estado === "CANCELADO") return { texto: "Cancelado", tono: "neutral" };
  const limite = t.limite ? new Date(t.limite) : null;
  if (t.vencido) {
    const tarde = limite ? Math.floor((ahora.getTime() - limite.getTime()) / 60_000) : 0;
    return { texto: tarde >= 60 ? `Va tarde ${tiempoDeCierre(tarde - (tarde % 60))}` : "Va tarde", tono: "danger" };
  }
  if (t.estado === "ABIERTO") return { texto: "Sin asignar", tono: "warning" };
  if (!limite) return { texto: "Asignado", tono: "info" };
  const falta = Math.max(0, limite.getTime() - ahora.getTime());
  if (falta < HORA) return { texto: `Vence en ${Math.max(1, Math.round(falta / 60_000))} min`, tono: "danger" };
  if (falta <= 6 * HORA) return { texto: `Vence en ${Math.round(falta / HORA)} h`, tono: "danger" };
  const dia = diaMx(limite);
  if (dia === diaMx(ahora)) return { texto: `Vence hoy ${hora12(t.limite).replace(":00", "")}`, tono: "warning" };
  if (dia === diaMx(new Date(ahora.getTime() + 24 * HORA))) return { texto: "Vence mañana", tono: "info" };
  const cuando = limpio(limite.toLocaleDateString("es-MX", { timeZone: MX, weekday: "short", day: "numeric" })).replace(/[.,]/g, "");
  return { texto: `Vence ${cuando}`, tono: "neutral" };
}

/** Un ticket recién llegado no «está sin asignar» dos veces: el renglón chico dice que es nuevo. */
export const ESTADO_EN_TARJETA: Record<EstadoTicket, string> = {
  ABIERTO: "nuevo",
  ASIGNADO: "asignado",
  EN_SITIO: "en sitio",
  RESUELTO: "resuelto",
  CERRADO: "cerrado",
  CANCELADO: "cancelado",
};

/* ─── Fichas y orden ───────────────────────────────────────────────────── */

export type FichaTicket = "todos" | "vencen" | "sin-asignar" | "asignados" | "por-cerrar" | "cerrados" | "cancelados";

type Ficha = { id: FichaTicket; label: string; tono: Tone; pasa: (t: TicketFila) => boolean };

const TODOS: Ficha = { id: "todos", label: "Todos", tono: "neutral", pasa: () => true };

export const FICHAS_ABIERTOS: readonly Ficha[] = [
  TODOS,
  { id: "vencen", label: "Vencen hoy", tono: "danger", pasa: (t) => Boolean(t.venceHoy || t.vencido) },
  { id: "sin-asignar", label: "Sin asignar", tono: "warning", pasa: (t) => t.estado === "ABIERTO" },
  { id: "asignados", label: "Asignados", tono: "info", pasa: (t) => t.estado === "ASIGNADO" || t.estado === "EN_SITIO" },
];

export const FICHAS_TERMINADOS: readonly Ficha[] = [
  TODOS,
  { id: "por-cerrar", label: "Esperan visto bueno", tono: "info", pasa: (t) => t.estado === "RESUELTO" },
  { id: "cerrados", label: "Cerrados", tono: "success", pasa: (t) => t.estado === "CERRADO" },
  { id: "cancelados", label: "Cancelados", tono: "neutral", pasa: (t) => t.estado === "CANCELADO" },
];

const sinAcentos = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function buscarTickets(tickets: readonly TicketFila[], q: string): TicketFila[] {
  const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [...tickets];
  return tickets.filter((t) => {
    const todo = sinAcentos([t.folio, t.titulo, t.cliente.nombre, t.sucursal?.nombre, t.sucursal?.clave, t.sucursal?.ciudad, t.atiende?.nombre].filter(Boolean).join(" "));
    return palabras.every((p) => todo.includes(p));
  });
}

/** Cuántas sucursales se pintan de una vez, igual que en las apps: una cadena puede tener cientos. */
export const SUCURSALES_POR_TANDA = 40;

/** «Reforma 1, Puebla»: la ciudad y el estado que se llaman igual van una sola vez. */
export function direccionDeSucursal(x: Pick<SucursalFila, "direccion" | "ciudad" | "estado">): string {
  const [calle, ciudad, estado] = [x.direccion, x.ciudad, x.estado].map((t) => t?.trim() ?? "");
  return [calle, ciudad, sinAcentos(estado!) === sinAcentos(ciudad!) ? "" : estado].filter(Boolean).join(", ");
}

/** Por número, nombre o ciudad. La que se llama justo así va primero: «229» antes que «1229». */
export function buscarSucursales<T extends Pick<SucursalFila, "clave" | "nombre" | "ciudad">>(sucursales: readonly T[], q: string): T[] {
  const buscado = sinAcentos(q).trim();
  const palabras = buscado.split(/\s+/).filter(Boolean);
  if (!palabras.length) return [...sucursales];
  const exacta = (x: T) => (sinAcentos(x.clave ?? "") === buscado || sinAcentos(x.nombre) === buscado ? 0 : 1);
  return sucursales
    .filter((x) => {
      const todo = sinAcentos([x.clave, x.nombre, x.ciudad].filter(Boolean).join(" "));
      return palabras.every((p) => todo.includes(p));
    })
    .sort((a, b) => exacta(a) - exacta(b));
}

const ORDEN_TERMINADOS: Partial<Record<EstadoTicket, number>> = { RESUELTO: 0, CERRADO: 1, CANCELADO: 2 };

/** Abiertos: lo que vence antes, primero. Terminados: lo que espera visto bueno y luego lo más reciente. */
export function ordenarTickets(tickets: readonly TicketFila[]): TicketFila[] {
  const n = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);
  return [...tickets].sort((a, b) => {
    const [ta, tb] = [ORDEN_TERMINADOS[a.estado], ORDEN_TERMINADOS[b.estado]];
    if (ta != null && tb != null) return ta - tb || n(b.resueltoEn ?? b.creado) - n(a.resueltoEn ?? a.creado);
    return n(a.limite ?? a.creado) - n(b.limite ?? b.creado);
  });
}

/* ─── Visitas ──────────────────────────────────────────────────────────── */

const distancia = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString("es-MX", { maximumFractionDigits: 1 })} km`);

/** Qué dijo el GPS al marcar: en el sitio, a cuánto quedó, o que no mandó ubicación. */
export function textoDeUbicacion(u: UbicacionDeVisita | null | undefined): { texto: string; aviso: boolean } {
  if (!u) return { texto: "sin GPS", aviso: true };
  if (u.estado === "en_sitio") return { texto: "GPS en sitio", aviso: false };
  if (u.estado === "lejos") return { texto: `a ${distancia(u.distanciaM ?? 0)} del sitio`, aviso: true };
  return { texto: "con GPS", aviso: false };
}

export function minutosEnSitio(v: Visita, ahora = new Date()): number {
  return v.salida ? v.minutos : Math.max(0, Math.round((ahora.getTime() - new Date(v.entrada).getTime()) / 60_000));
}

export type VisitaConFotos = Visita & { numero: number; antes: TicketDetalle["evidencias"]; despues: TicketDetalle["evidencias"] };

/** Las visitas de la más reciente a la primera, cada una con sus fotos; aparte, las que se subieron fuera de una visita. */
export function visitasConFotos(t: Pick<TicketDetalle, "visitas" | "evidencias">): { visitas: VisitaConFotos[]; sueltas: TicketDetalle["evidencias"] } {
  const ids = new Set(t.visitas.map((v) => v.id));
  const de = (id: number, momento: "ANTES" | "DESPUES") => t.evidencias.filter((e) => e.visitaId === id && e.momento === momento);
  return {
    visitas: t.visitas.map((v, i) => ({ ...v, numero: i + 1, antes: de(v.id, "ANTES"), despues: de(v.id, "DESPUES") })).reverse(),
    sueltas: t.evidencias.filter((e) => !e.visitaId || !ids.has(e.visitaId)),
  };
}

/** Qué fotos faltan para poder dejarlo resuelto (la API lo vuelve a revisar). */
export function faltanFotos(t: Pick<TicketDetalle, "evidencias">): string | null {
  const hay = (m: "ANTES" | "DESPUES") => t.evidencias.some((e) => e.momento === m);
  if (hay("ANTES") && hay("DESPUES")) return null;
  if (!hay("ANTES") && !hay("DESPUES")) return "Faltan las fotos de antes y de después.";
  return hay("ANTES") ? "Falta la foto de después." : "Falta la foto de antes.";
}
