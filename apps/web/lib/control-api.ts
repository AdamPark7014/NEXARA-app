/**
 * NEXARA · Centro de control: qué encontró Nexara, qué hizo sola, qué espera decisión y cuánto hace cada regla.
 *
 * API (`apps/api/src/common/control`), solo para la plataforma:
 * - `GET control/resumen`: ocho bloques, cada uno `{ ok: true, datos }` o `{ ok: false, error }`. Un bloque caído no
 *   tumba a los demás: la pantalla lo dice en su tarjeta.
 * - `PUT control/ajuste` mueve una regla y contesta de dónde a dónde; `vigilante/hallazgos` lista, descarta y recupera.
 *
 * Aquí solo se ordena y se pone en palabras lo que ya calculó el servidor. Las horas son de México.
 */
import { apiRequest } from "@/lib/api-base";
import { contar, palabra } from "@/lib/plural";
import { MENSAJE_SIN_CONEXION } from "@/lib/red-caida";

/* ─────────────────────────────── Contrato ─────────────────────────────── */

export type Seccion<T> = { ok: true; datos: T } | { ok: false; error: string };
export type Posicion = "apagado" | "observar" | "activo";
export type ModoRegla = "apagada" | "aprendizaje" | "activa";

export type ReglaVigilante = {
  id: string;
  area: string;
  debe: string;
  importante: boolean;
  arregloSeguro: boolean;
  estado: "cumple" | "rota" | "sin_dato";
  rotos: number;
  hayMas: boolean;
  muestra: Array<{ id: number; ruta: string | null }>;
  /** Solo si los hallazgos se guardan: cuántos siguen abiertos y desde cuándo. */
  abiertos?: number;
  desde?: string | null;
  /** «10 actividades finalizadas sin fecha de término». Una API anterior no la manda. */
  pasa?: string;
};
export type RevisionVigilante = {
  modo: Posicion;
  revisadoAt: string | null;
  reglas: ReglaVigilante[];
  rotas: number;
  importantesRotas: number;
  sinDato: number;
};

export type Conteo = { evaluadas: number; choques: number; aplicadas: number };
export type ReglaNueva = {
  clave: string;
  descripcion: string;
  modo: ModoRegla;
  dias: number;
  desde: string | null;
  listoParaDecidir: boolean;
  total: Conteo;
};
export type ResumenReglas = { todasApagadas: boolean; lecturaOk?: boolean; persistido?: boolean; reglas: ReglaNueva[] };

export type CosaAtorada = {
  fuente: string;
  id: number;
  titulo: string;
  ruta: string;
  desde: string;
  horasHabiles: number;
  nivel: 0 | 1 | 2;
  alertas: string[];
};
export type ResumenEscalacion = {
  modo: Posicion;
  calculadoAt: string | null;
  config: { horasAviso: number; horasSuperior: number; jornada: string } | null;
  totales: { esperando: number; nivel1: number; nivel2: number; sinAprobador: number; sinSuperior: number };
  fuentes: Array<{ fuente: string; etiqueta: string; avisa: boolean; esperando: number }>;
  atoradas: CosaAtorada[];
};

export type EstadoSalud = "ok" | "aviso" | "rojo";
export type CheckSalud = { estado: EstadoSalud; detalle: string; [dato: string]: unknown };

export type FuncionPiloto = {
  clave: string;
  titulo: string;
  descripcion: string;
  deFabrica: Posicion;
  alSubir?: string;
  alBajar?: string;
  aviso?: string;
  posicion: Posicion;
  conFila: boolean;
  ilegible: boolean;
  desde?: string | null;
};
export type Interruptor = {
  clave: string;
  tipo: "parametro" | "plataforma" | "fija";
  titulo: string;
  descripcion: string;
  alSubir?: string;
  alBajar?: string;
  aviso?: string;
  ruta?: string;
  posicion: Posicion;
  desde: string | null;
};
export type LoQueHizo = { desde: string; horas: number; cosas: Array<{ clave: string; cuantas: number; titulo: string; detalle: string; ruta: string | null }> };
export type DecisionPendiente = {
  clave: string;
  titulo: string;
  detalle: string;
  nota: string;
  desde: string;
  referencia: string | null;
  /** La regla que se prende para resolverla, si basta con eso. */
  ajuste?: string;
};

