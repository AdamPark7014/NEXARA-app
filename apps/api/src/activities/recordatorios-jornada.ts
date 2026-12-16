import { workClock } from '../common/time/workday.js';
import { chainExecutorIds, type ChainMember } from './activity-superiors.js';
import { UMBRAL_POR_VENCER_MIN } from './semaforo-actividad.js';
import { JEFE_SIN_ACTIVIDAD_DESDE_AVISO, JEFE_SIN_ENTRADA_TRAS_MIN } from '../attendance/motivos-aviso.js';

/**
 * Recordatorios durante la jornada (Adam, 29-10-2026; espaciados el 01-11, Programa Velocidad Core):
 * - Quien está en jornada sin una actividad corriendo recibe push a los 5 y 10 min y luego cada 10 min
 *   hasta que inicie una actividad o deje un motivo válido (`attendance/motivos-aviso.ts`), con un tope de 60 al
 *   día (Adam: «en cuanto entran… muele y muele»). Adam, 03-12-2026: «presionar con insistencia… hasta que registre una justificación válida». Antes
 *   (01-11) eran 10, 20 y 40 min con tope de 6: cada 5 min sumaban 564 en un día y se leía el 61 %.
 * - Desde el cuarto aviso de la racha sin respuesta, también a su jefe directo, una vez por racha.
 * - Quien tiene una actividad sin entregar a 30 min o menos de su límite (o ya pasada) recibe push
 *   cada ~30 min hasta que la entregue o cheque su salida.
 * La jornada la marca su checada: antes de la entrada y después de la salida no se avisa nada.
 * Van como `recordatorio`: suenan y no ensucian la bandeja (`presupuesto-avisos.ts`).
 */

export const ESCALONES_SIN_ACTIVIDAD_MIN = [5, 10];
/** Después del último escalón, cada cuánto se repite. */
/** Adam, 16-12-2026: «cada hora… hasta que la registre», también para la actividad. Antes 10. */
export const CADA_SIN_ACTIVIDAD_MIN = 60;
/** «Aún no registras tu asistencia» cada hora (Adam, 16-12-2026). Antes cada 2 min. */
export const CADA_SIN_ENTRADA_MIN = 60;
export const TOPE_SIN_ACTIVIDAD_DIA = 60;
export const CADA_POR_VENCER_MIN = 30;
/** Desde cuánto antes del límite se insiste: lo mismo que pinta el semáforo en ámbar. */
export const VENTANA_POR_VENCER_MIN = UMBRAL_POR_VENCER_MIN;

/**
 * Lo que dirección ajusta en Parámetros › Avisos (ola del 15-12-2026). De fábrica es lo que Adam aprobó el 03-12;
 * los dos primeros escalones (5 y 10 min) no se mueven.
 */
export type ReglasInsistencia = {
  /** Después de los dos primeros avisos, cada cuánto se repite «sin actividad». */
  cadaSinActividadMin: number;
  topeSinActividadDia: number;
  cadaPorVencerMin: number;
  /** Desde qué aviso de la racha sin respuesta se entera su jefe. */
  jefeSinActividadDesde: number;
  /** Minutos después de su hora de entrada, sin checar ni dejar motivo, a los que se entera su jefe. */
  jefeSinEntradaTrasMin: number;
  /** Cada cuánto se repite «No has registrado tu entrada». */
  cadaSinEntradaMin: number;
};

export const INSISTENCIA_FABRICA: ReglasInsistencia = {
  cadaSinActividadMin: CADA_SIN_ACTIVIDAD_MIN,
  topeSinActividadDia: TOPE_SIN_ACTIVIDAD_DIA,
  cadaPorVencerMin: CADA_POR_VENCER_MIN,
  jefeSinActividadDesde: JEFE_SIN_ACTIVIDAD_DESDE_AVISO,
  jefeSinEntradaTrasMin: JEFE_SIN_ENTRADA_TRAS_MIN,
  cadaSinEntradaMin: CADA_SIN_ENTRADA_MIN,
};

/** De lo guardado a reglas seguras: la basura vuelve a fábrica y nada insiste más seguido que cada 5 min ni sin tope. */
export function reglasInsistenciaDesde(crudas?: Partial<ReglasInsistencia> | null): ReglasInsistencia {
  const f = INSISTENCIA_FABRICA;
  const acotar = (valor: unknown, min: number, max: number, siNo: number) => {
    const n = Number(valor);
    return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : siNo;
  };
  if (!crudas) return f;
  return {
    cadaSinActividadMin: acotar(crudas.cadaSinActividadMin ?? f.cadaSinActividadMin, 5, 120, f.cadaSinActividadMin),
    topeSinActividadDia: acotar(crudas.topeSinActividadDia ?? f.topeSinActividadDia, 1, 200, f.topeSinActividadDia),
    cadaPorVencerMin: acotar(crudas.cadaPorVencerMin ?? f.cadaPorVencerMin, 10, 240, f.cadaPorVencerMin),
    jefeSinActividadDesde: acotar(crudas.jefeSinActividadDesde ?? f.jefeSinActividadDesde, 1, 20, f.jefeSinActividadDesde),
    jefeSinEntradaTrasMin: acotar(crudas.jefeSinEntradaTrasMin ?? f.jefeSinEntradaTrasMin, 5, 240, f.jefeSinEntradaTrasMin),
    cadaSinEntradaMin: acotar(crudas.cadaSinEntradaMin ?? f.cadaSinEntradaMin, 2, 120, f.cadaSinEntradaMin),
  };
}

/** Lunes a sábado, de 7:00 a 20:00 (hora de México): fuera de eso no se manda nada. */
export function horarioDeRecordatorios(ahora: Date): boolean {
  const { weekday, hour } = workClock(ahora);
  return weekday !== 0 && hour >= 7 && hour < 20;
}

