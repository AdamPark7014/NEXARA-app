import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChatService } from '../chat/chat.service.js';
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
        client: { select: { name: true } },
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
    const carriles: CarrilSala[] = crudos.map((c) => ({ ...c, miembros: c.miembros.filter((id) => vivos.has(id)) }));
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
    return { channelId: canal.id, carriles: salida };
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
}
