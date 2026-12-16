import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ServicioTicketEstado } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChatService } from '../chat/chat.service.js';
import { runWithTenantAsync } from '../common/tenant/tenant-context.js';
import { nombreCorto } from '../notifications/notification-push-meta.js';
import { NOMBRE_ASISTENTE } from '../chat/asistente-autor.js';
import { ADMINISTRAN_ACCESOS_IDS, nivelServicio, type UsuarioServicio } from './servicios-reglas.js';
import type { SesionPortal } from './servicios-portal.service.js';
import { carrilesDeLaSala, clavesQueVeElPortal, slugDeSala, type CarrilSala } from './sala-reglas.js';

/**
 * Sala del cliente (16-12-2026): un canal privado del Chat por cliente de servicio, con carriles (audiencias). El
 * cliente y cada sucursal escriben desde el portal en su carril; el equipo contesta desde Chat › Clientes. Lo que el
 * cliente escribe no lo ven los técnicos; lo que preguntan los técnicos («Campo») no lo ve el cliente; «Administración»
 * es solo de quien lleva la cuenta. Dirección lo ve todo (`chat-audiencias.ts`). Reglas puras en `sala-reglas.ts`.
 */
@Injectable()
export class SalaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
  ) {}

  /** Personas activas de la empresa entre estos ids. */
  private async activos(companyId: number, ids: number[]) {
    if (!ids.length) return [];
    const filas = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] }, isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true },
    });
    return filas.map((u) => u.id);
  }

  /**
   * Crea la sala si no existe y pone al día sus carriles y miembros: sucursales nuevas, técnicos que atendieron
   * tickets del cliente en los últimos 90 días, cambio de encargado. Idempotente; se llama al abrirla.
   */
  async asegurarSala(companyId: number, clienteId: number, porId: number | null) {
    const cliente = await this.prisma.servicioCliente.findFirst({
      where: { id: clienteId, companyId, archivadoEn: null },
      select: { id: true, nombre: true, encargadoId: true, sucursales: { where: { activa: true }, select: { id: true, clave: true, nombre: true }, orderBy: { id: 'asc' } } },
    });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');

    const hace90 = new Date(Date.now() - 90 * 24 * 3600 * 1000);
    const tickets = await this.prisma.servicioTicket.findMany({
      where: { clienteId, companyId, atiendeId: { not: null }, estado: { not: ServicioTicketEstado.CANCELADO }, updatedAt: { gte: hace90 } },
      select: { atiendeId: true },
      distinct: ['atiendeId'],
    });
    const equipo = await this.activos(companyId, [...(cliente.encargadoId ? [cliente.encargadoId] : []), ...ADMINISTRAN_ACCESOS_IDS]);
    const tecnicos = (await this.activos(companyId, tickets.map((t) => t.atiendeId!))).filter((id) => !equipo.includes(id));
    const carriles = carrilesDeLaSala({ sucursales: cliente.sucursales, equipo, tecnicos });

    const slug = slugDeSala(clienteId);
    let canal = await this.prisma.chatChannel.findFirst({ where: { companyId, slug }, select: { id: true } });
    if (!canal) {
      canal = await this.prisma.chatChannel.create({
        data: {
          companyId,
          slug,
          kind: 'PRIVATE',
          name: cliente.nombre.slice(0, 120),
          topic: 'Sala del cliente',
          description: 'Cliente directo, sucursales, campo y administración. Cada quien ve solo su carril.',
          createdById: porId,
        },
        select: { id: true },
      });
    }
    const todos = [...new Set([...equipo, ...tecnicos])];
    if (todos.length) {
      await this.prisma.chatChannelMember.createMany({
        data: todos.map((userId) => ({ channelId: canal!.id, userId, role: userId === cliente.encargadoId ? 'admin' : 'member' })),
        skipDuplicates: true,
      });
    }
    const salida: Array<CarrilSala & { id: number }> = [];
    for (const c of carriles) {
      const a = await this.chat.crearAudiencia({ channelId: canal.id, companyId, tipo: c.tipo, clave: c.clave, nombre: c.nombre, miembros: c.miembros, externa: c.externa, creadoPorId: porId });
      salida.push({ ...c, id: a.id });
    }
    // Un técnico que ya no atiende al cliente sale de «Campo» (el resto de carriles no cambia de manos solo).
    const campo = salida.find((c) => c.clave === 'campo');
    if (campo) {
      await this.prisma.chatAudienciaMiembro.deleteMany({ where: { audienciaId: campo.id, userId: { notIn: campo.miembros } } });
    }
    return { channelId: canal.id, encargadoId: cliente.encargadoId ?? equipo[0] ?? null, carriles: salida, cliente };
  }

  /**
   * Quien atendió una llamada del cliente (soporte, aunque no sea del equipo de la cuenta) entra al carril del
   * cliente o de esa sucursal para poder contestarle ahí. Solo carriles del cliente (`cliente`, `sucursal:<id>`):
   * «Campo» y «Administración» siguen siendo del equipo. Idempotente; ve la historia de ese carril, no la de los demás.
   */
  async sumarAlCarril(companyId: number, clienteId: number, clave: string, userId: number) {
    if (clave !== 'cliente' && !/^sucursal:\d+$/.test(clave)) {
      throw new ForbiddenException('Solo se entra así a un carril del cliente.');
    }
    const [activo] = await this.activos(companyId, [userId]);
    if (!activo) throw new ForbiddenException('Esa persona no está activa en la empresa.');
    const sala = await this.asegurarSala(companyId, clienteId, null);
    const carril = sala.carriles.find((c) => c.clave === clave);
    if (!carril) throw new NotFoundException('Ese carril no existe en la sala del cliente.');
    await this.prisma.chatChannelMember.createMany({ data: [{ channelId: sala.channelId, userId, role: 'member' }], skipDuplicates: true });
    await this.chat.ponerEnAudiencia(carril.id, [userId], null);
    return { channelId: sala.channelId, audienciaId: carril.id };
  }

  // ── Equipo ───────────────────────────────────────────────────────────────────

  /** Abrir la sala desde la ficha del cliente: quien gestiona Servicios o el encargado de la cuenta. */
  async salaNexara(user: UsuarioServicio & { id: number }, companyId: number | null, clienteId: number) {
    if (companyId == null) throw new ForbiddenException('Elige una empresa.');
    const c = await this.prisma.servicioCliente.findFirst({ where: { id: clienteId, companyId }, select: { encargadoId: true } });
    if (!c) throw new NotFoundException('Cliente no encontrado');
    if (nivelServicio(user) !== 'gestion' && c.encargadoId !== user.id) throw new ForbiddenException('La sala la abre quien lleva la cuenta.');
    const s = await this.asegurarSala(companyId, clienteId, user.id);
    return { channelId: s.channelId };
  }

  // ── Portal ───────────────────────────────────────────────────────────────────

  /** Todo lo del portal corre con la empresa de su token: el chat se filtra por empresa y sin ella no ve nada. */
  private conEmpresa<T>(s: SesionPortal, fn: () => Promise<T>) {
    return runWithTenantAsync({ companyId: s.companyId, bypass: false, userId: null }, async () => await fn());
  }

  private async salaDelPortal(s: SesionPortal) {
    const sala = await this.asegurarSala(s.companyId, s.clienteId, null);
    const claves = clavesQueVeElPortal(s, sala.carriles);
    return { sala, carriles: sala.carriles.filter((c) => claves.has(c.clave)) };
  }

  async verPortal(s: SesionPortal, desdeId?: number) {
    return this.conEmpresa(s, async () => {
      const { carriles } = await this.salaDelPortal(s);
      const ids = carriles.map((c) => c.id);
      const filas = await this.prisma.chatMessage.findMany({
        where: { audienciaId: { in: ids }, deletedAt: null, ...(desdeId ? { id: { gt: desdeId } } : {}) },
        orderBy: { id: 'desc' },
        take: 200,
        select: { id: true, audienciaId: true, body: true, portalAutor: true, asistente: true, createdAt: true, attachmentUrl: true, attachmentName: true, author: { select: { nombre: true } } },
      });
      return {
        carriles: carriles.map((c) => ({ id: c.id, clave: c.clave, nombre: c.nombre })),
        mensajes: filas.reverse().map((m) => ({
          id: m.id,
          carrilId: m.audienciaId,
          deNexara: !m.portalAutor,
          // Del equipo, el cliente ve el nombre de pila; nunca correos ni puestos.
          autor: m.portalAutor ?? (m.asistente ? NOMBRE_ASISTENTE : nombreCorto(m.author?.nombre ?? '') || 'NEXARA'),
          cuerpo: m.body,
          adjunto: m.attachmentUrl ? { url: m.attachmentUrl, nombre: m.attachmentName ?? 'Archivo' } : null,
          at: m.createdAt,
        })),
      };
    });
  }

  async escribirPortal(s: SesionPortal, body: { carrilId?: unknown; texto?: unknown }) {
    return this.conEmpresa(s, async () => {
      const { sala, carriles } = await this.salaDelPortal(s);
      const pedido = Number(body?.carrilId);
      const carril = Number.isInteger(pedido) && pedido > 0 ? carriles.find((c) => c.id === pedido) : carriles[0];
      if (!carril) throw new ForbiddenException('Ese carril no es tuyo');
      if (!sala.encargadoId) throw new ForbiddenException('Tu cuenta todavía no tiene quién la atienda. Llámanos.');
      let autor = sala.cliente.nombre;
      if (s.tipo === 'sucursal') {
        const suc = sala.cliente.sucursales.find((x) => x.id === s.sucursalId);
        autor = `${sala.cliente.nombre} · ${[suc?.clave ? `Sucursal ${suc.clave}` : null, suc?.nombre].filter(Boolean).join(' ')}`;
      }
      const m = await this.chat.publicarDesdePortal({ channelId: sala.channelId, audienciaId: carril.id, encargadoId: sala.encargadoId, portalAutor: autor, texto: String(body?.texto ?? '') });
      return { id: m.id, carrilId: carril.id, deNexara: false, autor, cuerpo: m.body, adjunto: null, at: m.createdAt };
    });
  }
}
