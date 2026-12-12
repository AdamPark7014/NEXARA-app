/**
 * Inicio del dueño en cuatro bloques (maqueta aprobada por Adam, 11-12-2026): Hoy en campo, Actividades atrasadas,
 * Espera tu firma y Cotizaciones de la semana. Aquí solo las reglas puras de los bloques nuevos; todo sale del
 * tablero del equipo y de la lista de cotizaciones que el Inicio ya pedía.
 */
import { atencionEquipo, esFinDeSemanaMx } from "@/components/pizarra/equipo-estado";
import type { CotizacionRow } from "@/lib/cotizaciones-api";
import { fechaMx, type TeamBoardUser } from "@/lib/team-board-api";
import { diferenciaDias, type RangosComparables } from "@/lib/inicio-reglas";

const NBSP = " ";
const HORA = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit", hour12: true });

/** «9:10 a. m.» */
export function horaMx(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return HORA.format(d).replace(/\s?([ap])\.?\s?m\.?/i, `${NBSP}$1.${NBSP}m.`);
}

export type HoyEnCampo = {
  trabajando: number;
  sinEntrada: Array<{ id: number; nombre: string; avatarUrl: string | null; linea: string }>;
  yaSalieron: number;
};

/** Quién está en jornada, quién no ha checado (entre semana) y quién ya salió. */
export function hoyEnCampo(users: readonly TeamBoardUser[], ahora: number = Date.now()): HoyEnCampo {
  const trabajando = users.filter((u) => Boolean(u.entradaHoyAt) && !u.salidaHoyAt).length;
  const yaSalieron = users.filter((u) => Boolean(u.entradaHoyAt) && Boolean(u.salidaHoyAt)).length;
  const a = atencionEquipo(users, ahora, { finDeSemana: esFinDeSemanaMx(ahora) });
  const sinEntrada = a.sinEntrada.map((x) => ({
    id: x.persona.id,
    nombre: x.persona.nombre,
    avatarUrl: x.persona.avatarUrl,
    linea: x.ultima ? `Sin entrada · ${x.ultima}` : "Sin entrada hoy",
  }));
  return { trabajando, sinEntrada, yaSalieron };
}

export type Atrasada = { id: number; titulo: string; quien: string; cuanto: string; minutos: number; href: string };

/** «Hoy», «1 día», «3 días»: cuánto lleva pasada su fecha. */
export function cuantoAtraso(fechaFin: string | null | undefined, minutos: number | null | undefined, hoy: string): { texto: string; minutos: number } {
  const dia = fechaFin ? fechaMx(new Date(fechaFin)) : null;
  const dias = dia ? Math.max(0, diferenciaDias(dia, hoy)) : 0;
  const m = Math.max(0, minutos ?? dias * 1440);
  return { texto: dias <= 0 ? "Hoy" : dias === 1 ? "1 día" : `${dias} días`, minutos: m };
}

/** Lo que pasó su fecha y sigue abierto, de la más atrasada a la menos; una actividad de equipo sale una vez. */
export function actividadesAtrasadas(users: readonly TeamBoardUser[], ahora: number = Date.now(), max = 5): { lista: Atrasada[]; total: number } {
  const hoy = fechaMx(new Date(ahora));
  const porId = new Map<number, Atrasada & { personas: string[] }>();
  for (const u of users) {
    for (const a of u.openActivities ?? []) {
      if (!a.atrasada) continue;
      const previa = porId.get(a.id);
      if (previa) {
        previa.personas.push(u.nombre);
        continue;
      }
      const c = cuantoAtraso(a.fechaFinalizacion, a.minutosAtraso, hoy);
      porId.set(a.id, { id: a.id, titulo: a.titulo, quien: u.nombre, cuanto: c.texto, minutos: c.minutos, href: `/erp/actividades/${a.id}`, personas: [u.nombre] });
    }
  }
  const todas = [...porId.values()]
    .map(({ personas, ...a }) => ({ ...a, quien: personas.length > 1 ? `${personas[0]} y ${personas.length - 1} más` : a.quien }))
    .sort((x, y) => y.minutos - x.minutos || x.titulo.localeCompare(y.titulo, "es"));
  return { lista: todas.slice(0, max), total: todas.length };
}

export type CotizacionSemana = { id: number; titulo: string; etiqueta: "Firmada" | "Por vencer" | "Enviada"; cuando: string; href: string };

const DIA_CORTO = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", weekday: "short" });

/** Las cotizaciones que se movieron esta semana: firmadas, por vencer (7 días) y enviadas; hasta `max`. */
export function cotizacionesDeLaSemana(
  filas: readonly CotizacionRow[],
  rangos: RangosComparables,
  hoy: string,
  max = 3,
): { enviadas: number; firmadas: number; porVencer: number; lista: CotizacionSemana[] } {
  const dia = (iso: string | null | undefined) => (iso ? fechaMx(new Date(iso)) : null);
  const enRango = (d: string | null) => d != null && d >= rangos.actual.desde && d <= rangos.actual.hasta;
  const nombre = (r: CotizacionRow) => [r.clienteEmpresa || r.clienteNombre, r.projectName].filter(Boolean).join(" · ") || r.folio;
  const diaCorto = (iso: string | null | undefined) => (iso ? DIA_CORTO.format(new Date(iso)).replace(".", "") : "");

  const enviadas = filas.filter((r) => enRango(dia(r.sentAt)));
  const firmadas = filas.filter((r) => r.estado === "APROBADA" && enRango(dia(r.aceptadaAt ?? r.updatedAt)));
  const porVencer = filas.filter((r) => {
    const v = dia(r.validUntil);
    return r.estado === "ENVIADA" && v != null && v >= hoy && diferenciaDias(hoy, v) <= 7;
  });

  const lista: CotizacionSemana[] = [];
  const vistas = new Set<number>();
  const agrega = (r: CotizacionRow, etiqueta: CotizacionSemana["etiqueta"], cuando: string) => {
    if (vistas.has(r.id) || lista.length >= max) return;
    vistas.add(r.id);
    lista.push({ id: r.id, titulo: nombre(r), etiqueta, cuando, href: `/erp/cotizaciones/${r.id}` });
  };
  for (const r of firmadas) agrega(r, "Firmada", diaCorto(r.aceptadaAt ?? r.updatedAt));
  for (const r of porVencer) {
    const v = dia(r.validUntil) as string;
    const d = diferenciaDias(hoy, v);
    agrega(r, "Por vencer", d === 0 ? "Vence hoy" : d === 1 ? "Vence mañana" : `Vence el ${DIA_CORTO.format(new Date(r.validUntil as string)).replace(".", "")}`);
  }
  for (const r of enviadas) agrega(r, "Enviada", diaCorto(r.sentAt));
  return { enviadas: enviadas.length, firmadas: firmadas.length, porVencer: porVencer.length, lista };
}
