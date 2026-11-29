/**
 * Escalación de aprobaciones: qué espera, de quién, desde cuándo y a quién le toca saberlo.
 *
 * Problema (Nexara Piloto, ola 3, motor 4): lo que espera el sí de alguien se queda días sin que nadie se entere.
 * Este archivo es el NÚCLEO PURO (sin Nest, sin Prisma, sin reloj propio): recibe lo que esperan, el organigrama y la
 * configuración, y devuelve a quién avisar y cuándo. Quien lee la base y manda los avisos es `escalacion.service.ts`.
 *
 * LISTA ROJA (no se negocia)
 *   - Nunca aprueba ni rechaza nada: solo calcula quién debe enterarse.
 *   - Nunca avisa a un cliente: solo hay personas del equipo en el organigrama.
 *   - Los pagos y la nómina (`avisa: false` en `FUENTES`) solo se CUENTAN: no tienen destinatarios ni avisos.
 *
 * CÓMO SE CUENTA EL TIEMPO
 *   Solo cuentan las horas de jornada (por omisión 10:00 a 18:00, la de oficina) de lunes a viernes, sin los días
 *   festivos que no se laboran. Una solicitud que llega el viernes a las 17:00 lleva 1 h de espera el lunes a las 10:00
 *   y 8 h el lunes a las 18:00. Es DISTINTO a las «24 h hábiles» de la revisión de evidencias (`me/revision-evidencias.ts`),
 *   que cuentan las 24 h del reloj de cada día entre semana: aquí 8 h es una jornada completa.
 *
 * QUIÉN SE ENTERA
 *   Nivel 1 (al pasar `horasAviso`): quien debe decidir hoy. Si esa persona está dada de baja, el aviso es de su primer
 *   jefe activo. Si nadie puede decidir, `sinJefe = 'direccion'` lo manda a la dirección real de la empresa.
 *   Nivel 2 (al pasar `horasSuperior`): el primer jefe activo de quien decide (jefe directo, y si lo dieron de baja el
 *   siguiente hacia arriba). Quien no tiene jefe activo deja la alerta `sin_superior`; con `sinJefe = 'direccion'` el
 *   aviso va a la dirección real (sin repetir a quien ya recibió el nivel 1, sin avisarle a la persona dueña de la cosa
 *   y sin avisarle a quien le reporta a quien decide: el aviso sube a pares o a superiores, nunca hacia abajo; si no
 *   queda nadie, solo queda la alerta).
 *   Un ciclo de jefes (A→B→A) nunca cuelga el cálculo: se corta y queda la alerta `ciclo`.
 *
 * Lo que ya tiene su propio aviso (evidencias, vacaciones y permisos, firmas de flujo cuyo paso tiene plazo Y un
 * aprobador por persona que sigue activo) NO se duplica: el nivel que su motor ya cubre no genera aviso aquí, salvo
 * `repetirPropias = true`. Sí se cuenta y aparece en el resumen. Un paso de flujo sin aprobador por persona NO está
 * cubierto: su aviso viejo llega a quien pidió la firma, no a quien decide.
 */
import {
  workClock,
  workDateKey,
  workDayAtClock,
  workDayStart,
} from '../time/workday.js';

// ─────────────────────────────────────────────────────────────────────────────
// Qué se vigila
// ─────────────────────────────────────────────────────────────────────────────

export type FuenteEscalacion =
  | 'evidencia'
  | 'viatico'
  | 'flujo'
  | 'rh'
  | 'herramienta'
  | 'baja'
  | 'gasto'
  | 'horas_extra'
  | 'multa'
  | 'pago';

export type DatosFuente = {
  /** Cómo se llama en el resumen y en los avisos (plural, en español sencillo). */
  etiqueta: string;
  /** Una sola cosa de esta fuente: «un viático», «una baja». */
  una: string;
  /** `false` = pagos y nómina: solo se cuentan, nunca se avisa a nadie. */
  avisa: boolean;
  /** Hasta qué nivel sube el aviso. Las bajas son confidenciales: llegan a quien ya las decide y no suben más. */
  maxNivel: 1 | 2;
};

