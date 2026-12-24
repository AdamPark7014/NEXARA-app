/**
 * Lo que enseña Reuniones de un vistazo (maqueta del 24-12-2026): en qué va la minuta de cada junta, por dónde fue
 * (en persona, videollamada o llamada), cuánto duró y quién estuvo. Sin base: se prueba solo.
 */

/** En qué va la minuta de una reunión. `null`: no tiene. */
export type EstadoMinuta =
  /** Se está grabando ahora mismo. */
  | 'GRABANDO'
  /** La grabación se quedó abierta: falta concluirla o seguir. */
  | 'SIN_CONCLUIR'
  /** La IA la está escribiendo. */
  | 'ESCRIBIENDO'
  | 'POR_APROBAR'
  /** Aprobada: se reparte en segundos (todavía se puede deshacer). */
  | 'REPARTIENDO'
  | 'APROBADA'
  | 'ERROR'
  /** Sin grabación: la escribió una persona. */
  | 'A_MANO';

export type Medio = 'VIDEO' | 'LLAMADA' | 'PERSONA';

/** Sin una parte nueva en este tiempo ya no se está grabando (la web sube una cada 20 a 60 segundos). */
export const GRABACION_VIVA_MS = 3 * 60_000;

export type GrabacionDeFila = {
  estado: string;
  acuerdosConfirmadosAt: Date | null;
  repartirAt: Date | null;
  iniciadaAt: Date;
} | null;

export type LlamadaDeFila = {
  id: number;
  origen: string;
  estado: string;
  contestadaAt: Date | null;
  terminadaAt: Date | null;
} | null;

export const LLAMADA_VIVA = ['SONANDO', 'EN_CURSO'];

export function estadoMinuta(
  r: { notas: string | null; grabacion: GrabacionDeFila },
  ultimaParteAt: Date | null,
  ahora: Date = new Date(),
): EstadoMinuta | null {
  const g = r.grabacion;
  if (!g) return r.notas?.trim() ? 'A_MANO' : null;
  if (g.estado === 'GRABANDO') {
    const ultima = ultimaParteAt ?? g.iniciadaAt;
    return ahora.getTime() - ultima.getTime() <= GRABACION_VIVA_MS ? 'GRABANDO' : 'SIN_CONCLUIR';
  }
  if (g.estado === 'CONCLUYENDO') return 'ESCRIBIENDO';
  if (g.estado === 'LISTA') {
    if (g.acuerdosConfirmadosAt) return 'APROBADA';
    return g.repartirAt ? 'REPARTIENDO' : 'POR_APROBAR';
  }
  return 'ERROR';
}

export function medioDe(r: { videollamada: boolean; llamada: LlamadaDeFila }): Medio {
  if (r.llamada && r.llamada.origen !== 'REUNION') return 'LLAMADA';
  return r.videollamada || r.llamada ? 'VIDEO' : 'PERSONA';
}

/** Minutos que duró: lo que duró la llamada o, si no hubo, lo que se grabó. `null` si no se sabe. */
export function duracionMin(r: { llamada: LlamadaDeFila }, grabadoMs: number | null): number | null {
  const l = r.llamada;
  if (l?.contestadaAt && l.terminadaAt && !LLAMADA_VIVA.includes(l.estado)) {
    return Math.max(1, Math.round((l.terminadaAt.getTime() - l.contestadaAt.getTime()) / 60_000));
  }
  return grabadoMs && grabadoMs > 0 ? Math.max(1, Math.round(grabadoMs / 60_000)) : null;
}

/** Está pasando ahora: la llamada sigue abierta o se está grabando. */
export const enCurso = (r: { llamada: LlamadaDeFila }, minuta: EstadoMinuta | null): boolean =>
  Boolean((r.llamada && LLAMADA_VIVA.includes(r.llamada.estado)) || minuta === 'GRABANDO');

/** El trabajo del acuerdo ya se terminó en su actividad, aunque nadie haya marcado el acuerdo. */
const ACTIVIDAD_TERMINADA = ['Finalizada', 'Completada', 'Cerrada'];
export const cumplidoPorActividad = (a: { estado: string; activity?: { estatus?: string | null } | null }): boolean =>
  (a.estado === 'PENDIENTE' || a.estado === 'EN_PROCESO') && ACTIVIDAD_TERMINADA.includes(String(a.activity?.estatus ?? ''));
