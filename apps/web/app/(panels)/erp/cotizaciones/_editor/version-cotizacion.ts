import { versionDe } from "@/lib/edicion-simultanea";

/**
 * La versión de la cotización que se manda al guardar (`versionEsperada`), vista desde el editor.
 *
 * El editor AUTOGUARDA: cada guardado exitoso cambia el `updatedAt` de la cotización, y ese `updatedAt` nuevo es la
 * versión del siguiente guardado. Si no se encadenara, el segundo autoguardado chocaría contra el primero y la API
 * (con la regla activa) contestaría 409 a la propia persona. Lo mismo pasa con cualquier otra escritura propia
 * (subir un plano, agregar un paquete, retomar un borrador): cambian el `updatedAt` y el editor los recibe en su respuesta.
 */

function msDe(version: unknown): number | null {
  if (typeof version !== "string" || !version.trim()) return null;
  const ms = Date.parse(version);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * La versión con que se sigue después de una escritura PROPIA que salió bien. `respuesta` es lo que contestó la API
 * (el guardado, el alta o el detalle ya con la escritura).
 *
 *  - Con `updatedAt` válido: ese, salvo que la que ya se tenía sea más nueva (dos respuestas que llegan en desorden
 *    no hacen retroceder la versión).
 *  - Sin `updatedAt`, o ilegible: `null`. No se sabe cuál es la versión de ahora, y mandar una vieja sería chocar
 *    contra uno mismo; sin versión, la API no comprueba nada y todo queda como antes de este motor.
 *
 * Solo para escrituras propias. Lo que se lee y pudo traer cambios de otra persona (recargar para «ver lo nuevo»)
 * no pasa por aquí: ahí la versión se fija a mano.
 */
export function versionTrasEscribir(actual: string | null, respuesta: unknown): string | null {
  const nueva = versionDe(respuesta);
  const msNueva = msDe(nueva);
  if (!nueva || msNueva === null) return null;
  const msActual = msDe(actual);
  return msActual !== null && msActual > msNueva ? actual : nueva;
}

/** La versión que ya trae un detalle recién cargado, si es una fecha que se entiende. Si no, `null`: no se manda versión. */
export function versionDelDetalle(detalle: unknown): string | null {
  const version = versionDe(detalle);
  return msDe(version) === null ? null : version;
}
