import { createHash } from 'node:crypto';

/**
 * La cabecera `Idempotency-Key` que mandan las apps (Android e iOS) cuando reenvían algo desde su cola sin conexión,
 * y que usan las notas del historial. Una sola regla para las dos puertas que la leen: el interceptor general
 * (`idempotency.interceptor.ts`) y las notas del historial (`expediente.service.ts`).
 *
 * Una clave inválida NUNCA rompe el envío: se ignora, como si no hubiera venido.
 */

/** Más corta que esto es casi seguro un contador o un «1»: dos envíos distintos chocarían. Las apps mandan un UUID. */
export const CLAVE_MIN = 8;
/** El mismo tope que ya usaban las apps y la columna de la tabla (`idempotency_keys.key`, 120). */
export const CLAVE_MAX = 120;

/** Letras, números y los signos que usan los UUID y los identificadores comunes. Sin espacios ni comas. */
const CLAVE_SEGURA = /^[A-Za-z0-9._:~@+=/-]+$/;

/**
 * La clave lista para usar, o `null` si no sirve (falta, no es texto, viene repetida en la cabecera, es muy corta,
 * muy larga o trae caracteres raros). Quita los espacios de los lados.
 */
export function validarClaveIdempotencia(cruda: unknown): string | null {
  if (typeof cruda !== 'string') return null;
  const limpia = cruda.trim();
  if (limpia.length < CLAVE_MIN || limpia.length > CLAVE_MAX) return null;
  if (!CLAVE_SEGURA.test(limpia)) return null;
  return limpia;
}

/**
 * Con este prefijo empiezan las claves que las apps mandan DESDE EL PRIMER ENVÍO (`ClavesDeEnvio` en Android e iOS): la
 * misma para el mismo envío repetido a mano o desde la cola. Las apps anteriores no lo mandan.
 */
export const PREFIJO_PRIMER_ENVIO = 'envio-';

/** ¿La clave viene del primer envío? Entonces repetir es seguro y se contesta lo guardado (ver el interceptor). */
export function esDePrimerEnvio(clave: string): boolean {
  return clave.startsWith(PREFIJO_PRIMER_ENVIO);
}

/** SHA-256 en hexadecimal de un texto. */
export function huella(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

/**
 * Lo que se guarda en vez de la clave. Así la clave que mandó la app no queda escrita en la base ni puede salir en
 * ningún listado: solo su huella (SHA-256 completa, 64 caracteres).
 */
export function huellaDeClave(clave: string): string {
  return huella(clave);
}
