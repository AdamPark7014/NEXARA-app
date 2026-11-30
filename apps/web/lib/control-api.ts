/**
 * Centro de control de Nexara Piloto: qué encontró Nexara, qué hizo sola y qué espera decisión.
 *
 * API (`apps/api/src/common/control`), solo para la plataforma:
 * - `GET control/resumen`  seis bloques, cada uno `{ ok: true, datos }` o `{ ok: false, error }`.
 *   Un bloque caído no tumba a los demás: la pantalla lo dice en su tarjeta y sigue útil.
 * - Mover una función, activar una regla o el botón rojo es `PUT settings` (`{ key, value, category }`):
 *   aquí solo se arma la petición; la regla vive en la API.
 *
 * Nada de negocio se recalcula aquí: lo que hay son funciones puras que ordenan y ponen en palabras lo que ya
 * calcularon el vigilante, las reglas y la escalación. Las horas se muestran siempre en hora de México.
 */
import { apiRequest } from "@/lib/api-base";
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
  abiertos?: number;
  desde?: string | null;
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
};
export type DecisionPendiente = { clave: string; titulo: string; detalle: string; nota: string; desde: string; referencia: string | null };

export type ResumenControl = {
  generadoAt: string;
  hallazgos: Seccion<RevisionVigilante>;
  reglas: Seccion<ResumenReglas>;
  escalacion: Seccion<ResumenEscalacion>;
  salud: Seccion<Record<string, CheckSalud>>;
  funciones: Seccion<{ botonRojo: boolean; funciones: FuncionPiloto[] }>;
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

export const MENSAJE_SIN_PERMISO = "El Centro de control es de dirección y de la plataforma. Tu cuenta no lo puede abrir.";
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

const BLOQUES = ["hallazgos", "reglas", "escalacion", "salud", "funciones", "pendientes"] as const;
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

export async function leerCentroDeControl(token: string | null | undefined, opciones: { signal?: AbortSignal } = {}): Promise<ResumenControl> {
  let res: Response;
  try {
    res = await apiRequest("control/resumen", conSesion(token, { signal: opciones.signal }));
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") throw e;
    throw new ErrorControl("sin-conexion", MENSAJE_SIN_CONEXION);
  }
  if (!res.ok) throw errorDeControl(res.status);
  let crudo: unknown = null;
  try {
    crudo = await res.json();
  } catch {
    /* no era JSON: cae abajo */
  }
  const resumen = normalizarResumen(crudo);
  if (!resumen) throw new ErrorControl("servidor", MENSAJE_SERVIDOR, res.status);
  return resumen;
}

/** La petición que mueve una función, una regla o el botón rojo. La API decide si la persona puede. */
export function peticionDeAjuste(cambio: { tipo: "funcion"; clave: string; posicion: Posicion } | { tipo: "regla"; clave: string; modo: ModoRegla } | { tipo: "boton-rojo"; oprimido: boolean }) {
  // La categoría es la primera parte de la clave (`piloto`, `ia`, `pulso`): así la fila sale en `GET settings/<categoría>`.
  if (cambio.tipo === "funcion") return { key: cambio.clave, value: cambio.posicion, category: cambio.clave.split(".")[0] ?? "piloto" };
  if (cambio.tipo === "regla") return { key: `reglas.${cambio.clave}.modo`, value: cambio.modo, category: "reglas" };
  return { key: "reglas.todas.apagadas", value: cambio.oprimido ? "true" : "false", category: "reglas" };
}

export async function guardarAjuste(token: string | null | undefined, cuerpo: ReturnType<typeof peticionDeAjuste>): Promise<void> {
  let res: Response;
  try {
    res = await apiRequest("settings", conSesion(token, { method: "PUT", body: JSON.stringify(cuerpo) }));
  } catch {
    throw new ErrorControl("sin-conexion", MENSAJE_SIN_CONEXION);
  }
  if (res.status === 403) throw new ErrorControl("sin-permiso", "Solo un administrador de la plataforma puede cambiar esto.", 403);
  if (!res.ok) throw errorDeControl(res.status);
}

/* ─────────────────────────────── Fechas (hora de México) ─────────────────────────────── */

const ZONA = "America/Mexico_City";
const DIA_MS = 86_400_000;

/** «12 oct», «5 ene 2027» si no es de este año. */
export function diaCorto(iso: string | Date, ahora: Date = new Date()): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "Sin fecha";
  const anio = (x: Date) => new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, year: "numeric" }).format(x);
  const base = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short" }).format(d).replace(".", "");
  return anio(d) === anio(ahora) ? base : `${base} ${anio(d)}`;
}

