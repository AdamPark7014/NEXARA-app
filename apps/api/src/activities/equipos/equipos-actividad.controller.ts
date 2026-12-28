import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { soloSusTareas } from '../../common/rbac/solo-lo-suyo.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { EquiposActividadService } from './equipos-actividad.service.js';

/** Catálogo de equipos (modelo único de actividades, 18-12-2026): buscar y «Agregar otro». */
@Controller('equipos-catalogo')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class EquiposCatalogoController {
  constructor(private readonly service: EquiposActividadService) {}

  @Get()
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  buscar(@Query('q') q: string | undefined, @Query('familia') familia: string | undefined, @CurrentCompanyId() companyId: number | null) {
    return this.service.catalogo(companyId, q ?? '', familia ?? null);
  }

  /** También quien está en el sitio: el técnico encuentra un equipo que nadie había dado de alta. */
  @Post()
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  agregar(
    @Body() body: { familia?: string; nombre?: string; marca?: string; modelo?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.agregar(companyId, Number(user?.id), body ?? {});
  }
}

/** Equipos de una actividad: cuáles y cuántos (quien asigna) y lo que se llena en sitio (quien la hace). */
@Controller('activities/:id/equipos')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class EquiposActividadController {
  constructor(private readonly service: EquiposActividadService) {}

  @Get()
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.EVIDENCES_VIEW] })
  listar(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.service.deActividad(id, companyId);
  }

  @Put()
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.ACTIVITIES_VIEW] })
  reemplazar(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { equipos?: unknown },
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user?: { id?: number; permissions?: string[]; isSuperAdmin?: boolean; roleKey?: string | null; email?: string | null },
  ) {
    // Quien asigna los define; quien se autoasigna una instalación, los de su propia actividad antes de empezarla
    // (auditoría 19-12, F4).
    const gestor = !user || user.isSuperAdmin || (!soloSusTareas(user) && (user.permissions ?? []).includes(PERMISSIONS.ACTIVITIES_MANAGE));
    return this.service.reemplazar(id, companyId, body?.equipos, gestor ? null : Number(user!.id));
  }

  @Patch(':filaId')
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE] })
  valores(
    @Param('id', ParseIntPipe) id: number,
    @Param('filaId', ParseIntPipe) filaId: number,
    @Body() body: { valores?: unknown },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.guardarValores(id, filaId, companyId, user ?? {}, body?.valores);
  }
}
