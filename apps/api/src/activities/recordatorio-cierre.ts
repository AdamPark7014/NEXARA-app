/**
 * Aviso antes del cierre de la jornada: «antes de salir, esto quedará No cumplida».
 *
 * Hoy la persona se entera al checar la salida, cuando ya decidió irse. Este aviso sale una sola vez, media hora
 * antes de SU hora de salida, y solo si tiene algo sin entregar. Reglas puras; el servicio está al lado.
 */
import { jornadaDeHorario } from './tiempo-entrega.js';
import type { ActividadPorCerrar } from './por-cerrar.js';

/** Con cuánta anticipación a la salida se avisa. */
export const ANTICIPACION_MIN = 30;

const aMinutos = (hm: string): number => {
  const [h, m] = hm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Minuto del día en que sale la persona: su horario propio o, sin él, el de oficina. */
export function salidaDeLaPersona(horario?: { entrada?: string | null; salida?: string | null } | null): number {
  return aMinutos(jornadaDeHorario(horario).salida);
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
