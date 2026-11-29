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
/**
 * Desfase aceptado entre la hora del teléfono y la del servidor: pasado esto, el servidor guarda SU hora y no la
 * capturada (ver `horaRegistro` de comida).
 */
export const DESFASE_MAX_MS = 10 * 60_000;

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

/**
 * ¿La hora capturada se aleja de la del servidor más de lo aceptado? Entonces el servidor guarda la suya, y la hora
 * guardada de ese registro nunca coincide con la capturada (un envío que llegó tarde desde una cola sin conexión).
 */
export function horaDesfasada(horaCapturada: unknown, ahora: Date): boolean {
  const capturada = aMs(horaCapturada);
  return capturada != null && Math.abs(capturada - ahora.getTime()) > DESFASE_MAX_MS;
}

/**
 * ¿Este «salgo a comer» es el mismo que ya está guardado (y no una corrección)? Solo si no trae nada nuevo
 * (`mismoContenido`: misma foto, tipo, motivo y justificación, o sin foto nueva) y además:
 *   - trae la misma hora capturada que la guardada (±2 s); o
 *   - su hora capturada llegó tan desfasada que el servidor guardó la suya (`horaDesfasada`): la guardada no puede
 *     coincidir, así que se mira cuándo se guardó (menos de 10 min = el duplicado de la cola o un doble toque).
 *
 * Con una hora capturada reciente y distinta de la guardada NO es repetido: es una corrección de hora.
 */
export function esSalidaRepetida(entrada: {
  horaCapturada?: unknown;
  horaGuardada: unknown;
  guardadoAt?: unknown;
  ahora: Date;
  mismoContenido: boolean;
}): boolean {
  if (!entrada.mismoContenido) return false;
  if (mismaHoraCapturada(entrada.horaCapturada, entrada.horaGuardada)) return true;
  if (!horaDesfasada(entrada.horaCapturada, entrada.ahora)) return false;
  return esRepetida(entrada);
}
