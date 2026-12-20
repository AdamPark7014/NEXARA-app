import { CEO_CHRISTIAN_USER_ID, esCeoChristian } from '../common/ceo-user.js';

/**
 * Quién puede borrar CUALQUIER mensaje del chat interno.
 *
 * Misma allowlist que eliminar una actividad: solo Christian, usuario 1.
 * No alcanza el rol `ceo` ni un correo equivalente (la cuenta de pruebas no
 * puede). El endpoint DELETE comprueba esta función con el id del JWT.
 *
 * Todas las demás personas solo borran SUS mensajes y dentro del plazo de
 * `PLAZO_ELIMINAR_PROPIO_MS` (ver `motivoParaNoEliminarPropio`).
 */
export const CHAT_DELETE_USER_ID = CEO_CHRISTIAN_USER_ID;

/** Cuánto tiempo después de enviarlo una persona puede borrar su propio mensaje (24 horas). */
export const PLAZO_ELIMINAR_PROPIO_MS = 24 * 60 * 60 * 1000;

/**
 * Por qué una persona (que no es el CEO) no puede borrar este mensaje, o `null` si puede: tiene que ser suyo, no una
 * respuesta del asistente ni un mensaje que escribió el cliente desde el portal (esos se guardan a nombre del
 * encargado de la cuenta, pero no los escribió él), y haber pasado menos de 24 horas desde que lo envió.
 */
export function motivoParaNoEliminarPropio(
  message: { authorId: number | null; asistente?: boolean | null; portalAutor?: string | null; createdAt: Date | string },
  userId: number | null | undefined,
  ahora: number = Date.now(),
): string | null {
  if (userId == null || message.authorId == null || Number(message.authorId) !== Number(userId)) {
    return 'Solo puedes eliminar tus mensajes';
  }
  if (message.portalAutor) return 'Los mensajes del cliente del portal no se eliminan desde aquí';
  if (message.asistente) return 'Las respuestas del asistente no se eliminan';
  const enviado = new Date(message.createdAt).getTime();
  if (!Number.isFinite(enviado) || ahora - enviado > PLAZO_ELIMINAR_PROPIO_MS) {
    return 'Tus mensajes solo se pueden eliminar durante las primeras 24 horas';
  }
  return null;
}

/** Texto que ven las respuestas cuando el mensaje citado ya no existe. */
export const MENSAJE_ELIMINADO = 'Mensaje eliminado';

export function puedeEliminarMensajesDeChat(userId: number | null | undefined): boolean {
  return esCeoChristian(userId);
}

/**
 * Cita de una respuesta. Si el padre sigue vivo no se manda nada (el hilo ya
 * muestra el original). Si está borrado, solo el aviso: nunca el texto.
 */
export function citaDeRespuesta(
  parentId: number | null | undefined,
  parent: { id: number; deletedAt: Date | string | null } | null | undefined,
): { id: number; deleted: true; body: typeof MENSAJE_ELIMINADO } | null {
  if ((parentId == null || !Number.isFinite(Number(parentId))) && !parent) return null;
  if (parent && parent.deletedAt == null) return null;
  const id = parent?.id ?? parentId;
  if (id == null || !Number.isFinite(Number(id))) return null;
  return { id: Number(id), deleted: true, body: MENSAJE_ELIMINADO };
}
