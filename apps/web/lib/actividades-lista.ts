/**
 * Actividades como una sola lista (maqueta aprobada por Adam, 11-12-2026): cada renglón dice quién asignó a quién
 * («Luis le asignó a Genaro», «Salvador se autoasignó»), cómo va y lleva un solo botón. Reglas puras.
 */
import { estadoDeActividad } from "@/components/pizarra/equipo-estado";
import type { ClaseActividad, DeQueEsActividad, DeQuienEsActividad, TeamBoardUser, VertienteActividad, WorkflowBucketItem } from "@/lib/team-board-api";
import { horaMx } from "@/lib/inicio-campo";

export type TonoRenglon = "bad" | "warn" | "ok" | "info" | "neutral";

export type RenglonActividad = DeQuienEsActividad & {
  id: number;
  titulo: string;
  linea: string;
  estado: string;
  tono: TonoRenglon;
  /** Con su foto (maqueta «Actividades de hoy»: cada renglón con la foto de quien la lleva). */
  personas: Array<{ id: number; nombre: string; avatarUrl?: string | null }>;
  href: string;
  /** Para ordenar: atrasadas primero, luego en curso, luego lo demás. */
  peso: number;
  /** De campo o administrativa y en qué vertiente vive (6.2, 6.3). Con una API vieja no vienen. */
  clase?: ClaseActividad;
  vertiente?: VertienteActividad;
  /** Proyecto, servicio, traslado o tarea (Adam, 16-12-2026). Con una API anterior se deduce de la vertiente. */
  deQueEs?: DeQueEsActividad;
};

/** Qué parte de la lista se quiere ver: todo, un tipo de trabajo o de qué es. */
/** «tarde»: las que ya vencieron (la cifra «van tarde» abre esta lista, capataz 19-12). */
export type VerActividades = "todas" | "tarde" | ClaseActividad | DeQueEsActividad;

/** TAREA se lee «Interna» (Adam, 17-12-2026: «los temas administrativos y operativos ahora sí internos»). */
export const NOMBRE_DE_QUE_ES: Record<DeQueEsActividad, string> = {
  PROYECTO: "Proyecto",
  SERVICIO: "Cliente de servicio",
  COMERCIAL: "Cliente comercial",
  TRASLADO: "Traslado",
  TAREA: "Interna",
};

/** De qué es un renglón: lo que dice la API o, si es anterior, lo que se deduce de su vertiente. */
export function deQueEsDe(r: Pick<RenglonActividad, "deQueEs" | "vertiente">): DeQueEsActividad | undefined {
  if (r.deQueEs) return r.deQueEs;
  if (!r.vertiente) return undefined;
  return r.vertiente === "OPERATIVO" ? "TAREA" : r.vertiente;
}

export const VER_ACTIVIDADES: ReadonlyArray<{ grupo: string; opciones: ReadonlyArray<{ valor: Exclude<VerActividades, "todas">; nombre: string }> }> = [
  { grupo: "Tipo de trabajo", opciones: [{ valor: "campo", nombre: "De campo" }, { valor: "administrativa", nombre: "Administrativas" }] },
  {
    grupo: "De qué es",
    opciones: (["PROYECTO", "SERVICIO", "COMERCIAL", "TRASLADO", "TAREA"] as const).map((valor) => ({ valor, nombre: NOMBRE_DE_QUE_ES[valor] })),
  },
  { grupo: "Cómo van", opciones: [{ valor: "tarde", nombre: "Van tarde" }] },
];

const cumpleVer = (r: Pick<RenglonActividad, "clase" | "vertiente" | "deQueEs" | "tono">, ver: VerActividades): boolean =>
  ver === "todas" || (ver === "tarde" ? r.tono === "bad" : r.clase === ver || deQueEsDe(r) === ver);

/** Cuántas actividades hay de cada tipo y en cada vertiente, para decirlo junto a cada opción. */
export function contarPorVer(lista: readonly RenglonActividad[]): Record<VerActividades, number> {
  const n: Record<VerActividades, number> = { todas: lista.length, tarde: 0, campo: 0, administrativa: 0, PROYECTO: 0, SERVICIO: 0, COMERCIAL: 0, TRASLADO: 0, TAREA: 0 };
  for (const r of lista) {
    if (r.tono === "bad") n.tarde += 1;
    if (r.clase) n[r.clase] += 1;
    const de = deQueEsDe(r);
    if (de) n[de] += 1;
  }
  return n;
}

