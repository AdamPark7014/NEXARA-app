import type { Prisma } from '@prisma/client';
import { avisoDeDecisionRepetida, quienDecidio } from '../common/decision-ya-tomada.js';
import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { PERMISSIONS } from '../common/permissions.js';
import {
  appendTrail,
  buildApprovalChain,
  canActOnStep,
  isTerminalApproved,
  stepRoleAt,
  type TrailEntry,
} from '../common/rbac/hierarchical-approval.js';
import { ROLES, type RoleKey } from '../common/rbac/roles.v2.js';
import { assertCompanyAccess, companyWhere, mergeCompanyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { normalizePaymentStatus } from '../common/status/operational-status.js';

export interface CreateFineDto {
  usuarioId: number;
  tipo: 'actividad' | 'vehiculo' | 'asistencia' | 'herramienta';
  razon: string;
  descripcion?: string;
  monto: number;
  referenciaId?: number;
}

export interface UpdateFineDto {
  razon?: string;
  descripcion?: string;
  monto?: number;
  estatusPago?: string;
  notas?: string;
}

@Injectable()
export class FinesService {
  constructor(
    private prisma: PrismaService,
    private notificationHierarchy: NotificationHierarchyService,
    /** Quién firma (tabla `reglas_aprobacion`). Sin él, o sin filas, rige la cadena de fábrica. */
    @Optional() private readonly reglasAprobacion?: ReglasAprobacionService,
  ) {}

  private resolveActorRole(actor: any): RoleKey | null {
    if (actor?.isSuperAdmin) return ROLES.SUPER_ADMIN;
    return actor?.roleKey ?? actor?.role?.orgRoleKey ?? null;
  }

  private amountOf(fine: { monto: unknown }) {
    return typeof fine.monto === 'object' && fine.monto && 'toNumber' in (fine.monto as object)
      ? (fine.monto as { toNumber: () => number }).toNumber()
      : Number(fine.monto) || 0;
  }

  async create(data: CreateFineDto, companyId?: number | null, creadoPorId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const fine = await this.prisma.fine.create({
      data: {
        companyId: tenantId,
        usuarioId: data.usuarioId,
        tipo: data.tipo,
        razon: data.razon,
        descripcion: data.descripcion,
        monto: data.monto,
        referenciaId: data.referenciaId,
        creadoPorId: creadoPorId ?? null,
        estatusPago: 'Pendiente',
        estatusAprobacion: 'Pendiente',
        approvalStep: 0,
        approvalTrail: [],
      },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
      },
    });

    // La notificación al usuario se envía cuando el CEO aprueba la multa (approveOrReject).

    return fine;
  }

  async findAll(currentUser?: any, query?: PaginationQueryDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const include = {
      usuario: {
        select: {
          id: true,
          nombre: true,
          avatarUrl: true,
          email: true,
          departmentId: true,
          role: {
            select: {
              id: true,
              nombre: true,
              accesoConsoleAdmin: true,
            },
          },
        },
      },
    };

    let where: any = { ...companyWhere(tenantId) };

    if (currentUser?.isSuperAdmin) {
      // tenant scope only
    } else if (
      currentUser?.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN) ||
      currentUser?.permissions?.includes(PERMISSIONS.ACTIVITIES_MANAGE)
    ) {
      // Legacy admin or v2 OPS manager: team scope within same department
      where = {
        ...companyWhere(tenantId),
        usuario: {
          AND: [
            { departmentId: currentUser.departmentId },
            { role: { accesoConsoleAdmin: false } },
          ],
        },
      };
    } else {
      return [];
    }

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.fine.findMany({ where, include, orderBy: { fechaCreacion: 'desc' }, skip: query.skip, take: query.take }),
        this.prisma.fine.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }

    return this.prisma.fine.findMany({ where, include, orderBy: { fechaCreacion: 'desc' } });
  }

  async findByUser(usuarioId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.fine.findMany({
      where: { usuarioId, ...companyWhere(tenantId) },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
      },
      orderBy: {
        fechaCreacion: 'desc',
      },
    });
  }

  async findByType(tipo: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.fine.findMany({
      where: { tipo, ...companyWhere(tenantId) },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
      },
      orderBy: {
        fechaCreacion: 'desc',
      },
    });
  }

  async findByUserAndType(usuarioId: number, tipo: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.fine.findMany({
      where: { usuarioId, tipo, ...companyWhere(tenantId) },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
      },
      orderBy: {
        fechaCreacion: 'desc',
      },
    });
  }

  private async findScopedFine(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const fine = await this.prisma.fine.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(fine, tenantId, 'Multa');
    return fine!;
  }

  async update(id: number, data: UpdateFineDto, companyId?: number | null) {
    const actual = await this.findScopedFine(id, companyId);
    // Una multa ya decidida no cambia de monto, motivo ni persona por la edición: solo su estatus de pago (19-12).
    if (['Aprobado', 'Rechazado'].includes(String(actual.estatusAprobacion))) {
      const cambiosDeFondo = Object.keys(data ?? {}).filter(
        (k) => k !== 'estatusPago' && (data as Record<string, unknown>)[k] !== undefined,
      );
      if (cambiosDeFondo.length) {
        throw new BadRequestException('La multa ya fue decidida: solo se puede registrar su pago.');
      }
    }

    // El panel de RRHH enviaba 'Pagado' y la tabla de multas 'Pagada' para el
    // mismo estado, así que una multa pagada desde un sitio seguía apareciendo
    // pendiente en el otro. Se normaliza en la escritura para que la base de
    // datos deje de acumular variantes.
    const normalized: UpdateFineDto = { ...data };
    if (normalized.estatusPago !== undefined) {
      const canonical = normalizePaymentStatus(normalized.estatusPago);
      if (!canonical) {
        throw new BadRequestException(`Estatus de pago no válido: ${normalized.estatusPago}`);
      }
      normalized.estatusPago = canonical;
    }

    return this.prisma.fine.update({
      where: { id },
      data: normalized,
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
      },
    });
  }

  async approveOrReject(id: number, actor: any, action: 'approve' | 'reject', note?: string, companyId?: number | null) {
    const fine = await this.findScopedFine(id, companyId);
    if (['Rechazado', 'Aprobado'].includes(fine.estatusAprobacion)) {
      const autorizada = fine.estatusAprobacion === 'Aprobado';
      const quien = quienDecidio(fine.approvalTrail, autorizada);
      return { ...fine, avisoDecision: avisoDeDecisionRepetida(action, { autorizada, quien }, actor?.id, 'a') };
    }

    const amount = this.amountOf(fine);
    const chain = this.reglasAprobacion
      ? (await this.reglasAprobacion.cadena('multas', amount, (fine as any).companyId ?? companyId, (fine as any).fechaCreacion ?? null)).chain
      : buildApprovalChain('multas', amount);
    const step = fine.approvalStep ?? 0;
    const actorRole = this.resolveActorRole(actor);
    if (!actor?.isSuperAdmin && !canActOnStep(actorRole, step, chain)) {
      throw new ForbiddenException('No tienes permisos para autorizar en este paso del flujo');
    }
    // Nadie decide su propia multa (auditoría 19-12).
    if (!actor?.isSuperAdmin && actorRole !== 'ceo' && Number(fine.usuarioId) === Number(actor?.id)) {
      throw new ForbiddenException('No puedes decidir una multa tuya: la decide quien sigue en la cadena.');
    }
    // Quien la puso tampoco la aprueba (sí puede retirarla rechazándola).
    if (action === 'approve' && !actor?.isSuperAdmin && actorRole !== 'ceo' && (fine as any).creadoPorId != null && Number((fine as any).creadoPorId) === Number(actor?.id)) {
      throw new ForbiddenException('Tú pusiste esta multa: la aprueba quien sigue en la cadena.');
    }

    const trailEntry: TrailEntry = {
      role: stepRoleAt(chain, step) ?? actorRole ?? 'unknown',
      userId: actor.id,
      userName: actor.nombre,
      action,
      at: new Date().toISOString(),
      note: note?.trim() || undefined,
    };
    const trail = appendTrail(fine.approvalTrail as TrailEntry[] | null, trailEntry);

    // Solo si sigue en el paso que se leyó: con dos personas a la vez no se brinca una firma ni se pisa la otra decisión.
    const decidir = async (data: Prisma.FineUpdateManyMutationInput) => {
      const { count } = await this.prisma.fine.updateMany({ where: { id, estatusAprobacion: fine.estatusAprobacion, approvalStep: fine.approvalStep }, data });
      if (!count) throw new BadRequestException('Alguien más la acaba de decidir: actualiza la pantalla.');
      return this.prisma.fine.findUniqueOrThrow({ where: { id }, include: { usuario: { select: { id: true, nombre: true, email: true, avatarUrl: true } } } });
    };

    if (action === 'reject') {
      return decidir({ estatusAprobacion: 'Rechazado', approvalTrail: trail });
    }

    const nextStep = step + 1;
    if (isTerminalApproved(nextStep, chain)) {
      const updated = await decidir({ approvalStep: nextStep, approvalTrail: trail, estatusAprobacion: 'Aprobado' });
      await this.notificationHierarchy.notifyFineCreated(
        fine.usuarioId,
        id,
        fine.razon,
        amount,
        fine.tipo,
      );
      return updated;
    }

    return decidir({ approvalStep: nextStep, approvalTrail: trail, estatusAprobacion: 'Pendiente' });
  }

  async delete(id: number, companyId?: number | null) {
    await this.findScopedFine(id, companyId);
    return this.prisma.fine.delete({
      where: { id },
    });
  }

  async getTotalByUser(usuarioId: number, tipo?: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const fines = await this.prisma.fine.findMany({
      where: mergeCompanyWhere(
        {
          usuarioId,
          ...(tipo && { tipo }),
        },
        tenantId,
      ),
      select: {
        monto: true,
      },
    });
    return fines.reduce((sum, fine) => sum + Number(fine.monto), 0);
  }

  async getCountByUser(usuarioId: number, tipo?: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.fine.count({
      where: mergeCompanyWhere(
        {
          usuarioId,
          ...(tipo && { tipo }),
        },
        tenantId,
      ),
    });
  }
}
