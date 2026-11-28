/**
 * ¿Este envío es el mismo que ya se guardó? Sirve para checadas y comida: un doble toque o un reenvío de la cola sin
 * conexión no es un intento nuevo, y responderle con un error confunde («Ya registraste…» cuando la persona sí lo hizo).
 *
 * Es repetido si:
 *   - trae la misma hora capturada que la guardada (±2 s): es el MISMO envío, aunque llegue horas después; o
 *   - lo guardado se registró hace menos de 10 minutos: es un doble toque.
 *
 * Puro. Quien decide si se responde éxito es la regla en aprendizaje (`common/reglas-nuevas`).
 */
export const TOLERANCIA_MISMA_HORA_MS = 2_000;
export const VENTANA_DOBLE_TOQUE_MS = 10 * 60_000;

function aMs(valor: unknown): number | null {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.getTime();
  if (typeof valor === 'string' && valor.trim()) {
    const t = Date.parse(valor.trim());
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

/** La misma hora capturada (±2 s). Falso si alguna de las dos no es una fecha. */
export function mismaHoraCapturada(horaCapturada: unknown, horaGuardada: unknown): boolean {
  const a = aMs(horaCapturada);
  const b = aMs(horaGuardada);
  return a != null && b != null && Math.abs(a - b) <= TOLERANCIA_MISMA_HORA_MS;
}

export function esRepetida(entrada: {
  /** La hora que manda el teléfono, si la manda. */
  horaCapturada?: unknown;
  /** La hora ya guardada de ese mismo registro. */
  horaGuardada: unknown;
  /** Cuándo se guardó (para el doble toque). */
  guardadoAt?: unknown;
  ahora: Date;
}): boolean {
  if (aMs(entrada.horaGuardada) == null) return false;
  if (mismaHoraCapturada(entrada.horaCapturada, entrada.horaGuardada)) return true;
  const guardado = aMs(entrada.guardadoAt);
  if (guardado == null) return false;
  const edad = entrada.ahora.getTime() - guardado;
  return edad >= 0 && edad <= VENTANA_DOBLE_TOQUE_MS;
}
