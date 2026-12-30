/**
 * Prioridad, semáforo y tiempos de una actividad en la web.
 * Espejo de `apps/api/src/activities/actividad-tiempos.ts` (contrato del 18-09).
 */

export type Prioridad = "ALTA" | "MEDIA" | "BAJA";
export type Semaforo = "rojo" | "amarillo" | "verde";
export type Aceptacion = "PENDIENTE" | "ACEPTADA" | "RECHAZADA";

const ALTA = new Set(["alta", "urgente", "critica", "crítica", "p0", "p1", "high", "urgent"]);
const BAJA = new Set(["baja", "low", "p3", "p4"]);

/** Acepta los textos viejos («Alta», «urgente», «P1»); lo desconocido queda en MEDIA. */
export function normalizarPrioridad(valor?: string | null): Prioridad {
  const v = String(valor ?? "").trim().toLowerCase();
  if (ALTA.has(v)) return "ALTA";
  if (BAJA.has(v)) return "BAJA";
  return "MEDIA";
}

export const PRIORIDAD_UI: Record<Prioridad, { label: string; color: string; hint: string }> = {
  ALTA: { label: "Alta", color: "#dc2626", hint: "Urgente" },
  MEDIA: { label: "Media", color: "#d97706", hint: "Esta semana" },
  BAJA: { label: "Baja", color: "#16a34a", hint: "Puede esperar" },
};

/**
 * Umbrales del semáforo (espejo de `apps/api/src/activities/semaforo-actividad.ts`).
 * Naranja solo cuando faltan estos minutos o menos para el inicio o el tope.
 * Rojo cuando ese instante ya pasó y la actividad sigue sin iniciar o sin terminar.
 */
export const UMBRAL_POR_VENCER_MIN = 30;

/**
 * Con cuántos minutos se avisa que se acaba el plazo: los de siempre o, en una actividad corta, la mitad de su rato.
 * Una de 30 minutos salía «Por vencer» desde el minuto cero.
 */
function umbralDelTope(inicio: Date | null, tope: Date): number {
  const dura = inicio ? minutosEntre(inicio, tope) : 0;
  return dura > 0 ? Math.min(UMBRAL_POR_VENCER_MIN, Math.floor(dura / 2)) : UMBRAL_POR_VENCER_MIN;
}

export const SEMAFORO_UI: Record<Semaforo, { label: string; color: string }> = {
  rojo: { label: "Atrasada", color: "#dc2626" },
  amarillo: { label: "Por vencer", color: "#d97706" },
  verde: { label: "En tiempo", color: "#16a34a" },
};

export type MotivoSemaforo = "inicio" | "tope" | "plan";

export type SemaforoTiempo = {
  semaforo: Semaforo;
  minutosAtraso: number | null;
  minutosParaVencer: number | null;
  motivo: MotivoSemaforo | null;
};

const EN_TIEMPO: SemaforoTiempo = {
  semaforo: "verde",
  minutosAtraso: null,
  minutosParaVencer: null,
  motivo: null,
};

/** Día de México (UTC-6, sin horario de verano desde 2022) en `AAAA-MM-DD`. */
const MX_OFFSET_MS = -6 * 3_600_000;
function claveDiaMx(instante: Date): string {
  return new Date(instante.getTime() + MX_OFFSET_MS).toISOString().slice(0, 10);
}

/** Último instante (23:59:59.999, hora de México) del día `AAAA-MM-DD`. */
function finDelDiaClave(clave: string): Date {
  return new Date(Date.parse(`${clave}T23:59:59.999Z`) - MX_OFFSET_MS);
}

/** Último instante del día laboral (hora de México) en que cae `instante`. Espejo de `workDayEnd` de la API. */
export function finDelDiaMx(instante: Date): Date {
  return finDelDiaClave(claveDiaMx(instante));
}

function claveDe(valor?: string | null): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(valor ?? ""));
  return m ? m[1]! : null;
}

/**
 * El mismo reloj que la API (`evaluarSemaforo` + `topeDe` de `semaforo-actividad.ts`), para listados
 * que traen fechas y no el semáforo ya calculado:
 * - con periodo, uno que aún no empieza es verde y el tope es el fin de su último día;
 * - sin periodo, el tope es el más temprano de fecha máxima y entrega; si cae antes o igual que el
 *   inicio, el tope es el fin de ese día (18-11-2026: la web daba atrasos que la API no).
 */
