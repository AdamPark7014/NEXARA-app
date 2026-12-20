import { contarEs } from '../common/contar-es.js';
import { Injectable, Logger, Inject, Optional, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationType, type Prisma } from '@prisma/client';
import { Cron } from '@nestjs/schedule';
import { PERMISSIONS } from '../common/permissions.js';
import { PushDispatchService, type PushPayload } from '../devices/push-dispatch.service.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { getRequestCompanyId } from '../common/tenant/tenant-context.js';
import { buildCollapseKey, channelForCategory, iconForNotification } from './notification-push-meta.js';
import { appUrls } from '../common/app-urls.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { PREF_SOLO_RESUMEN, modoResumenActivo, omitirEnModoResumen } from './notification-noise.js';
import { avisoSobra, pendientesQueResuelve } from './avisos-inteligentes.js';
import { WORKDAY_TIMEZONE, workDateColumn, workDayStart } from '../common/time/workday.js';
import {
  claseDeAviso,
  dentroDeHorarioDeAvisos,
  entregaDeAvisoNormal,
  ENTREGAS_AGRUPADAS,
  ENTREGAS_VISIBLES,
  esVencidaDeActividad,
  type Entrega,
} from './presupuesto-avisos.js';

export interface INotificationPayload {
  userId: number;
  /** Incluye valores de enum nuevos antes de `prisma generate` en CI / Windows con EPERM. */
  type: NotificationType | string;
  category: string;
  title: string;
  message: string;
  triggerUserId?: number;
  relatedEntityId?: number;
  entityType?: string;
  relatedUrl?: string;
  priority?: 'high' | 'normal' | 'low';
  companyId?: number | null;
  /** Canal Android (ops/tickets/…); si falta se deriva de category. */
  channel?: string;
  /** Collapse key FCM; si falta se deriva de type+entity+user. */
  collapseKey?: string;
  /** No notificar al actor (default true cuando hay triggerUserId). */
  excludeActor?: boolean;
  /** Ventana de dedupe en segundos (default 120). 0 = sin dedupe. */
  dedupeSeconds?: number;
  /** Ícono vectorial del aviso en las apps; si falta se deriva de type+category (`iconForNotification`). */
  icon?: string;
  /**
   * Aviso que se repite (recordatorios cada pocos minutos): en iOS reemplaza a la tarjeta anterior
   * con el mismo `collapseKey` en vez de apilarse. Android ya lo reemplaza por `tag`.
   */
  reemplazar?: boolean;
  /** Entrega explícita; si falta, la decide `presupuesto-avisos.ts`. */
  entrega?: Entrega;
}