export type ResumenControl = {
  generadoAt: string;
  hallazgos: Seccion<RevisionVigilante>;
  hizo: Seccion<LoQueHizo>;
  reglas: Seccion<ResumenReglas>;
  escalacion: Seccion<ResumenEscalacion>;
  salud: Seccion<Record<string, CheckSalud>>;
  funciones: Seccion<{ botonRojo: boolean; funciones: FuncionPiloto[] }>;
  interruptores: Seccion<Interruptor[]>;
  pendientes: Seccion<DecisionPendiente[]>;
};

/* ─────────────────────────────── Errores ─────────────────────────────── */

export type MotivoControl = "sin-sesion" | "sin-permiso" | "sin-conexion" | "servidor";

export class ErrorControl extends Error {
  readonly motivo: MotivoControl;
  readonly estado: number | null;
  constructor(motivo: MotivoControl, mensaje: string, estado: number | null = null) {
    super(mensaje);
    this.name = "ErrorControl";
    this.motivo = motivo;
    this.estado = estado;
  }
}

export const MENSAJE_SIN_PERMISO = "Junta datos de todas las empresas y mueve reglas que rigen para todos: solo lo abre la plataforma.";
const MENSAJE_SERVIDOR = "No pudimos leer el estado de Nexara. Lo que ya estaba guardado no se pierde.";

/** Código HTTP → la frase que ve la persona. Nunca el texto interno del servidor. */
export function errorDeControl(estado: number): ErrorControl {
  if (estado === 401) return new ErrorControl("sin-sesion", "Tu sesión venció. Vuelve a entrar.", estado);
  if (estado === 403 || estado === 404) return new ErrorControl("sin-permiso", MENSAJE_SIN_PERMISO, estado);
  return new ErrorControl("servidor", MENSAJE_SERVIDOR, estado);
}

function esSeccion(v: unknown): v is Seccion<unknown> {
  return typeof v === "object" && v !== null && typeof (v as { ok?: unknown }).ok === "boolean";
}

const BLOQUES = ["hallazgos", "hizo", "reglas", "escalacion", "salud", "funciones", "interruptores", "pendientes"] as const;
const BLOQUE_ILEGIBLE: Seccion<never> = { ok: false, error: "No se pudo leer este bloque. Los demás siguen al día." };

/** Acepta lo que mande la API; un bloque que no trae la forma esperada cuenta como no leído, no rompe la pantalla. */
export function normalizarResumen(crudo: unknown): ResumenControl | null {
  if (typeof crudo !== "object" || crudo === null) return null;
  const c = crudo as Record<string, unknown>;
  const salida: Record<string, unknown> = { generadoAt: typeof c.generadoAt === "string" ? c.generadoAt : new Date().toISOString() };
  let alguno = false;
  for (const b of BLOQUES) {
    const v = c[b];
    if (esSeccion(v) && (v.ok ? (v as { datos?: unknown }).datos != null : typeof (v as { error?: unknown }).error === "string")) {
      salida[b] = v;
      alguno = true;
    } else salida[b] = BLOQUE_ILEGIBLE;
  }
  return alguno ? (salida as ResumenControl) : null;
}

function conSesion(token: string | null | undefined, init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return { ...init, headers };
}

async function pedir(token: string | null | undefined, ruta: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await apiRequest(ruta, conSesion(token, init));
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") throw e;
    throw new ErrorControl("sin-conexion", MENSAJE_SIN_CONEXION);
  }
}

/** `revisar`: que vuelva a mirar los datos y las aprobaciones ahora, en vez de enseñar la última revisión. */
export async function leerCentroDeControl(token: string | null | undefined, opciones: { signal?: AbortSignal; revisar?: boolean } = {}): Promise<ResumenControl> {
  const res = await pedir(token, opciones.revisar ? "control/resumen?revisar=1" : "control/resumen", { signal: opciones.signal });
  if (!res.ok) throw errorDeControl(res.status);
  const resumen = normalizarResumen(await res.json().catch(() => null));
  if (!resumen) throw new ErrorControl("servidor", MENSAJE_SERVIDOR, res.status);
  return resumen;
}

export const BOTON_ROJO = "reglas.todas.apagadas";
export type AjusteHecho = { clave: string; antes: Posicion; ahora: Posicion };

