/**
 * La bandeja «Horas sin proyecto»: de qué día a qué día va cada periodo y cómo se junta el reloj de una actividad.
 *
 * Módulo puro. Los meses son los de la empresa (`common/time/workday`), no los del servidor.
 */
import { addDaysToKey, workDateKey, workMonth, workMonthOf } from '../../common/time/workday.js';
import { redondear } from './numeros.js';
import { horasEfectivas, type SesionDeReloj } from './libro-costos.js';

/** `este-mes` y `mes-anterior` son los de la pantalla; los demás siguen por quien ya los pedía. */
export const PERIODOS = ['este-mes', 'mes-anterior', 'semana', 'mes', 'todo'] as const;
export type Periodo = (typeof PERIODOS)[number];

export type RangoDePeriodo = {
  desde: Date | null;
  hasta: Date | null;
  /** Año y mes del calendario, para que la pantalla diga «diciembre» sin calcularlo. */
  mes: { anio: number; mes: number } | null;
};

export function rangoDe(periodo: Periodo, ahora: Date): RangoDePeriodo {
  if (periodo === 'este-mes' || periodo === 'mes-anterior') {
    const actual = workMonth(ahora);
    const m = periodo === 'este-mes' ? actual : workMonthOf(actual.year, actual.month - 1);
    return { desde: m.start, hasta: m.end, mes: { anio: m.year, mes: m.month } };
  }
  if (periodo === 'todo') return { desde: null, hasta: null, mes: null };
  return { desde: new Date(ahora.getTime() - (periodo === 'semana' ? 7 : 30) * 86_400_000), hasta: null, mes: null };
}

export type RelojDeActividad = {
  horas: number;
  /** De quien más horas puso a quien menos. */
  personas: number[];
  dias: number;
  /** Primer y último instante trabajado. El de un cierre automático es lo que se le cuenta, no la medianoche. */
  inicio: Date;
  fin: Date;
  /** Lo que cuesta su mano de obra. Solo si se pidió con tarifas. */
  costo: number | null;
  /** Horas de gente sin sueldo capturado: valen cero y hay que decirlo. */
  horasSinTarifa: number;
};

export function relojPorActividad(
  sesiones: readonly SesionDeReloj[],
  tarifaDe?: ((userId: number, inicio: Date) => number) | null,
): Map<number, RelojDeActividad> {
  const horas = horasEfectivas(sesiones);
  type Suma = { horas: number; porPersona: Map<number, number>; dias: Set<string>; inicio: number; fin: number; costo: number; sinTarifa: number };
  const suma = new Map<number, Suma>();
  for (const s of sesiones) {
    const h = horas.get(s.id);
    if (!s.endedAt || !h || !(h.horas > 0)) continue;
    const inicio = s.startedAt.getTime();
    const fin = h.recortada ? Math.min(s.endedAt.getTime(), inicio + 8 * 3_600_000) : s.endedAt.getTime();
    const fila = suma.get(s.activityId) ?? { horas: 0, porPersona: new Map(), dias: new Set(), inicio, fin, costo: 0, sinTarifa: 0 };
    fila.horas += h.horas;
    fila.porPersona.set(s.userId, (fila.porPersona.get(s.userId) ?? 0) + h.horas);
    // Día de la empresa: la jornada de la noche es del mismo día que la de la mañana.
    fila.dias.add(workDateKey(s.startedAt));
    fila.inicio = Math.min(fila.inicio, inicio);
    fila.fin = Math.max(fila.fin, fin);
    if (tarifaDe) {
      const tarifa = tarifaDe(s.userId, s.startedAt);
      if (tarifa > 0) fila.costo += h.horas * tarifa;
      else fila.sinTarifa += h.horas;
    }
    suma.set(s.activityId, fila);
  }
  return new Map(
    [...suma].map(([id, f]) => [
      id,
      {
        horas: f.horas,
        personas: [...f.porPersona].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([u]) => u),
        dias: f.dias.size,
        inicio: new Date(f.inicio),
        fin: new Date(f.fin),
        costo: tarifaDe ? redondear(f.costo) : null,
        horasSinTarifa: f.sinTarifa,
      },
    ]),
  );
}

/** Día (`AAAA-MM-DD`) del primer y el último instante. Si termina pasada la medianoche sigue siendo el día en que empezó. */
export function diasDe(r: Pick<RelojDeActividad, 'inicio' | 'fin' | 'dias'>): { dia: string; ultimoDia: string } {
  const dia = workDateKey(r.inicio);
  if (r.dias <= 1) return { dia, ultimoDia: dia };
  const fin = workDateKey(r.fin);
  return { dia, ultimoDia: fin > dia ? fin : addDaysToKey(dia, r.dias - 1) };
}
