import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChatService } from '../chat/chat.service.js';
import { SalaService } from '../servicios/sala.service.js';
import { claveSucursal } from '../servicios/sala-reglas.js';
import { esDireccion } from '../me/equipo-alcance.js';
import type { Minuta } from '../meetings/minuta-ia.js';
import { borradorResumenCliente, fechaLarga } from './resumen-cliente.js';
import type { Actor } from './llamadas.service.js';

/**
 * El resumen corto de una llamada de cliente va a su sala (carril «Cliente directo», o el hilo de su sucursal) solo
 * cuando alguien del personal que estuvo en la llamada lo revisa y lo manda. Pasa por el guardia de envío al cliente
 * (`postMessage`). En «Administración» queda la liga a la minuta completa, que es interna.
 */
@Injectable()
export class ResumenClienteService {
  private readonly logger = new Logger(ResumenClienteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly sala: SalaService,
  ) {}

  private async cargar(actor: Actor, companyId: number, id: number) {
    const l = await this.prisma.llamada.findFirst({
      where: { id, companyId },
      include: {
        participantes: { select: { userId: true, entroAt: true } },
        meeting: { select: { id: true, grabacion: { select: { estado: true, minuta: true } } } },
      },
    });
    if (!l || l.origen !== 'CLIENTE' || !l.servicioClienteId) throw new NotFoundException('Llamada de cliente no encontrada.');
    const estuvo = l.participantes.some((p) => p.userId === actor.id && p.entroAt != null);
    if (!estuvo && !esDireccion(actor)) throw new ForbiddenException('Solo quien atendió la llamada manda el resumen.');
    return l;
  }

  async ver(actor: Actor, companyId: number, id: number) {
    const l = await this.cargar(actor, companyId, id);
    const g = l.meeting?.grabacion;
    const minuta = g?.estado === 'LISTA' ? (g.minuta as unknown as Minuta | null) : null;
    return {
      llamadaId: l.id,
      meetingId: l.meeting?.id ?? null,
      terminada: l.estado === 'TERMINADA',
      minuta: g?.estado ?? null,
      enviadoAt: l.resumenClienteAt,
      borrador: borradorResumenCliente({ fecha: l.contestadaAt ?? l.createdAt, motivo: l.motivo, ticketFolio: l.ticketFolio, minuta }),
    };
  }

  /** Desde la reunión de la llamada (Reuniones › detalle). */
  async verPorReunion(actor: Actor, companyId: number, meetingId: number) {
    const l = await this.prisma.llamada.findFirst({ where: { meetingId, companyId, origen: 'CLIENTE' }, select: { id: true } });
    if (!l) throw new NotFoundException('Esta reunión no es una llamada de cliente.');
    return this.ver(actor, companyId, l.id);
  }

  async enviar(actor: Actor, companyId: number, id: number, cuerpo: { texto?: unknown; confirmarGuardia?: unknown }) {
    const l = await this.cargar(actor, companyId, id);
    if (l.estado !== 'TERMINADA') throw new BadRequestException('Manda el resumen cuando termine la llamada.');
    if (l.resumenClienteAt) throw new ConflictException('El resumen de esta llamada ya se mandó.');
    const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.trim() : '';
    if (texto.length < 10) throw new BadRequestException('Escribe el resumen para el cliente.');
    if (texto.length > 2000) throw new BadRequestException('El resumen es muy largo (máximo 2000 letras).');

    const sala = await this.sala.asegurarSala(companyId, l.servicioClienteId!, actor.id);
    const clave = l.servicioSucursalId ? claveSucursal(l.servicioSucursalId) : 'cliente';
    const carril = sala.carriles.find((c) => c.clave === clave) ?? sala.carriles.find((c) => c.clave === 'cliente');
    if (!carril) throw new NotFoundException('La sala del cliente no tiene carril para el cliente.');

    // Quien atendió la llamada y no es del equipo de la cuenta entra a ESE carril (solo ese); el guardia sigue igual.
    if (l.participantes.some((p) => p.userId === actor.id && p.entroAt != null)) {
      await this.sala.sumarAlCarril(companyId, l.servicioClienteId!, carril.clave, actor.id);
    }

    let mensaje: { id: number };
    try {
      mensaje = await this.chat.postMessage(sala.channelId, actor.id, { body: texto, audienciaId: carril.id, confirmarGuardia: cuerpo.confirmarGuardia === true }, companyId);
    } catch (e) {
      if (e instanceof ForbiddenException) {
        throw new ForbiddenException('Solo el equipo de la cuenta le escribe al cliente. Pídele a quien la lleva que lo mande.');
      }
      throw e; // 409 GUARDIA_CLIENTE: la pantalla muestra el aviso y pide confirmar.
    }
    await this.prisma.llamada.update({ where: { id: l.id }, data: { resumenClienteAt: new Date(), resumenClientePorId: actor.id, resumenClienteMsgId: mensaje.id } });

    const admin = sala.carriles.find((c) => c.clave === 'administracion');
    if (admin && l.meeting?.id) {
      try {
        await this.chat.publicarComoAsistente(
          sala.channelId,
          actor.id,
          `Llamada del ${fechaLarga(l.contestadaAt ?? l.createdAt)}: el resumen ya se le mandó al cliente. Minuta completa (interna): /erp/reuniones?id=${l.meeting.id}`,
          companyId,
          admin.id,
        );
      } catch (e) {
        this.logger.warn(`Liga de la minuta en Administración (llamada ${l.id}): ${(e as Error).message}`);
      }
    }
    return { enviadoAt: new Date().toISOString(), mensajeId: mensaje.id, carril: carril.nombre };
  }
}
