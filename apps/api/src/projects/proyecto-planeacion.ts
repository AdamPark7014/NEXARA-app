/**
 * Planeación del proyecto por horas (Adam, prompts del 12 y 13-12-2026):
 * - se planea con cantidades (cámaras, metros de tubería y de cable, monitores…), personas y horas por día;
 * - asignar cinco días NO son 120 horas: solo cuenta la jornada del proyecto (8 h de día, 10 h si así se pactó);
 * - holgura de ±10 %: dentro es «en tiempo», por debajo «eficiente», por arriba «deficiente».
 * Cálculo puro: no lee la base. El servicio que lo use pone las cantidades y los rendimientos.
 */

export type Turno = 'DIA' | 'NOCHE';

export type PartidaPlan = {
  concepto: string;
  cantidad: number;
  /** Horas-persona por unidad (una cámara, un metro de tubería…). */
  horasPorUnidad: number;
};

export type EntradaPlan = {
  partidas: PartidaPlan[];
  personas: number;
  /** Jornada pactada para este proyecto; por omisión la de la empresa (8 de fábrica). Tope legal de trabajo continuo: 12. */
  horasPorDia?: number | null;
  /** Días de la semana que se trabajan (1 a 7); por omisión los de la empresa (6 de fábrica). */
  diasPorSemana?: number;
  foraneo?: boolean;
  turno?: Turno;
};

export const HOLGURA = 0.1;
export const JORNADA_NORMAL_H = 8;
export const JORNADA_MAXIMA_H = 12;

/**
 * Reglas de planeación que dirección ajusta en Parámetros › Proyectos. Lo que cada proyecto pacta (horas por día,
 * días por semana) sigue mandando sobre estas; aquí solo vive lo que rige cuando el proyecto no dice nada.
 */
export type ReglasPlaneacion = {
  jornadaNormalH: number;
  jornadaMaximaH: number;
  diasPorSemana: number;
  /** Fracción (0.1 = ±10 %). Es la misma holgura del ranking de Desempeño. */
  holgura: number;
};

export const REGLAS_PLANEACION_FABRICA: ReglasPlaneacion = {
  jornadaNormalH: JORNADA_NORMAL_H,
  jornadaMaximaH: JORNADA_MAXIMA_H,
  diasPorSemana: 6,
  holgura: HOLGURA,
};

const acotar = (valor: unknown, min: number, max: number, siNo: number) => {
  const n = Number(valor);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : siNo;
};

/** De lo guardado en Parámetros a reglas seguras: la basura vuelve a fábrica y la jornada normal nunca pasa de la máxima. */
export function reglasPlaneacionDesde(
  crudas?: { jornadaH?: number; jornadaMaximaH?: number; diasSemana?: number; holguraPct?: number } | null,
): ReglasPlaneacion {
  const f = REGLAS_PLANEACION_FABRICA;
  const jornadaMaximaH = acotar(crudas?.jornadaMaximaH, 1, JORNADA_MAXIMA_H, f.jornadaMaximaH);
  return {
    jornadaNormalH: Math.min(jornadaMaximaH, acotar(crudas?.jornadaH, 1, JORNADA_MAXIMA_H, f.jornadaNormalH)),
    jornadaMaximaH,
    diasPorSemana: Math.floor(acotar(crudas?.diasSemana, 1, 7, f.diasPorSemana)),
    holgura: acotar(crudas?.holguraPct, 0, 50, f.holgura * 100) / 100,
  };
}

/** Horas-persona por unidad con las que arranca un proyecto sin plan (Parámetros › Proyectos). */
export type RendimientosSugeridos = { camara: number; tuberiaM: number; cableM: number; monitor: number; nvrRack: number };

export const RENDIMIENTOS_FABRICA: RendimientosSugeridos = { camara: 1.5, tuberiaM: 0.2, cableM: 0.05, monitor: 1, nvrRack: 4 };

/** Partidas que se proponen a un proyecto sin plan: las cantidades que Adam nombró, con los rendimientos de la empresa. */
export function partidasSugeridas(r?: Partial<RendimientosSugeridos> | null): PartidaPlan[] {
  const h = (valor: unknown, siNo: number) => {
    const n = Number(valor);
    return Number.isFinite(n) && n > 0 ? n : siNo;
  };
  const f = RENDIMIENTOS_FABRICA;
  return [
    { concepto: 'Cámaras', cantidad: 0, horasPorUnidad: h(r?.camara, f.camara) },
    { concepto: 'Tubería (metros)', cantidad: 0, horasPorUnidad: h(r?.tuberiaM, f.tuberiaM) },
    { concepto: 'Cable (metros)', cantidad: 0, horasPorUnidad: h(r?.cableM, f.cableM) },
    { concepto: 'Monitores', cantidad: 0, horasPorUnidad: h(r?.monitor, f.monitor) },
    { concepto: 'NVR y racks', cantidad: 0, horasPorUnidad: h(r?.nvrRack, f.nvrRack) },
  ];
}