export function evaluarSemaforoActividad(params: {
  fechaInicio?: string | null;
  fechaMaxima?: string | null;
  fechaEntregaEsperada?: string | null;
  inicioRealAt?: string | null;
  finRealAt?: string | null;
  estatus?: string | null;
  cerrada?: boolean;
  /** Columnas del periodo (`AAAA-MM-DD`), si la fila las trae. */
  periodoInicio?: string | null;
  periodoFin?: string | null;
  /** `programada` | `en_curso` | `vencida` | `cerrada`, si la API ya lo mandó. */
  periodoEstado?: string | null;
  ahora?: Date;
}): SemaforoTiempo {
  const ahora = params.ahora ?? new Date();
  const cerrada =
    Boolean(params.cerrada) ||
    Boolean(aFecha(params.finRealAt)) ||
    /finalizada|completada|cancelada|aprobada|no cumplida|incumplida/i.test(params.estatus ?? "");
  if (cerrada || params.periodoEstado === "programada" || params.periodoEstado === "cerrada") return EN_TIEMPO;

  const pInicio = claveDe(params.periodoInicio);
  const pFin = claveDe(params.periodoFin);
  const periodo = pInicio && pFin && pFin >= pInicio ? { inicio: pInicio, fin: pFin } : null;
  if (periodo && periodo.inicio > claveDiaMx(ahora)) return EN_TIEMPO;

  const iniciada = Boolean(aFecha(params.inicioRealAt)) || /proceso|validar/i.test(params.estatus ?? "");
  const inicio = aFecha(params.fechaInicio);
  let tope: Date | null;
  if (periodo) {
    tope = finDelDiaClave(periodo.fin);
  } else {
    tope = masTemprana(aFecha(params.fechaMaxima), aFecha(params.fechaEntregaEsperada));
    if (tope && inicio && tope.getTime() <= inicio.getTime()) tope = finDelDiaMx(inicio);
  }
  // Sin columnas de periodo pero con el estado que mandó la API (filas viejas).
  if (!periodo && params.periodoEstado === "en_curso" && tope && tope.getTime() < ahora.getTime()) tope = null;
  // Sin columnas de periodo pero la API dice que el periodo ya venció: el tope ya pasó.
  if (!periodo && params.periodoEstado === "vencida" && (!tope || tope.getTime() >= ahora.getTime())) {
    tope = tope && tope.getTime() < ahora.getTime() ? tope : ahora;
  }

  // Periodo vigente (`en_curso`): el plazo es el fin del periodo; no se marca roja
  // por pasar la hora citada del primer día sin arrancar (espejo API).
  const atrasos: Array<{ motivo: MotivoSemaforo; minutos: number }> = [];
  if (
    params.periodoEstado !== "en_curso" &&
    !iniciada &&
    inicio &&
    inicio.getTime() < ahora.getTime()
  ) {
    atrasos.push({ motivo: "inicio", minutos: minutosEntre(inicio, ahora) });
  }
  if (tope && tope.getTime() < ahora.getTime()) {
    atrasos.push({ motivo: "tope", minutos: minutosEntre(tope, ahora) });
  }
  if (atrasos.length) {
    const peor = atrasos.reduce((a, b) => (b.minutos > a.minutos ? b : a));
    return { semaforo: "rojo", minutosAtraso: peor.minutos, minutosParaVencer: null, motivo: peor.motivo };
  }

  const porVencer: Array<{ motivo: MotivoSemaforo; minutos: number }> = [];
  if (!iniciada && inicio && inicio.getTime() >= ahora.getTime()) {
    const falta = minutosEntre(ahora, inicio);
    if (falta <= UMBRAL_POR_VENCER_MIN) porVencer.push({ motivo: "inicio", minutos: falta });
  }
  if (tope && tope.getTime() >= ahora.getTime()) {
    const falta = minutosEntre(ahora, tope);
    if (falta <= umbralDelTope(inicio, tope)) porVencer.push({ motivo: "tope", minutos: falta });
  }
  if (porVencer.length) {
    const pronto = porVencer.reduce((a, b) => (b.minutos < a.minutos ? b : a));
    return { semaforo: "amarillo", minutosAtraso: null, minutosParaVencer: pronto.minutos, motivo: pronto.motivo };
  }
  return EN_TIEMPO;
}

/** La fila ya trae el semáforo calculado por la API: se usa tal cual. */
export function semaforoDeLaApi(row: {
  semaforo?: Semaforo | string | null;
  minutosAtraso?: number | null;
  minutosParaVencer?: number | null;
  motivoSemaforo?: MotivoSemaforo | string | null;
}): SemaforoTiempo | null {
  const s = row.semaforo;
  if (s !== "rojo" && s !== "amarillo" && s !== "verde") return null;
  const m = row.motivoSemaforo;
  return {
    semaforo: s,
    minutosAtraso: row.minutosAtraso ?? null,
    minutosParaVencer: row.minutosParaVencer ?? null,
    motivo: m === "inicio" || m === "tope" || m === "plan" ? m : null,
  };
}

/** Chip: «Atrasada · 2 h», «Por vencer · 12 min», «Atención · 8 min», «En tiempo». */
export function textoChipSemaforo(
  semaforo: Semaforo,
  minutosAtraso?: number | null,
  minutosParaVencer?: number | null,
  motivo?: MotivoSemaforo | null,
): string {
  if (semaforo === "rojo") {
    const t = formatoMinutos(minutosAtraso);
    return t ? `Atrasada · ${t}` : "Atrasada";
  }
  if (semaforo === "amarillo") {
    const t = formatoMinutos(minutosParaVencer);
    const base = motivo === "inicio" ? "Atención" : "Por vencer";
    return t ? `${base} · ${t}` : base;
  }
  return "En tiempo";
}

