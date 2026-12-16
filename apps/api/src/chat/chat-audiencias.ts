/**
 * Audiencias del chat (16-12-2026): quién ve cada mensaje DENTRO de un canal.
 *
 * Acordado entre los hilos «Crear portal de clientes con chats por proyecto» y «Crear chat de IA para clientes y
 * personal». Adam (16-12 06:56 UTC) pidió un chat por cliente donde vivan el cliente, sus sucursales, soporte e
 * ingenieros, «pero con hilos jerarquizados»: lo que escribe el cliente no lo ven los ingenieros, lo que preguntan los
 * ingenieros lo contesta administración sin que lo vea el cliente, y el CEO lo ve todo.
 *
 * Regla única: un mensaje sin audiencia (`audienciaId` null) lo ve todo el canal, como siempre. Con audiencia, solo
 * sus miembros y dirección (quien ve todo el chat por su puesto). La supervisión por jerarquía NO abre audiencias:
 * un jefe que lee el canal de su equipo no ve un carril donde no está. Una respuesta hereda la audiencia del mensaje
 * que contesta (también la del asistente), así que una conversación nunca se ensancha.
 *
 * Toda lectura de mensajes en `chat.service.ts` pasa por `filtroAudiencia`; todo aviso en vivo o al teléfono, por
 * `destinatariosDeAudiencia`.
 */
import type { Prisma } from '@prisma/client';

export const TIPOS_AUDIENCIA = ['carril', 'hilo'] as const;
export type TipoAudiencia = (typeof TIPOS_AUDIENCIA)[number];

/** Filtro para cualquier `where` de ChatMessage. `veTodo` = dirección. */
export function filtroAudiencia(userId: number, veTodo: boolean): Prisma.ChatMessageWhereInput {
  if (veTodo) return {};
  return { OR: [{ audienciaId: null }, { audiencia: { miembros: { some: { userId } } } }] };
}

/** ¿Esta persona ve este mensaje? `miembros` = ids de la audiencia del mensaje (vacío si no tiene). */
export function veMensaje(msg: { audienciaId: number | null }, userId: number, veTodo: boolean, miembros: Iterable<number>): boolean {
  if (msg.audienciaId == null || veTodo) return true;
  for (const id of miembros) if (id === userId) return true;
  return false;
}

/** A quién se le avisa de un mensaje: los miembros del canal que además ven la audiencia. */
export function destinatariosDeAudiencia(
  miembrosCanal: number[],
  audiencia: { id: number; miembros: number[] } | null,
  direccion: Iterable<number> = [],
): number[] {
  if (!audiencia) return miembrosCanal;
  const pueden = new Set<number>([...audiencia.miembros, ...direccion]);
  return miembrosCanal.filter((id) => pueden.has(id));
}

/**
 * La audiencia con la que se guarda un mensaje. Una respuesta hereda la de su padre y no la puede cambiar (ni
 * ensanchar ni mover a otro carril). Un mensaje nuevo usa la pedida, si quien escribe puede escribir ahí.
 */
export function audienciaParaGuardar(opts: {
  pedida: number | null | undefined;
  padre: { audienciaId: number | null } | null;
}): { audienciaId: number | null } | { error: string } {
  const pedida = opts.pedida == null ? null : Number(opts.pedida);
  if (pedida != null && (!Number.isInteger(pedida) || pedida <= 0)) return { error: 'Audiencia no válida' };
  if (opts.padre) {
    if (pedida != null && pedida !== opts.padre.audienciaId) {
      return { error: 'La respuesta va en el mismo carril que el mensaje que contesta' };
    }
    return { audienciaId: opts.padre.audienciaId };
  }
  return { audienciaId: pedida };
}

/** Vista previa del canal: un mensaje con audiencia no deja su texto donde lo ve todo el canal. */
export function vistaPreviaPublica(body: string, audienciaId: number | null, nombreAudiencia?: string | null): string {
  if (audienciaId == null) return body;
  return nombreAudiencia ? `Mensaje en «${nombreAudiencia}»` : 'Mensaje privado';
}
