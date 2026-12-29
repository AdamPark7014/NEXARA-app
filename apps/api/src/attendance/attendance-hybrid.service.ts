import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional} from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { PrismaService } from '../prisma/prisma.service';
import { IntegraPushService } from '../integra/integra-push.service';
import { AttendanceService } from './attendance.service';
import { buildAccessScheduleAssignment } from '../integra/access-schedule-defaults.js';
import { PERMISSIONS } from '../common/permissions.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { workDateColumn, workDateKey, workDayEnd, workDayStart } from '../common/time/workday.js';
import { claveCitado, horarioCitado, leerCitados } from './horario/citados.js';
import {
  acsIdentityKeys,
  buildAcsCheckInSuggestion,
  erpIdentityKeys,
  expectedStartHm,
  findAcsMatchKey,
  hybridTimeFlags,
  normalizeIdentityKey,
  type HybridFlag,
  type HybridLinkStatus,
  type HybridSuggestion,
} from './attendance-hybrid.match';

type CurrentUser = {
  id: number;
  departmentId?: number;
  permissions?: string[];
  isSuperAdmin?: boolean;
};

type AcsDay = {
  day: string;
  personId: string;
  personName: string | null;
  firstAt: string;
  lastAt: string;
  firstDoor: string | null;
  firstPhoto: string | null;
  passes: number;
  denied: number;
  minutes: number | null;
  personCode?: string | null;
};

/**
 * Vista híbrida ERP checador ↔ ACS Integra.
 * No escribe en Attendance/AttendanceDay: la nómina no se inventa desde la puerta.
 */