/** «2:21 p. m.» */
export function horaCorta(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hour12: true }).format(d).replace(/\s?([ap])\.?\s?m\.?/i, " $1. m.");
}

/** Días completos entre dos instantes, contados por día de calendario de México. */
export function diasDesde(iso: string | Date, ahora: Date = new Date()): number | null {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return null;
  const clave = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(x);
  return Math.max(0, Math.round((Date.parse(`${clave(ahora)}T00:00:00Z`) - Date.parse(`${clave(d)}T00:00:00Z`)) / DIA_MS));
}

export function haceDias(n: number | null): string {
  if (n == null) return "";
  if (n === 0) return "hoy";
  return n === 1 ? "desde ayer" : `hace ${n} días`;
}

/* ─────────────────────────────── Lo que está mal en los datos ─────────────────────────────── */

const AREAS: Record<string, string> = {
  actividades: "Actividades",
  asistencia: "Asistencia",
  ventas: "Ventas",
  personal: "Personal",
  almacen: "Almacén",
  dinero: "Dinero",
  vehiculos: "Vehículos",
};

export type HallazgoVista = {
  id: string;
  /** «Regla 12» */
  regla: string;
  area: string;
  importante: boolean;
  titulo: string;
  /** «1», «50+» */
  registros: string;
  uno: boolean;
  desde: string;
  hace: string;
  ruta: string | null;
};

export function hallazgosDe(revision: RevisionVigilante, ahora: Date = new Date()): { filas: HallazgoVista[]; reglas: number; importantes: number; sinDato: number } {
  const rotas = revision.reglas.filter((r) => r.estado === "rota");
  const filas = rotas
    .map((r): HallazgoVista => {
      const n = r.abiertos != null && r.abiertos > r.rotos ? r.abiertos : r.rotos;
      const dias = r.desde ? diasDesde(r.desde, ahora) : null;
      return {
        id: r.id,
        regla: `Regla ${r.id.replace(/^R/i, "")}`,
        area: AREAS[r.area] ?? r.area,
        importante: r.importante,
        titulo: r.debe,
        registros: r.hayMas ? `${n}+` : String(n),
        uno: n === 1 && !r.hayMas,
        desde: r.desde ? diaCorto(r.desde, ahora) : "Sin fecha",
        hace: r.desde ? `rota ${haceDias(dias)}` : "todavía no se guarda desde cuándo",
        ruta: r.muestra.find((m) => m.ruta)?.ruta ?? null,
      };
    })
    .sort((a, b) => Number(b.importante) - Number(a.importante) || a.id.localeCompare(b.id, "es", { numeric: true }));
  return { filas, reglas: revision.reglas.length, importantes: filas.filter((f) => f.importante).length, sinDato: revision.sinDato };
}

/* ─────────────────────────────── Reglas aprendiendo ─────────────────────────────── */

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
  titulo: string;
  descripcion: string;
  modo: ModoRegla;
  /** «habría actuado 31 veces», «no ha hecho falta» */
  cuenta: string;
  /** «3 de 7 días», «7 días cumplidos», «sin fecha de inicio» */
  avance: string;
  lista: boolean;
};