/** En jornada, fuera de su comida y sin ningún reloj de actividad corriendo. */
export function necesitaActividad(p: { enJornada: boolean; enComida: boolean; relojCorriendo: boolean }): boolean {
  return p.enJornada && !p.enComida && !p.relojCorriendo;
}

/**
 * ¿Toca avisar? `desde` = desde cuándo no tiene reloj (su entrada, el último reloj que cerró o su
 * regreso de comer); `enviadosHoy` = los avisos de hoy. Empezar una actividad reinicia los escalones.
 */
export function tocaAvisoSinActividad(
  p: { desde: Date; enviadosHoy: Date[]; ahora: Date },
  reglas: ReglasInsistencia = INSISTENCIA_FABRICA,
): boolean {
  if (p.enviadosHoy.length >= reglas.topeSinActividadDia) return false;
  const minutos = (p.ahora.getTime() - p.desde.getTime()) / 60_000;
  const enEstaRacha = p.enviadosHoy.filter((e) => e.getTime() >= p.desde.getTime()).length;
  return minutos >= minutoDelAviso(enEstaRacha, reglas);
}

/** A qué minuto de la racha toca el aviso número `n` (desde 0): 5, 10 y luego cada hora (70, 130…). */
export function minutoDelAviso(n: number, reglas?: ReglasInsistencia | unknown): number {
  // Se usa también como `.map(minutoDelAviso)`: el índice que manda `map` no es una regla.
  const cada = (typeof reglas === 'object' && reglas ? (reglas as ReglasInsistencia) : INSISTENCIA_FABRICA).cadaSinActividadMin;
  const ultimo = ESCALONES_SIN_ACTIVIDAD_MIN.length - 1;
  if (n <= ultimo) return ESCALONES_SIN_ACTIVIDAD_MIN[n];
  return ESCALONES_SIN_ACTIVIDAD_MIN[ultimo] + (n - ultimo) * cada;
}

/** Avisos de esta racha (desde que dejó de tener reloj). */
export function avisosDeLaRacha(desde: Date, enviadosHoy: Date[]): number {
  return enviadosHoy.filter((e) => e.getTime() >= desde.getTime()).length;
}

/** Texto del aviso de «sin actividad», según tenga algo abierto sin iniciar o nada. */
export function avisoSinActividad(abiertas: number): { title: string; message: string } {
  if (abiertas > 0) {
    return {
      title: 'No tienes ninguna actividad en curso',
      message:
        abiertas === 1
          ? 'Tienes 1 actividad abierta: iníciala o reanúdala ahora.'
          : `Tienes ${abiertas} actividades abiertas: inicia o reanuda la que sigue.`,
    };
  }
  return {
    title: 'No tienes ninguna actividad abierta',
    message: 'Crea tu siguiente actividad o pídela a tu encargado.',
  };
}

/** Minutos que faltan para el límite (negativo: ya pasó). null si no tiene límite. */
export function minutosAlLimite(limite: Date | null, ahora: Date): number | null {
  if (!limite) return null;
  return Math.floor((limite.getTime() - ahora.getTime()) / 60_000);
}

/**
 * Sin entregar, en jornada y a 30 min o menos del límite (o ya pasado), con el límite en el mismo
 * día: el cumplimiento es del día. Lo de días anteriores no se persigue cada 10 min para siempre.
 */
export function tocaAvisoPorVencer(p: {
  minutos: number | null;
  entregada: boolean;
  enJornada: boolean;
  limiteEsDeHoy: boolean;
}): boolean {
  return p.enJornada && p.limiteEsDeHoy && !p.entregada && p.minutos != null && p.minutos <= VENTANA_POR_VENCER_MIN;
}

function duracion(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function avisoPorVencer(p: { anNumber: string; titulo: string; minutos: number }): {
  title: string;
  message: string;
} {
  const nombre = `${p.anNumber} · ${(p.titulo || '').trim() || 'Actividad'}`;
  if (p.minutos > 0) {
    return { title: `${p.anNumber} vence en ${duracion(p.minutos)}`, message: `${nombre}. Termínala y envía tu evidencia.` };
  }
  if (p.minutos === 0) {
    return { title: `${p.anNumber} vence ahora`, message: `${nombre}. Termínala y envía tu evidencia.` };
  }
  return {
    title: `${p.anNumber} ya pasó su límite (${duracion(-p.minutos)})`,
    message: `${nombre}. Entrégala antes de checar tu salida: al salir, lo que no entregaste queda como no cumplido.`,
  };
}

/** Quienes la ejecutan (en despacho, quien solo reparte no cuenta). Sin equipo, el responsable. */
export function ejecutoresDeActividad(a: {
  responsableId: number;
  assignmentCharge: string | null;
  assignees: Array<{ userId: number; rol: string; asignadoAt: Date }>;
}): number[] {
  const members: ChainMember[] = a.assignees.map((m) => ({
    userId: m.userId,
    rol: String(m.rol),
    asignadoAt: new Date(m.asignadoAt),
  }));
  const ids = chainExecutorIds({ responsableId: a.responsableId, assignmentCharge: a.assignmentCharge, members });
  return ids.length ? ids : [a.responsableId];
}

/** Ya la entregó: su fin real o su evidencia completa (lo mismo que mira el cierre por salida). */
export function yaEntrego(
  userId: number,
  a: {
    assignees: Array<{ userId: number; finRealAt: Date | null }>;
    activityEvidences: Array<{ userId: number; status: string | null }>;
  },
): boolean {
  const asig = a.assignees.find((m) => m.userId === userId);
  if (asig?.finRealAt) return true;
  return a.activityEvidences.some((e) => e.userId === userId && e.status === 'COMPLETED');
}
