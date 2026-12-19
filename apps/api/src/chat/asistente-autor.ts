/**
 * El autor con el que la API entrega las respuestas del Asistente NEXARA publicadas en un canal.
 *
 * En la base el mensaje guarda en `authorId` a quien lo arrobó (la llave foránea pide una persona y así queda
 * quién lo pidió) y la marca `asistente = true`. Hacia afuera sale con este autor: una app que no conoce la
 * marca lo pinta como un mensaje de «Asistente NEXARA» y no como si lo hubiera escrito quien preguntó.
 * El id 0 es el mismo de la pastilla `[@Asistente](user:0)`: no existe ningún usuario 0.
 */
/** Nexi desde el 19-12-2026 (Adam: «que se llame así la IA interna»). */
export const NOMBRE_ASISTENTE = 'Nexi';

export const AUTOR_ASISTENTE = { id: 0, nombre: NOMBRE_ASISTENTE, email: '', avatarUrl: null } as const;