/** «X se autoasignó» o «Luis le asignó a X»; sin dato de quién asignó, solo el nombre. */
export function quienAsigno(asignadoPor: { id: number; nombre: string } | null | undefined, persona: { id: number; nombre: string }, otros = 0): string {
  const a = otros > 0 ? `${persona.nombre} y ${otros} más` : persona.nombre;
  if (!asignadoPor) return a;
  if (asignadoPor.id === persona.id && otros === 0) return `${persona.nombre} se autoasignó`;
  return `${asignadoPor.nombre} le asignó a ${a}`;
}

function hace(min: number): string {
  if (min < 60) return `${Math.max(1, Math.round(min))} min`;
  if (min < 1440) return `${Math.round(min / 60)} h`;
  const d = Math.round(min / 1440);
  return d === 1 ? "1 día" : `${d} días`;
}

/** Solo los datos de proyecto y cliente que traiga (con una API vieja no viene ninguno). */
function deQuienDe(a: DeQuienEsActividad): DeQuienEsActividad {
  const out: DeQuienEsActividad = {};
  if (a.proyectoId != null) out.proyectoId = a.proyectoId;
  if (a.proyecto) out.proyecto = a.proyecto;
  if (a.clienteClave) out.clienteClave = a.clienteClave;
  if (a.cliente) out.cliente = a.cliente;
  return out;
}

/**
 * Filtro por cliente o proyecto (Adam, 17-12-2026: «que salgan proyectos o clientes o ninguno»). Valor del filtro:
 * `""` todas, `c:<clienteClave>` un cliente (sus proyectos, servicios y traslados), `p:<id>` un proyecto, `sin` internas.
 */
export type OpcionesDeQuien = {
  clientes: Array<{ valor: string; nombre: string; n: number }>;
  proyectos: Array<{ valor: string; nombre: string; cliente: string | null; n: number }>;
  internas: number;
};

export function opcionesDeQuien(lista: readonly RenglonActividad[]): OpcionesDeQuien {
  const clientes = new Map<string, { valor: string; nombre: string; n: number }>();
  const proyectos = new Map<string, { valor: string; nombre: string; cliente: string | null; n: number }>();
  let internas = 0;
  for (const r of lista) {
    if (r.clienteClave) {
      const valor = `c:${r.clienteClave}`;
      const c = clientes.get(valor) ?? { valor, nombre: r.cliente || "Cliente sin nombre", n: 0 };
      c.n += 1;
      clientes.set(valor, c);
    } else if (!r.proyectoId) {
      internas += 1;
    }
    if (r.proyectoId) {
      const valor = `p:${r.proyectoId}`;
      const p = proyectos.get(valor) ?? { valor, nombre: r.proyecto || `Proyecto ${r.proyectoId}`, cliente: r.cliente ?? null, n: 0 };
      p.n += 1;
      proyectos.set(valor, p);
    }
  }
  const porNombre = (x: { nombre: string }, y: { nombre: string }) => x.nombre.localeCompare(y.nombre, "es");
  return { clientes: [...clientes.values()].sort(porNombre), proyectos: [...proyectos.values()].sort(porNombre), internas };
}

function cumpleDeQuien(r: RenglonActividad, deQuien: string): boolean {
  if (!deQuien) return true;
  if (deQuien === "sin") return !r.clienteClave && !r.proyectoId;
  if (deQuien.startsWith("c:")) return r.clienteClave === deQuien.slice(2);
  if (deQuien.startsWith("p:")) return String(r.proyectoId ?? "") === deQuien.slice(2);
  return true;
}