/** Lo que el servidor contestó en llano (400 y 409) se enseña; lo demás, la frase de siempre. */
async function errorConMensaje(res: Response): Promise<ErrorControl> {
  if (res.status === 400 || res.status === 409) {
    const cuerpo = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
    const texto = Array.isArray(cuerpo?.message) ? cuerpo.message[0] : cuerpo?.message;
    if (texto) return new ErrorControl("servidor", texto, res.status);
  }
  return errorDeControl(res.status);
}

/** Mueve una regla (o el botón rojo) y dice de dónde a dónde, para poder deshacerlo. */
export async function moverRegla(token: string | null | undefined, clave: string, posicion: Posicion): Promise<AjusteHecho> {
  const res = await pedir(token, "control/ajuste", { method: "PUT", body: JSON.stringify({ clave, posicion }) });
  if (!res.ok) throw await errorConMensaje(res);
  return (await res.json()) as AjusteHecho;
}

export type HallazgoAbierto = { id: number; registroId: number; ruta: string | null; primeraVezAt: string };

/** Los hallazgos de una regla que siguen abiertos. `null`: no se están guardando. */
export async function leerHallazgos(token: string | null | undefined, regla: string): Promise<{ total: number; hallazgos: HallazgoAbierto[] } | null> {
  const res = await pedir(token, `vigilante/hallazgos?regla=${encodeURIComponent(regla)}&estado=abierto&limite=100`);
  if (!res.ok) throw await errorConMensaje(res);
  const r = (await res.json()) as { tablaDisponible: boolean | null; total: number; hallazgos: HallazgoAbierto[] };
  return r.tablaDisponible ? { total: r.total, hallazgos: r.hallazgos } : null;
}

export async function descartarHallazgo(token: string | null | undefined, id: number, nota: string): Promise<void> {
  const res = await pedir(token, `vigilante/hallazgos/${id}/descartar`, { method: "POST", body: JSON.stringify({ nota }) });
  if (!res.ok) throw await errorConMensaje(res);
}

export async function recuperarHallazgo(token: string | null | undefined, id: number): Promise<void> {
  const res = await pedir(token, `vigilante/hallazgos/${id}/recuperar`, { method: "POST" });
  if (!res.ok) throw await errorConMensaje(res);
}

/* ─────────────────────────────── Fechas (hora de México) ─────────────────────────────── */

const ZONA = "America/Mexico_City";
const DIA_MS = 86_400_000;

/** Un día suelto («2026-11-20») es ese día en México, no la medianoche de Londres. */
const fechaDe = (iso: string | Date): Date => (typeof iso !== "string" ? iso : new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso));

/** «12 oct», «5 ene 2027» si no es de este año. */
export function diaCorto(iso: string | Date, ahora: Date = new Date()): string {
  const d = fechaDe(iso);
  if (Number.isNaN(d.getTime())) return "Sin fecha";
  const anio = (x: Date) => new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, year: "numeric" }).format(x);
  const base = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short" }).format(d).replace(".", "");
  return anio(d) === anio(ahora) ? base : `${base} ${anio(d)}`;
}

/** «2:21 p. m.» */
export function horaCorta(iso: string | Date): string {
  const d = fechaDe(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hour12: true }).format(d).replace(/\s?([ap])\.?\s?m\.?/i, " $1. m.");
}

/** Días completos entre dos instantes, contados por día de calendario de México. */
export function diasDesde(iso: string | Date, ahora: Date = new Date()): number | null {
  const d = fechaDe(iso);
  if (Number.isNaN(d.getTime())) return null;
  const clave = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(x);
  return Math.max(0, Math.round((Date.parse(`${clave(ahora)}T00:00:00Z`) - Date.parse(`${clave(d)}T00:00:00Z`)) / DIA_MS));
}

/* ─────────────────────────────── ¿Qué encontró? ─────────────────────────────── */

const AREAS: Record<string, string> = {
  actividades: "Actividades",
  asistencia: "Asistencia",
  ventas: "Ventas",
  personal: "Personal",
  almacen: "Almacén",
  dinero: "Dinero",
  vehiculos: "Vehículos",
};