const redondear = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

export function jornadaDe(horasPorDia?: number | null, reglas: ReglasPlaneacion = REGLAS_PLANEACION_FABRICA): number {
  const h = Number(horasPorDia);
  if (!Number.isFinite(h) || h <= 0) return reglas.jornadaNormalH;
  return Math.min(reglas.jornadaMaximaH, h);
}

/** Horas que de verdad se trabajan entre dos días (ambos incluidos): días hábiles × jornada, nunca 24 h por día. */
export function horasDeJornadaEntre(dias: number, horasPorDia?: number | null, reglas: ReglasPlaneacion = REGLAS_PLANEACION_FABRICA): number {
  return Math.max(0, Math.floor(dias)) * jornadaDe(horasPorDia, reglas);
}

export function planear(e: EntradaPlan, reglas: ReglasPlaneacion = REGLAS_PLANEACION_FABRICA) {
  const personas = Math.max(1, Math.floor(e.personas || 1));
  const jornada = jornadaDe(e.horasPorDia, reglas);
  const diasPorSemana = Math.min(7, Math.max(1, Math.floor(e.diasPorSemana ?? reglas.diasPorSemana)));
  const partidas = e.partidas
    .filter((p) => p.cantidad > 0 && p.horasPorUnidad > 0)
    .map((p) => ({ ...p, horas: redondear(p.cantidad * p.horasPorUnidad) }));
  const horasPersona = redondear(partidas.reduce((s, p) => s + p.horas, 0));
  const capacidadDiaria = personas * jornada;
  const diasDeTrabajo = horasPersona ? Math.ceil(horasPersona / capacidadDiaria) : 0;
  const semanasDeTrabajo = diasDeTrabajo ? Math.ceil(diasDeTrabajo / diasPorSemana) : 0;
  return {
    partidas,
    personas,
    jornada,
    turno: e.turno ?? 'DIA',
    foraneo: Boolean(e.foraneo),
    /** Foráneo pide hospedaje, casetas y vehículo; local no. */
    requiere: e.foraneo ? ['hospedaje', 'casetas', 'vehiculo', 'comidas'] : ['comidas'],
    horasPersona,
    horasPorPersona: redondear(horasPersona / personas),
    diasDeTrabajo,
    semanasDeTrabajo,
    horasMinimas: redondear(horasPersona * (1 - reglas.holgura)),
    horasMaximas: redondear(horasPersona * (1 + reglas.holgura)),
  };
}

export type Rendimiento = 'EFICIENTE' | 'EN_TIEMPO' | 'DEFICIENTE' | 'SIN_PLAN' | 'SIN_HORAS' | 'EN_CURSO';

/**
 * Compara lo trabajado contra lo planeado con la holgura de la empresa (±10 % de fábrica).
 *
 * El veredicto no se adelanta al trabajo: sin horas no hay nada que juzgar (`SIN_HORAS`), y mientras el proyecto
 * sigue vivo llevar menos horas que el plan es ir a medias, no ser eficiente (`EN_CURSO`, con `usadoPct`). Pasarse
 * de la holgura sí es deficiente desde ya: eso no lo arregla terminar. `terminado` es de fábrica `true` para quien
 * juzga un trabajo cerrado.
 */
export function rendimiento(
  horasPlan: number,
  horasReales: number,
  reglas: ReglasPlaneacion = REGLAS_PLANEACION_FABRICA,
  opciones: { terminado?: boolean } = {},
): { estado: Rendimiento; desviacionPct: number | null; usadoPct?: number } {
  if (!(horasPlan > 0)) return { estado: 'SIN_PLAN', desviacionPct: null };
  const usadoPct = Math.round((Math.max(0, horasReales) / horasPlan) * 100);
  if (!(horasReales > 0)) return { estado: 'SIN_HORAS', desviacionPct: null, usadoPct: 0 };
  const desviacion = (horasReales - horasPlan) / horasPlan;
  const desviacionPct = Math.round(desviacion * 100);
  if (desviacion > reglas.holgura) return { estado: 'DEFICIENTE', desviacionPct, usadoPct };
  if (opciones.terminado === false) return { estado: 'EN_CURSO', desviacionPct: null, usadoPct };
  if (desviacion < -reglas.holgura) return { estado: 'EFICIENTE', desviacionPct, usadoPct };
  return { estado: 'EN_TIEMPO', desviacionPct, usadoPct };
}

