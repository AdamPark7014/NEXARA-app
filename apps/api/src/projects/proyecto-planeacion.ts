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
  /** Jornada pactada para este proyecto; por omisión 8. Tope legal de trabajo continuo: 12. */
  horasPorDia?: number;
  /** Días de la semana que se trabajan (1 a 7); por omisión 6. */
  diasPorSemana?: number;
  foraneo?: boolean;
  turno?: Turno;
};

export const HOLGURA = 0.1;
export const JORNADA_NORMAL_H = 8;
export const JORNADA_MAXIMA_H = 12;

const redondear = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

export function jornadaDe(horasPorDia?: number): number {
  const h = Number(horasPorDia);
  if (!Number.isFinite(h) || h <= 0) return JORNADA_NORMAL_H;
  return Math.min(JORNADA_MAXIMA_H, h);
}

/** Horas que de verdad se trabajan entre dos días (ambos incluidos): días hábiles × jornada, nunca 24 h por día. */
export function horasDeJornadaEntre(dias: number, horasPorDia?: number): number {
  return Math.max(0, Math.floor(dias)) * jornadaDe(horasPorDia);
}

export function planear(e: EntradaPlan) {
  const personas = Math.max(1, Math.floor(e.personas || 1));
  const jornada = jornadaDe(e.horasPorDia);
  const diasPorSemana = Math.min(7, Math.max(1, Math.floor(e.diasPorSemana ?? 6)));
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
    horasMinimas: redondear(horasPersona * (1 - HOLGURA)),
    horasMaximas: redondear(horasPersona * (1 + HOLGURA)),
  };
}

export type Rendimiento = 'EFICIENTE' | 'EN_TIEMPO' | 'DEFICIENTE' | 'SIN_PLAN';

/** Compara lo trabajado contra lo planeado con la holgura de ±10 %. */
export function rendimiento(horasPlan: number, horasReales: number): { estado: Rendimiento; desviacionPct: number | null } {
  if (!(horasPlan > 0)) return { estado: 'SIN_PLAN', desviacionPct: null };
  const desviacion = (horasReales - horasPlan) / horasPlan;
  const desviacionPct = Math.round(desviacion * 100);
  if (desviacion < -HOLGURA) return { estado: 'EFICIENTE', desviacionPct };
  if (desviacion > HOLGURA) return { estado: 'DEFICIENTE', desviacionPct };
  return { estado: 'EN_TIEMPO', desviacionPct };
}

/** Días que se recorre la entrega si cambian las personas (quitar gente atrasa; sumar adelanta). */
export function impactoDeCambiarPersonas(horasRestantes: number, personasAntes: number, personasDespues: number, horasPorDia?: number): number {
  const jornada = jornadaDe(horasPorDia);
  const dias = (n: number) => (n > 0 ? Math.ceil(horasRestantes / (n * jornada)) : Infinity);
  return dias(personasDespues) - dias(personasAntes);
}
