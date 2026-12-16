import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { appUrls } from '../common/app-urls.js';

/**
 * Al desactivar una cuenta (Usuarios y accesos, fila 1.6; maqueta aprobada por Adam el 16-12-2026: «Desactivar
 * pregunta a quién pasan sus cotizaciones abiertas»). Las abiertas son las que le tocan hoy (borrador o enviada,
 * suyas o que le mandaron), igual que «Qué sigue». Pasarlas es lo mismo que «Mandar a»: cambia a quién le toca
 * (`asignadoAId`), nunca el autor ni el folio, y quien la recibe la ve por esa misma regla de visibilidad.
 */
const ABIERTAS = ['DRAFT', 'SENT'] as const;

export type CotizacionAbierta = { id: number; folio: string; cliente: string | null; proyecto: string | null };

@Injectable()
export class TraspasoCotizacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificaciones: NotificationsService,
  ) {}

  private async persona(id: number, companyId: number) {
    const p = await this.prisma.user.findFirst({
      where: { id, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, isActive: true },
    });
    return p;
  }

  private async lista(userId: number, companyId: number) {
    const filas = await this.prisma.cotizacion.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: { in: [...ABIERTAS] },
        OR: [{ asignadoAId: userId }, { asignadoAId: null, createdById: userId }],
      },
      orderBy: { id: 'asc' },
      take: 200,
      select: { id: true, quoteNumber: true, clientName: true, projectName: true },
    });
    return filas.map((c) => ({ id: c.id, folio: c.quoteNumber, cliente: c.clientName ?? null, proyecto: c.projectName ?? null }));
  }

  async abiertas(userId: number, companyId: number): Promise<{ cotizaciones: CotizacionAbierta[] }> {
    if (!(await this.persona(userId, companyId))) throw new NotFoundException('Usuario no encontrado');
    return { cotizaciones: await this.lista(userId, companyId) };
  }

  async pasar(
    userId: number,
    aUserId: number,
    actor: { id?: number | null; nombre?: string | null } | undefined,
    companyId: number,
  ): Promise<{ pasadas: number }> {
    if (!Number.isInteger(aUserId) || aUserId === userId) {
      throw new BadRequestException('Elige a otra persona para recibir sus cotizaciones.');
    }
    const persona = await this.persona(userId, companyId);
    if (!persona) throw new NotFoundException('Usuario no encontrado');
    const receptor = await this.persona(aUserId, companyId);
    if (!receptor || !receptor.isActive) throw new BadRequestException('Elige a una persona activa de la empresa.');

    const abiertas = await this.lista(userId, companyId);
    if (abiertas.length === 0) return { pasadas: 0 };

    const { count } = await this.prisma.cotizacion.updateMany({
      where: { id: { in: abiertas.map((c) => c.id) }, companyId },
      data: {
        asignadoAId: receptor.id,
        asignadoPorId: actor?.id ?? null,
        asignadoNota: `Pasó de ${persona.nombre} al desactivar su cuenta.`,
        asignadoEn: new Date(),
      },
    });

    const n = count;
    // Un solo aviso con todas: diez pushes seguidos son ruido. Si falla, el traspaso ya quedó.
    await this.notificaciones
      .createNotification({
        userId: receptor.id,
        type: 'QUOTE_ASSIGNED',
        category: 'sales',
        title: n === 1 ? 'Te pasaron una cotización' : `Te pasaron ${n} cotizaciones`,
        message: `${n === 1 ? '1 cotización' : `${n} cotizaciones`} de ${persona.nombre} ahora te ${n === 1 ? 'toca' : 'tocan'}: se desactivó su cuenta.`,
        entityType: 'COTIZACION',
        relatedEntityId: n === 1 ? abiertas[0].id : undefined,
        relatedUrl: n === 1 ? appUrls.erpCotizaciones(abiertas[0].id) : appUrls.erpCotizaciones(),
        triggerUserId: actor?.id ?? undefined,
        companyId,
      } as any)
      .catch(() => undefined);

    return { pasadas: n };
  }
}