@Injectable()
export class AttendanceHybridService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly integraPush: IntegraPushService,
    private readonly attendanceService: AttendanceService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  async getHybridDay(
    currentUser: CurrentUser,
    date: string,
    companyId: number | null,
    opts: { siteId?: number | null; selfOnly?: boolean } = {},
  ) {
    if (!date) throw new BadRequestException('Fecha requerida (YYYY-MM-DD)');
    const tenantId = requireCompanyId(companyId);
    const jornada = (await this.parametros?.jornada(tenantId).catch(() => null)) ?? null;
    const day = this.parseDate(date);
    if (Number.isNaN(day.getTime())) {
      throw new BadRequestException('Fecha inválida');
    }

    const dayKey = workDateColumn(day).toISOString().slice(0, 10);
    const start = workDayStart(day);
    const end = workDayEnd(day);

    const users = await this.loadUsers(currentUser, tenantId, opts.selfOnly === true);
    const userIds = users.map((u) => u.id);

    const [memberships, attendances, days, acsRaw, people, horarios] = await Promise.all([
      this.prisma.userCompany.findMany({
        where: { companyId: tenantId, userId: { in: userIds } },
        select: { userId: true, employeeNumber: true },
      }),
      this.prisma.attendance.findMany({
        where: {
          companyId: tenantId,
          userId: { in: userIds },
          timestamp: { gte: start, lte: end },
        },
        orderBy: { timestamp: 'asc' },
        select: {
          userId: true,
          type: true,
          timestamp: true,
          photoUrl: true,
        },
      }),
      this.prisma.attendanceDay.findMany({
        where: {
          companyId: tenantId,
          userId: { in: userIds },
          date: workDateColumn(day),
        },
        select: {
          userId: true,
          totalMinutes: true,
          isOpen: true,
          lastEntryAt: true,
        },
      }),
      this.integraPush.attendance(tenantId, {
        siteId: opts.siteId ?? null,
        from: start,
        to: end,
      }),
      this.prisma.integraPerson.findMany({
        where: {
          companyId: tenantId,
          ...(opts.siteId ? { siteId: opts.siteId } : {}),
        },
        select: { personId: true, personCode: true, personName: true },
      }),
      this.prisma.workSchedule.findMany({
        where: { companyId: tenantId, userId: { in: userIds } },
        select: { userId: true, horaEntrada: true, graciaMin: true },
      }),
    ]);

    // La hora puesta para ese día (y los permisos por horas) manda sobre el horario de siempre.
    const fechaDia = workDateKey(start);
    const citados = await leerCitados(this.prisma, tenantId, userIds, fechaDia, fechaDia);
    const propioPorUsuario = new Map<number, { horaEntrada: string | null; graciaMin: number | null }>();
    for (const h of horarios) {
      propioPorUsuario.set(h.userId, { horaEntrada: h.horaEntrada, graciaMin: h.graciaMin });
    }

    // Plantilla ACS por usuario. La horaEntrada guardada, si es HH:MM, la sustituye.
    const scheduleByUser = new Map<number, string>();
    for (const u of users) {
      const assignment = buildAccessScheduleAssignment({
        employeeNumber: u.employeeNumber,
        isActive: true,
        roleKey: u.roleKey,
        orgRoleKey: u.role?.orgRoleKey,
        tipoContrato: u.tipoContrato,
      });
      scheduleByUser.set(u.id, assignment.key);
    }

    const companyEmpByUser = new Map<number, string | null>();
    for (const m of memberships) {
      companyEmpByUser.set(m.userId, m.employeeNumber);
    }

    const dayByUser = new Map(days.map((d) => [d.userId, d]));
    const punchesByUser = new Map<number, typeof attendances>();
    for (const a of attendances) {
      const list = punchesByUser.get(a.userId) ?? [];
      list.push(a);
      punchesByUser.set(a.userId, list);
    }

    const codeByPersonId = new Map<string, string | null>();
    for (const p of people) {
      codeByPersonId.set(p.personId, p.personCode);
    }

    const acsItems: AcsDay[] = (acsRaw.items as AcsDay[]).map((row) => ({
      ...row,
      personCode: codeByPersonId.get(row.personId) ?? null,
    }));

    const acsByKey = new Map<string, AcsDay>();
    for (const row of acsItems) {
      for (const k of acsIdentityKeys(row)) {
        if (!acsByKey.has(k)) acsByKey.set(k, row);
      }
    }

    const usedAcs = new Set<AcsDay>();
    const items: Array<{
      linkStatus: HybridLinkStatus;
      matchKey: string | null;
      flags: HybridFlag[];
      suggestion: HybridSuggestion | null;
      scheduleKey: string | null;
      expectedStart: string | null;
      user: {
        id: number;
        nombre: string;
        email: string;
        employeeNumber: string | null;
        companyEmployeeNumber: string | null;
        department: string | null;
      } | null;
      erp: {
        checkIn: string | null;
        checkOut: string | null;
        totalMinutes: number;
        isOpen: boolean;
        estado: 'PRESENTE' | 'COMPLETO' | 'AUSENTE';
      } | null;
      acs: {
        personId: string;
        personName: string | null;
        personCode: string | null;
        firstAt: string;
        lastAt: string;
        minutes: number | null;
        passes: number;
        denied: number;
        firstDoor: string | null;
        firstPhoto: string | null;
      } | null;
    }> = [];

    for (const u of users) {
      const companyEmp = companyEmpByUser.get(u.id) ?? null;
      const keys = erpIdentityKeys({
        employeeNumber: u.employeeNumber,
        companyEmployeeNumber: companyEmp,
      });
      const matchKey = findAcsMatchKey(keys, acsByKey);
      const acs = matchKey ? acsByKey.get(matchKey) ?? null : null;
      if (acs) usedAcs.add(acs);

      const punches = punchesByUser.get(u.id) ?? [];
      const entrada = [...punches].reverse().find((p) => p.type === 'entrada');
      const salida = [...punches].reverse().find((p) => p.type === 'salida');
      const dayRow = dayByUser.get(u.id);
      const isOpen = Boolean(dayRow?.isOpen);
      const checkIn = entrada?.timestamp.toISOString() ?? dayRow?.lastEntryAt?.toISOString() ?? null;
      const checkOut = salida?.timestamp.toISOString() ?? null;
      const totalMinutes = dayRow?.totalMinutes ?? 0;
      const hasErp = Boolean(checkIn);
      const estado: 'PRESENTE' | 'COMPLETO' | 'AUSENTE' = isOpen
        ? 'PRESENTE'
        : checkIn && checkOut
          ? 'COMPLETO'
          : checkIn
            ? 'PRESENTE'
            : 'AUSENTE';

      const scheduleKey = scheduleByUser.get(u.id) ?? null;
      const propio = propioPorUsuario.get(u.id);
      const citado = citados.get(claveCitado(u.id, fechaDia));
      const horaEntrada = horarioCitado({ entrada: propio?.horaEntrada ?? expectedStartHm(scheduleKey, null, jornada), salida: null }, citado).entrada;
      const graciaMin = citado?.graciaMin ?? propio?.graciaMin ?? null;
      const flags = hybridTimeFlags({
        erpCheckIn: checkIn,
        erpCheckOut: checkOut,
        erpOpen: isOpen,
        acsFirstAt: acs?.firstAt,
        acsLastAt: acs?.lastAt,
        acsMinutes: acs?.minutes ?? null,
        acsPasses: acs?.passes,
        scheduleKey,
        horaEntrada,
        graciaMin,
        jornada,
      });
      if (!keys.length) flags.unshift('sin_numero_empleado');

      const suggestion = buildAcsCheckInSuggestion({
        hasErp,
        hasUser: true,
        acsFirstAt: acs?.firstAt,
        acsFirstDoor: acs?.firstDoor,
      });

      // Sin señal en ningún lado: no ensucia la vista (salvo selfOnly).
      if (!opts.selfOnly && !hasErp && !acs) continue;

      items.push({
        linkStatus: acs ? 'linked' : 'erp_only',
        matchKey,
        flags,
        suggestion,
        scheduleKey,
        expectedStart: expectedStartHm(scheduleKey, horaEntrada, jornada),
        user: {
          id: u.id,
          nombre: u.nombre,
          email: u.email,
          employeeNumber: u.employeeNumber,
          companyEmployeeNumber: companyEmp,
          department: u.department?.nombre ?? null,
        },
        erp: hasErp
          ? { checkIn, checkOut, totalMinutes, isOpen, estado }
          : null,
        acs: acs
          ? {
              personId: acs.personId,
              personName: acs.personName,
              personCode: acs.personCode ?? null,
              firstAt: acs.firstAt,
              lastAt: acs.lastAt,
              minutes: acs.minutes,
              passes: acs.passes,
              denied: acs.denied,
              firstDoor: acs.firstDoor,
              firstPhoto: acs.firstPhoto,
            }
          : null,
      });
    }

    for (const acs of acsItems) {
      if (usedAcs.has(acs)) continue;
      items.push({
        linkStatus: 'acs_only',
        matchKey: normalizeIdentityKey(acs.personId),
        flags: hybridTimeFlags({
          acsFirstAt: acs.firstAt,
          acsLastAt: acs.lastAt,
          acsMinutes: acs.minutes,
          acsPasses: acs.passes,
        }),
        suggestion: null,
        scheduleKey: null,
        expectedStart: null,
        user: null,
        erp: null,
        acs: {
          personId: acs.personId,
          personName: acs.personName,
          personCode: acs.personCode ?? null,
          firstAt: acs.firstAt,
          lastAt: acs.lastAt,
          minutes: acs.minutes,
          passes: acs.passes,
          denied: acs.denied,
          firstDoor: acs.firstDoor,
          firstPhoto: acs.firstPhoto,
        },
      });
    }

    const order: Record<HybridLinkStatus, number> = {
      linked: 0,
      erp_only: 1,
      acs_only: 2,
    };
    items.sort((a, b) => {
      const byStatus = order[a.linkStatus] - order[b.linkStatus];
      if (byStatus !== 0) return byStatus;
      const an = a.user?.nombre || a.acs?.personName || a.acs?.personId || '';
      const bn = b.user?.nombre || b.acs?.personName || b.acs?.personId || '';
      return an.localeCompare(bn, 'es');
    });

    const summary = {
      linked: items.filter((i) => i.linkStatus === 'linked').length,
      erpOnly: items.filter((i) => i.linkStatus === 'erp_only').length,
      acsOnly: items.filter((i) => i.linkStatus === 'acs_only').length,
      withFlags: items.filter((i) => i.flags.length > 0).length,
    };

    return {
      date: dayKey,
      sources: {
        erp: 'Lo que cada persona registra en la app, con foto y ubicación. De aquí salen la nómina y los pagos por minuto.',
        acs: 'Pasos concedidos por los lectores de las puertas. Sirven para comparar: no cuentan como checada.',
      },
      howToLink:
        'Para que una persona aparezca en ambos, su número de empleado debe ser el mismo en su ficha de Recursos Humanos y en el lector de la puerta. Las huellas y los rostros no se copian.',
      summary,
      items,
    };
  }

  private parseDate(value: string): Date {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!m) return new Date(NaN);
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  }

  private async loadUsers(currentUser: CurrentUser, companyId: number, selfOnly: boolean) {
    const membership = { companyMemberships: { some: { companyId } } };
    const select = {
      id: true,
      nombre: true,
      email: true,
      employeeNumber: true,
      departmentId: true,
      roleKey: true,
      tipoContrato: true,
      department: { select: { nombre: true } },
      role: { select: { accesoConsoleAdmin: true, orgRoleKey: true } },
    } as const;

    if (selfOnly || soloSuAsistencia(currentUser)) {
      return this.prisma.user.findMany({
        where: { id: currentUser.id, ...membership },
        select,
      });
    }

    const isSuperAdmin = Boolean(currentUser.isSuperAdmin);
    const isConsoleAdmin = Boolean(currentUser.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN));
    const canManage = Boolean(currentUser.permissions?.includes(PERMISSIONS.ATTENDANCE_MANAGE));

    if (!isSuperAdmin && !isConsoleAdmin && !canManage) {
      return this.prisma.user.findMany({
        where: { id: currentUser.id, ...membership },
        select,
      });
    }

    if (isSuperAdmin || isConsoleAdmin) {
      return this.prisma.user.findMany({
        where: membership,
        select,
        orderBy: { nombre: 'asc' },
      });
    }

    return this.prisma.user.findMany({
      where: {
        ...membership,
        departmentId: currentUser.departmentId,
        role: { accesoConsoleAdmin: false },
      },
      select,
      orderBy: { nombre: 'asc' },
    });
  }
}