/**
 * Borde izquierdo del recuadro. Rojo atrasada, naranja por vencer.
 * En tiempo y ya iniciada: verde. En tiempo y sin iniciar: azul.
 */
export function colorBordeActividad(semaforo?: Semaforo | null, iniciada = true): string {
  if (semaforo === "rojo") return "#dc2626";
  if (semaforo === "amarillo") return "#d97706";
  if (!iniciada) return "#2563eb";
  return "#16a34a";
}

function aFecha(valor?: string | null): Date | null {
  if (!valor) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

function masTemprana(a: Date | null, b: Date | null): Date | null {
  if (a && b) return a.getTime() <= b.getTime() ? a : b;
  return a ?? b;
}

function minutosEntre(desde: Date, hasta: Date): number {
  return Math.max(0, Math.round((hasta.getTime() - desde.getTime()) / 60_000));
}

/** «2 h 35 min», «45 min»; null cuando no hay nada que mostrar. */
export function formatoMinutos(min?: number | null): string | null {
  if (min == null || !Number.isFinite(min) || min < 0) return null;
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h <= 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** «Plan 2 h · real 2 h 35 min» para la tarjeta y el detalle. */
export function textoPlanVsReal(minutosPlan?: number | null, minutosReales?: number | null): string | null {
  const plan = formatoMinutos(minutosPlan);
  const real = formatoMinutos(minutosReales);
  if (!plan && !real) return null;
  if (plan && real) return `Plan ${plan} · real ${real}`;
  if (plan) return `Plan ${plan}`;
  return `Real ${real}`;
}

/** Sin tiempo máximo, el tope es el plan más este margen (el mismo de los KPI, `TOLERANCIA_PLAN`). */
export const TOLERANCIA_DEL_PLAN = 1.25;

export type MedidorTiempo = {
  real: number;
  plan: number | null;
  tope: number | null;
  /** real ÷ plan, de 0 a 1.5 (el anillo da una vuelta en el plan). null sin plan. */
  avance: number | null;
  estado: "sin_plan" | "en_tiempo" | "cerca" | "excedida";
  /** «dentro de lo planeado», «le quedan 40 min para el tope», «se pasó 25 min del tope». */
  texto: string;
};

/**
 * Lo que muestra la tarjeta «Tiempo» del detalle (28-10): lo trabajado contra lo planeado y el
 * tope (su tiempo máximo, o el plan + 25 %). «Cerca» = ya pasó el plan sin llegar al tope.
 */
export function medidorDeTiempo(e: {
  minutosPlan?: number | null;
  minutosReales?: number | null;
  tiempoMaximoMin?: number | null;
}): MedidorTiempo {
  const real = Math.max(0, Math.round(e.minutosReales ?? 0));
  const plan = e.minutosPlan && e.minutosPlan > 0 ? Math.round(e.minutosPlan) : null;
  const maximo = e.tiempoMaximoMin && e.tiempoMaximoMin > 0 ? Math.round(e.tiempoMaximoMin) : null;
  const tope = maximo ?? (plan != null ? Math.round(plan * TOLERANCIA_DEL_PLAN) : null);
  if (plan == null) {
    return { real, plan: null, tope, avance: null, estado: "sin_plan", texto: real ? "sin tiempo planeado" : "aún sin tiempo" };
  }
  const avance = Math.min(1.5, real / plan);
  if (tope != null && real > tope) {
    return { real, plan, tope, avance, estado: "excedida", texto: `se pasó ${formatoMinutos(real - tope)} del tope` };
  }
  if (real > plan) {
    return {
      real,
      plan,
      tope,
      avance,
      estado: "cerca",
      texto: tope != null ? `le quedan ${formatoMinutos(tope - real)} para el tope` : "ya pasó lo planeado",
    };
  }
  return { real, plan, tope, avance, estado: "en_tiempo", texto: real > 0 ? "dentro de lo planeado" : "aún sin tiempo" };
}

/** La única acción de quien recibe una actividad (regla del dueño, 18-09). */
export const ACCION_INICIAR = "Iniciar actividad";

/**
 * ¿Se pinta «Iniciar actividad»? Quien recibe una actividad no la acepta ni la
 * rechaza, únicamente la inicia: se ofrece mientras no tenga hora real de inicio.
 * No a quien solo reparte un despacho (no la ejecuta) ni a lo ya cerrado. Sin
 * `aceptacion` la API es anterior al contrato y no se pinta nada.
 */
export function puedeIniciar(a: {
  aceptacion?: Aceptacion | null;
  inicioRealAt?: string | null;
  despachador?: boolean | null;
  estatus?: string | null;
}): boolean {
  if (!a.aceptacion) return false;
  if (a.despachador) return false;
  if (/finalizada|completada|cancelada|aprobada|no cumplida|incumplida/i.test(a.estatus ?? "")) return false;
  return !a.inicioRealAt;
}