export const FUENTES: Readonly<Record<FuenteEscalacion, DatosFuente>> = {
  evidencia: { etiqueta: 'Evidencias por revisar', una: 'una evidencia', avisa: true, maxNivel: 2 },
  viatico: { etiqueta: 'Viáticos por autorizar', una: 'un viático', avisa: true, maxNivel: 2 },
  flujo: { etiqueta: 'Firmas de flujo', una: 'una firma de flujo', avisa: true, maxNivel: 2 },
  rh: { etiqueta: 'Cambios de personal y permisos', una: 'una solicitud de personal', avisa: true, maxNivel: 2 },
  herramienta: { etiqueta: 'Herramientas por autorizar', una: 'una solicitud de herramienta', avisa: true, maxNivel: 2 },
  baja: { etiqueta: 'Bajas por aprobar', una: 'una baja', avisa: true, maxNivel: 1 },
  // Pagos y nómina: solo se cuentan.
  gasto: { etiqueta: 'Gastos por aprobar', una: 'un gasto', avisa: false, maxNivel: 2 },
  horas_extra: { etiqueta: 'Horas extra por decidir', una: 'unas horas extra', avisa: false, maxNivel: 2 },
  multa: { etiqueta: 'Multas por autorizar', una: 'una multa', avisa: false, maxNivel: 2 },
  pago: { etiqueta: 'Pagos en borrador', una: 'un pago', avisa: false, maxNivel: 2 },
};

export const CLAVES_FUENTE = Object.keys(FUENTES) as FuenteEscalacion[];

/** Una cosa que espera el sí de alguien, ya leída de su módulo. */
export type Pendiente = {
  fuente: FuenteEscalacion;
  id: number;
  companyId: number;
  /** Desde cuándo espera a quien decide hoy (si cambió de aprobador, desde que le tocó a este). */
  desde: Date;
  /** Quienes pueden decidir hoy. Vacío = nadie tiene asignado el paso. */
  aprobadores: number[];
  /** De quién es la cosa (quien la pidió o de quien trata): nunca recibe aviso de lo suyo. */
  duenoId: number | null;
  /** Corto y SIN nombres ni importes: «Viático #12». */
  titulo: string;
  /** A dónde lleva el aviso en la web. */
  ruta: string;
  /** Qué niveles ya avisa su propio motor: 0 ninguno, 1 a quien decide, 2 también a su superior. */
  nivelesPropios: 0 | 1 | 2;
};

// ─────────────────────────────────────────────────────────────────────────────
// Configuración (`piloto.escalacion.*`)
// ─────────────────────────────────────────────────────────────────────────────

export const CLAVE_ESCALACION = 'piloto.escalacion';
export const CLAVES_CONFIG = {
  HORAS_AVISO: 'piloto.escalacion.horas_aviso',
  HORAS_SUPERIOR: 'piloto.escalacion.horas_superior',
  JORNADA: 'piloto.escalacion.jornada',
  SIN_JEFE: 'piloto.escalacion.sin_jefe',
  REPETIR_PROPIAS: 'piloto.escalacion.repetir_propias',
  TOPE_AVISOS: 'piloto.escalacion.tope_avisos',
} as const;

export type Jornada = { inicioMin: number; finMin: number };

export type ConfigEscalacion = {
  /** Horas de jornada para el primer aviso (al que decide). */
  horasAviso: number;
  /** Horas de jornada para el segundo aviso (a su superior). Siempre mayor que `horasAviso`. */
  horasSuperior: number;
  jornada: Jornada;
  /** Qué hacer cuando no hay quien decida o no hay jefe: avisar a la dirección real o a nadie. */
  sinJefe: 'direccion' | 'nadie';
  /** Avisar también lo que su propio motor ya avisa. */
  repetirPropias: boolean;
  /** Máximo de avisos que salen en una corrida (el resto sale en la siguiente). */
  topeAvisos: number;
};

