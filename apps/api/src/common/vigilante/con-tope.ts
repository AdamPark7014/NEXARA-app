/**
 * Espera una promesa como máximo `ms` milisegundos; pasado ese plazo rechaza con `Error('tope')` y no deja el reloj
 * vivo. Es la segunda red de las consultas del vigilante: la primera es `statement_timeout` en la base.
 */
export function conTope<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error('tope')), ms);
    reloj.unref?.();
  });
  return Promise.race([promesa, tope]).finally(() => clearTimeout(reloj));
}
