import { contarEs } from '../common/contar-es.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { Injectable, BadRequestException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { NON_EMPLOYEE_EMAILS } from '../common/platform-accounts.js';
import { expectedStartHm, isLateVsSchedule } from '../attendance/attendance-hybrid.match.js';
import { addDaysToKey, workDateKey, workDateParts, WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { claveCitado, horarioCitado, leerCitados } from '../attendance/horario/citados.js';
import { buildAccessScheduleAssignment } from '../integra/access-schedule-defaults.js';
import { leerFestivos } from '../festivos/festivos-datos.js';
import { chocan, diasQueCuentan, fechasDeRango, horasDePermiso } from './ausencias/ausencias-reglas.js';
import { SolicitudAprobacionService } from '../common/aprobaciones/solicitud-aprobacion.service.js';
import { AVISO_RH_PENDIENTE } from '../common/aprobaciones/avisos-rh.js';

@Injectable()
export class HrService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly aprobaciones?: SolicitudAprobacionService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  // ── Leave Requests ────────────────────────────────────────────────

  async createLeave(
    dto: {
      type: string;
      startDate: string;
      endDate: string;
      reason?: string;
      /** Permiso por horas de un solo día. */
      horaDesde?: string | null;
      horaHasta?: string | null;
    },
    userId: number,
    companyId?: number | null,
    capturadoPorId: number = userId,
  ) {
    const tenantId = requireCompanyId(companyId);
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw new BadRequestException('Indica fechas válidas.');
    if (end < start) throw new BadRequestException('La fecha de fin no puede ser anterior a la de inicio');
    const diffMs = end.getTime() - start.getTime();
    const { horas, error } = horasDePermiso(dto.horaDesde, dto.horaHasta);
    if (error) throw new BadRequestException(error);
    if (horas && diffMs !== 0) throw new BadRequestException('Un permiso por horas es de un solo día.');
    if (horas && dto.type === 'VACATION') throw new BadRequestException('Las vacaciones son de día completo. Para unas horas pide un permiso.');
    // Por horas no consume días.
    const naturales = Math.ceil(diffMs / (1000 * 60 * 60 * 24)) + 1;
    if (naturales > 366) throw new BadRequestException('Revisa las fechas: el permiso pasa de un año.');

    if (!['VACATION', 'SICK', 'PERSONAL', 'MATERNITY', 'PATERNITY', 'BEREAVEMENT', 'UNPAID'].includes(dto.type)) throw new BadRequestException('Tipo de permiso no válido.');
    if (!this.aprobaciones) throw new BadRequestException('El servicio de aprobaciones no está disponible. Intenta de nuevo.');
    const aprobaciones = this.aprobaciones;
    const tipoSolicitud = dto.type === 'VACATION' ? 'VACACIONES' : 'PERMISO';
    const { leave, solicitud } = await this.prisma.$transaction(async (tx) => {
      const persona = await tx.user.findFirst({
        where: { id: userId, isActive: true, companyMemberships: { some: { companyId: tenantId } } },
        select: { id: true, managerId: true, horario: { select: { dias: true } } },
      });
      if (!persona) throw new BadRequestException('La persona no está activa en esta empresa.');
      // Cuentan sus días de trabajo, sin fines de semana ni festivos.
      const desde = start.toISOString().slice(0, 10);
      const hasta = end.toISOString().slice(0, 10);
      const festivos = horas ? [] : await leerFestivos(this.prisma, tenantId, desde, hasta);
      const days = horas ? 0 : diasQueCuentan(fechasDeRango({ desde, hasta }), persona.horario?.dias?.length ? persona.horario.dias : [1, 2, 3, 4, 5], new Set(festivos.map((f) => f.fecha)));
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${tenantId}::int, ${userId}::int)`;
      const previas = await tx.leaveRequest.findMany({
        where: { companyId: tenantId, userId, status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: end }, endDate: { gte: start } },
        select: { horaDesde: true, horaHasta: true },
      });
      if (previas.some((p) => chocan(p, { horaDesde: horas?.desde, horaHasta: horas?.hasta }))) {
        throw new BadRequestException('Ya hay vacaciones o un permiso en esas fechas.');
      }
      const leave = await tx.leaveRequest.create({
        data: { userId, type: dto.type as any, startDate: start, endDate: end, days, horaDesde: horas?.desde ?? null, horaHasta: horas?.hasta ?? null, reason: dto.reason?.trim() || null, companyId: tenantId },
        include: { user: { select: { id: true, nombre: true, managerId: true, avatarUrl: true } } },
      });
      const solicitud = await aprobaciones.crear({
        companyId: tenantId, tipo: tipoSolicitud, userId, solicitadoPorId: capturadoPorId,
        aprobadorActualId: persona.managerId, leaveRequestId: leave.id,
        payload: { leaveRequestId: leave.id, type: dto.type, startDate: dto.startDate, endDate: dto.endDate, days, horaDesde: horas?.desde ?? null, horaHasta: horas?.hasta ?? null, reason: dto.reason?.trim() || null },
      }, tx);
      return { leave, solicitud };
    });
    // RH también administra permisos y vacaciones (Adam, 24-12-2026): se entera a la par del jefe.
    const deRh = await aprobaciones.idsRh(tenantId, userId);
    const destinos = [...new Set([...(solicitud.aprobadorActualId ? [solicitud.aprobadorActualId] : await aprobaciones.idsDireccion(tenantId, userId)), ...deRh])]
      .filter((id) => id !== capturadoPorId);
    const cuando = horas ? `El ${dto.startDate}, de ${horas.desde} a ${horas.hasta}.` : `Del ${dto.startDate} al ${dto.endDate}.`;
    await aprobaciones.avisar(destinos, {
      companyId: tenantId, triggerUserId: capturadoPorId, relatedEntityId: solicitud.id,
      type: AVISO_RH_PENDIENTE[tipoSolicitud], title: (tipoSolicitud === 'VACACIONES' ? 'Vacaciones: ' : 'Permiso: ') + leave.user.nombre,
      message: cuando + ' Revisa la solicitud.', relatedUrl: '/erp/ausencias',
    });

    return leave;
  }

  async listLeaves(
    companyId?: number | null,
    query?: PaginationQueryDto,
    filters?: { status?: string; type?: string; userId?: number },
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };
    if (filters?.status) where.status = filters.status;
    if (filters?.type) where.type = filters.type;
    if (filters?.userId) where.userId = filters.userId;
    if (query?.search) {
      where.OR = [
        { user: { nombre: { contains: query.search, mode: 'insensitive' } } },
        { reason: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const include = {
      user: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
      approvedBy: { select: { id: true, nombre: true, avatarUrl: true } },
    };

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.leaveRequest.findMany({
          where,
          include,
          orderBy: { createdAt: 'desc' },
          skip: query.skip,
          take: query.take,
        }),
        this.prisma.leaveRequest.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }

    return this.prisma.leaveRequest.findMany({
      where,
      include,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getLeave(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const leave = await this.prisma.leaveRequest.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        user: { select: { id: true, nombre: true, email: true, avatarUrl: true, managerId: true } },
        approvedBy: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });
    assertCompanyAccess(leave, tenantId, 'Solicitud de permiso');
    return leave;
  }

  async approveLeave(id: number, approverId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    if (!this.aprobaciones) throw new BadRequestException('El servicio de aprobaciones no está disponible.');
    const solicitud = await this.solicitudParaPermiso(id, tenantId);
    await this.aprobaciones.decidir(solicitud.id, tenantId, approverId, 'APROBADA');
    return this.getLeave(id, tenantId);
  }

  async rejectLeave(id: number, approverId: number, rejectionReason?: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    if (!this.aprobaciones) throw new BadRequestException('El servicio de aprobaciones no está disponible.');
    const solicitud = await this.solicitudParaPermiso(id, tenantId);
    await this.aprobaciones.decidir(solicitud.id, tenantId, approverId, 'RECHAZADA', rejectionReason);
    return this.getLeave(id, tenantId);
  }

  /** Regresar a pendiente un permiso ya decidido (reglas en `SolicitudAprobacionService.regresar`). */
  async regresarLeave(id: number, actorId: number, motivo: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    if (!this.aprobaciones) throw new BadRequestException('El servicio de aprobaciones no está disponible.');
    const solicitud = await this.prisma.solicitudAprobacionRh.findFirst({ where: { companyId: tenantId, leaveRequestId: id } });
    if (!solicitud) throw new BadRequestException('Este permiso se decidió antes del flujo actual: no se puede regresar desde aquí.');
    await this.aprobaciones.regresar(solicitud.id, tenantId, actorId, motivo);
    return this.getLeave(id, tenantId);
  }

  /** Incorpora permisos previos al patrón sin dejar una ruta alternativa de aprobación. */
  private async solicitudParaPermiso(id: number, companyId: number) {
    const existente = await this.prisma.solicitudAprobacionRh.findFirst({ where: { companyId, leaveRequestId: id } });
    if (existente) return existente;
    const leave = await this.getLeave(id, companyId);
    if (leave.status !== 'PENDING') throw new BadRequestException('Solo se pueden decidir permisos pendientes.');
    const persona = await this.prisma.user.findFirst({
      where: { id: leave.userId, companyMemberships: { some: { companyId } } },
      select: { managerId: true },
    });
    if (!persona || !this.aprobaciones) throw new BadRequestException('No se encontró a la persona en esta empresa.');
    return this.aprobaciones.crear({
      companyId, userId: leave.userId, solicitadoPorId: leave.userId,
      tipo: leave.type === 'VACATION' ? 'VACACIONES' : 'PERMISO',
      aprobadorActualId: persona.managerId, leaveRequestId: id,
      payload: { leaveRequestId: id, via: 'permiso_previo' },
    });
  }

  async cancelLeave(id: number, userId: number, companyId?: number | null) {
    const leave = await this.getLeave(id, companyId);
    if (leave.userId !== userId) throw new BadRequestException('Solo el solicitante puede cancelar');
    if (leave.status !== 'PENDING') throw new BadRequestException('Solo se pueden cancelar solicitudes pendientes');

    const tenantId = requireCompanyId(companyId);
    return this.prisma.$transaction(async (tx) => {
      // Mismo orden que al decidir para evitar carreras entre aprobar y cancelar.
      const vinculada = await tx.solicitudAprobacionRh.findFirst({ where: { companyId: tenantId, leaveRequestId: id } });
      const solicitud = await tx.solicitudAprobacionRh.updateMany({
        where: { companyId: tenantId, leaveRequestId: id, estado: 'PENDIENTE' },
        data: { estado: 'CANCELADA', decididoPorId: userId, decididoAt: new Date() },
      });
      if (vinculada && solicitud.count !== 1) throw new BadRequestException('La solicitud ya cambió de estado. Actualiza la lista.');
      const cambio = await tx.leaveRequest.updateMany({ where: { id, companyId: tenantId, userId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
      if (cambio.count !== 1) throw new BadRequestException('El permiso ya cambió de estado. Actualiza la lista.');
      return tx.leaveRequest.findFirstOrThrow({ where: { id, companyId: tenantId } });
    });
  }

  async getLeaveBalance(userId: number, companyId?: number | null, year?: number) {
    const tenantId = requireCompanyId(companyId);
    // El año de la empresa: la tarde del 31 de diciembre todavía es este año.
    const y = year ?? workDateParts(new Date()).year;
    const startOfYear = new Date(`${y}-01-01`);
    const endOfYear = new Date(`${y}-12-31`);

    const approved = await this.prisma.leaveRequest.findMany({
      where: {
        userId,
        ...companyWhere(tenantId),
        status: 'APPROVED',
        startDate: { gte: startOfYear },
        endDate: { lte: endOfYear },
      },
      select: { type: true, days: true },
    });

    const byType: Record<string, number> = {};
    for (const l of approved) {
      byType[l.type] = (byType[l.type] || 0) + l.days;
    }

    return { year: y, userId, usedByType: byType, totalUsed: Object.values(byType).reduce((a, b) => a + b, 0) };
  }

  // ── Performance Reviews ───────────────────────────────────────────

  async createReview(
    dto: {
      userId: number;
      period: string;
      reviewDate: string;
      overallRating: number;
      strengths?: string;
      areasOfImprovement?: string;
      goals?: string;
      comments?: string;
    },
    reviewerId: number,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (dto.overallRating < 1 || dto.overallRating > 5) {
      throw new BadRequestException('La calificación debe estar entre 1 y 5');
    }

    return this.prisma.performanceReview.create({
      data: {
        userId: dto.userId,
        reviewerId,
        period: dto.period as any,
        reviewDate: new Date(dto.reviewDate),
        overallRating: dto.overallRating,
        strengths: dto.strengths?.trim() || null,
        areasOfImprovement: dto.areasOfImprovement?.trim() || null,
        goals: dto.goals?.trim() || null,
        comments: dto.comments?.trim() || null,
        companyId: tenantId,
      },
      include: {
        user: { select: { id: true, nombre: true, avatarUrl: true } },
        reviewer: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });
  }

  async listReviews(
    query?: PaginationQueryDto,
    filters?: { period?: string; status?: string; userId?: number; reviewerId?: number },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };
    if (filters?.period) where.period = filters.period;
    if (filters?.status) where.status = filters.status;
    if (filters?.userId) where.userId = filters.userId;
    if (filters?.reviewerId) where.reviewerId = filters.reviewerId;
    if (query?.search) {
      where.OR = [
        { user: { nombre: { contains: query.search, mode: 'insensitive' } } },
        { strengths: { contains: query.search, mode: 'insensitive' } },
        { goals: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const include = {
      user: { select: { id: true, nombre: true, avatarUrl: true } },
      reviewer: { select: { id: true, nombre: true, avatarUrl: true } },
    };

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.performanceReview.findMany({
          where,
          include,
          orderBy: { reviewDate: 'desc' },
          skip: query.skip,
          take: query.take,
        }),
        this.prisma.performanceReview.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }

    return this.prisma.performanceReview.findMany({
      where,
      include,
      orderBy: { reviewDate: 'desc' },
    });
  }

  async getReview(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const review = await this.prisma.performanceReview.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        user: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
        reviewer: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });
    assertCompanyAccess(review, tenantId, 'Evaluación de desempeño');
    return review;
  }

  async updateReview(id: number, dto: any, companyId?: number | null) {
    await this.getReview(id, companyId);
    const { companyId: _omit, ...safe } = dto || {};
    return this.prisma.performanceReview.update({ where: { id }, data: safe });
  }

  async submitReview(id: number, companyId?: number | null) {
    const review = await this.getReview(id, companyId);
    // Ya enterada la persona, enviarla otra vez borraría su acuse.
    if (review.status === 'ACKNOWLEDGED') return review;
    return this.prisma.performanceReview.update({
      where: { id },
      data: { status: 'SUBMITTED' },
    });
  }

  async acknowledgeReview(id: number, companyId?: number | null) {
    const review = await this.getReview(id, companyId);
    if (review.status !== 'SUBMITTED') {
      throw new BadRequestException('Solo se pueden acusar de recibido evaluaciones enviadas');
    }

    return this.prisma.performanceReview.update({
      where: { id },
      data: { status: 'ACKNOWLEDGED' },
    });
  }

  // ── HR Dashboard / People Intelligence ────────────────────────────

  async getDashboard(companyId?: number | null) {
    return this.getPeopleInsights(companyId);
  }

  /**
   * Inteligencia de personas: asistencia, puntualidad, carga, leaves,
   * reviews, rotación y rankings — alimenta /erp/hr/kpis.
   */
  async getPeopleInsights(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const scope = companyWhere(tenantId);
    const now = new Date();
    // Mes y año de la empresa. `startDate` es un día de calendario: el día 1 va a medianoche UTC,
    // o los permisos que empiezan justo el día 1 se quedaban fuera de «este mes».
    const hoy = workDateParts(now);
    const startMonth = new Date(Date.UTC(hoy.year, hoy.month - 1, 1));
    const d30 = new Date(now.getTime() - 30 * 86_400_000);
    const since12m = new Date(Date.UTC(hoy.year - 1, hoy.month - 1, hoy.day));

    const [
      pendingLeaves,
      approvedLeavesThisMonth,
      totalReviews,
      avgRating,
      staff,
      attendanceDays30,
      entries30,
      lunchLate30,
      leavesPendingList,
      recentReviews,
      horariosPropios,
    ] = await Promise.all([
      this.prisma.leaveRequest.count({ where: { status: 'PENDING', ...scope } }),
      this.prisma.leaveRequest.count({
        where: { status: 'APPROVED', startDate: { gte: startMonth }, ...scope },
      }),
      this.prisma.performanceReview.count(),
      this.prisma.performanceReview.aggregate({ _avg: { overallRating: true } }),
      this.prisma.user.findMany({
        where: {
          email: { notIn: [...NON_EMPLOYEE_EMAILS] },
          companyMemberships: { some: { companyId: tenantId } },
        },
        select: {
          id: true,
          nombre: true,
          isActive: true,
          estadoRRHH: true,
          fechaIngreso: true,
          fechaCreacion: true,
          employeeNumber: true,
          roleKey: true,
          tipoContrato: true,
          role: { select: { orgRoleKey: true } },
          department: { select: { nombre: true } },
        },
      }),
      this.prisma.attendanceDay.findMany({
        where: {
          date: { gte: d30 },
          user: { companyMemberships: { some: { companyId: tenantId } } },
        },
        select: { userId: true, date: true, totalMinutes: true, lastEntryAt: true, isOpen: true },
      }),
      this.prisma.attendance.findMany({
        where: {
          type: 'entrada',
          timestamp: { gte: d30 },
          user: { companyMemberships: { some: { companyId: tenantId } } },
        },
        select: { userId: true, timestamp: true },
      }),
      this.prisma.lunchBreak.count({
        where: {
          date: { gte: d30 },
          OR: [{ isCheckinLate: true }, { isCheckoutLate: true }],
          user: { companyMemberships: { some: { companyId: tenantId } } },
        },
      }),
      this.prisma.leaveRequest.findMany({
        where: { status: 'PENDING', ...scope },
        take: 8,
        orderBy: { createdAt: 'asc' },
        include: { user: { select: { id: true, nombre: true, avatarUrl: true } } },
      }),
      this.prisma.performanceReview.findMany({
        take: 8,
        orderBy: { reviewDate: 'desc' },
        where: {
          user: { companyMemberships: { some: { companyId: tenantId } } },
        },
        include: {
          user: { select: { id: true, nombre: true, avatarUrl: true } },
          reviewer: { select: { id: true, nombre: true, avatarUrl: true } },
        },
      }),
      this.prisma.workSchedule.findMany({
        where: { companyId: tenantId },
        select: { userId: true, horaEntrada: true, graciaMin: true },
      }),
    ]);

    const active = staff.filter((u) => u.isActive !== false && u.estadoRRHH !== 'Baja');
    const bajas = staff.filter((u) => u.estadoRRHH === 'Baja' || u.isActive === false);
    const altas12m = staff.filter((u) => {
      const d = u.fechaIngreso ?? u.fechaCreacion;
      return d && d >= since12m;
    });

    const jornadaEmpresa = (await this.parametros?.jornada(tenantId).catch(() => null)) ?? null;
    // Puntualidad en America/Mexico_City, contra la horaEntrada de cada quien.
    //
    // Antes era `timestamp.getHours()` contra un 09:15 fijo. `getHours()` es la
    // hora local del proceso, que en el contenedor es UTC: una entrada a las
    // 08:30 de México se leía como las 14:30 y contaba retardo. Con eso, la
    // plantilla entera salía impuntual. Si el editor no guardó horaEntrada (o no
    // es HH:MM), manda la plantilla: 10:00 para oficina y contratista; 24/7 y
    // visitante no marcan retardo. Si guardó graciaMin, esa sustituye los 15 min.
    const horarioPorUsuario = new Map<number, ReturnType<typeof buildAccessScheduleAssignment>>();
    for (const u of staff) {
      horarioPorUsuario.set(
        u.id,
        buildAccessScheduleAssignment({
          employeeNumber: u.employeeNumber,
          isActive: u.isActive !== false,
          roleKey: u.roleKey,
          orgRoleKey: u.role?.orgRoleKey,
          tipoContrato: u.tipoContrato,
        }),
      );
    }
    const propioPorUsuario = new Map<number, { horaEntrada: string | null; graciaMin: number | null }>();
    for (const h of horariosPropios) {
      propioPorUsuario.set(h.userId, { horaEntrada: h.horaEntrada, graciaMin: h.graciaMin });
    }
    const citados = await leerCitados(
      this.prisma,
      tenantId,
      [...new Set(entries30.map((e) => e.userId))],
      workDateKey(new Date(Date.now() - 31 * 86_400_000)),
      workDateKey(new Date()),
    );
    const lateByUser = new Map<number, number>();
    const presentDaysByUser = new Map<number, number>();
    let entradasConHorario = 0;
    for (const e of entries30) {
      const plantilla = horarioPorUsuario.get(e.userId);
      if (!plantilla) continue;
      const propio = propioPorUsuario.get(e.userId);
      const citado = citados.get(claveCitado(e.userId, workDateKey(e.timestamp)));
      const horaEntrada = horarioCitado(
        { entrada: propio?.horaEntrada ?? expectedStartHm(plantilla.key, null, jornadaEmpresa), salida: null },
        citado,
      ).entrada;
      // Sin hora propia y sin plantilla con horario (24/7, visitante): no hay retardo.
      if (!expectedStartHm(plantilla.key, horaEntrada, jornadaEmpresa)) continue;
      entradasConHorario += 1;
      if (
        isLateVsSchedule(e.timestamp.toISOString(), plantilla.key, {
          horaEntrada,
          graceMinutes: citado?.graciaMin ?? propio?.graciaMin ?? null,
          tz: WORKDAY_TIMEZONE,
          jornada: jornadaEmpresa,
        })
      ) {
        lateByUser.set(e.userId, (lateByUser.get(e.userId) ?? 0) + 1);
      }
    }
    for (const d of attendanceDays30) {
      presentDaysByUser.set(d.userId, (presentDaysByUser.get(d.userId) ?? 0) + 1);
    }

    // Solo cuentan las entradas de quien tiene horario con retardo posible.
    const totalEntryEvents = entradasConHorario;
    const totalLateEvents = [...lateByUser.values()].reduce((a, b) => a + b, 0);
    const punctualityPct = totalEntryEvents
      ? Math.round(((totalEntryEvents - totalLateEvents) / totalEntryEvents) * 1000) / 10
      : 100;

    const avgMinutesByUser = new Map<number, { sum: number; n: number }>();
    for (const d of attendanceDays30) {
      const cur = avgMinutesByUser.get(d.userId) ?? { sum: 0, n: 0 };
      cur.sum += d.totalMinutes;
      cur.n += 1;
      avgMinutesByUser.set(d.userId, cur);
    }

    const workload = [...avgMinutesByUser.entries()]
      .map(([userId, v]) => {
        const user = staff.find((u) => u.id === userId);
        return {
          userId,
          nombre: user?.nombre ?? `User #${userId}`,
          department: user?.department?.nombre ?? '—',
          daysPresent: presentDaysByUser.get(userId) ?? 0,
          avgMinutes: v.n ? Math.round(v.sum / v.n) : 0,
          lateCount: lateByUser.get(userId) ?? 0,
        };
      })
      .sort((a, b) => b.avgMinutes - a.avgMinutes);

    const lateLeaders = [...lateByUser.entries()]
      .map(([userId, lateCount]) => ({
        userId,
        nombre: staff.find((u) => u.id === userId)?.nombre ?? `User #${userId}`,
        lateCount,
        daysPresent: presentDaysByUser.get(userId) ?? 0,
      }))
      .sort((a, b) => b.lateCount - a.lateCount)
      .slice(0, 8);

    const headcountByDept: Record<string, number> = {};
    for (const u of active) {
      const d = u.department?.nombre ?? 'Sin depto.';
      headcountByDept[d] = (headcountByDept[d] ?? 0) + 1;
    }

    // Asistencia tendencia 14d (días con check-in)
    const presentByDay: Record<string, number> = {};
    for (let i = 13; i >= 0; i--) {
      // Los días son los de la empresa: con el reloj del servidor, por la tarde la serie ya incluía mañana.
      const k = addDaysToKey(workDateKey(now), -i);
      presentByDay[k] = 0;
    }
    for (const d of attendanceDays30) {
      const k = d.date.toISOString().slice(0, 10);
      if (k in presentByDay) presentByDay[k] += 1;
    }

    const openDays = attendanceDays30.filter((d) => d.isOpen).length;
    const avgDailyPresent = Object.values(presentByDay).reduce((a, b) => a + b, 0) / 14;

    return {
      generatedAt: now.toISOString(),
      pendingLeaves,
      approvedLeavesThisMonth,
      totalReviews,
      avgRating: avgRating._avg.overallRating ?? 0,
      kpis: {
        headcount: active.length,
        inactiveOrBaja: bajas.length,
        turnoverPct: staff.length ? Math.round((bajas.length / staff.length) * 1000) / 10 : 0,
        hires12m: altas12m.length,
        punctualityPct,
        lateEvents30d: totalLateEvents,
        lunchLate30d: lunchLate30,
        avgDailyPresent: Math.round(avgDailyPresent * 10) / 10,
        openAttendanceDays: openDays,
        pendingLeaves,
        approvedLeavesThisMonth,
        avgPerformanceRating: Math.round((avgRating._avg.overallRating ?? 0) * 10) / 10,
        reviewsCount: totalReviews,
      },
      trends: {
        present14d: Object.entries(presentByDay).map(([date, count]) => ({ date, count })),
      },
      distributions: {
        byDepartment: Object.entries(headcountByDept)
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
      },
      workloadTop: workload.slice(0, 10),
      lateLeaders,
      pendingLeaveQueue: leavesPendingList.map((l) => ({
        id: l.id,
        type: l.type,
        days: l.days,
        startDate: l.startDate,
        user: l.user,
        createdAt: l.createdAt,
      })),
      recentReviews: recentReviews.map((r) => ({
        id: r.id,
        period: r.period,
        overallRating: r.overallRating,
        status: r.status,
        user: r.user,
        reviewer: r.reviewer,
        reviewDate: r.reviewDate,
      })),
      alerts: [
        ...(pendingLeaves
          ? [{ severity: 'warning' as const, message: `${contarEs(pendingLeaves, 'permiso pendiente', 'permisos pendientes')} de aprobación` }]
          : []),
        ...(totalLateEvents > active.length
          ? [{ severity: 'warning' as const, message: `${totalLateEvents} llegadas tarde en 30d` }]
          : []),
        ...(lunchLate30
          ? [{ severity: 'warning' as const, message: `${contarEs(lunchLate30, 'comida')} fuera de horario en los últimos 30 días` }]
          : []),
        ...(openDays > 5
          ? [{ severity: 'warning' as const, message: openDays === 1 ? '1 jornada de asistencia sigue abierta' : `${openDays} jornadas de asistencia siguen abiertas` }]
          : []),
      ],
    };
  }
}
