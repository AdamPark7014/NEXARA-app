import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ActivitiesService } from '../activities/activities.service.js';
import { isNonEmployeeEmail } from '../common/platform-accounts.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { nombreCorto } from '../notifications/notification-push-meta.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Pedirle una actividad a un compañero.
 * Cualquier persona de la empresa puede pedirle a cualquier otra: no se recorta por
 * organigrama ni por rango (Adam, 22-09-2026). Independiente de
 * `me/activities/:id/rechazar` (esa ruta sigue en 403 para OT del jefe).
 */
export type PeerViewer = { id: number; email?: string | null };

const USER_SELECT = {
  id: true,
  nombre: true,
  email: true,
  avatarUrl: true,
  puesto: true,
  roleKey: true,
} as const;

const DETAIL_INCLUDE = {
  fromUser: { select: USER_SELECT },
  toUser: { select: USER_SELECT },
  activity: { select: { id: true, anNumber: true, titulo: true, deletedAt: true } },
} as const;

/** La solicitud sigue; el folio de una actividad borrada no se muestra ni se enlaza. */
function sinActividadBorrada<T extends { activity: { deletedAt: Date | null } | null }>(row: T) {
  if (!row.activity || row.activity.deletedAt) {
    return { ...row, activity: null };
  }
  const { deletedAt: _omit, ...activity } = row.activity;
  return { ...row, activity };
}

