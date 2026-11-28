/**
 * «Programar actividades del proyecto», por día.
 *
 * Desde el 20-11 una actividad dura un solo día (`validarUnSoloDia`). Una etapa de dos semanas ya no cabe en una
 * actividad: se parte en una por día de trabajo, todas de la misma serie. Este archivo es puro.
 */
import { fechasLaborablesEnRango } from '../activities/actividad-un-solo-dia.js';
import { periodoDeActividad, sumarDias, type Periodo } from '../activities/actividad-periodo.js';

/** Largo máximo del título de una actividad. */
const MAX_TITULO = 200;
/** Largo máximo de `serieClave` (columna VarChar(40)). */
const MAX_SERIE = 40;

export type DiaPlaneado = {
  /** `YYYY-MM-DD`. */
  fecha: string;
  /** 1…total. */
  dia: number;
  total: number;
  titulo: string;
  /** `null` cuando la etapa es de un solo día (no hay serie). */
  serieClave: string | null;
};

/**
 * Los días en que se trabaja una etapa: lunes a viernes dentro del periodo (sin festivos, igual que el asistente).
 * Si la etapa cae entera en fin de semana, se respetan sus días de calendario: alguien la puso ahí a propósito.
 */
export function diasDeEtapa(periodo: Periodo): string[] {
  const laborables = fechasLaborablesEnRango(periodo.inicio, periodo.fin);
  if (laborables.length > 0) return laborables;
  const dias: string[] = [];
  for (let cursor = periodo.inicio; cursor <= periodo.fin && dias.length < 400; cursor = sumarDias(cursor, 1)) {
    dias.push(cursor);
  }
  return dias;
}

/** Clave estable de la serie de una etapa (y sitio): la misma en cada corrida, así un reintento no duplica. */
export function serieDeEtapa(proyectoId: number, hitoId: number, sitio: number | null): string {
  return `proy-${proyectoId}-e${hitoId}${sitio == null ? '' : `-s${sitio}`}`.slice(0, MAX_SERIE);
}

export function planearDias(entrada: {
  periodo: Periodo;
  titulo: string;
  proyectoId: number;
  hitoId: number;
  sitio: number | null;
}): DiaPlaneado[] {
  const fechas = diasDeEtapa(entrada.periodo);
  const total = fechas.length;
  const serieClave = total > 1 ? serieDeEtapa(entrada.proyectoId, entrada.hitoId, entrada.sitio) : null;
  return fechas.map((fecha, i) => {
    const sufijo = total > 1 ? ` · día ${i + 1} de ${total}` : '';
    const base = entrada.titulo.trim().slice(0, MAX_TITULO - sufijo.length).trimEnd();
    return { fecha, dia: i + 1, total, titulo: `${base}${sufijo}`, serieClave };
  });
}

/**
 * ¿Esta actividad ya existente cubre ese día de la etapa? Una de varios días (de antes del 20-11) cubre cada día de
 * su periodo; una sin periodo cubre toda la etapa.
 */
export function cubreDia(
  existente: { periodoInicio?: Date | string | null; periodoFin?: Date | string | null; periodo?: Periodo | null },
  fecha: string,
): boolean {
  const periodo = existente.periodo ?? periodoDeActividad(existente);
  if (!periodo) return true;
  return periodo.inicio <= fecha && fecha <= periodo.fin;
}
