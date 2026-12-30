/**
 * «Cronología por día» del proyecto (maqueta aprobada, tanda 2): las actividades del proyecto
 * agrupadas por el día en que se hacen, con cuántas van cerradas de cada día, quién las lleva y
 * si el día ya se hizo, va hoy, está programado o se quedó atrás.
 *
 * Las actividades son de un solo día (regla de Adam, 20-11-2026), así que cada una cae en uno.
 * `fechaInicio` es un instante real y se lee en la hora de México; `periodoInicio` es un día
 * de calendario (medianoche UTC) y se toma tal cual.
 */
import { isActivityCompleted } from "@/lib/activity-status";

export type PersonaDelDia = { id: number; nombre: string; avatarUrl?: string | null };

export type ActividadDelDia = {
  id: number;
  titulo?: string | null;
  estatus?: string | null;
  fechaInicio?: string | null;
  periodoInicio?: string | null;
  fechaEntregaEsperada?: string | null;
  responsable?: PersonaDelDia | null;
};

export type EstadoDelDia = "hecho" | "en_curso" | "programado" | "atrasado" | "por_aprobar";

export type DiaDeObra = {
  fecha: string;
  numero: number;
  cuando: string;
  titulos: string;
  hechas: number;
  /** Entregadas que esperan el visto bueno de un superior. */
  porAprobar: number;
  total: number;
  personas: PersonaDelDia[];
  estado: EstadoDelDia;
  actividades: number[];
};

export type CronologiaPorDia = {
  dias: DiaDeObra[];
  sinFecha: number;
  avance: { hechas: number; porAprobar: number; total: number; porcentaje: number | null };
};

const ZONA = "America/Mexico_City";
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

const fechaMexico = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });

function diaDeInstante(valor: string): string | null {
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : fechaMexico.format(d);
}

function diaDeActividad(a: ActividadDelDia): string | null {
  if (a.fechaInicio) return diaDeInstante(a.fechaInicio);
  if (a.periodoInicio) return /^\d{4}-\d{2}-\d{2}/.exec(a.periodoInicio)?.[0] ?? null;
  if (a.fechaEntregaEsperada) return diaDeInstante(a.fechaEntregaEsperada);
  return null;
}

function sumarUnDia(iso: string): string {
  const d = new Date(`${iso}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function cuandoEs(fecha: string, hoy: string): string {
  const d = new Date(`${fecha}T12:00:00.000Z`);
  const corto = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`;
  if (fecha === hoy) return `Hoy · ${corto}`;
  if (fecha === sumarUnDia(hoy)) return `Mañana · ${corto}`;
  return corto.charAt(0).toUpperCase() + corto.slice(1);
}

function sinPrefijo(titulo: string, proyecto?: string | null): string {
  const base = proyecto?.trim();
  if (!base || !titulo.startsWith(base)) return titulo;
  const resto = titulo.slice(base.length).replace(/^\s*[—–:-]\s*/, "");
  return resto || titulo;
}

export function cronologiaPorDia(
  actividades: readonly ActividadDelDia[],
  hoy: string,
  opciones: { proyecto?: string | null } = {},
): CronologiaPorDia {
  const porDia = new Map<string, ActividadDelDia[]>();
  let sinFecha = 0;
  for (const a of actividades) {
    if (/cancel/i.test(a.estatus ?? "")) continue;
    const dia = diaDeActividad(a);
    if (!dia) {
      sinFecha += 1;
      continue;
    }
    porDia.set(dia, [...(porDia.get(dia) ?? []), a]);
  }

  const dias = [...porDia.keys()].sort().map((fecha, i): DiaDeObra => {
    const lista = porDia.get(fecha) ?? [];
    const hechas = lista.filter((a) => isActivityCompleted(a.estatus)).length;
    const porAprobar = lista.filter((a) => /por.?validar/i.test(a.estatus ?? "")).length;
    const personas: PersonaDelDia[] = [];
    for (const a of lista) {
      if (a.responsable && !personas.some((p) => p.id === a.responsable?.id)) personas.push(a.responsable);
    }
    const estado: EstadoDelDia =
      hechas === lista.length ? "hecho"
      // Ya se entregó y falta el visto bueno: no va tarde quien lo hizo.
      : hechas + porAprobar === lista.length ? "por_aprobar" : fecha < hoy ? "atrasado" : fecha === hoy ? "en_curso" : "programado";
    return {
      fecha,
      numero: i + 1,
      cuando: cuandoEs(fecha, hoy),
      titulos: lista.map((a) => sinPrefijo(a.titulo?.trim() || "Actividad sin título", opciones.proyecto)).join(" · "),
      hechas,
      porAprobar,
      total: lista.length,
      personas,
      estado,
      actividades: lista.map((a) => a.id),
    };
  });

  const total = dias.reduce((n, d) => n + d.total, 0);
  const hechas = dias.reduce((n, d) => n + d.hechas, 0);
  const porAprobar = dias.reduce((n, d) => n + d.porAprobar, 0);
  return { dias, sinFecha, avance: { hechas, porAprobar, total, porcentaje: total ? Math.round((hechas / total) * 100) : null } };
}

/**
 * Con muchos días, la tarjeta no se vuelve una lista eterna: enseña los días atrasados y los que
 * siguen desde hoy, hasta `n`. Si todo quedó atrás y al día, los últimos `n`.
 */
export function ventanaDeDias(dias: readonly DiaDeObra[], hoy: string, n: number): DiaDeObra[] {
  if (dias.length <= n) return [...dias];
  const elegidos = dias.filter((d) => d.estado === "atrasado" || d.estado === "por_aprobar" || d.fecha >= hoy).slice(0, n);
  return elegidos.length ? elegidos : dias.slice(-n);
}