/** Días que se recorre la entrega si cambian las personas (quitar gente atrasa; sumar adelanta). */
export function impactoDeCambiarPersonas(
  horasRestantes: number,
  personasAntes: number,
  personasDespues: number,
  horasPorDia?: number | null,
  reglas: ReglasPlaneacion = REGLAS_PLANEACION_FABRICA,
): number {
  const jornada = jornadaDe(horasPorDia, reglas);
  const dias = (n: number) => (n > 0 ? Math.ceil(horasRestantes / (n * jornada)) : Infinity);
  return dias(personasDespues) - dias(personasAntes);
}

export type EstadoFechaEsperada = 'EN_FECHA' | 'SE_ALARGA' | 'SE_ACORTA' | 'SIN_FECHA' | 'SIN_PENDIENTE';

export type FechaEsperada = {
  estado: EstadoFechaEsperada;
  /** Día (AAAA-MM-DD) en que se termina lo que falta, con la gente y la jornada de hoy. */
  fecha: string | null;
  diasDeTrabajoRestantes: number;
  finPlaneado: string | null;
  /** Días naturales contra el fin planeado: positivo se alarga, negativo se acorta. */
  diferenciaDias: number | null;
};

const MS_DIA = 86_400_000;
const aUtc = (dia: string) => Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));
const aClave = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** Lunes = 1 … domingo = 7. Con `n` días por semana se trabajan los primeros `n` desde el lunes. */
const seTrabaja = (ms: number, diasPorSemana: number) => (new Date(ms).getUTCDay() || 7) <= diasPorSemana;

/** Días de trabajo entre dos días (AAAA-MM-DD), los dos incluidos. Con las fechas al revés, cero. */
export function diasDeTrabajoEntre(inicio: string, fin: string, diasPorSemana: number): number {
  const semana = Math.min(7, Math.max(1, Math.floor(diasPorSemana)));
  let dias = 0;
  for (let ms = aUtc(inicio), tope = aUtc(fin); ms <= tope; ms += MS_DIA) if (seTrabaja(ms, semana)) dias += 1;
  return dias;
}

/**
 * La fecha esperada del proyecto (punto 3.11): se alarga o se acorta según lo que falte por hacer, la gente que
 * haya y la jornada. Cuenta solo días de trabajo, empezando en `desde` (hoy, o el inicio planeado si aún no llega).
 */
export function fechaEsperada(
  e: {
    horasRestantes: number;
    personas: number;
    horasPorDia?: number | null;
    diasPorSemana?: number | null;
    /** AAAA-MM-DD. */
    desde: string;
    /** AAAA-MM-DD, o `null` si el proyecto no tiene fin planeado. */
    finPlaneado: string | null;
  },
  reglas: ReglasPlaneacion = REGLAS_PLANEACION_FABRICA,
): FechaEsperada {
  const finPlaneado = e.finPlaneado ?? null;
  if (!(e.horasRestantes > 0)) {
    return { estado: 'SIN_PENDIENTE', fecha: null, diasDeTrabajoRestantes: 0, finPlaneado, diferenciaDias: null };
  }
  const personas = Math.max(1, Math.floor(e.personas || 1));
  const diasPorSemana = Math.min(7, Math.max(1, Math.floor(e.diasPorSemana ?? reglas.diasPorSemana)));
  const dias = Math.ceil(e.horasRestantes / (personas * jornadaDe(e.horasPorDia, reglas)));

  let ms = aUtc(e.desde);
  for (let faltan = dias; ; ms += MS_DIA) {
    if (seTrabaja(ms, diasPorSemana) && --faltan === 0) break;
  }
  const fecha = aClave(ms);
  if (!finPlaneado) return { estado: 'SIN_FECHA', fecha, diasDeTrabajoRestantes: dias, finPlaneado, diferenciaDias: null };
  const diferenciaDias = Math.round((ms - aUtc(finPlaneado)) / MS_DIA);
  return {
    estado: diferenciaDias > 0 ? 'SE_ALARGA' : diferenciaDias < 0 ? 'SE_ACORTA' : 'EN_FECHA',
    fecha,
    diasDeTrabajoRestantes: dias,
    finPlaneado,
    diferenciaDias,
  };
}
