import type { Prisma } from '@prisma/client';
import { TOLERANCIA_MISMA_HORA_MS, VENTANA_DOBLE_TOQUE_MS, esRepetida } from './checada-repetida.js';
import { horaAviso } from '../notifications/notification-push-meta.js';

/**
 * Piezas puras de la regla `idempotencia_checada`: cuándo un toque de entrada o de salida es el MISMO que ya quedó
 * guardado (doble toque, o el reenvío de la cola sin conexión) y qué se le contesta.
 *
 * Quien decide si se responde «ya estaba registrada» es la regla en modo activa (`common/reglas-nuevas`); aquí solo
 * se dice si dos toques son el mismo. Nada de esto escribe.
 */

export type TipoChecada = 'entrada' | 'salida';

/** Lo que se necesita de la checada ya guardada. */
export type ChecadaGuardada = {
  timestamp: Date;
  /** Hora que mandó el teléfono al guardarla (puede faltar en registros viejos). */
  clientCapturedAt?: Date | null;
  /** La inventó la tarea de cierre, no la persona: nunca es «el mismo toque». */
  cierreAutomatico?: boolean | null;
};

/**
 * ¿Este toque repite a la checada ya guardada? Es repetido si trae la misma hora capturada (±2 s, aunque llegue horas
 * después: es el reenvío de la cola) o si la guardada se registró hace 10 minutos o menos (doble toque).
 * Usa `esRepetida`, la misma regla que la comida.
 */
export function esChecadaRepetida(guardada: ChecadaGuardada, nueva: { ahora: Date; capturedAt?: Date | null }): boolean {
  if (guardada.cierreAutomatico) return false;
  return esRepetida({
    horaCapturada: nueva.capturedAt,
    horaGuardada: guardada.clientCapturedAt ?? guardada.timestamp,
    guardadoAt: guardada.timestamp,
    ahora: nueva.ahora,
  });
}

/**
 * Los dos caminos por los que una checada guardada puede ser la misma, como condición de búsqueda (el filtro por
 * persona, empresa y tipo lo pone quien consulta). Dice lo mismo que `esChecadaRepetida`, para que la base no traiga
 * filas que luego se descartan.
 */
export function criteriosDeChecadaRepetida(ahora: Date, capturedAt?: Date | null): Prisma.AttendanceWhereInput[] {
  const criterios: Prisma.AttendanceWhereInput[] = [
    { timestamp: { gte: new Date(ahora.getTime() - VENTANA_DOBLE_TOQUE_MS), lte: ahora } },
  ];
  if (capturedAt && !Number.isNaN(capturedAt.getTime())) {
    criterios.push({
      clientCapturedAt: {
        gte: new Date(capturedAt.getTime() - TOLERANCIA_MISMA_HORA_MS),
        lte: new Date(capturedAt.getTime() + TOLERANCIA_MISMA_HORA_MS),
      },
    });
  }
  return criterios;
}

/**
 * ¿La checada guardada es de uno de los días de jornada en que podía caer este toque? Un toque de otra jornada (la
 * entrada de las 23:55 y la de las 00:03, o un segundo turno de noche) no es el mismo aunque esté a minutos.
 * Compara el día completo (`workDate` es una fecha sin hora); sin día guardado no se puede afirmar nada.
 */
export function esDeLaJornada(workDate: Date | null | undefined, dias: Date[]): boolean {
  if (!workDate) return false;
  const dia = workDate.getTime();
  return dias.some((d) => d.getTime() === dia);
}

/** «Tu entrada ya estaba registrada a las 8:02 a. m.» No usa ninguna frase que las apps lean para elegir diálogo. */
export function mensajeChecadaRepetida(tipo: TipoChecada, at: Date): string {
  const hora = horaAviso(at);
  const articulo = /^1:/.test(hora) ? 'a la' : 'a las';
  return `Tu ${tipo} ya estaba registrada ${articulo} ${hora}${hora.endsWith('.') ? '' : '.'}`;
}
