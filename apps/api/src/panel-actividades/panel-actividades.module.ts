import { Controller, Get, Injectable, Module, UseGuards } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { panel, type ActividadEnCurso } from './quien-hace-que.js';

@Injectable()
export class PanelActividadesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Quién tiene el reloj corriendo ahora mismo, en qué y cuánto lleva hoy. Solo lectura. */
  async enCurso(companyId: number | null, ahora = new Date()) {
    const tenantId = requireCompanyId(companyId);
    const sesiones = await this.prisma.activityWorkSession.findMany({
      where: { companyId: tenantId, endedAt: null },
      select: { userId: true, activityId: true, startedAt: true },
      orderBy: { startedAt: 'asc' },
      take: 500,
    });
    if (!sesiones.length) return panel([], new Map(), new Map(), new Map(), ahora);
    const actividadIds = [...new Set(sesiones.map((s) => s.activityId))];
    const userIds = [...new Set(sesiones.map((s) => s.userId))];
    const inicioDelDia = new Date(ahora.getTime() - 18 * 3600 * 1000);
    const [actividades, usuarios, cerradas] = await Promise.all([
      this.prisma.activity.findMany({
        where: { id: { in: actividadIds }, companyId: tenantId, deletedAt: null },
        select: {
          id: true, titulo: true, coreKind: true, cotizacionId: true, cctvDisenoId: true, projectId: true, clientId: true, tiempoEstimadoMin: true,
          project: { select: { title: true } },
          client: { select: { name: true } },
        },
      }),
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, nombre: true } }),
      this.prisma.activityWorkSession.findMany({
        where: { companyId: tenantId, activityId: { in: actividadIds }, userId: { in: userIds }, endedAt: { not: null, gte: inicioDelDia } },
        select: { userId: true, activityId: true, startedAt: true, endedAt: true },
      }),
    ]);
    const mapa = new Map<number, ActividadEnCurso>(
      actividades.map((a: any) => [a.id, {
        id: a.id, titulo: a.titulo, coreKind: a.coreKind, cotizacionId: a.cotizacionId, cctvDisenoId: a.cctvDisenoId, projectId: a.projectId, clientId: a.clientId,
        proyecto: a.project?.title ?? null, cliente: a.client?.name ?? null, tiempoEstimadoMin: a.tiempoEstimadoMin,
      }]),
    );
    const previos = new Map<string, number>();
    for (const c of cerradas) {
      const k = `${c.userId}:${c.activityId}`;
      previos.set(k, (previos.get(k) ?? 0) + Math.max(0, Math.round((c.endedAt!.getTime() - c.startedAt.getTime()) / 60000)));
    }
    return panel(sesiones, mapa, new Map(usuarios.map((u) => [u.id, u.nombre])), previos, ahora);
  }
}

@Controller('actividades-panel')
@UseGuards(RbacGuard)
export class PanelActividadesController {
  constructor(private readonly service: PanelActividadesService) {}

  @Get('en-curso')
  // Quien asigna (ACTIVITIES_MANAGE) y RH (Tere supervisa a todos, 18-12-2026); la matriz de URLs cierra al resto.
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.HR_MANAGE] })
  enCurso(@CurrentCompanyId() companyId: number | null) {
    return this.service.enCurso(companyId);
  }
}

@Module({ imports: [PrismaModule], controllers: [PanelActividadesController], providers: [PanelActividadesService] })
export class PanelActividadesModule {}
