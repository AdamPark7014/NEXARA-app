/**
 * Qué pasa con la respuesta cuando arroban al asistente en un grupo (Adam, 16-12-2026: «en los grupos con
 * arrobados como en WhatsApp», «con perfectas restricciones»).
 *
 * La regla: en el grupo solo se publica lo que TODOS pueden ver. Eso es el conocimiento (la guía de la
 * plataforma y lo que dirección escribió para todo el personal) y los folios como liga sin datos: la tarjeta
 * de cada liga la arma el cliente de cada persona con SUS permisos, así que quien no alcanza el registro ve
 * «Sin acceso». Lo que sale de los datos de quien pregunta (sus pendientes, su asistencia, su equipo) y las
 * acciones van solo a esa persona. Puro: sin Nest ni Prisma.
 */
import type { Intencion } from './intenciones.js';

export type DestinoRespuesta =
  | { publicar: true }
  | { publicar: false; motivo: 'personal' | 'accion'; aviso: string };

const PERSONALES: ReadonlySet<Intencion['tipo']> = new Set(['pendientes', 'mi-asistencia', 'jornada']);

export const AVISO_PERSONAL = 'Solo tú ves esta respuesta: son datos tuyos y no los pongo en el grupo.';
export const AVISO_ACCION = 'Solo tú ves esta propuesta: una asignación la confirmas tú, no el grupo.';
export const AVISO_REPORTE = 'Solo tú ves esta respuesta: revisé tus registros y eso no va en el grupo.';
export const AVISO_SUGERENCIA = 'Solo tú ves esta respuesta: tu sugerencia va a quien administra la plataforma, no al grupo.';

export const AVISO_ACCION_NEXI = 'Solo tú ves esta confirmación: el archivo va solo a donde lo pediste.';

export function destinoEnGrupo(tipo: Intencion['tipo']): DestinoRespuesta {
  // Lo que Nexi hizo (un PDF, compartirlo) ya llegó a donde se pidió; la confirmación es solo para quien lo pidió.
  if (tipo === 'documento' || tipo === 'compartir') return { publicar: false, motivo: 'accion', aviso: AVISO_ACCION_NEXI };
  // La cotización de ejemplo sale de lo que quien pregunta puede abrir.
  if (tipo === 'ejemplo-cotizacion') return { publicar: false, motivo: 'personal', aviso: AVISO_PERSONAL };
  if (tipo === 'asignar') return { publicar: false, motivo: 'accion', aviso: AVISO_ACCION };
  if (tipo === 'reporte-falla') return { publicar: false, motivo: 'personal', aviso: AVISO_REPORTE };
  if (tipo === 'sugerencia') return { publicar: false, motivo: 'personal', aviso: AVISO_SUGERENCIA };
  if (PERSONALES.has(tipo)) return { publicar: false, motivo: 'personal', aviso: AVISO_PERSONAL };
  return { publicar: true };
}

/** Los folios de un grupo: solo el folio como liga (sin título, estado ni monto). */
export function foliosComoLigas(ligas: ReadonlyArray<{ folio: string; href: string }>): string {
  if (!ligas.length) return 'No encontré ese folio. Revisa que esté bien escrito (AN-0351, NEX-…).';
  return ['Aquí están. Cada quien ve lo que su perfil permite:', ...ligas.map((l) => `• [${l.folio}](${l.href})`)].join('\n');
}