/** Las actividades abiertas del equipo, una vez cada una aunque sean de varias personas. */
export function renglonesDeHoy(users: readonly TeamBoardUser[]): RenglonActividad[] {
  const porId = new Map<number, { base: Omit<RenglonActividad, "linea">; asignadoPor: { id: number; nombre: string } | null; cuando: string }>();
  for (const u of users) {
    for (const a of u.openActivities ?? []) {
      const previa = porId.get(a.id);
      if (previa) {
        previa.base.personas.push({ id: u.id, nombre: u.nombre, avatarUrl: u.avatarUrl ?? null });
        continue;
      }
      const estadoLargo = estadoDeActividad(a);
      const porRevisar = /envi|revis/i.test(a.evidenceStatus || "") && !a.atrasada;
      let estado = estadoLargo.split(" · ")[0]!;
      let tono: TonoRenglon = "neutral";
      let peso = 3;
      let cuando = "";
      if (porRevisar) {
        estado = "Por revisar";
        tono = "info";
        peso = 2;
        cuando = "evidencias enviadas";
      } else if (estado === "Atrasada") {
        tono = "bad";
        peso = 0;
        cuando = a.minutosAtraso ? `venció hace ${hace(a.minutosAtraso)}` : "venció";
      } else if (estado === "En curso") {
        tono = "ok";
        peso = 1;
        const h = horaMx(a.inicioRealAt);
        cuando = h ? `en curso desde las ${h}` : "en curso";
      } else if (estado === "Sin iniciar") {
        estado = "Pendiente";
        const h = horaMx(a.fechaInicio);
        cuando = h && a.fechaInicio && new Date(a.fechaInicio).getTime() > Date.now() ? `empieza a las ${h}` : "sin iniciar";
      } else if (estado === "Por vencer") {
        tono = "warn";
        peso = 1;
      }
      porId.set(a.id, {
        base: {
          id: a.id, titulo: a.titulo, estado, tono, personas: [{ id: u.id, nombre: u.nombre, avatarUrl: u.avatarUrl ?? null }], href: `/erp/actividades/${a.id}`, peso,
          ...(a.clase ? { clase: a.clase } : {}),
          ...(a.vertiente ? { vertiente: a.vertiente } : {}),
          ...(a.deQueEs ? { deQueEs: a.deQueEs } : {}),
          ...deQuienDe(a),
        },
        asignadoPor: a.asignadoPor ?? null,
        cuando: [cuando, a.lugar].filter(Boolean).join(" · "),
      });
    }
  }
  return [...porId.values()]
    .map(({ base, asignadoPor, cuando }) => {
      const quien = quienAsigno(asignadoPor, base.personas[0]!, base.personas.length - 1);
      return { ...base, linea: cuando ? `${quien} · ${cuando}` : quien };
    })
    .sort((x, y) => x.peso - y.peso || x.titulo.localeCompare(y.titulo, "es"));
}

/** Lo que se cerró en el periodo, de lo más reciente a lo más viejo. */
export function renglonesTerminados(items: readonly WorkflowBucketItem[]): RenglonActividad[] {
  return [...items]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .map((i) => {
      const h = horaMx(i.fecha);
      const quien = i.persona?.nombre ?? "Sin responsable";
      return {
        id: i.activityId ?? i.id,
        titulo: i.titulo,
        linea: [h ? `${quien} · terminó a las ${h}` : quien, i.lugar].filter(Boolean).join(" · "),
        estado: "Terminada",
        tono: "ok" as const,
        personas: i.persona ? [{ id: i.persona.id, nombre: i.persona.nombre, avatarUrl: i.persona.avatarUrl ?? null }] : [],
        href: `/erp/actividades/${i.activityId ?? i.id}`,
        peso: 0,
        ...(i.clase ? { clase: i.clase } : {}),
        ...(i.vertiente ? { vertiente: i.vertiente } : {}),
        ...(i.deQueEs ? { deQueEs: i.deQueEs } : {}),
        ...deQuienDe(i),
      };
    });
}

function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Buscar por título, persona o lugar (sin pelear con acentos) y filtrar por una persona y por tipo o vertiente. */
export function filtrarRenglones(
  lista: readonly RenglonActividad[],
  busqueda: string,
  personaId: number | null,
  ver: VerActividades = "todas",
  deQuien = "",
): RenglonActividad[] {
  const q = normalizar(busqueda);
  return lista.filter(
    (r) =>
      cumpleVer(r, ver) &&
      cumpleDeQuien(r, deQuien) &&
      (personaId == null || r.personas.some((p) => p.id === personaId)) &&
      (!q || normalizar(`${r.titulo} ${r.linea}`).includes(q)),
  );
}
