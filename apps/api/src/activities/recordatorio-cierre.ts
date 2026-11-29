/**
 * Aviso antes del cierre de la jornada: «antes de salir, esto quedará No cumplida».
 *
 * Hoy la persona se entera al checar la salida, cuando ya decidió irse. Este aviso sale una sola vez, media hora
 * antes de SU hora de salida, y solo si tiene algo sin entregar. Reglas puras; el servicio está al lado.
 */
import { salidaMasTarde } from './incumplimiento.js';
import type { ActividadPorCerrar } from './por-cerrar.js';

/** Con cuánta anticipación a la salida se avisa. */
export const ANTICIPACION_MIN = 30;

/**
 * Minuto del día en que sale la persona: la misma hora que usa el cierre «No cumplida» (`horasDeSalida` +
 * `salidaMasTarde` en `incumplimiento.ts`). Es la `horaSalida` de su horario tal cual si existe y es válida; si no,
 * las 18:00 de la jornada normal. NO se deduce de la entrada: un horario con solo `horaEntrada` sale a las 18:00,
 * igual que para el cierre, y uno con solo `horaSalida` usa esa salida.
 */
export function salidaDeLaPersona(horario?: { entrada?: string | null; salida?: string | null } | null): number {
  return salidaMasTarde([horario?.salida]);
}

/** ¿Estamos en la media hora previa a su salida (incluida la hora de salida)? */
export function enVentanaDeCierre(minutoAhora: number, salidaMin: number): boolean {
  return minutoAhora >= salidaMin - ANTICIPACION_MIN && minutoAhora <= salidaMin;
}

/** El texto del aviso: dice qué pasa y qué hacer. */
export function textoAvisoCierre(pendientes: readonly Pick<ActividadPorCerrar, 'folio'>[]): { title: string; message: string } {
  const folios = pendientes.map((p) => p.folio).filter(Boolean);
  const title = 'Antes de salir: tienes actividades sin entregar';
  if (folios.length <= 1) {
    return {
      title,
      message: `${folios[0] ?? 'Una actividad'} sigue sin entregar. Si checas tu salida así, queda como «No cumplida». Termínala y manda tu evidencia, o pídele a tu jefe que la reprograme.`,
    };
  }
  const primeras = folios.slice(0, 3);
  const lista =
    folios.length > 3
      ? `${primeras.join(', ')} y ${folios.length - 3} más`
      : `${primeras.slice(0, -1).join(', ')} y ${primeras[primeras.length - 1]}`;
  return {
    title,
    message: `Tienes ${folios.length} actividades sin entregar (${lista}). Si checas tu salida así, quedan como «No cumplida». Termínalas y manda tu evidencia, o pídele a tu jefe que las reprograme.`,
  };
}
