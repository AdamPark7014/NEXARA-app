import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { workDayEnd, workDayStart } from '../common/time/workday.js';

@Injectable()
export class CrmActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
  ) {}

  async create(
    dto: {
      activityType?: string;
      subject: string;
      description?: string;
      dueDate: string;
      leadId?: number;
      opportunityId?: number;
      tenderId?: number;
      ownerId?: number;
      remindAt?: string;
      createdById?: number;
    },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (!dto.leadId && !dto.opportunityId && !dto.tenderId) {
      throw new BadRequestException('Una actividad CRM debe asociarse a un lead, oportunidad o licitación');
    }
    return this.prisma.crmActivity.create({
      data: {
        activityType: (dto.activityType as any) || 'TASK',
        subject: dto.subject.trim(),
        description: dto.description?.trim() || null,
        dueDate: new Date(dto.dueDate),
        remindAt: dto.remindAt ? new Date(dto.remindAt) : null,
        leadId: dto.leadId ?? null,
        opportunityId: dto.opportunityId ?? null,
        tenderId: dto.tenderId ?? null,
        ownerId: dto.ownerId ?? null,
        createdById: dto.createdById ?? null,
        companyId: tenantId,
      },
      include: {
        owner: { select: { id: true, nombre: true, avatarUrl: true } },
        lead: { select: { id: true, name: true, company: true } },
        opportunity: { select: { id: true, title: true, stage: true } },
        tender: { select: { id: true, tenderNumber: true, title: true } },
      },
    });
  }

  async list(
    filters?: {
      ownerId?: number;
      status?: string;
      activityType?: string;
      leadId?: number;
      opportunityId?: number;
      tenderId?: number;
      from?: string;
      to?: string;
      overdue?: boolean;
    },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };
    if (filters?.ownerId) where.ownerId = filters.ownerId;
    if (filters?.status) where.status = filters.status;
    if (filters?.activityType) where.activityType = filters.activityType;
    if (filters?.leadId) where.leadId = filters.leadId;
    if (filters?.opportunityId) where.opportunityId = filters.opportunityId;
    if (filters?.tenderId) where.tenderId = filters.tenderId;
    if (filters?.from || filters?.to) {
      where.dueDate = {};
      if (filters.from) where.dueDate.gte = new Date(filters.from);
      if (filters.to) where.dueDate.lte = new Date(filters.to);
    }
    if (filters?.overdue) {
      where.status = 'PENDING';
      where.dueDate = { lt: new Date() };
    }
    return this.prisma.crmActivity.findMany({
      where,
      include: {
        owner: { select: { id: true, nombre: true, avatarUrl: true } },
        lead: { select: { id: true, name: true, company: true } },
        opportunity: { select: { id: true, title: true, stage: true, value: true } },
        tender: { select: { id: true, tenderNumber: true, title: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
  }

  async complete(id: number, outcome?: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.crmActivity.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Actividad CRM');
    return this.prisma.crmActivity.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        outcome: outcome?.trim() || null,
      },
    });
  }

  async update(id: number, dto: any, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.crmActivity.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Actividad CRM');
    const { companyId: _omit, ...rest } = dto || {};
    const data: any = { ...rest };
    if (dto.dueDate) data.dueDate = new Date(dto.dueDate);
    if (dto.remindAt) data.remindAt = new Date(dto.remindAt);
    if (dto.completedAt) data.completedAt = new Date(dto.completedAt);
    return this.prisma.crmActivity.update({ where: { id }, data });
  }

  async remove(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.crmActivity.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Actividad CRM');
    return this.prisma.crmActivity.delete({ where: { id } });
  }

  async getMyAgenda(ownerId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const scope = companyWhere(tenantId);
    const now = new Date();
    const next7 = new Date(now.getTime() + 7 * 86400000);
    // «Hoy» es el día de la empresa: con el reloj del servidor, de las 18:00 en adelante eran los de mañana.
    const hoyEmpieza = workDayStart(now);
    const mananaEmpieza = new Date(workDayEnd(now).getTime() + 1);
    const [pendingToday, overdue, upcoming, recentlyCompleted, totalsByType] = await Promise.all([
      this.prisma.crmActivity.findMany({
        where: {
          ...scope,
          ownerId,
          status: 'PENDING',
          dueDate: {
            gte: hoyEmpieza,
            lt: mananaEmpieza,
          },
        },
        include: {
          lead: { select: { id: true, name: true, company: true } },
          opportunity: { select: { id: true, title: true } },
          tender: { select: { id: true, tenderNumber: true } },
        },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.crmActivity.findMany({
        where: { ...scope, ownerId, status: 'PENDING', dueDate: { lt: now } },
        include: {
          lead: { select: { id: true, name: true } },
          opportunity: { select: { id: true, title: true } },
          tender: { select: { id: true, tenderNumber: true } },
        },
        orderBy: { dueDate: 'asc' },
        take: 20,
      }),
      this.prisma.crmActivity.findMany({
        where: { ...scope, ownerId, status: 'PENDING', dueDate: { gte: now, lte: next7 } },
        include: {
          lead: { select: { id: true, name: true } },
          opportunity: { select: { id: true, title: true } },
          tender: { select: { id: true, tenderNumber: true } },
        },
        orderBy: { dueDate: 'asc' },
        take: 30,
      }),
      this.prisma.crmActivity.findMany({
        where: { ...scope, ownerId, status: 'COMPLETED' },
        include: {
          opportunity: { select: { id: true, title: true } },
        },
        orderBy: { completedAt: 'desc' },
        take: 10,
      }),
      this.prisma.crmActivity.groupBy({
        by: ['activityType'],
        where: { ...scope, ownerId, status: 'PENDING' },
        _count: { _all: true },
      }),
    ]);

    return {
      pendingToday,
      overdue,
      upcoming,
      recentlyCompleted,
      countersByType: totalsByType.map((g: any) => ({ type: g.activityType, count: g._count._all })),
    };
  }
}
