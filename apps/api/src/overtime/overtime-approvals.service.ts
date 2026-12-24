/**
 * Aprobación de horas extra para pre-nómina (Ola D).
 * Los candidatos salen de las mismas reglas que `me/kpis-equipo.ts`
 * (`minutosExtra` por día). Solo el estado APROBADO entra al preview de pago.
 */
import { ParametrosService } from '../parametros/parametros.service.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException, Optional} from '@nestjs/common';
import { esDireccion } from '../me/equipo-alcance.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { resolveAccessScheduleKey } from '../integra/access-schedule-defaults.js';
import { leerFestivos } from '../festivos/festivos-datos.js';
import { comoLeToca } from '../festivos/festivos-reglas.js';
import {
  companyWhere,
  requireCompanyId,
  resolveRequiredCompanyId,
} from '../common/tenant/tenant-scope.js';
import {
  calculaKpisPersona,
  horarioDePlantilla,
} from '../me/kpis-equipo.js';
import {
  parseWorkDate,
  workDateColumn,
  workDayEnd,
  workDayStart,
} from '../common/time/workday.js';

const DIA_MS = 24 * 3_600_000;

@Injectable()
export class OvertimeApprovalsService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly parametros?: ParametrosService) {}

  private toDate(value?: string | null) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date;
  }

  private ot() {
    return (this.prisma as any).overtimeApproval as {
      findMany: (args: any) => Promise<any[]>;
      findFirst: (args: any) => Promise<any | null>;
      upsert: (args: any) => Promise<any>;
      update: (args: any) => Promise<any>;
      count: (args: any) => Promise<number>;
    };
  }

  private rejections() {
    return (this.prisma as any).attendanceRejection as {
      findMany: (args: any) => Promise<any[]>;
      count: (args: any) => Promise<number>;
    };
  }

  async list(
    filters: { from?: string; to?: string; estado?: string; userId?: number },
    companyId?: number | null,
    actor?: ActorExtra | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const fromDate = this.toDate(filters.from);
    const toDate = this.toDate(filters.to);
    if ((filters.from && !fromDate) || (filters.to && !toDate)) {
      throw new BadRequestException('Rango de fechas inválido');
    }
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('Rango de fechas inválido');
    }

    const where: Record<string, unknown> = { ...companyWhere(tenantId) };
    if (fromDate || toDate) {
      where.fecha = {
        ...(fromDate ? { gte: fromDate } : {}),
        ...(toDate ? { lte: toDate } : {}),
      };
    }
    if (filters.userId) where.userId = filters.userId;
    if (filters.estado) {
      const estado = String(filters.estado).toUpperCase();
      if (!['PENDIENTE', 'APROBADO', 'RECHAZADO'].includes(estado)) {
        throw new BadRequestException('estado inválido');
      }
      where.estado = estado;
    }

    const filas = await this.ot().findMany({
      where,
      include: {
        user: { select: { id: true, nombre: true, email: true, puesto: true, avatarUrl: true } },
        aprobadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
      orderBy: [{ fecha: 'desc' }, { userId: 'asc' }],
    });
    const decide = await this.quienesDecide(actor ?? null, filas.map((f) => Number(f.userId)));
    return filas.map((f) => ({ ...f, puedeDecidir: decide.has(Number(f.userId)) }));
  }

  /**
   * Recalcula candidatos de extra con las reglas de KPI y hace upsert.
   * No pisa filas ya APROBADO/RECHAZADO (solo actualiza minutos si siguen PENDIENTE;
   * si el día ya no tiene extra, deja la fila PENDIENTE en 0 minutos).
   */
  async upsertCandidates(from: string, to: string, companyId?: number | null) {
    const tenantId = await resolveRequiredCompanyId(this.prisma, companyId);
    const fromDate = this.toDate(from);
    const toDate = this.toDate(to);
    if (!fromDate || !toDate || fromDate > toDate) {
      throw new BadRequestException('Rango de fechas inválido');
    }
    const desde = from.slice(0, 10);
    const hasta = to.slice(0, 10);
    const now = new Date();

    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: {
        id: true,
        isActive: true,
        roleKey: true,
        tipoContrato: true,
        fechaIngreso: true,
        role: { select: { orgRoleKey: true } },
      },
    });
    if (!users.length) {
      return { from: desde, to: hasta, upserted: 0, candidates: [] as any[] };
    }

    const userIds = users.map((u) => u.id);
    const ini = new Date(workDayStart(parseWorkDate(desde)).getTime() - DIA_MS);
    const fin = new Date(workDayEnd(parseWorkDate(hasta)).getTime() + DIA_MS);
    const ventana = { gte: ini, lte: fin };

    const [checadas, comidas, festivos] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { userId: { in: userIds }, timestamp: ventana, companyId: tenantId },
        select: {
          id: true,
          userId: true,
          type: true,
          timestamp: true,
          cierreAutomatico: true,
          uniformeOk: true,
        },
        orderBy: { timestamp: 'asc' },
      }),
      this.prisma.lunchBreak.findMany({
        where: {
          userId: { in: userIds },
          date: { gte: workDateColumn(ini), lte: workDateColumn(fin) },
          companyId: tenantId,
        },
        select: { userId: true, checkinTime: true, checkoutTime: true },
      }),
      // Un festivo con horario propio mide el extra contra ese horario, como el desempeño.
      leerFestivos(this.prisma, tenantId, desde, hasta).then((l) => l.filter((f) => !f.finDeSemana)),
    ]);

    const checadasPor = new Map<number, typeof checadas>();
    for (const c of checadas) {
      const list = checadasPor.get(c.userId) ?? [];
      list.push(c);
      checadasPor.set(c.userId, list);
    }
    const comidasPor = new Map<number, typeof comidas>();
    for (const c of comidas) {
      const list = comidasPor.get(c.userId) ?? [];
      list.push(c);
      comidasPor.set(c.userId, list);
    }

    const candidates: Array<{ userId: number; fecha: string; minutos: number }> = [];
    const jornadaEmpresa = (await this.parametros?.jornada(tenantId).catch(() => null)) ?? null;
    for (const u of users) {
      const plantilla = resolveAccessScheduleKey({
        isActive: u.isActive,
        roleKey: u.roleKey,
        orgRoleKey: u.role?.orgRoleKey ?? null,
        tipoContrato: u.tipoContrato,
      });
      const horario = horarioDePlantilla(plantilla, jornadaEmpresa);
      if (horario.jornadaOrdinariaMin == null) continue;

      const { dias } = calculaKpisPersona({
        desde,
        hasta,
        ahora: now,
        horario,
        checadas: (checadasPor.get(u.id) ?? []).map((c) => ({
          id: c.id,
          tipo: c.type,
          at: c.timestamp,
          cierreAutomatico: c.cierreAutomatico,
          uniformeOk: c.uniformeOk,
        })),
        comidas: (comidasPor.get(u.id) ?? []).map((c) => ({
          inicio: c.checkinTime,
          fin: c.checkoutTime ?? null,
        })),
        actividades: [],
        festivos: Object.fromEntries(
          festivos.map((f) => {
            const como = comoLeToca(f, { userId: u.id });
            return [
              f.fecha,
              { nombre: f.nombre, trabaja: como.trabaja, entrada: como.horario?.entrada ?? null, salida: como.horario?.salida ?? null },
            ];
          }),
        ),
        fechaIngreso: u.fechaIngreso ?? null,
      });

      for (const d of dias) {
        const minutos = d.minutosExtra ?? 0;
        if (minutos <= 0) continue;
        candidates.push({ userId: u.id, fecha: d.fecha, minutos });
      }
    }

    let upserted = 0;
    for (const c of candidates) {
      const fecha = parseWorkDate(c.fecha);
      const existing = await this.ot().findFirst({
        where: { userId: c.userId, fecha, companyId: tenantId },
      });
      if (existing && existing.estado !== 'PENDIENTE') {
        // Decidido: no reabrir ni cambiar minutos (el jefe ya firmó).
        continue;
      }
      await this.ot().upsert({
        where: { userId_fecha: { userId: c.userId, fecha } },
        create: {
          userId: c.userId,
          fecha,
          minutos: c.minutos,
          estado: 'PENDIENTE',
          companyId: tenantId,
        },
        update: {
          minutos: c.minutos,
        },
      });
      upserted += 1;
    }

    return { from: desde, to: hasta, upserted, candidates };
  }

  /** De esas personas, las que `actor` sí puede decidir: la pantalla ofrece los botones con la misma regla que los acepta. */
  private async quienesDecide(actor: ActorExtra | null, userIds: number[]): Promise<Set<number>> {
    const out = new Set<number>();
    if (!actor || actor.puedeAprobar === false) return out;
    for (const id of new Set(userIds)) {
      const puede = await this.exigirSuperior(actor, id).then(
        () => true,
        (e: unknown) => {
          if (e instanceof ForbiddenException) return false;
          throw e;
        },
      );
      if (puede) out.add(id);
    }
    return out;
  }

  /**
   * El tiempo extra solo lo decide un jefe de la persona (Adam, 29-10): alguien arriba de ella en el
   * organigrama, o dirección. RH o contabilidad sin ser su jefe no lo aprueban, y nadie el suyo.
   */
  async exigirSuperior(actor: ActorExtra, userId: number): Promise<void> {
    if (actor.id === userId) throw new ForbiddenException('Nadie aprueba sus propias horas extra');
    if (esDireccion(actor)) return;
    const vistos = new Set<number>([userId]);
    let actual: number | null = userId;
    for (let i = 0; i < 15 && actual != null; i++) {
      const fila: { managerId: number | null } | null = await this.prisma.user.findUnique({
        where: { id: actual },
        select: { managerId: true },
      });
      const jefe: number | null = fila?.managerId ?? null;
      if (jefe == null || vistos.has(jefe)) break;
      if (jefe === actor.id) return;
      vistos.add(jefe);
      actual = jefe;
    }
    throw new ForbiddenException('Solo un jefe de esta persona puede decidir su tiempo extra');
  }

  async decide(
    id: number,
    estado: 'APROBADO' | 'RECHAZADO',
    actor: ActorExtra,
    nota?: string | null,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.ot().findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    if (!existing) throw new NotFoundException('Hora extra no encontrada');
    if (existing.estado !== 'PENDIENTE') {
      throw new BadRequestException('Solo se pueden decidir filas PENDIENTE');
    }
    await this.exigirSuperior(actor, existing.userId);
    return this.ot().update({
      where: { id },
      data: {
        estado,
        aprobadoPorId: actor.id,
        nota: nota?.trim() || null,
      },
      include: {
        user: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
        aprobadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });
  }

  async listRejections(
    filters: { from?: string; to?: string; userId?: number },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const fromDate = this.toDate(filters.from);
    const toDate = this.toDate(filters.to);
    if ((filters.from && !fromDate) || (filters.to && !toDate)) {
      throw new BadRequestException('Rango de fechas inválido');
    }
    const where: Record<string, unknown> = { ...companyWhere(tenantId) };
    if (fromDate || toDate) {
      where.at = {
        ...(fromDate ? { gte: fromDate } : {}),
        ...(toDate ? { lte: new Date(toDate.getTime() + DIA_MS - 1) } : {}),
      };
    }
    if (filters.userId) where.userId = filters.userId;

    return this.rejections().findMany({
      where,
      include: {
        user: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
      },
      orderBy: { at: 'desc' },
      take: 500,
    });
  }
}

/** Quien decide el tiempo extra: su id y lo que dice si es de dirección. */
export type ActorExtra = { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean; /** `false`: su rol no pasa la puerta de aprobar aunque sea su jefe. */ puedeAprobar?: boolean };
