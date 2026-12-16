import { esCerrada } from '../activities/actividad-tiempos.js';

type Fecha = Date | string | null | undefined;

export type ActividadParaOrdenar = {
  id: number;
  estatus?: string | null;
  periodoInicio?: Fecha;
  fechaInicio?: Fecha;
  fechaEntregaEsperada?: Fecha;
  fechaFinalizacion?: Fecha;
};

const ms = (f: Fecha): number | null => {
  if (!f) return null;
  const t = new Date(f).getTime();
  return Number.isFinite(t) ? t : null;
};

/**
 * Orden de las actividades en la ficha del proyecto: lo abierto por el día en que toca (arranque del
 * periodo, inicio o entrega; sin fecha al final) y, debajo, lo cerrado con lo más reciente arriba.
 * Devuelve una lista nueva.
 */
export function ordenarActividadesDeProyecto<T extends ActividadParaOrdenar>(actividades: readonly T[]): T[] {
  const toca = (a: T) => ms(a.periodoInicio) ?? ms(a.fechaInicio) ?? ms(a.fechaEntregaEsperada);
  const abiertas = actividades.filter((a) => !esCerrada(a.estatus));
  const cerradas = actividades.filter((a) => esCerrada(a.estatus));
  abiertas.sort((x, y) => (toca(x) ?? Infinity) - (toca(y) ?? Infinity) || x.id - y.id);
  cerradas.sort((x, y) => (ms(y.fechaFinalizacion) ?? -Infinity) - (ms(x.fechaFinalizacion) ?? -Infinity) || y.id - x.id);
  return [...abiertas, ...cerradas];
}
