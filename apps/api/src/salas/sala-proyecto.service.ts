import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChatService } from '../chat/chat.service.js';
import { runWithTenantAsync } from '../common/tenant/tenant-context.js';
import { nombreCorto } from '../notifications/notification-push-meta.js';
import { NOMBRE_ASISTENTE } from '../chat/asistente-autor.js';
import type { CarrilSala } from '../servicios/sala-reglas.js';
import { carrilesDelProyecto, puedeAbrirSalaProyecto, slugDeSalaProyecto } from './sala-proyecto-reglas.js';

/**
 * Sala del proyecto: un canal privado del Chat por proyecto operativo, con carriles «Cliente», «Campo» y «Administración»
 * (reglas en `sala-proyecto-reglas.ts`). Misma mecánica que la sala del cliente de servicio (`servicios/sala.service.ts`):
 * las audiencias se crean solo con `ChatService.crearAudiencia` y el guardia de envío vive en `postMessage`.
 */
@Injectable()
export class SalaProyectoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
  ) {}

  private async activos(companyId: number, ids: number[]) {
    if (!ids.length) return new Set<number>();
    const filas = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] }, isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true },
    });
    return new Set(filas.map((u) => u.id));
  }

  /** Los carriles con la gente activa de hoy. Idempotente. */
  private async carriles(companyId: number, proyectoId: number) {
    const p = await this.prisma.operationalProject.findFirst({
      where: { id: proyectoId, companyId, deletedAt: null },
      select: {
        id: true,
        title: true,
        responsableId: true,
        vendorId: true,
        cotizacion: { select: { createdById: true } },
        cotizacionesLigadas: { select: { createdById: true } },
        members: { select: { userId: true, role: true } },
        engineers: { select: { engineerId: true } },
        client: { select: { name: true, isActive: true, portalEmail: true, portalPasswordHash: true } },
      },
    });
    if (!p) throw new NotFoundException('Proyecto no encontrado');
    const crudos = carrilesDelProyecto({
      responsableId: p.responsableId,
      vendorId: p.vendorId,
      cotizaron: [p.cotizacion?.createdById, ...p.cotizacionesLigadas.map((c) => c.createdById)].filter((x): x is number => typeof x === 'number'),
      miembros: p.members.map((m) => ({ userId: m.userId, role: String(m.role) })),
      ingenieros: p.engineers.map((e) => e.engineerId),
    });
    const vivos = await this.activos(companyId, crudos.flatMap((c) => c.miembros));
    // Sin acceso al portal el cliente no leería nada: el carril «Cliente» nace cuando ya puede entrar, para que nadie le
    // escriba creyendo que lo ve.
    const clienteEntra = Boolean(p.client?.isActive && p.client.portalEmail && p.client.portalPasswordHash);
    const carriles: CarrilSala[] = crudos
      .filter((c) => c.clave !== 'cliente' || clienteEntra)
      .map((c) => ({ ...c, miembros: c.miembros.filter((id) => vivos.has(id)) }));
    return { p, carriles };
  }

  async asegurarSala(companyId: number, proyectoId: number, porId: number | null) {
    const { p, carriles } = await this.carriles(companyId, proyectoId);
    const slug = slugDeSalaProyecto(proyectoId);
    let canal = await this.prisma.chatChannel.findFirst({ where: { companyId, slug }, select: { id: true } });
    if (!canal) {
      canal = await this.prisma.chatChannel.create({
        data: {
          companyId,
          slug,
          kind: 'PRIVATE',
          name: p.title.slice(0, 120),
          topic: 'Sala del proyecto',
          description: `Cliente, campo y administración de ${p.client?.name ?? 'este proyecto'}. Cada quien ve solo su carril.`,
          createdById: porId,
        },
        select: { id: true },
      });
    }
    const todos = [...new Set(carriles.flatMap((c) => c.miembros))];
    if (todos.length) {
      await this.prisma.chatChannelMember.createMany({
        data: todos.map((userId) => ({ channelId: canal!.id, userId, role: userId === p.responsableId ? 'admin' : 'member' })),
        skipDuplicates: true,
      });
    }
    const salida: Array<CarrilSala & { id: number }> = [];
    for (const c of carriles) {
      const a = await this.chat.crearAudiencia({ channelId: canal.id, companyId, tipo: c.tipo, clave: c.clave, nombre: c.nombre, miembros: c.miembros, externa: c.externa, creadoPorId: porId });
      // Quien salió del proyecto sale de su carril (el responsable de hoy manda, no el de ayer).
      await this.prisma.chatAudienciaMiembro.deleteMany({ where: { audienciaId: a.id, userId: { notIn: c.miembros.length ? c.miembros : [0] } } });
      salida.push({ ...c, id: a.id });
    }
    return { channelId: canal.id, carriles: salida, proyecto: p };
  }

  /** Abrir la sala desde la ficha del proyecto: quien está en algún carril, o dirección. */
  async abrir(userId: number, companyId: number | null, proyectoId: number) {
    if (companyId == null) throw new ForbiddenException('Elige una empresa.');
    const { carriles } = await this.carriles(companyId, proyectoId);
    const veTodo = (await this.chat.resolveChatScope(userId, companyId)).isOmniscient;
    if (!puedeAbrirSalaProyecto(userId, carriles, veTodo)) {
      throw new ForbiddenException('La sala del proyecto la abren quienes trabajan en él.');
    }
    const s = await this.asegurarSala(companyId, proyectoId, userId);
    return { channelId: s.channelId };
  }

  // ── Portal del cliente (`client-portal/projects/:id/sala`) ───────────────────

  /** Corre con la empresa del proyecto: el chat se filtra por empresa y el token del portal puede no traerla. */
  private async enProyectoDelCliente<T>(clientId: number, proyectoId: number, fn: (companyId: number) => Promise<T>): Promise<T> {
    const p = await runWithTenantAsync({ companyId: null, bypass: true }, async () =>
      this.prisma.operationalProject.findFirst({
        where: { id: proyectoId, clientId, deletedAt: null, client: { isActive: true } },
        select: { companyId: true },
      }),
    );
    if (!p) throw new NotFoundException('Proyecto no encontrado');
    return runWithTenantAsync({ companyId: p.companyId, bypass: false, userId: null }, async () => await fn(p.companyId));
  }

  /** El cliente solo recibe su carril; Campo y Administración ni se nombran. */
  private async carrilDelCliente(companyId: number, proyectoId: number) {
    const sala = await this.asegurarSala(companyId, proyectoId, null);
    const carril = sala.carriles.find((c) => c.clave === 'cliente' && c.externa);
    if (!carril) throw new ForbiddenException('Los mensajes de este proyecto todavía no están abiertos.');
    return { sala, carril };
  }

  async verPortal(clientId: number, proyectoId: number, desdeId?: number) {
    return this.enProyectoDelCliente(clientId, proyectoId, async (companyId) => {
      const { sala, carril } = await this.carrilDelCliente(companyId, proyectoId);
      const filas = await this.prisma.chatMessage.findMany({
        where: { channelId: sala.channelId, audienciaId: carril.id, deletedAt: null, ...(desdeId ? { id: { gt: desdeId } } : {}) },
        orderBy: { id: 'desc' },
        take: 200,
        select: { id: true, audienciaId: true, body: true, portalAutor: true, asistente: true, createdAt: true, attachmentUrl: true, attachmentName: true, author: { select: { nombre: true } } },
      });
      return {
        carriles: [{ id: carril.id, clave: carril.clave, nombre: carril.nombre }],
        mensajes: filas.reverse().map((m) => ({
          id: m.id,
          carrilId: m.audienciaId,
          deNexara: !m.portalAutor,
          autor: m.portalAutor ?? (m.asistente ? NOMBRE_ASISTENTE : nombreCorto(m.author?.nombre ?? '') || 'NEXARA'),
          cuerpo: m.body,
          adjunto: m.attachmentUrl ? { url: m.attachmentUrl, nombre: m.attachmentName ?? 'Archivo' } : null,
          at: m.createdAt,
        })),
      };
    });
  }

  async escribirPortal(clientId: number, proyectoId: number, texto: unknown) {
    return this.enProyectoDelCliente(clientId, proyectoId, async (companyId) => {
      const { sala, carril } = await this.carrilDelCliente(companyId, proyectoId);
      const { responsableId, client } = sala.proyecto;
      const encargadoId = responsableId && carril.miembros.includes(responsableId) ? responsableId : carril.miembros[0];
      if (!encargadoId) throw new ForbiddenException('Tu proyecto todavía no tiene quién te conteste aquí. Llámanos.');
      const autor = client?.name ?? 'Cliente';
      const m = await this.chat.publicarDesdePortal({ channelId: sala.channelId, audienciaId: carril.id, encargadoId, portalAutor: autor, texto: String(texto ?? '') });
      return { id: m.id, carrilId: carril.id, deNexara: false, autor, cuerpo: m.body, adjunto: null, at: m.createdAt };
    });
  }
}