@Injectable()
export class PeerRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivitiesService,
    @Optional() private readonly avisos?: NotificationHierarchyService,
  ) {}

  private requireCompany(companyId: number | null): number {
    if (companyId == null) {
      throw new BadRequestException('Se requiere empresa activa');
    }
    return companyId;
  }

  /**
   * A quién le puedo pedir una actividad: **todo** el personal activo de la empresa,
   * menos yo y menos las cuentas de plataforma. A propósito no se usa la pizarra
   * (`me/board`): esa recorta por organigrama y dejaba el selector casi vacío.
   */
  async listCandidates(viewer: PeerViewer, companyId: number | null) {
    const cid = this.requireCompany(companyId);
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        id: { not: viewer.id },
        companyMemberships: { some: { companyId: cid } },
      },
      select: USER_SELECT,
      orderBy: { nombre: 'asc' },
    });
    return users.filter((u) => !isNonEmployeeEmail(u.email));
  }

  async listMine(viewer: PeerViewer, companyId: number | null) {
    const cid = this.requireCompany(companyId);
    const [sent, received] = await Promise.all([
      this.prisma.activityPeerRequest.findMany({
        where: { fromUserId: viewer.id, companyId: cid },
        include: DETAIL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.activityPeerRequest.findMany({
        where: { toUserId: viewer.id, companyId: cid },
        include: DETAIL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    return { sent: sent.map(sinActividadBorrada), received: received.map(sinActividadBorrada) };
  }

  async create(
    viewer: PeerViewer,
    companyId: number | null,
    body: { toUserId?: number; title?: string; description?: string },
  ) {
    const cid = this.requireCompany(companyId);
    const title = String(body?.title ?? '').trim();
    if (!title) throw new BadRequestException('El título es obligatorio');
    if (title.length > 200) throw new BadRequestException('El título admite máximo 200 caracteres');

    const toUserId = Number(body?.toUserId);
    if (!Number.isFinite(toUserId) || toUserId <= 0) {
      throw new BadRequestException('Destinatario inválido');
    }
    if (toUserId === viewer.id) {
      throw new BadRequestException('No puedes enviarte una solicitud a ti mismo');
    }

    const [fromUser, toUser] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: viewer.id },
        select: USER_SELECT,
      }),
      // El destinatario tiene que ser de esta empresa (el mismo padrón de `listCandidates`): una persona de otra
      // empresa responde igual que una que no existe, sin dar su nombre ni su correo.
      this.prisma.user.findFirst({
        where: { id: toUserId, companyMemberships: { some: { companyId: cid } } },
        select: { ...USER_SELECT, isActive: true },
      }),
    ]);
    if (!fromUser || !toUser || toUser.isActive === false) {
      throw new NotFoundException('No encontramos a esa persona');
    }

    const created = await this.prisma.activityPeerRequest.create({
      data: {
        fromUserId: viewer.id,
        toUserId,
        title,
        description: body?.description?.trim() || null,
        companyId: cid,
        status: 'PENDING',
      },
      include: DETAIL_INCLUDE,
    });
    // La petición solo se veía si el compañero abría la app por su cuenta.
    void this.avisos
      ?.pedirDecision([toUserId], {
        title: `${nombreCorto(created.fromUser?.nombre) || 'Un compañero'} te pide algo`,
        message: title,
        category: 'activities',
        entityType: 'ActivityPeerRequest',
        relatedEntityId: created.id,
        relatedUrl: '/erp/pizarra?vista=solicitudes',
        companyId: cid,
        triggerUserId: viewer.id,
      })
      .catch(() => undefined);
    return sinActividadBorrada(created);
  }

  async accept(viewer: PeerViewer, companyId: number | null, id: number) {
    const cid = this.requireCompany(companyId);
    const request = await this.prisma.activityPeerRequest.findFirst({
      where: { id, companyId: cid, toUserId: viewer.id, status: 'PENDING' },
      include: DETAIL_INCLUDE,
    });
    if (!request) throw new NotFoundException('Solicitud no encontrada o ya resuelta');

    // Primero se aparta y luego se crea: con dos toques seguidos, o si la cancelan en ese momento, no salen dos actividades.
    const apartada = await this.prisma.activityPeerRequest.updateMany({ where: { id: request.id, status: 'PENDING' }, data: { status: 'ACCEPTED' } });
    if (apartada.count === 0) throw new NotFoundException('Solicitud no encontrada o ya resuelta');
    const activity = await this.activities
      .create(
        {
          titulo: request.title,
          descripcion: request.description ?? undefined,
          responsableId: viewer.id,
          creadoPorId: request.fromUserId,
          assignmentCharge: 'ejecucion',
          coreKind: 'tarea',
          prioridad: 'MEDIA',
        },
        cid,
        { aceptada: true },
      )
      .catch(async (error) => {
        // No se pudo crear: la solicitud vuelve a esperar respuesta.
        await this.prisma.activityPeerRequest.updateMany({ where: { id: request.id, activityId: null }, data: { status: 'PENDING' } });
        throw error;
      });

    const updated = await this.prisma.activityPeerRequest.update({
      where: { id: request.id },
      data: { status: 'ACCEPTED', activityId: activity.id },
      include: DETAIL_INCLUDE,
    });
    void this.avisos?.decisionTomada('ActivityPeerRequest', request.id, cid);
    return sinActividadBorrada(updated);
  }

  /** Quien la mandó se equivocó de persona o ya no la necesita: se quita mientras nadie la conteste. */
  async cancelar(viewer: PeerViewer, companyId: number | null, id: number) {
    const cid = this.requireCompany(companyId);
    const quitada = await this.prisma.activityPeerRequest.deleteMany({ where: { id, companyId: cid, fromUserId: viewer.id, status: 'PENDING' } });
    if (quitada.count === 0) throw new NotFoundException('Ya la contestaron o ya no existe');
    void this.avisos?.decisionTomada('ActivityPeerRequest', id, cid);
    return { ok: true };
  }

  async reject(viewer: PeerViewer, companyId: number | null, id: number, reason?: string) {
    const cid = this.requireCompany(companyId);
    const rejectReason = String(reason ?? '').trim();
    if (rejectReason.length < 3) {
      throw new BadRequestException('Indica el motivo del rechazo (mínimo 3 caracteres)');
    }

    const request = await this.prisma.activityPeerRequest.findFirst({
      where: { id, companyId: cid, toUserId: viewer.id, status: 'PENDING' },
    });
    if (!request) throw new NotFoundException('Solicitud no encontrada o ya resuelta');

    const rechazada = await this.prisma.activityPeerRequest.updateMany({ where: { id: request.id, status: 'PENDING' }, data: { status: 'REJECTED', rejectReason: rejectReason.slice(0, 500) } });
    if (rechazada.count === 0) throw new NotFoundException('Solicitud no encontrada o ya resuelta');
    const updated = await this.prisma.activityPeerRequest.findUniqueOrThrow({ where: { id: request.id }, include: DETAIL_INCLUDE });
    void this.avisos?.decisionTomada('ActivityPeerRequest', request.id, cid);
    return sinActividadBorrada(updated);
  }
}