export type TonoFila = "mal" | "aviso" | "neutro";
export type HallazgoVista = {
  id: string;
  titulo: string;
  /** «Actividades · desde 12 oct» */
  detalle: string;
  importante: boolean;
  tono: TonoFila;
};

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Lo roto, lo importante primero. */
export function hallazgosDe(revision: RevisionVigilante, ahora: Date = new Date()): HallazgoVista[] {
  return revision.reglas
    .filter((r) => r.estado === "rota")
    .map((r) => ({
      id: r.id,
      titulo: mayuscula(r.pasa ?? r.debe),
      detalle: [AREAS[r.area] ?? r.area, r.desde ? `desde ${diaCorto(r.desde, ahora)}` : null].filter(Boolean).join(" · "),
      importante: r.importante,
      tono: r.importante ? ("aviso" as const) : ("neutro" as const),
    }))
    .sort((a, b) => Number(b.importante) - Number(a.importante) || a.id.localeCompare(b.id, "es", { numeric: true }));
}

const REGISTROS: Array<[RegExp, string]> = [
  [/^\/erp\/actividades\//, "Actividad"],
  [/^\/erp\/cotizaciones\//, "Cotización"],
  [/^\/erp\/proyectos\//, "Proyecto"],
  [/^\/erp\/vehiculos\//, "Vehículo"],
  [/^\/erp\/hr\//, "Persona"],
  [/^\/erp\/finance\/viatics/, "Viático"],
  [/^\/erp\/finance\/expenses/, "Gasto"],
];

/** «Actividad 300»: el número es el de la dirección del registro. */
export const nombreDeRegistro = (id: number, ruta: string | null): string => `${REGISTROS.find(([p]) => ruta && p.test(ruta))?.[1] ?? "Registro"} ${id}`;

/* ─────────────────────────────── Salud ─────────────────────────────── */

const SALUD: Array<{ id: string; titulo: string }> = [
  { id: "integra-push", titulo: "Integra: eventos" },
  { id: "integra-sync", titulo: "Integra: lectura" },
  { id: "ia", titulo: "IA" },
  { id: "disco", titulo: "Disco del servidor" },
  { id: "tareas", titulo: "Tareas programadas" },
  { id: "respaldo", titulo: "Respaldo" },
  { id: "cola", titulo: "Cola de trabajos" },
  { id: "ct", titulo: "Catálogo de CT" },
];

const PALABRA: Record<EstadoSalud, string> = { ok: "Bien", aviso: "Revisar", rojo: "Mal" };

export type SaludVista = { id: string; titulo: string; estado: EstadoSalud; palabra: string; detalle: string };

/** Primero lo que está mal; lo que está bien se queda al final. */
export function saludDe(salud: Record<string, CheckSalud>): { filas: SaludVista[]; mal: number; revisar: number } {
  const peso: Record<EstadoSalud, number> = { rojo: 0, aviso: 1, ok: 2 };
  const filas = SALUD.filter((s) => salud[s.id])
    .map((s): SaludVista => {
      const c = salud[s.id]!;
      const estado: EstadoSalud = c.estado === "rojo" || c.estado === "aviso" ? c.estado : "ok";
      const detalle = String(c.detalle ?? "");
      return { id: s.id, titulo: s.titulo, estado, palabra: PALABRA[estado], detalle: detalle ? detalle.charAt(0).toUpperCase() + detalle.slice(1) + "." : "" };
    })
    .sort((a, b) => peso[a.estado] - peso[b.estado]);
  return { filas, mal: filas.filter((f) => f.estado === "rojo").length, revisar: filas.filter((f) => f.estado === "aviso").length };
}

/* ─────────────────────────────── Reglas: cuánto hace Nexara sola ─────────────────────────────── */

const TITULOS_REGLA: Record<string, string> = {
  idempotencia_checada: "Segundo toque de entrada o salida",
  idempotencia_evidencia: "Foto o formulario enviado dos veces",
  idempotencia_comida: "Salida o regreso de comida repetido",
  recordatorio_cierre: "Aviso antes del cierre de jornada",
  edicion_simultanea: "Dos personas editan lo mismo",
  folios_contador_actividad: "Folio de actividad sin choques",
};

export type ReglaVista = {
  clave: string;
  tipo: "interruptor" | "aprendizaje" | "funcion";
  titulo: string;
  descripcion: string;
  posicion: Posicion;
  /** A dónde se puede mover. Vacío: está fija. */
  posiciones: Posicion[];
  /** Lo corto de la derecha: «desde 20 nov», «3 de 7 días». */
  cuando: string;
  /** Lo que ha hecho o habría hecho, para decidir. */
  comoVa: string | null;
  /** Ya cumplió sus días aprendiendo: se puede decidir. */
  lista: boolean;
  alSubir?: string;
  alBajar?: string;
  aviso?: string;
  /** Dónde se ajusta lo demás (cada cuánto avisa). */
  ruta?: string;
  /** Lo guardado no se entiende: corre apagada. */
  ilegible?: boolean;
};

export const PALABRA_POSICION: Record<Posicion, string> = { apagado: "Apagada", observar: "Aprendiendo", activo: "Activa" };
const DE_MODO: Record<ModoRegla, Posicion> = { apagada: "apagado", aprendizaje: "observar", activa: "activo" };
const TRES: Posicion[] = ["apagado", "observar", "activo"];
const DOS: Posicion[] = ["apagado", "activo"];

const desdeCuando = (iso: string | null | undefined, ahora: Date) => (iso ? `desde ${diaCorto(iso, ahora)}` : "");

function deAprendizaje(r: ReglaNueva, botonRojo: boolean, ahora: Date): ReglaVista {
  const posicion = DE_MODO[r.modo];
  const dias = r.desde ? diasDesde(r.desde, ahora) : null;
  const { evaluadas, choques, aplicadas } = r.total;
  const casos = `${contar(evaluadas, "caso")} ${palabra(evaluadas, "revisado")}`;
  return {
    clave: r.clave,
    tipo: "aprendizaje",
    titulo: TITULOS_REGLA[r.clave] ?? r.descripcion,
    descripcion: r.descripcion,
    posicion,
    posiciones: botonRojo ? [] : TRES,
    cuando: posicion !== "observar" ? "" : dias == null ? "sin fecha de inicio" : dias >= r.dias ? `${r.dias} días cumplidos` : `${dias} de ${r.dias} días`,
    comoVa:
      posicion === "apagado"
        ? null
        : posicion === "activo"
          ? `Actuó ${contar(aplicadas, "vez", "veces")}.`
          : evaluadas === 0
            ? "Todavía no hay nada contado."
            : choques === 0
              ? `No habría hecho falta: ${casos}.`
              : `Habría actuado ${contar(choques, "vez", "veces")}: ${casos}.`,
    lista: r.listoParaDecidir,
    alSubir: `Empieza a actuar. ${r.descripcion}`,
  };
}

/** Todas las reglas en una sola lista: las de la empresa y las fijas, las que aprenden y las funciones de Nexara. */
export function reglasDe(r: ResumenControl, ahora: Date = new Date()): { filas: ReglaVista[]; botonRojo: boolean; faltan: boolean } {
  const botonRojo = (r.reglas.ok && r.reglas.datos.todasApagadas) || (r.funciones.ok && r.funciones.datos.botonRojo);
  const filas: ReglaVista[] = [
    ...(r.interruptores.ok ? r.interruptores.datos : []).map((i): ReglaVista => ({
      clave: i.clave,
      tipo: "interruptor",
      titulo: i.titulo,
      descripcion: i.descripcion,
      posicion: i.posicion,
      posiciones: i.tipo === "fija" ? [] : DOS,
      cuando: desdeCuando(i.desde, ahora),
      comoVa: null,
      lista: false,
      alSubir: i.alSubir,
      alBajar: i.alBajar,
      aviso: i.aviso,
      ruta: i.ruta,
    })),
    ...(r.reglas.ok ? r.reglas.datos.reglas : []).map((x) => deAprendizaje(x, botonRojo, ahora)),
    ...(r.funciones.ok ? r.funciones.datos.funciones : []).map((f): ReglaVista => ({
      clave: f.clave,
      tipo: "funcion",
      titulo: f.titulo,
      descripcion: f.descripcion,
      posicion: f.posicion,
      posiciones: TRES,
      cuando: desdeCuando(f.desde, ahora),
      comoVa: null,
      lista: false,
      alSubir: f.alSubir,
      alBajar: f.alBajar,
      aviso: f.aviso,
      ilegible: f.ilegible,
    })),
  ];
  return { filas, botonRojo, faltan: !r.interruptores.ok || !r.reglas.ok || !r.funciones.ok };
}

/** Qué cambia para la gente al mover una regla: la frase que se lee antes de confirmar. */
export function queCambia(f: Pick<ReglaVista, "posicion" | "alSubir" | "alBajar">, a: Posicion): string {
  if (a === f.posicion) return "";
  if (a === "activo") return f.alSubir ?? "Empieza a actuar.";
  if (f.posicion === "apagado") return "Empieza a contar lo que haría, sin cambiar nada para la gente.";
  return f.alBajar ?? (a === "apagado" ? "Deja de hacerlo por completo." : "Sigue contando, pero deja de actuar.");
}

/* ─────────────────────────────── ¿Qué espera tu decisión? ─────────────────────────────── */

const UNA: Record<string, [string, string]> = {
  evidencia: ["evidencia espera revisión", "evidencias esperan revisión"],
  viatico: ["viático espera respuesta", "viáticos esperan respuesta"],
  flujo: ["firma de flujo espera", "firmas de flujo esperan"],
  rh: ["cambio de personal espera", "cambios de personal esperan"],
  herramienta: ["solicitud de herramienta espera", "solicitudes de herramienta esperan"],
  baja: ["baja espera aprobación", "bajas esperan aprobación"],
  gasto: ["gasto espera aprobación", "gastos esperan aprobación"],
  horas_extra: ["solicitud de horas extra espera", "solicitudes de horas extra esperan"],
  multa: ["multa espera autorización", "multas esperan autorización"],
  pago: ["pago sigue en borrador", "pagos siguen en borrador"],
};

export function horasTexto(h: number): string {
  const r = Math.round(h * 10) / 10;
  return `${Number.isInteger(r) ? r : r.toFixed(1)} h de jornada`;
}

export type EsperaVista = {
  clave: string;
  titulo: string;
  detalle: string;
  tono: TonoFila;
  /** Se resuelve en otra pantalla. */
  ruta?: string;
  /** Se resuelve moviendo esta regla. */
  regla?: string;
};

/** Lo atorado de cada tipo en un renglón: cuántas son y cuánto lleva la más vieja. Abre la más vieja. */
function atoradasDe(esc: ResumenEscalacion): EsperaVista[] {
  const porFuente = new Map<string, CosaAtorada[]>();
  for (const c of esc.atoradas) porFuente.set(c.fuente, [...(porFuente.get(c.fuente) ?? []), c]);
  return [...porFuente.entries()]
    .map(([fuente, cosas]) => {
      const vieja = cosas.reduce((a, b) => (b.horasHabiles > a.horasHabiles ? b : a));
      const [una, varias] = UNA[fuente] ?? ["cosa espera", "cosas esperan"];
      const nadie = cosas.some((c) => c.alertas.includes("sin_aprobador"));
      return {
        horas: vieja.horasHabiles,
        fila: {
          clave: `atorada-${fuente}`,
          titulo: `${cosas.length} ${cosas.length === 1 ? una : varias}`,
          detalle: `${cosas.length === 1 ? "Lleva" : "La más vieja lleva"} ${horasTexto(vieja.horasHabiles)}.${nadie ? " Nadie tiene asignado decidirla." : ""}`,
          tono: vieja.nivel === 2 ? ("mal" as const) : ("aviso" as const),
          ruta: vieja.ruta || undefined,
        },
      };
    })
    .sort((a, b) => b.horas - a.horas)
    .map((x) => x.fila);
}

/** Lo atorado, las reglas que ya cumplieron sus días y las decisiones, primero las que se resuelven con un toque. */
export function esperasDe(r: ResumenControl, reglas: ReglaVista[]): { filas: EsperaVista[]; faltan: boolean } {
  const decisiones = r.pendientes.ok ? r.pendientes.datos : [];
  return {
    filas: [
      ...(r.escalacion.ok ? atoradasDe(r.escalacion.datos) : []),
      ...reglas.filter((x) => x.lista).map((x): EsperaVista => ({ clave: `lista-${x.clave}`, titulo: `Activar «${x.titulo}»`, detalle: `Ya cumplió sus días aprendiendo. ${x.comoVa ?? ""}`.trim(), tono: "aviso", regla: x.clave })),
      ...[...decisiones]
        .sort((a, b) => Number(Boolean(b.ajuste)) - Number(Boolean(a.ajuste)))
        .map((d): EsperaVista => ({ clave: d.clave, titulo: d.titulo, detalle: `${d.detalle} ${d.nota}.`, tono: d.ajuste ? "aviso" : "neutro", regla: d.ajuste })),
    ],
    faltan: !r.escalacion.ok || !r.pendientes.ok || !r.reglas.ok,
  };
}