export function reglasDe(resumen: ResumenReglas, ahora: Date = new Date()): { botonRojo: boolean; filas: ReglaVista[]; aprendiendo: number; listas: number } {
  const filas = resumen.reglas.map((r): ReglaVista => {
    const veces = r.modo === "activa" ? r.total.aplicadas : r.total.choques;
    const transcurridos = r.desde ? diasDesde(`${r.desde}T12:00:00Z`, ahora) : null;
    return {
      clave: r.clave,
      titulo: TITULOS_REGLA[r.clave] ?? r.descripcion,
      descripcion: r.descripcion,
      modo: r.modo,
      cuenta:
        r.modo === "activa"
          ? veces === 1 ? "actuó 1 vez" : `actuó ${veces.toLocaleString("es-MX")} veces`
          : r.total.evaluadas === 0
            ? "todavía no hay nada contado"
            : veces === 0
              ? `no habría hecho falta en ${r.total.evaluadas.toLocaleString("es-MX")} ${r.total.evaluadas === 1 ? "caso" : "casos"}`
              : veces === 1 ? "habría actuado 1 vez" : `habría actuado ${veces.toLocaleString("es-MX")} veces`,
      avance:
        r.modo === "activa" ? "Activa" : r.modo === "apagada" ? "Apagada" : transcurridos == null ? "sin fecha de inicio" : transcurridos >= r.dias ? `${r.dias} días cumplidos` : `${transcurridos} de ${r.dias} días`,
      lista: r.listoParaDecidir,
    };
  });
  return {
    botonRojo: resumen.todasApagadas,
    filas,
    aprendiendo: filas.filter((f) => f.modo === "aprendizaje").length,
    listas: filas.filter((f) => f.lista).length,
  };
}

/* ─────────────────────────────── Lo que espera decisión: el reloj de jornada ─────────────────────────────── */

export type GrupoAtorado = {
  fuente: string;
  titulo: string;
  /** Horas de jornada de cada cosa, de menor a mayor. */
  horas: number[];
  masVieja: number;
  /** La que más lleva: a dónde lleva el botón. */
  ruta: string | null;
  nota: string;
  /** Solo se cuentan (pagos, gastos, nómina): no se avisa de ellas. */
  soloSeCuenta: boolean;
};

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

export function atoradasDe(esc: ResumenEscalacion): { grupos: GrupoAtorado[]; total: number; masVieja: number; avisa: boolean; horasAviso: number; horasSuperior: number } {
  const porFuente = new Map<string, CosaAtorada[]>();
  for (const c of esc.atoradas) porFuente.set(c.fuente, [...(porFuente.get(c.fuente) ?? []), c]);
  const avisaDe = new Map(esc.fuentes.map((f) => [f.fuente, f.avisa]));
  const grupos = [...porFuente.entries()]
    .map(([fuente, cosas]): GrupoAtorado => {
      const orden = [...cosas].sort((a, b) => a.horasHabiles - b.horasHabiles);
      const vieja = orden[orden.length - 1]!;
      const [una, varias] = UNA[fuente] ?? ["cosa espera", "cosas esperan"];
      const sinQuien = cosas.some((c) => c.alertas.includes("sin_aprobador") || c.alertas.includes("sin_superior"));
      return {
        fuente,
        titulo: cosas.length === 1 ? `Un ${una}`.replace(/^Un (evidencia|firma|solicitud|baja|multa)/, "Una $1") : `${cosas.length} ${varias}`,
        horas: orden.map((c) => Math.round(c.horasHabiles * 10) / 10),
        masVieja: vieja.horasHabiles,
        ruta: vieja.ruta || null,
        nota: `${cosas.length === 1 ? "Lleva" : "La más vieja lleva"} ${horasTexto(vieja.horasHabiles)}${sinQuien ? " · nadie tiene asignado decidirla" : ""}`,
        soloSeCuenta: avisaDe.get(fuente) === false,
      };
    })
    .sort((a, b) => b.masVieja - a.masVieja);
  return {
    grupos,
    total: esc.atoradas.length,
    masVieja: grupos[0]?.masVieja ?? 0,
    avisa: esc.modo === "activo",
    horasAviso: esc.config?.horasAviso ?? 8,
    horasSuperior: esc.config?.horasSuperior ?? 24,
  };
}