/** Por vencer se avisa con tres días de margen: una vez por cotización. */
const AVISO_POR_VENCER_SEGUNDOS = 5 * 24 * 60 * 60;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly protectedSalesEmails = ['gerencia@nexara.com.mx', 'developer@nexara.com.mx'];

  constructor(
    private readonly prisma: PrismaService,
    private readonly pushDispatch: PushDispatchService,
    @Optional() @Inject('NOTIFICATIONS_GATEWAY') private readonly gateway?: any,
    /** Parámetros › Avisos (tope de avisos que suenan al día). Sin él, o si falla, el de fábrica. */
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /**
   * Inbox: hard-scope ocultaba filas legacy con companyId null (casi todas
   * las creadas vía hierarchy/cron sin stamp). Soft = tenant activo + null.
   */
  private inboxScope(companyId?: number | null) {
    return companyWhere(companyId ?? null, 'soft');
  }

  /**
   * Marca como leído y devuelve el aviso con quien lo disparó.
   *
   * Va por `updateMany` + `findFirst` con el alcance blando de la bandeja en el `where` (empresa activa o vacía) y no
   * por `update({ where: { id } })`: el aislamiento por empresa de PrismaService vuelve ese update un `updateMany` con
   * `companyId = empresa activa`, que en un aviso con la empresa vacía (24 % de la tabla: los crons los crean sin
   * contexto de empresa) cuenta 0 y devuelve null. Con el `OR` de empresa en el `where` el aislamiento lo deja pasar tal
   * cual, igual que ya hace `markAllAsRead`.
   */
  private async marcarLeidoYLeer(
    where: Prisma.NotificationWhereInput,
    data: Prisma.NotificationUpdateManyMutationInput & { companyId?: number },
  ) {
    const { count } = await this.prisma.notification.updateMany({ where, data });
    if (!count) throw new NotFoundException('Notificación no encontrada');
    const notification = await this.prisma.notification.findFirst({
      where,
      include: { triggerUser: true },
    });
    if (!notification) throw new NotFoundException('Notificación no encontrada');
    return notification;
  }

  /**
   * Borra por consulta (ver `marcarLeidoYLeer`). Devuelve `{ count }`, la misma forma que ya recibían la web y las apps
   * (el aislamiento por empresa convertía el `delete` en un `deleteMany`). Si no borró nada, es que ya no existía.
   */
  private async borrarAviso(where: Prisma.NotificationWhereInput) {
    const { count } = await this.prisma.notification.deleteMany({ where });
    if (!count) throw new NotFoundException('Notificación no encontrada');
    return { count };
  }

  async getUserNotifications(
    userId: number,
    limit: number = 50,
    offset: number = 0,
    companyId?: number | null,
    agrupados = false,
  ) {
    return this.prisma.notification.findMany({
      where: {
        userId,
        entrega: { in: agrupados ? ENTREGAS_AGRUPADAS : ENTREGAS_VISIBLES },
        ...this.inboxScope(companyId),
      },
      include: {
        triggerUser: {
          select: {
            id: true,
            nombre: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  private isSalesAdminUser(user?: any) {
    const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
    return Boolean(user?.isSuperAdmin) || permissions.includes(PERMISSIONS.CONSOLE_ADMIN);
  }

  private async getSellerUserIds(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const sellers = await this.prisma.user.findMany({
      where: {
        role: { accesoPanelVentas: true },
        NOT: { role: { accesoConsoleAdmin: true } },
        email: { notIn: this.protectedSalesEmails },
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: { id: true },
    });
    return sellers.map((item) => Number(item.id)).filter((id) => Number.isFinite(id) && id > 0);
  }

  async getSalesPanelNotifications(
    user: any,
    limit: number = 50,
    offset: number = 0,
    companyId?: number | null,
  ) {
    const userId = Number(user?.id || 0);
    if (!userId) return [];

    const sellerIds = await this.getSellerUserIds(companyId);
    if (!sellerIds.length) return [];

    const isSalesAdmin = this.isSalesAdminUser(user);
    if (!isSalesAdmin && !sellerIds.includes(userId)) {
      return [];
    }

    return this.prisma.notification.findMany({
      where: {
        ...(isSalesAdmin ? { userId: { in: sellerIds } } : { userId }),
        NOT: { category: 'security' },
        ...this.inboxScope(companyId),
      },
      include: {
        triggerUser: {
          select: {
            id: true,
            nombre: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  private async assertSalesNotificationAccess(
    user: any,
    notificationId: number,
    companyId?: number | null,
  ) {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, ...this.inboxScope(companyId) },
    });
    if (!notification) throw new NotFoundException('Notificación no encontrada');
    if (
      notification.companyId != null &&
      companyId != null &&
      Number(notification.companyId) !== Number(companyId)
    ) {
      throw new NotFoundException('Notificación no encontrada');
    }

    const userId = Number(user?.id || 0);
    const sellerIds = await this.getSellerUserIds(companyId);
    const isSalesAdmin = this.isSalesAdminUser(user);

    if (isSalesAdmin) {
      if (!sellerIds.includes(notification.userId)) {
        throw new ForbiddenException('No puedes gestionar esta notificación de ventas');
      }
      return notification;
    }

    if (notification.userId !== userId || !sellerIds.includes(userId)) {
      throw new ForbiddenException('No puedes gestionar esta notificación de ventas');
    }

    return notification;
  }

  async markSalesNotificationAsRead(user: any, notificationId: number, companyId?: number | null) {
    await this.assertSalesNotificationAccess(user, notificationId, companyId);

    const notification = await this.marcarLeidoYLeer(
      { id: notificationId, ...this.inboxScope(companyId) },
      { isRead: true, readAt: new Date() },
    );

    this.gateway?.notifyUser(notification.userId, {
      event: 'notification:read',
      notificationId,
    });

    return notification;
  }

  async markAllSalesNotificationsAsRead(user: any, companyId?: number | null) {
    const userId = Number(user?.id || 0);
    if (!userId) return { updatedCount: 0 };

    const sellerIds = await this.getSellerUserIds(companyId);
    if (!sellerIds.length) return { updatedCount: 0 };

    const isSalesAdmin = this.isSalesAdminUser(user);
    if (!isSalesAdmin && !sellerIds.includes(userId)) {
      return { updatedCount: 0 };
    }

    const targetUserIds = isSalesAdmin ? sellerIds : [userId];

    const result = await this.prisma.notification.updateMany({
      where: {
        userId: { in: targetUserIds },
        isRead: false,
        ...this.inboxScope(companyId),
      },
      data: { isRead: true, readAt: new Date() },
    });

    targetUserIds.forEach((targetUserId) => {
      this.gateway?.notifyUser(targetUserId, {
        event: 'notifications:read-all',
      });
    });

    return { updatedCount: result.count };
  }

  async deleteSalesNotification(user: any, notificationId: number, companyId?: number | null) {
    await this.assertSalesNotificationAccess(user, notificationId, companyId);
    return this.borrarAviso({ id: notificationId, ...this.inboxScope(companyId) });
  }

  async getUnreadCount(userId: number, companyId?: number | null) {
    return this.prisma.notification.count({
      where: { userId, isRead: false, entrega: { in: ENTREGAS_VISIBLES }, ...this.inboxScope(companyId) },
    });
  }

  async markAsRead(notificationId: number, userId: number, companyId?: number | null) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId, ...this.inboxScope(companyId) },
    });
    if (!existing) throw new NotFoundException('Notificación no encontrada');
    if (
      existing.companyId != null &&
      companyId != null &&
      Number(existing.companyId) !== Number(companyId)
    ) {
      throw new NotFoundException('Notificación no encontrada');
    }

    const healCompanyId =
      existing.companyId == null && companyId != null && Number(companyId) > 0
        ? Number(companyId)
        : undefined;

    // Al marcarlo, un aviso viejo con la empresa vacía queda con la empresa activa (`healCompanyId`).
    const notification = await this.marcarLeidoYLeer(
      { id: notificationId, userId, ...this.inboxScope(companyId) },
      {
        isRead: true,
        readAt: new Date(),
        ...(healCompanyId != null ? { companyId: healCompanyId } : {}),
      },
    );

    this.gateway?.notifyUser(notification.userId, {
      event: 'notification:read',
      notificationId,
    });

    return notification;
  }

  async markAllAsRead(userId: number, companyId?: number | null) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false, ...this.inboxScope(companyId) },
      data: { isRead: true, readAt: new Date() },
    });

    this.gateway?.notifyUser(userId, {
      event: 'notifications:read-all',
    });
  }

  async deleteNotification(notificationId: number, userId: number, companyId?: number | null) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId, ...this.inboxScope(companyId) },
    });
    if (!existing) throw new NotFoundException('Notificación no encontrada');
    if (
      existing.companyId != null &&
      companyId != null &&
      Number(existing.companyId) !== Number(companyId)
    ) {
      throw new NotFoundException('Notificación no encontrada');
    }
    return this.borrarAviso({ id: notificationId, userId, ...this.inboxScope(companyId) });
  }

  /**
   * Push al teléfono sin fila en la campana: mensajes de chat, que ya viven en su conversación.
   */
  async pushOnly(userId: number, payload: PushPayload) {
    if (await this.avisoPermitido(userId, payload)) this.emitPushToSocket(userId, payload);
    return this.pushDispatch.sendToUser(userId, payload);
  }

  /** Perfil › Avisos: categorías apagadas y «No molestar». La campana no se toca, solo el teléfono. */
  private async avisoPermitido(userId: number, payload: PushPayload): Promise<boolean> {
    try {
      return (await this.pushDispatch.permiteAviso?.(userId, payload)) !== false;
    } catch {
      return true;
    }
  }

  /** Mismo aviso por el socket del usuario: la app lo pinta como notificación del sistema. */
  private emitPushToSocket(userId: number, payload: PushPayload) {
    try {
      this.gateway?.notifyUser(userId, {
        event: 'push:show',
        notification: this.pushDispatch.buildPushData(userId, payload),
      });
    } catch {
      /* el socket es un extra; el push sigue su curso */
    }
  }

  /**
   * Crear notificación individual con opciones completas.
   * Push eficiente: canal + collapseKey; dedupe corto; no auto-notif al actor.
   */
  /** Modo «solo el resumen y lo urgente» por persona, guardado 60 s para no consultar en cada aviso. */
  private readonly soloResumenCache = new Map<number, { at: number; activo: boolean }>();

  private async soloResumen(userId: number): Promise<boolean> {
    const previo = this.soloResumenCache.get(userId);
    if (previo && Date.now() - previo.at < 60_000) return previo.activo;
    let activo = false;
    try {
      const pref = await this.prisma.userPreference.findUnique({
        where: { userId_key: { userId, key: PREF_SOLO_RESUMEN } },
        select: { value: true },
      });
      activo = modoResumenActivo(pref?.value);
    } catch {
      activo = false;
    }
    this.soloResumenCache.set(userId, { at: Date.now(), activo });
    return activo;
  }

  /** Cómo se entrega este aviso. Si no se puede contar, se avisa: ante la duda no se esconde nada. */
  private async entregaDe(payload: INotificationPayload): Promise<Entrega> {
    const clase = claseDeAviso(payload);
    if (clase !== 'normal') return clase;
    const ahora = new Date();
    let enviadosHoy = 0;
    if (dentroDeHorarioDeAvisos(ahora)) {
      try {
        enviadosHoy =
          (await this.prisma.notification.count?.({
            where: { userId: payload.userId, entrega: 'push', createdAt: { gte: workDayStart(ahora) } },
          })) ?? 0;
      } catch (error) {
        this.logger.warn(`Sin conteo de avisos: ${error instanceof Error ? error.message : error}`);
      }
    }
    const topeDiario = await this.parametros
      ?.numero('avisos.tope_diario', payload.companyId ?? getRequestCompanyId() ?? null)
      .catch(() => null);
    return entregaDeAvisoNormal({ ahora, enviadosHoy, topeDiario });
  }

  /**
   * Avisos inteligentes (Adam, 11-12-2026): lo que este aviso da por resuelto deja de estar pendiente para todos
   * (`avisos-inteligentes.ts`). Corre aunque el aviso mismo no se genere. Nunca truena al que avisa.
   */
  private async resolverPendientes(payload: INotificationPayload) {
    const tipos = pendientesQueResuelve(payload.type);
    if (!tipos.length || payload.relatedEntityId == null || !payload.entityType) return;
    try {
      const companyId = payload.companyId ?? getRequestCompanyId() ?? undefined;
      const { count } = await this.prisma.notification.deleteMany({
        where: {
          type: { in: tipos as NotificationType[] },
          entityType: payload.entityType,
          relatedEntityId: payload.relatedEntityId,
          ...(companyId != null ? { companyId } : {}),
        },
      });
      if (count && this.gateway) {
        this.gateway.notifyUser(payload.userId, { event: 'notification:resolved', count });
      }
    } catch (error) {
      this.logger.warn(`No se resolvieron avisos pendientes: ${error instanceof Error ? error.message : error}`);
    }
  }

  async createNotification(payload: INotificationPayload) {
    try {
      await this.resolverPendientes(payload);

      if (
        payload.excludeActor !== false &&
        payload.triggerUserId != null &&
        payload.triggerUserId === payload.userId
      ) {
        return null;
      }

      // Lo meramente informativo ya no se genera para nadie (Adam, 11-12-2026): la campanita es solo lo pendiente.
      if (avisoSobra(payload)) return null;

      // Quien eligió «solo el resumen y lo urgente» no recibe los avisos meramente informativos.
      // Solo se consulta la preferencia cuando el aviso es de los informativos.
      if (omitirEnModoResumen(payload) && (await this.soloResumen(payload.userId))) {
        return null;
      }

      const dedupeSeconds = payload.dedupeSeconds === 0 ? 0 : payload.dedupeSeconds ?? 120;
      if (dedupeSeconds > 0 && payload.relatedEntityId != null) {
        const since = new Date(Date.now() - dedupeSeconds * 1000);
        const dup = await this.prisma.notification.findFirst({
          where: {
            userId: payload.userId,
            type: payload.type as NotificationType,
            relatedEntityId: payload.relatedEntityId,
            // Mismo aviso de otra persona (p. ej. dos del equipo entregan a la vez) no es repetido.
            ...(payload.triggerUserId != null ? { triggerUserId: payload.triggerUserId } : {}),
            createdAt: { gte: since },
          },
          select: { id: true },
        });
        if (dup) {
          this.logger.debug(
            `Dedupe skip user=${payload.userId} type=${payload.type} entity=${payload.relatedEntityId}`,
          );
          return dup;
        }
      }

      // Una actividad vencida, un aviso al día por persona (`presupuesto-avisos.ts`).
      if (esVencidaDeActividad(payload) && payload.relatedEntityId != null) {
        const yaHoy = await this.prisma.notification.findFirst({
          where: {
            userId: payload.userId,
            type: payload.type as NotificationType,
            relatedEntityId: payload.relatedEntityId,
            createdAt: { gte: workDayStart(new Date()) },
          },
          select: { id: true },
        });
        if (yaHoy) return yaHoy;
      }
      const entrega = await this.entregaDe(payload);

      const stampedCompanyId =
        payload.companyId ??
        getRequestCompanyId() ??
        undefined;
      const notification = await this.prisma.notification.create({
        data: {
          userId: payload.userId,
          entrega,
          type: payload.type as NotificationType,
          category: payload.category || 'general',
          title: payload.title,
          message: payload.message,
          triggerUserId: payload.triggerUserId,
          relatedEntityId: payload.relatedEntityId,
          entityType: payload.entityType,
          relatedUrl: payload.relatedUrl,
          priority: payload.priority || 'normal',
          companyId: stampedCompanyId,
        },
        include: {
          triggerUser: {
            select: {
              id: true,
              nombre: true,
              email: true,
              avatarUrl: true,
            },
          },
        },
      });

      // Espera al resumen: queda la fila y no suena.
      if (entrega === 'resumen') return notification;

      // Emitir en tiempo real (el recordatorio suena en el teléfono, pero no entra a la bandeja)
      if (this.gateway && entrega !== 'recordatorio') {
        this.gateway.notifyUser(payload.userId, {
          event: 'notification:new',
          notification,
        });
      }

      const channel = payload.channel || channelForCategory(payload.category);
      const collapseKey =
        payload.collapseKey ||
        buildCollapseKey({
          type: String(payload.type),
          entityType: payload.entityType,
          entityId: payload.relatedEntityId,
          userId: payload.userId,
        });

      const push: PushPayload = {
        title: payload.title,
        body: payload.message,
        relatedUrl: payload.relatedUrl,
        priority: payload.priority || 'normal',
        notificationId: notification.id,
        tag: collapseKey,
        channel,
        event: String(payload.type),
        collapseKey,
        entityType: payload.entityType,
        relatedEntityId: payload.relatedEntityId,
        category: payload.category,
        kind: 'event',
        senderId: notification.triggerUser?.id ?? null,
        senderName: notification.triggerUser?.nombre ?? null,
        senderAvatar: notification.triggerUser?.avatarUrl ?? null,
        threadId: collapseKey,
        icon: payload.icon ?? iconForNotification(String(payload.type), payload.category),
        reemplazar: payload.reemplazar,
      };
      if (await this.avisoPermitido(payload.userId, push)) this.emitPushToSocket(payload.userId, push);
      void this.pushDispatch
        .sendToUser(payload.userId, push)
        .catch((err) => this.logger.warn(`Push dispatch: ${err instanceof Error ? err.message : err}`));

      return notification;
    } catch (error) {
      this.logger.error('Error creating notification:', error);
      throw error;
    }
  }

  /**
   * Crear notificación para múltiples usuarios (uso jerárquico)
   */
  async createBulkNotifications(payloads: INotificationPayload[]) {
    const notifications = await Promise.all(
      payloads.map(payload => this.createNotification(payload)),
    );
    return notifications.filter(Boolean);
  }

  /**
   * Obtener notificaciones por categoría
   */
  async getByCategory(
    userId: number,
    category: string,
    limit: number = 20,
    companyId?: number | null,
  ) {
    return this.prisma.notification.findMany({
      where: { userId, category, entrega: { in: ENTREGAS_VISIBLES }, ...this.inboxScope(companyId) },
      include: {
        triggerUser: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Obtener estadísticas de notificaciones
   */
  async getStats(userId: number, companyId?: number | null) {
    const scope = { ...this.inboxScope(companyId), entrega: { in: ENTREGAS_VISIBLES } };
    const total = await this.prisma.notification.count({
      where: { userId, ...scope },
    });

    const unread = await this.prisma.notification.count({
      where: { userId, isRead: false, ...scope },
    });

    const byCategory = await this.prisma.notification.groupBy({
      by: ['category'],
      where: { userId, ...scope },
      _count: { id: true },
    });

    return {
      total,
      unread,
      read: total - unread,
      readRate: total > 0 ? (((total - unread) / total) * 100).toFixed(1) : '0',
      byCategory: byCategory.map(cat => ({
        category: cat.category,
        count: cat._count.id,
      })),
    };
  }

  // ==================== AUTOMATED TASKS ====================

  @Cron('5 10 * * 1-6', { name: 'cotizaciones-por-vencer', timeZone: WORKDAY_TIMEZONE })
  async cronCotizacionesPorVencer() {
    await runScheduledJob('cotizaciones-por-vencer', this.logger, () => this.checkQuoteExpiration());
  }

  /**
   * Check for expiring quotes every hour
   * Notifies salespeople when quotes are expiring soon (within 3 days)
   */
  async checkQuoteExpiration() {
    try {
      const now = new Date();
      const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

      // Find quotes expiring within 3 days that haven't been signed
      const expiringQuotes = await this.prisma.cotizacion.findMany({
        where: {
          validUntil: {
            gte: now,
            lte: threeDaysFromNow,
          },
          status: 'SENT', // Not yet signed
        },
        include: {
          createdBy: true,
          salesQuotes: {
            include: { opportunity: { include: { owner: true } } },
          },
        },
      });

      for (const quote of expiringQuotes) {
        const daysUntilExpiry = Math.ceil(
          (quote.validUntil!.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
        );

        if (daysUntilExpiry <= 3 && daysUntilExpiry > 0) {
          // Notify the creator
          if (quote.createdById) {
            await this.createNotification({
              userId: quote.createdById,
              type: 'QUOTE_EXPIRING',
              category: 'quotes',
              title: `Cotización por expirar - ${quote.quoteNumber}`,
              message: `La cotización ${quote.quoteNumber} para ${quote.clientCompany || quote.clientName || 'cliente'} expirará en ${contarEs(daysUntilExpiry, 'día')}.`,
              relatedEntityId: quote.id,
              entityType: 'Cotizacion',
              relatedUrl: appUrls.erpCotizaciones(quote.id),
              // Se repetía cada hora durante tres días (Programa Velocidad Core).
              dedupeSeconds: AVISO_POR_VENCER_SEGUNDOS,
            });
            // Solo a quien la hizo (Adam, 11-12-2026: «le mandas notificación solo a la persona encargada de esa
            // cotización… no 1000 notificaciones a medio mundo»). Antes iba también a su jefe y al dueño de la oportunidad.
          }
        }
      }

      this.logger.debug(`Checked ${expiringQuotes.length} expiring quotes`);
    } catch (error) {
      this.logger.error('Error checking quote expiration:', error);
      // Se relanza para que el latido de la tarea marque el fallo y no un «ok» falso.
      throw error;
    }
  }

  @Cron('0 */30 * * * *', { name: 'cotizaciones-borrador-vencidas' }) // Every 30 minutes
  async cronCotizacionesBorradorVencidas() {
    await runScheduledJob('cotizaciones-borrador-vencidas', this.logger, () => this.checkExpiredQuotes());
  }

  /**
   * Check for expired quotes every 30 minutes
   */
  async checkExpiredQuotes() {
    try {
      const now = new Date();

      // Find quotes that have expired and not been signed
      const expiredQuotes = await this.prisma.cotizacion.findMany({
        where: {
          validUntil: {
            lt: workDateColumn(now),
          },
          // La enviada la vence y la avisa `marcarVencidas`; aquí, solo la que venció sin salir.
          status: 'DRAFT',
          deletedAt: null,
        },
        include: {
          createdBy: true,
          salesQuotes: {
            include: { opportunity: { include: { owner: true } } },
          },
        },
      });

      // Una sola consulta para saber cuáles ya se avisaron (antes, una por cotización cada 30 min).
      const yaAvisadas = new Set(
        expiredQuotes.length
          ? (
              await this.prisma.notification.findMany({
                where: {
                  relatedEntityId: { in: expiredQuotes.map((q) => q.id) },
                  type: 'QUOTE_EXPIRED',
                  entityType: 'Cotizacion',
                },
                select: { relatedEntityId: true },
              })
            ).map((n) => n.relatedEntityId)
          : [],
      );

      for (const quote of expiredQuotes) {
        // Don't send duplicate
        if (yaAvisadas.has(quote.id)) continue;

        // Solo a quien la hizo (Adam, 11-12-2026). Se quita sola al enviarla (`avisos-inteligentes.ts`).
        if (quote.createdById) {
          await this.createNotification({
            userId: quote.createdById,
            type: 'QUOTE_EXPIRED',
            category: 'quotes',
            title: `Tu cotización ${quote.quoteNumber} venció sin enviarse`,
            message: `${quote.clientCompany || quote.clientName || 'El cliente'} no la ha recibido. Actualiza la vigencia y envíala, o descártala.`,
            relatedEntityId: quote.id,
            entityType: 'Cotizacion',
            relatedUrl: appUrls.erpCotizaciones(quote.id),
          });
        }
      }

      this.logger.debug(`Checked ${expiredQuotes.length} expired quotes`);
    } catch (error) {
      this.logger.error('Error checking expired quotes:', error);
      throw error;
    }
  }

  /**
   * Notification helper for quote signing
   */
  async notifyQuoteSigned(quoteId: number, clientName: string, signerEmail: string) {
    try {
      const quote = await this.prisma.cotizacion.findUnique({
        where: { id: quoteId },
        include: {
          createdBy: true,
          salesQuotes: {
            include: { opportunity: { include: { owner: true } } },
          },
        },
      });

      if (!quote) return;

      const quoteUrl = appUrls.erpCotizaciones(quote.id);

      if (quote.createdById) {
        await this.createNotification({
          userId: quote.createdById,
          type: 'QUOTE_SIGNED',
          category: 'quotes',
          title: `Cotización firmada - ${quote.quoteNumber}`,
          message: `${clientName} (${signerEmail}) ha firmado la cotización ${quote.quoteNumber}.`,
          relatedEntityId: quote.id,
          entityType: 'Cotizacion',
          relatedUrl: quoteUrl,
        });
      }

      for (const sq of quote.salesQuotes) {
        if (sq.opportunity?.ownerId && sq.opportunity.ownerId !== quote.createdById) {
          await this.createNotification({
            userId: sq.opportunity.ownerId,
            type: 'QUOTE_SIGNED',
            category: 'quotes',
            title: `Cotización firmada - ${quote.quoteNumber}`,
            message: `${clientName} ha firmado la cotización ${quote.quoteNumber}.`,
            relatedEntityId: quote.id,
            entityType: 'Cotizacion',
            relatedUrl: appUrls.erpCotizaciones(quote.id),
          });
        }
      }
    } catch (error) {
      this.logger.error('Error notifying quote signed:', error);
    }
  }

  async notifyCtOrderDraftReady(quoteId: number, quoteNumber: string) {
    try {
      const quote = await this.prisma.cotizacion.findUnique({
        where: { id: quoteId },
        select: { createdById: true },
      });
      if (!quote?.createdById) return;
      await this.createNotification({
        userId: quote.createdById,
        type: 'CT_ORDER_DRAFT',
        category: 'quotes',
        title: `Pedido CT — ${quoteNumber}`,
        message:
          'El cliente aprobó la cotización. Revisa el borrador de pedido a CT Online y confirma envío.',
        relatedEntityId: quoteId,
        entityType: 'Cotizacion',
        relatedUrl: appUrls.erpCotizaciones(quoteId),
      });
    } catch (error) {
      this.logger.error('Error notifying CT draft:', error);
    }
  }

  /**
   * Notification helper for order creation
   */
  async notifyOrderCreated(projectId: number, orderId: string) {
    try {
      const order = await this.prisma.salesProjectOrder.findFirst({
        where: { projectId },
        include: {
          project: {
            include: {
              opportunity: { include: { owner: true } },
            },
          },
          createdBy: true,
        },
      });

      if (!order || !order.project.opportunity) return;

      const ownerId = order.project.opportunity.ownerId;

      if (ownerId) {
        await this.createNotification({
          userId: ownerId,
          type: 'ORDER_CREATED',
          category: 'orders',
          title: `Nueva orden creada - ${orderId}`,
          message: `Se ha creado la orden ${orderId} para el proyecto "${order.project.name}".`,
          relatedEntityId: projectId,
          entityType: 'SalesProject',
          relatedUrl: appUrls.erpProyectos(projectId),
        });
      }
    } catch (error) {
      this.logger.error('Error notifying order created:', error);
    }
  }

  /**
   * Notification helper for viatico approval
   */
  async notifyViaticApproved(viaticId: number, userName: string, amount: number) {
    try {
      const viatico = await this.prisma.viatico.findUnique({
        where: { id: viaticId },
        include: { User: true },
      });

      if (!viatico) return;

      // Notify the user whose viatico was approved
      await this.createNotification({
        userId: viatico.usuarioId,
        type: 'VIATICO_APPROVED',
        category: 'viatics',
        title: 'Viático aprobado',
        message: `Tu viático de $${amount.toLocaleString('es-MX')} ha sido aprobado.`,
        relatedEntityId: viaticId,
        entityType: 'Viatico',
        relatedUrl: `/erp/finance/viatics?highlight=${viaticId}`,
      });
    } catch (error) {
      this.logger.error('Error notifying viatico approved:', error);
    }
  }

  /**
   * Notification helper for viatico rejection
   */
  async notifyViaticRejected(viaticId: number, reason?: string) {
    try {
      const viatico = await this.prisma.viatico.findUnique({
        where: { id: viaticId },
        include: { User: true },
      });

      if (!viatico) return;

      await this.createNotification({
        userId: viatico.usuarioId,
        type: 'VIATICO_REJECTED',
        category: 'viatics',
        title: 'Viático rechazado',
        message: reason || 'Tu viático ha sido rechazado. Contacta a tu supervisor para más información.',
        relatedEntityId: viaticId,
        entityType: 'Viatico',
        relatedUrl: `/erp/finance/viatics?highlight=${viaticId}`,
      });
    } catch (error) {
      this.logger.error('Error notifying viatico rejected:', error);
    }
  }
}