export const JORNADA_OMISION: Jornada = { inicioMin: 10 * 60, finMin: 18 * 60 };

export const CONFIG_OMISION: Readonly<ConfigEscalacion> = {
  horasAviso: 8,
  horasSuperior: 24,
  jornada: JORNADA_OMISION,
  sinJefe: 'direccion',
  repetirPropias: false,
  topeAvisos: 40,
};

const limpio = (v: unknown): string =>
  typeof v === 'string' ? v.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') : '';

function numeroEnRango(v: unknown, min: number, max: number): number | null {
  const t = typeof v === 'string' ? v.trim() : v;
  if (t === '' || t == null || typeof t === 'boolean') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/** `10:00-18:00` → minutos del día. Lo que no se entiende, o una salida que no es después de la entrada, es `null`. */
export function leerJornada(v: unknown): Jornada | null {
  const m = /^\s*([01]?\d|2[0-3]):([0-5]\d)\s*[-–a]\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/.exec(String(v ?? ''));
  if (!m) return null;
  const inicioMin = Number(m[1]) * 60 + Number(m[2]);
  const finMin = Number(m[3]) * 60 + Number(m[4]);
  return finMin > inicioMin ? { inicioMin, finMin } : null;
}

const SI = new Set(['true', '1', 'si', 'on', 'activo', 'activa', 'encendido', 'prendido', 'yes']);

/**
 * Lo guardado en `system_settings` (clave → texto) → configuración sana. Nunca lanza: un valor ausente, roto o fuera
 * de rango deja el de fábrica. Si `horas_superior` no es mayor que `horas_aviso`, vale tres veces `horas_aviso`.
 */
export function leerConfigEscalacion(valores: Readonly<Record<string, string | null | undefined>> = {}): ConfigEscalacion {
  const horasAviso = numeroEnRango(valores[CLAVES_CONFIG.HORAS_AVISO], 0.5, 400) ?? CONFIG_OMISION.horasAviso;
  const dada = numeroEnRango(valores[CLAVES_CONFIG.HORAS_SUPERIOR], 1, 1200);
  const horasSuperior =
    dada != null && dada > horasAviso
      ? dada
      : horasAviso >= CONFIG_OMISION.horasSuperior
        ? horasAviso * 3
        : CONFIG_OMISION.horasSuperior;
  const sinJefeDicho = limpio(valores[CLAVES_CONFIG.SIN_JEFE]);
  const tope = numeroEnRango(valores[CLAVES_CONFIG.TOPE_AVISOS], 1, 500);
  return {
    horasAviso,
    horasSuperior,
    jornada: leerJornada(valores[CLAVES_CONFIG.JORNADA]) ?? JORNADA_OMISION,
    sinJefe: sinJefeDicho === 'nadie' ? 'nadie' : 'direccion',
    repetirPropias: SI.has(limpio(valores[CLAVES_CONFIG.REPETIR_PROPIAS])),
    topeAvisos: tope != null ? Math.floor(tope) : CONFIG_OMISION.topeAvisos,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Horas hábiles
// ─────────────────────────────────────────────────────────────────────────────

/** Tope de días que se recorren por cosa: una espera de más de un año ya no necesita saberse al minuto. */
export const MAX_DIAS_RECORRIDOS = 400;
const MS_MIN = 60_000;

type InfoDia = { weekday: number; clave: string; entra: number; sale: number; siguiente: number };
/**
 * Lo que se sabe de cada día (su día de la semana, su fecha, su jornada y dónde empieza el siguiente) no cambia entre una
 * cosa y otra: se calcula una vez. Sin esto, 500 cosas viejas formateaban fechas más de 100,000 veces en cada corrida.
 */
const CACHE_DIAS = new Map<string, InfoDia>();
const MAX_CACHE_DIAS = 4_000;

function infoDia(inicio: Date, jornada: Jornada): InfoDia {
  const llave = `${inicio.getTime()}|${jornada.inicioMin}|${jornada.finMin}`;
  let info = CACHE_DIAS.get(llave);
  if (!info) {
    if (CACHE_DIAS.size >= MAX_CACHE_DIAS) CACHE_DIAS.clear();
    info = {
      weekday: workClock(inicio).weekday,
      clave: workDateKey(inicio),
      entra: workDayAtClock(inicio, Math.floor(jornada.inicioMin / 60), jornada.inicioMin % 60).getTime(),
      sale: workDayAtClock(inicio, Math.floor(jornada.finMin / 60), jornada.finMin % 60).getTime(),
      // Mediodía del día siguiente: de ahí sale su principio sin depender de la duración del día.
      siguiente: workDayStart(new Date(inicio.getTime() + 36 * 3_600_000)).getTime(),
    };
    CACHE_DIAS.set(llave, info);
  }
  return info;
}

/**
 * Minutos de jornada entre dos instantes: solo lunes a viernes, sin `noHabiles` (días `AAAA-MM-DD` festivos que no se
 * laboran) y dentro de la ventana de la jornada, medidos en la zona de la empresa. Fin antes que inicio = 0.
 */
export function minutosDeJornadaEntre(
  desde: Date,
  hasta: Date,
  jornada: Jornada = JORNADA_OMISION,
  noHabiles: ReadonlySet<string> = new Set(),
): number {
  const d = desde?.getTime();
  const h = hasta?.getTime();
  if (!Number.isFinite(d) || !Number.isFinite(h) || h <= d) return 0;
  let total = 0;
  let inicioDia = workDayStart(desde);
  for (let i = 0; i < MAX_DIAS_RECORRIDOS && inicioDia.getTime() < h; i++) {
    const dia = infoDia(inicioDia, jornada);
    if (dia.weekday !== 0 && dia.weekday !== 6 && !noHabiles.has(dia.clave)) {
      const a = Math.max(d, dia.entra);
      const b = Math.min(h, dia.sale);
      if (b > a) total += b - a;
    }
    inicioDia = new Date(dia.siguiente);
  }
  return Math.round(total / MS_MIN);
}

/** Horas de jornada entre dos instantes, con un decimal. */
export function horasHabilesEntre(
  desde: Date,
  hasta: Date,
  jornada: Jornada = JORNADA_OMISION,
  noHabiles: ReadonlySet<string> = new Set(),
): number {
  return Math.round((minutosDeJornadaEntre(desde, hasta, jornada, noHabiles) / 60) * 10) / 10;
}

/** Cuántas horas tiene una jornada (por omisión 8). */
export const horasDeJornada = (j: Jornada): number => (j.finMin - j.inicioMin) / 60;

// ─────────────────────────────────────────────────────────────────────────────
// Organigrama
// ─────────────────────────────────────────────────────────────────────────────

export type PersonaOrg = { id: number; managerId: number | null; isActive: boolean };
export type Organigrama = ReadonlyMap<number, PersonaOrg>;

export function armarOrganigrama(personas: ReadonlyArray<PersonaOrg>): Organigrama {
  return new Map(personas.map((p) => [p.id, p]));
}

const estaActiva = (org: Organigrama, id: number | null | undefined): boolean =>
  id != null && org.get(id)?.isActive === true;

/**
 * Los jefes de una persona, del directo hacia arriba, hasta que no haya más o se repita alguien (un ciclo de jefes
 * nunca cuelga). Un jefe que ya no está en el organigrama cuenta como jefe sin activar: se anota y ahí termina.
 */
export function cadenaDeMando(id: number, org: Organigrama): { jefes: number[]; ciclo: boolean } {
  const jefes: number[] = [];
  const vistos = new Set<number>([id]);
  let actual = org.get(id)?.managerId ?? null;
  while (actual != null) {
    if (vistos.has(actual)) return { jefes, ciclo: true };
    vistos.add(actual);
    jefes.push(actual);
    actual = org.get(actual)?.managerId ?? null;
  }
  return { jefes, ciclo: false };
}

/** `true` si alguno de `jefes` está en la cadena de mando de `id`: `id` le reporta, directa o indirectamente. */
export function esSubordinadoDe(id: number, jefes: ReadonlySet<number>, org: Organigrama): boolean {
  if (jefes.size === 0) return false;
  return cadenaDeMando(id, org).jefes.some((j) => jefes.has(j));
}

/** El primer jefe ACTIVO de alguien (salta a los dados de baja). `null` si no hay ninguno. */
export function primerJefeActivo(id: number, org: Organigrama): { id: number | null; ciclo: boolean } {
  const { jefes, ciclo } = cadenaDeMando(id, org);
  return { id: jefes.find((j) => estaActiva(org, j)) ?? null, ciclo };
}

/** Quien decide en la práctica: la persona misma si sigue activa; si no, su primer jefe activo. */
export function aprobadorEfectivo(
  id: number,
  org: Organigrama,
): { id: number | null; sustituido: boolean; ciclo: boolean } {
  if (estaActiva(org, id)) return { id, sustituido: false, ciclo: false };
  const r = primerJefeActivo(id, org);
  return { id: r.id, sustituido: true, ciclo: r.ciclo };
}

// ─────────────────────────────────────────────────────────────────────────────
// Evaluación
// ─────────────────────────────────────────────────────────────────────────────

export type AlertaCadena = 'sin_aprobador' | 'sin_superior' | 'ciclo' | 'aprobador_de_baja';
export type Nivel = 0 | 1 | 2;

export type Destinos = { nivel1: number[]; nivel2: number[] };

export type Evaluado = {
  fuente: FuenteEscalacion;
  id: number;
  companyId: number;
  titulo: string;
  ruta: string;
  desde: Date;
  /** Horas de jornada que lleva esperando. */
  horasHabiles: number;
  /** Nivel que alcanzó por el tiempo (ya recortado por el máximo de su fuente). */
  nivel: Nivel;
  /** `false` = solo se cuenta. */
  avisa: boolean;
  /** Su propio motor ya avisa por lo menos el nivel 1. */
  cubiertaPorSuMotor: boolean;
  /** A quién se le avisa, ya sin repetir lo que su propio motor cubre y sin los dueños de la cosa. */
  destinos: Destinos;
  alertas: AlertaCadena[];
};

export type ContextoEvaluacion = {
  ahora: Date;
  config: ConfigEscalacion;
  org: Organigrama;
  /** Ids de la dirección real de la empresa (CEO y directores activos y reales). */
  direccionDe: (companyId: number) => readonly number[];
  /** Días festivos que no se laboran en esa empresa (`AAAA-MM-DD`). */
  noHabilesDe: (companyId: number) => ReadonlySet<string>;
};

const unicos = (ids: Iterable<number>): number[] => [...new Set(ids)];

/** Nivel que toca por las horas de jornada transcurridas. */
export function nivelPorHoras(horas: number, config: Pick<ConfigEscalacion, 'horasAviso' | 'horasSuperior'>): Nivel {
  if (horas >= config.horasSuperior) return 2;
  if (horas >= config.horasAviso) return 1;
  return 0;
}

/** Evalúa una cosa que espera: horas, nivel, a quién le toca saber y qué huecos tiene su cadena. */
export function evaluarPendiente(p: Pendiente, ctx: ContextoEvaluacion): Evaluado {
  const datos = FUENTES[p.fuente];
  const { config, org } = ctx;
  const horasHabiles = horasHabilesEntre(p.desde, ctx.ahora, config.jornada, ctx.noHabilesDe(p.companyId));
  const nivel = Math.min(nivelPorHoras(horasHabiles, config), datos.maxNivel) as Nivel;
  const base = {
    fuente: p.fuente,
    id: p.id,
    companyId: p.companyId,
    titulo: p.titulo,
    ruta: p.ruta,
    desde: p.desde,
    horasHabiles,
    nivel,
    avisa: datos.avisa,
    cubiertaPorSuMotor: p.nivelesPropios > 0,
  };
  // Pagos y nómina: solo se cuentan. No se mira la cadena de mando porque nunca se avisa a nadie.
  if (!datos.avisa) return { ...base, destinos: { nivel1: [], nivel2: [] }, alertas: [] };
  const alertas = new Set<AlertaCadena>();
  const fueraDe = new Set<number>(p.duenoId != null ? [p.duenoId] : []);
  // Quienes deciden hoy, activos, aunque uno de ellos sea el dueño de la cosa (a él no se le avisa, pero sigue siendo
  // quien decide: quien le reporta no puede hacerse cargo de lo que decide su jefe).
  const decisores = new Set<number>();
  /**
   * La dirección real a la que sube un aviso cuando no hay a quién más: sin el dueño, sin nadie dado de baja y SIN quien
   * le reporta a quien decide. Un director que es subordinado del CEO no puede decidir lo que le toca a su jefe, y avisarle
   * sería subir el aviso hacia abajo: solo se avisa a pares o a superiores. Si no queda nadie, solo queda la alerta.
   */
  const direccion = () =>
    ctx
      .direccionDe(p.companyId)
      .filter((id) => !fueraDe.has(id) && estaActiva(org, id) && !esSubordinadoDe(id, decisores, org));

  // Nivel 1: quien decide hoy (o, si lo dieron de baja, su primer jefe activo).
  const efectivos = new Set<number>();
  for (const a of p.aprobadores) {
    const ef = aprobadorEfectivo(a, org);
    if (ef.sustituido) alertas.add('aprobador_de_baja');
    if (ef.ciclo) alertas.add('ciclo');
    if (ef.id != null) decisores.add(ef.id);
    if (ef.id != null && !fueraDe.has(ef.id)) efectivos.add(ef.id);
  }
  let nivel1 = [...efectivos];
  const sinAprobador = nivel1.length === 0;
  if (sinAprobador) {
    alertas.add('sin_aprobador');
    nivel1 = config.sinJefe === 'direccion' ? direccion() : [];
  }

  // Nivel 2: el primer jefe activo de quien decide. Sin aprobador no hay a quién subir: ya cayó en la dirección.
  let nivel2: number[] = [];
  if (!sinAprobador) {
    const superiores = new Set<number>();
    for (const ef of efectivos) {
      const s = primerJefeActivo(ef, org);
      if (s.ciclo) alertas.add('ciclo');
      if (s.id != null && !fueraDe.has(s.id) && !efectivos.has(s.id)) superiores.add(s.id);
    }
    nivel2 = [...superiores];
    if (nivel2.length === 0) {
      alertas.add('sin_superior');
      if (config.sinJefe === 'direccion') nivel2 = direccion().filter((id) => !efectivos.has(id));
    }
  }

  const propios = p.nivelesPropios;
  const destinos: Destinos = {
    nivel1: nivel >= 1 && (config.repetirPropias || propios < 1) ? unicos(nivel1) : [],
    nivel2: nivel >= 2 && (config.repetirPropias || propios < 2) ? unicos(nivel2) : [],
  };

  return { ...base, destinos, alertas: [...alertas] };
}

export function evaluarTodos(pendientes: readonly Pendiente[], ctx: ContextoEvaluacion): Evaluado[] {
  return pendientes.map((p) => evaluarPendiente(p, ctx));
}

// ─────────────────────────────────────────────────────────────────────────────
// Avisos
// ─────────────────────────────────────────────────────────────────────────────

/** Tipo de entidad del aviso: con él, y el id de la cosa, se sabe si ya se avisó. `esc:viatico:n1` (cabe en 50). */
export const entidadDeAviso = (fuente: FuenteEscalacion, nivel: 1 | 2): string => `esc:${fuente}:n${nivel}`;

export type AvisoPlaneado = {
  userId: number;
  nivel: 1 | 2;
  fuente: FuenteEscalacion;
  id: number;
  companyId: number;
  ruta: string;
  titulo: string;
  horasHabiles: number;
};

/**
 * Los avisos que tocan hoy, de lo más viejo a lo más nuevo. Una persona recibe a lo más uno por cosa y nivel.
 * `esDeLaEmpresa` deja fuera a quien no es de la empresa de la cosa (un jefe de otra empresa no se entera de lo ajeno).
 */
export function planearAvisos(
  evaluados: readonly Evaluado[],
  esDeLaEmpresa: (companyId: number, userId: number) => boolean = () => true,
): AvisoPlaneado[] {
  const salida: AvisoPlaneado[] = [];
  const ordenados = [...evaluados].sort((a, b) => b.horasHabiles - a.horasHabiles || a.id - b.id);
  for (const e of ordenados) {
    for (const nivel of [1, 2] as const) {
      const destinatarios = nivel === 1 ? e.destinos.nivel1 : e.destinos.nivel2;
      for (const userId of destinatarios) {
        if (!esDeLaEmpresa(e.companyId, userId)) continue;
        salida.push({
          userId,
          nivel,
          fuente: e.fuente,
          id: e.id,
          companyId: e.companyId,
          ruta: e.ruta,
          titulo: e.titulo,
          horasHabiles: e.horasHabiles,
        });
      }
    }
  }
  return salida;
}

/** La espera en palabras de oficina: «9 horas de trabajo», «3 días de trabajo». */
export function tiempoTexto(horasHabiles: number, jornada: Jornada = JORNADA_OMISION): string {
  const porDia = Math.max(horasDeJornada(jornada), 1);
  if (horasHabiles >= porDia * 2) {
    const dias = Math.floor(horasHabiles / porDia);
    return `${dias} días de trabajo`;
  }
  const horas = Math.max(Math.floor(horasHabiles), 1);
  return horas === 1 ? '1 hora de trabajo' : `${horas} horas de trabajo`;
}

/**
 * El texto del aviso: dice qué es, cuánto lleva y qué hacer. Sin nombres ni importes.
 * Nivel 1: a quien decide. Nivel 2: a su superior.
 */
export function textoAviso(a: AvisoPlaneado, jornada: Jornada = JORNADA_OMISION): { title: string; message: string } {
  const tiempo = tiempoTexto(a.horasHabiles, jornada);
  if (a.nivel === 1) {
    return {
      title: `Te falta decidir: ${a.titulo}`,
      message: `Lleva ${tiempo} esperando tu respuesta. Ábrelo y apruébalo o recházalo para que no se atore.`,
    };
  }
  return {
    title: `Sin respuesta en tu equipo: ${a.titulo}`,
    message: `Lleva ${tiempo} esperando la decisión de otra persona. Revisa si necesita tu apoyo.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Resumen
// ─────────────────────────────────────────────────────────────────────────────

/** Cuántas cosas atoradas lista el resumen (las más viejas). */
export const MAX_ATORADAS = 50;

export type ResumenFuente = {
  fuente: FuenteEscalacion;
  etiqueta: string;
  /** `false` = pagos y nómina: solo se cuentan. */
  avisa: boolean;
  esperando: number;
  /** Ya pasaron el primer umbral / el segundo. */
  nivel1: number;
  nivel2: number;
  masViejoHoras: number | null;
  masViejoDesde: string | null;
  sinAprobador: number;
  sinSuperior: number;
  cubiertas: number;
  /** La lectura se cortó en su tope: hay más de las que se ven. */
  hayMas: boolean;
  /** No se pudo leer esta fuente. */
  sinDato: boolean;
};

export type CosaAtorada = {
  fuente: FuenteEscalacion;
  id: number;
  companyId: number;
  titulo: string;
  ruta: string;
  desde: string;
  horasHabiles: number;
  nivel: Nivel;
  cubiertaPorSuMotor: boolean;
  avisaA: Destinos;
  alertas: AlertaCadena[];
};

export type ResumenEmpresa = { companyId: number; esperando: number; nivel1: number; nivel2: number };

export type ResumenCalculado = {
  totales: {
    esperando: number;
    nivel1: number;
    nivel2: number;
    sinAprobador: number;
    sinSuperior: number;
  };
  fuentes: ResumenFuente[];
  empresas: ResumenEmpresa[];
  atoradas: CosaAtorada[];
};

/** Junta lo evaluado: por fuente, por empresa y la lista de lo más viejo. No cambia nada de lo recibido. */
export function armarResumen(
  evaluados: readonly Evaluado[],
  estado: { sinDato?: readonly FuenteEscalacion[]; truncadas?: readonly FuenteEscalacion[] } = {},
): ResumenCalculado {
  const sinDato = new Set(estado.sinDato ?? []);
  const truncadas = new Set(estado.truncadas ?? []);
  const fuentes: ResumenFuente[] = CLAVES_FUENTE.map((fuente) => {
    const propias = evaluados.filter((e) => e.fuente === fuente);
    const viejo = propias.reduce<Evaluado | null>((m, e) => (m == null || e.desde < m.desde ? e : m), null);
    return {
      fuente,
      etiqueta: FUENTES[fuente].etiqueta,
      avisa: FUENTES[fuente].avisa,
      esperando: propias.length,
      nivel1: propias.filter((e) => e.nivel >= 1).length,
      nivel2: propias.filter((e) => e.nivel >= 2).length,
      masViejoHoras: viejo ? viejo.horasHabiles : null,
      masViejoDesde: viejo ? viejo.desde.toISOString() : null,
      sinAprobador: propias.filter((e) => e.alertas.includes('sin_aprobador')).length,
      sinSuperior: propias.filter((e) => e.alertas.includes('sin_superior')).length,
      cubiertas: propias.filter((e) => e.cubiertaPorSuMotor).length,
      hayMas: truncadas.has(fuente),
      sinDato: sinDato.has(fuente),
    };
  });

  const porEmpresa = new Map<number, ResumenEmpresa>();
  for (const e of evaluados) {
    const fila = porEmpresa.get(e.companyId) ?? { companyId: e.companyId, esperando: 0, nivel1: 0, nivel2: 0 };
    fila.esperando += 1;
    if (e.nivel >= 1) fila.nivel1 += 1;
    if (e.nivel >= 2) fila.nivel2 += 1;
    porEmpresa.set(e.companyId, fila);
  }

  const atoradas = evaluados
    .filter((e) => e.nivel >= 1)
    .sort((a, b) => b.horasHabiles - a.horasHabiles || a.desde.getTime() - b.desde.getTime() || a.id - b.id)
    .slice(0, MAX_ATORADAS)
    .map<CosaAtorada>((e) => ({
      fuente: e.fuente,
      id: e.id,
      companyId: e.companyId,
      titulo: e.titulo,
      ruta: e.ruta,
      desde: e.desde.toISOString(),
      horasHabiles: e.horasHabiles,
      nivel: e.nivel,
      cubiertaPorSuMotor: e.cubiertaPorSuMotor,
      avisaA: { nivel1: [...e.destinos.nivel1], nivel2: [...e.destinos.nivel2] },
      alertas: [...e.alertas],
    }));

  return {
    totales: {
      esperando: evaluados.length,
      nivel1: evaluados.filter((e) => e.nivel >= 1).length,
      nivel2: evaluados.filter((e) => e.nivel >= 2).length,
      sinAprobador: evaluados.filter((e) => e.alertas.includes('sin_aprobador')).length,
      sinSuperior: evaluados.filter((e) => e.alertas.includes('sin_superior')).length,
    },
    fuentes,
    empresas: [...porEmpresa.values()].sort((a, b) => a.companyId - b.companyId),
    atoradas,
  };
}