/** Dónde cae cada cosa en la barra del reloj (0 a 100). Lo que pasa de la escala se pega al final y se marca. */
export function posicionEnReloj(horas: number, escala: number): { pct: number; fuera: boolean } {
  if (!(escala > 0)) return { pct: 0, fuera: false };
  const pct = Math.max(0, Math.min(100, (horas / escala) * 100));
  return { pct: Math.round(pct * 10) / 10, fuera: horas > escala };
}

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

/* ─────────────────────────────── Las tres preguntas ─────────────────────────────── */

export type TresPreguntas = {
  encontro: { cifra: string; unidad: string; detalle: string; alerta: boolean } | null;
  hizo: { cifra: string; unidad: string; detalle: string } | null;
  espera: { cifra: string; unidad: string; detalle: string; alerta: boolean } | null;
};

export function tresPreguntas(r: ResumenControl, ahora: Date = new Date()): TresPreguntas {
  const h = r.hallazgos.ok ? hallazgosDe(r.hallazgos.datos, ahora) : null;
  const g = r.reglas.ok ? reglasDe(r.reglas.datos, ahora) : null;
  const a = r.escalacion.ok ? atoradasDe(r.escalacion.datos) : null;
  const p = r.pendientes.ok ? r.pendientes.datos.length : null;
  const activas = g ? g.filas.filter((f) => f.modo === "activa").length : 0;
  return {
    encontro: h && {
      cifra: String(h.filas.length),
      unidad: h.filas.length === 1 ? "regla rota" : "reglas rotas",
      detalle: h.filas.length === 0 ? `Las ${h.reglas} reglas se cumplen` : `${h.importantes} ${h.importantes === 1 ? "importante" : "importantes"} · de ${h.reglas} reglas`,
      alerta: h.importantes > 0,
    },
    hizo: g && {
      cifra: String(activas),
      unidad: activas === 1 ? "regla activa" : "reglas activas",
      detalle: g.botonRojo
        ? "Las reglas nuevas están apagadas"
        : g.aprendiendo === 0
          ? "Ninguna regla aprendiendo"
          : `${g.aprendiendo} ${g.aprendiendo === 1 ? "regla aprendiendo" : "reglas aprendiendo"}, ${g.listas === 0 ? "ninguna lista" : g.listas === 1 ? "1 lista para decidir" : `${g.listas} listas para decidir`}`,
    },
    espera:
      a == null && p == null
        ? null
        : {
            cifra: String((a?.total ?? 0) + (p ?? 0)),
            unidad: (a?.total ?? 0) + (p ?? 0) === 1 ? "pendiente" : "pendientes",
            detalle:
              a && a.total > 0
                ? `${a.total} ${a.total === 1 ? "atorada" : "atoradas"} en aprobaciones · la más vieja, ${horasTexto(a.masVieja)}`
                : p ? `${p} ${p === 1 ? "decisión pide" : "decisiones piden"} tu sí` : "Nada espera tu decisión",
            alerta: Boolean(a && a.total > 0),
          },
  };
}

/** ¿Todo en orden? Sin hallazgos, sin atoradas y sin pendientes: la pantalla lo dice en grande. */
export function todoEnOrden(r: ResumenControl): boolean {
  return (
    r.hallazgos.ok && r.hallazgos.datos.rotas === 0 &&
    r.escalacion.ok && r.escalacion.datos.atoradas.length === 0 &&
    r.pendientes.ok && r.pendientes.datos.length === 0 &&
    r.salud.ok && Object.values(r.salud.datos).every((c) => c.estado === "ok")
  );
}

/** Qué pasa al mover una función: la frase que se enseña antes de confirmar. */
export function avisoAlMover(f: FuncionPiloto, a: Posicion): string {
  const orden: Record<Posicion, number> = { apagado: 0, observar: 1, activo: 2 };
  if (a === f.posicion) return "";
  const sube = orden[a] > orden[f.posicion];
  const base = sube
    ? a === "activo" ? f.alSubir ?? "Empieza a actuar." : "Empieza a contar y a observar, sin cambiar nada para la gente."
    : f.alBajar ?? (a === "apagado" ? "Deja de hacerlo por completo." : "Sigue contando, pero deja de actuar.");
  return f.aviso && a === "activo" ? `${base} ${f.aviso}` : base;
}
