import { Body, Controller, Get, Patch, Post, Put, UseGuards, UploadedFiles, UseInterceptors, BadRequestException, Query } from '@nestjs/common';
import { Param, ParseIntPipe, Res } from '@nestjs/common';
import { FilesInterceptor } from '../common/files/interceptores-subida.js';
import { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { BranchPortalGuard } from './branch-portal.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { InventoriesService } from '../inventories/inventories.service.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { ServiceClientsService } from '../service-clients/service-clients.service.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { isFinishedStatus, ACTIVITY_STATUS } from '../activities/activity-status.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { parseWorkDate, parseWorkDateEnd } from '../common/time/workday.js';
import { PERSONA_PORTAL } from '../activities/persona-actividad.js';

@Controller('branch-portal')
@UseGuards(BranchPortalGuard)
export class BranchPortalController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoriesService: InventoriesService,
    private readonly activitiesService: ActivitiesService,
    private readonly serviceClientsService: ServiceClientsService,
    private readonly notificationHierarchy: NotificationHierarchyService,
  ) {}

  private async resolveClientCompanyId(clientId: number): Promise<number | null> {
    const client = await this.prisma.serviceClient.findUnique({
      where: { id: clientId },
      select: { companyId: true },
    });
    return client?.companyId ?? null;
  }

  private async branchTicketScope(user: any): Promise<{ name?: string | null; branchNumber?: string | null; scope: any[] }> {
    const branch = await this.prisma['serviceClientBranch'].findFirst({
      where: { id: user.branchId, clientId: user.clientId },
      select: { name: true, branchNumber: true },
    });
    const scope: any[] = [{ clientTicketRequest: { is: { branchId: user.branchId } } }];
    if (branch?.branchNumber) scope.push({ branchNumber: branch.branchNumber });
    if (branch?.name) scope.push({ branchName: branch.name });
    return { name: branch?.name, branchNumber: branch?.branchNumber, scope };
  }

  private async findBranchTicket(user: any, id: number, select?: Record<string, boolean>) {
    const { scope } = await this.branchTicketScope(user);
    return this.prisma['activity'].findFirst({
      where: {
        id,
        clientId: user.clientId,
        OR: scope,
      },
      ...(select ? { select } : {}),
    });
  }

  @Get('profile')
  async profile(@CurrentUser() user: any) {
    const branch = await this.prisma['serviceClientBranch'].findFirst({
      where: { id: user.branchId, clientId: user.clientId },
      include: { client: true },
    });

    if (!branch) return null;
    if (branch.logoUrl || branch.client?.logoUrl) {
      return {
        ...branch,
        logoUrl: branch.logoUrl || branch.client?.logoUrl || null,
      };
    }

    return branch;
  }

  @Get('projects')
  async projects(@CurrentUser() user: any) {
    const branch = await this.prisma['serviceClientBranch'].findFirst({
      where: { id: user.branchId, clientId: user.clientId },
      select: { name: true, branchNumber: true },
    });

    const projects = await this.prisma['operationalProject'].findMany({
      where: {
        clientId: user.clientId,
        deletedAt: null,
        status: { in: ['ACTIVE', 'ON_HOLD'] },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        engineers: { include: { engineer: { select: { id: true, nombre: true } } } },
      },
    });

    const projectIds = projects.map((p: any) => p.id);
    const activities = projectIds.length
      ? await this.prisma['activity'].findMany({
          where: { projectId: { in: projectIds }, clientId: user.clientId, deletedAt: null },
          select: { id: true, projectId: true, estatus: true, branchName: true, branchNumber: true },
        })
      : [];

    return projects.map((project: any) => {
      const branchActs = activities.filter(
        (a: any) =>
          a.projectId === project.id &&
          (a.branchName === branch?.name || a.branchNumber === branch?.branchNumber || (!a.branchName && !a.branchNumber)),
      );
      const total = branchActs.length;
      const completed = branchActs.filter((a: any) =>
        /finaliz|complet|cerrad/i.test(String(a.estatus || '')),
      ).length;
      return {
        id: project.id,
        title: project.title,
        status: project.status,
        projectType: project.projectType,
        scopeSummary: project.scopeSummary,
        siteCount: project.siteCount,
        startDate: project.startDate,
        endDate: project.endDate,
        engineers: project.engineers.map((e: any) => e.engineer),
        activityCount: total,
        completedActivities: completed,
        progressPercent: total ? Math.round((completed / total) * 100) : 0,
      };
    });
  }

  @Get('requests')
  async requests(@CurrentUser() user: any) {
    const requests = await this.prisma['clientTicketRequest'].findMany({
      where: { branchId: user.branchId, clientId: user.clientId },
      include: { activity: { select: { estatus: true } } },
      orderBy: { createdAt: 'desc' },
    });

    const isClosedActivityStatus = (status?: string | null) => {
      const value = String(status || '').toUpperCase();
      return (
        value.includes('FINAL') ||
        value.includes('CERR') ||
        value.includes('COMPLET') ||
        value.includes('APROBAD')
      );
    };

    const toCloseIds = requests
      .filter((request: any) => request.status !== 'CLOSED' && request.activityId && isClosedActivityStatus(request.activity?.estatus))
      .map((request: any) => request.id);

    if (toCloseIds.length) {
      await this.prisma['clientTicketRequest'].updateMany({
        where: { id: { in: toCloseIds } },
        data: { status: 'CLOSED' },
      });
    }

    return requests.map((request: any) => {
      if (toCloseIds.includes(request.id)) {
        return { ...request, status: 'CLOSED' };
      }
      return request;
    });
  }

  @Get('tickets')
  async tickets(
    @CurrentUser() user: any,
    @Query('start') start?: string,
    @Query('end') end?: string,
  ) {
    const branch = await this.prisma['serviceClientBranch'].findFirst({
      where: { id: user.branchId, clientId: user.clientId },
      select: { name: true, branchNumber: true },
    });

    const branchScope: any[] = [
      { clientTicketRequest: { is: { branchId: user.branchId } } },
    ];

    if (branch?.branchNumber) {
      branchScope.push({ branchNumber: branch.branchNumber });
    }

    if (branch?.name) {
      branchScope.push({ branchName: branch.name });
    }

    const where: any = {
      clientId: user.clientId,
      OR: branchScope,
    };

    if (start || end) {
      const dateFilter: any = {};
      if (start) {
        const startDate = new Date(start);
        if (!Number.isNaN(startDate.getTime())) {
          dateFilter.gte = startDate;
        }
      }
      if (end) {
        const endDate = new Date(end);
        if (!Number.isNaN(endDate.getTime())) {
          dateFilter.lte = endDate;
        }
      }
      if (Object.keys(dateFilter).length > 0) {
        where.fechaAsignacion = dateFilter;
      }
    }

    return this.prisma['activity'].findMany({
      where,
      include: { responsable: PERSONA_PORTAL, evidencias: true, serviceSheet: true, activityEvidences: true },
      orderBy: { fechaAsignacion: 'desc' },
    });
  }

  @Get('tickets/:id')
  async ticket(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number) {
    const branch = await this.prisma['serviceClientBranch'].findFirst({
      where: { id: user.branchId, clientId: user.clientId },
      select: { name: true, branchNumber: true },
    });

    const branchScope: any[] = [
      { clientTicketRequest: { is: { branchId: user.branchId } } },
    ];

    if (branch?.branchNumber) {
      branchScope.push({ branchNumber: branch.branchNumber });
    }

    if (branch?.name) {
      branchScope.push({ branchName: branch.name });
    }

    return this.prisma['activity'].findFirst({
      where: {
        id,
        clientId: user.clientId,
        OR: branchScope,
      },
      include: { responsable: PERSONA_PORTAL, evidencias: true, serviceSheet: true, activityEvidences: true },
    });
  }

  /**
   * Comentario de sucursal sobre una OT (Activity).
   * Se appende a comentariosFeedback y notifica al responsable.
   */
  @Post('tickets/:id/comments')
  async ticketComment(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { body?: string },
  ) {
    const text = String(body?.body || '').trim();
    if (text.length < 2) throw new BadRequestException('Comentario demasiado corto');
    if (text.length > 2000) throw new BadRequestException('Comentario demasiado largo');

    const activity = await this.findBranchTicket(user, id, {
      id: true,
      anNumber: true,
      titulo: true,
      responsableId: true,
      comentariosFeedback: true,
      companyId: true,
    });
    if (!activity) throw new BadRequestException('Ticket no encontrado');

    const stamp = new Date().toISOString();
    const line = `[SUCURSAL ${stamp}] ${text}`;
    const prev = activity.comentariosFeedback?.trim() || '';
    const next = prev ? `${prev}\n${line}` : line;

    const updated = await this.prisma['activity'].update({
      where: { id },
      data: { comentariosFeedback: next.slice(0, 8000) },
      select: { id: true, comentariosFeedback: true },
    });

    void this.notificationHierarchy
      .notifyPortalTicketComment({
        activityId: activity.id,
        anNumber: activity.anNumber,
        message: text,
        responsableId: activity.responsableId,
        companyId: activity.companyId,
      })
      .catch(() => undefined);

    return {
      ok: true,
      id: updated.id,
      comentariosFeedback: updated.comentariosFeedback,
      comment: { at: stamp, body: text, author: 'branch' },
    };
  }

  /**
   * Acciones seguras de sucursal sobre la OT.
   * CONFIRM_RESOLVED | REQUEST_REOPEN | ACK
   */
  @Patch('tickets/:id/status')
  async ticketBranchStatus(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { action?: string; note?: string },
  ) {
    const action = String(body?.action || '').toUpperCase();
    if (!['CONFIRM_RESOLVED', 'REQUEST_REOPEN', 'ACK'].includes(action)) {
      throw new BadRequestException('Acción inválida');
    }

    const activity = await this.findBranchTicket(user, id);
    if (!activity) throw new BadRequestException('Ticket no encontrado');

    const note = String(body?.note || '').trim();
    const stamp = new Date().toISOString();

    if (action === 'ACK') {
      void this.notificationHierarchy
        .notifyPortalTicketClientAction({
          action: 'ACK',
          activityId: activity.id,
          anNumber: activity.anNumber,
          title: activity.titulo,
          note,
          responsableId: activity.responsableId,
          companyId: activity.companyId,
        })
        .catch(() => undefined);
      return { ok: true, action, estatus: activity.estatus };
    }

    if (action === 'CONFIRM_RESOLVED') {
      if (!isFinishedStatus(activity.estatus)) {
        throw new BadRequestException('Solo puedes confirmar OT finalizadas');
      }
      const line = `[SUCURSAL ${stamp}] CONFIRMÓ resolución${note ? `: ${note}` : ''}`;
      const prev = activity.comentariosFeedback?.trim() || '';
      await this.prisma['activity'].update({
        where: { id },
        data: {
          clientSurveyCompletedAt: activity.clientSurveyCompletedAt ?? new Date(),
          comentariosFeedback: (prev ? `${prev}\n${line}` : line).slice(0, 8000),
        },
      });
      void this.notificationHierarchy
        .notifyPortalTicketClientAction({
          action: 'CONFIRM_RESOLVED',
          activityId: activity.id,
          anNumber: activity.anNumber,
          title: activity.titulo,
          note,
          responsableId: activity.responsableId,
          companyId: activity.companyId,
        })
        .catch(() => undefined);
      return { ok: true, action, estatus: activity.estatus };
    }

    if (!isFinishedStatus(activity.estatus)) {
      throw new BadRequestException('Solo puedes reabrir OT finalizadas');
    }
    const line = `[SUCURSAL ${stamp}] SOLICITÓ reapertura${note ? `: ${note}` : ''}`;
    const prev = activity.comentariosFeedback?.trim() || '';
    const updated = await this.prisma['activity'].update({
      where: { id },
      data: {
        estatus: ACTIVITY_STATUS.EN_PROCESO,
        fechaFinalizacion: null,
        comentariosFeedback: (prev ? `${prev}\n${line}` : line).slice(0, 8000),
      },
    });
    void this.notificationHierarchy
      .notifyPortalTicketClientAction({
        action: 'REQUEST_REOPEN',
        activityId: activity.id,
        anNumber: activity.anNumber,
        title: activity.titulo,
        note,
        responsableId: activity.responsableId,
        companyId: activity.companyId,
      })
      .catch(() => undefined);
    return { ok: true, action, estatus: updated.estatus };
  }

  @Get('tickets/:id/report')
  async ticketReport(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const branch = await this.prisma['serviceClientBranch'].findFirst({
      where: { id: user.branchId, clientId: user.clientId },
      select: { name: true, branchNumber: true },
    });

    const branchScope: any[] = [
      { clientTicketRequest: { is: { branchId: user.branchId } } },
    ];

    if (branch?.branchNumber) {
      branchScope.push({ branchNumber: branch.branchNumber });
    }

    if (branch?.name) {
      branchScope.push({ branchName: branch.name });
    }

    const activity = await this.prisma['activity'].findFirst({
      where: {
        id,
        clientId: user.clientId,
        OR: branchScope,
      },
      select: { id: true, companyId: true },
    });
    if (!activity) {
      return res.status(404).send('Ticket no encontrado');
    }

    // Con la empresa de la actividad: sin ella el generador no la encuentra y el reporte no bajaba.
    const result = await this.activitiesService.generateTicketReport(activity.id, activity.companyId);
    if (!result) {
      return res.status(404).send('Ticket no encontrado');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=reporte-ticket-${id}.pdf`);
    return res.send(result.pdf);
  }

  @Get('report')
  async report(
    @CurrentUser() user: any,
    @Res() res: Response,
    @Query('start') start?: string,
    @Query('end') end?: string,
  ) {
    const range = start && end ? { start: new Date(start), end: new Date(end) } : undefined;
    const companyId = await this.resolveClientCompanyId(user.clientId);
    const { pdf } = await this.serviceClientsService.generateBranchReport(
      user.clientId,
      user.branchId,
      range,
      companyId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename=reporte-tickets-sucursal.pdf');
    return res.send(pdf);
  }

  @Get('inventories')
  async inventories(
    @CurrentUser() user: any,
    @Query('status') status?: string,
    @Query('origin') origin?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('search') search?: string,
  ) {
    const companyId = await this.resolveClientCompanyId(user.clientId);
    const normalizedOrigin = String(origin || '').toUpperCase();
    const createdByType = ['CLIENT', 'BRANCH', 'CONSOLE'].includes(normalizedOrigin)
      ? (normalizedOrigin as 'CLIENT' | 'BRANCH' | 'CONSOLE')
      : undefined;
    // Días de la empresa, no del servidor (que corre en UTC).
    const parsedFrom = from ? parseWorkDate(from) : undefined;
    const parsedTo = to ? parseWorkDateEnd(to) : undefined;

    return this.inventoriesService.list({
      clientId: user.clientId,
      branchId: user.branchId,
      status: status ? String(status).toUpperCase() : undefined,
      createdByType,
      from: parsedFrom && !Number.isNaN(parsedFrom.getTime()) ? parsedFrom : undefined,
      to: parsedTo && !Number.isNaN(parsedTo.getTime()) ? parsedTo : undefined,
      search: search?.trim() || undefined,
    }, undefined, companyId);
  }

  @Post('inventories/upload')
  @UseInterceptors(FilesInterceptor('files', 30, { dest: getUploadSubdir(__dirname, 'inventory-media') }))
  async uploadInventoryMedia(@UploadedFiles() files: any[]) {
    const urls = Array.isArray(files)
      ? files.map((file) => `/uploads/inventory-media/${file.filename}`)
      : [];
    return { urls };
  }

  @Post('inventories/sync')
  async syncInventory(@CurrentUser() user: any, @Body() body: any) {
    const companyId = await this.resolveClientCompanyId(user.clientId);
    return this.inventoriesService.syncManualSnapshot(
      {
        clientId: user.clientId,
        branchId: user.branchId,
        createdByType: 'BRANCH',
      },
      body || {},
      user.branchId,
      companyId,
    );
  }

  @Put('inventories/:id/status')
  async updateInventoryStatus(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status?: string },
  ) {
    const companyId = await this.resolveClientCompanyId(user.clientId);
    const detail = await this.inventoriesService.detail(id, companyId);
    if (detail.clientId !== user.clientId || detail.branchId !== user.branchId) {
      throw new BadRequestException('Inventario no pertenece a la sucursal');
    }
    return this.inventoriesService.updateStatus(id, body?.status || 'PENDING', companyId);
  }

  @Get('inventories/:id')
  async inventoryDetail(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number) {
    const companyId = await this.resolveClientCompanyId(user.clientId);
    const detail = await this.inventoriesService.detail(id, companyId);
    if (detail.clientId !== user.clientId || detail.branchId !== user.branchId) {
      throw new BadRequestException('Inventario no pertenece a la sucursal');
    }
    return detail;
  }

  @Get('inventories/:id/report')
  async inventoryReport(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const companyId = await this.resolveClientCompanyId(user.clientId);
    const detail = await this.inventoriesService.detail(id, companyId);
    if (detail.clientId !== user.clientId || detail.branchId !== user.branchId) {
      throw new BadRequestException('Inventario no pertenece a la sucursal');
    }
    const result = await this.inventoriesService.generateReport(id, companyId);
    if (!result) return res.status(404).send('Inventario no encontrado');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=inventario-${id}.pdf`);
    return res.send(result.pdf);
  }

  @Post('requests')
  @UseInterceptors(FilesInterceptor('files', 10, { dest: getUploadSubdir(__dirname, 'client-requests') }))
  async createRequest(
    @CurrentUser() user: any,
    @UploadedFiles() files: any[],
    @Body() body: any,
  ) {
    const description = body.description?.trim();
    if (!description) throw new BadRequestException('Descripción requerida');

    const branch = await this.prisma['serviceClientBranch'].findFirst({
      where: { id: user.branchId, clientId: user.clientId, isActive: true },
    });
    if (!branch) throw new BadRequestException('Sucursal no encontrada');

    const latitud = body.latitud ? Number(body.latitud) : undefined;
    const longitud = body.longitud ? Number(body.longitud) : undefined;

    const urgencyRaw = String(body.urgency || '').toUpperCase();
    const urgency = urgencyRaw === 'ALTA' || urgencyRaw === 'HIGH'
      ? 'HIGH'
      : urgencyRaw === 'BAJA' || urgencyRaw === 'LOW'
        ? 'LOW'
        : 'MEDIUM';

    const dueAt = body.dueAt ? new Date(body.dueAt) : undefined;
    const requestTypeRaw = String(body.requestType || '').toUpperCase();
    const requestType = requestTypeRaw === 'PREVENTIVE_INVENTORY' ? 'PREVENTIVE_INVENTORY' : 'ISSUE';

    const evidenceUrls = Array.isArray(files)
      ? files.map((file) => `/uploads/client-requests/${file.filename}`)
      : [];

    const primaryCompany = await this.prisma.companyProfile.findFirst({
      where: { isPrimary: true, isActive: true },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    if (!primaryCompany) throw new BadRequestException('No hay empresa configurada');

    return this.prisma['clientTicketRequest'].create({
      data: {
        clientId: user.clientId,
        branchId: branch.id,
        branchName: branch.name,
        branchNumber: branch.branchNumber,
        address: branch.address,
        city: branch.city,
        state: branch.state,
        country: branch.country,
        description,
        requestType,
        urgency,
        dueAt: dueAt && !Number.isNaN(dueAt.getTime()) ? dueAt : null,
        placeId: body.placeId?.trim() || branch.placeId || null,
        latitud: Number.isFinite(latitud) ? latitud : branch.latitud,
        longitud: Number.isFinite(longitud) ? longitud : branch.longitud,
        evidenceUrls,
        companyId: primaryCompany.id,
      },
    });
  }
}
