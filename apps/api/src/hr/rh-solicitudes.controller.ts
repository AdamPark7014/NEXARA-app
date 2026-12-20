import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { SolicitudAprobacionService } from '../common/aprobaciones/solicitud-aprobacion.service.js';
import { RhSolicitudesService } from './rh-solicitudes.service.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { RbacGuard, RBAC } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';

@Controller('hr/solicitudes-aprobacion')
@UseGuards(UrlAccessGuard, RbacGuard)
export class RhSolicitudesController {
  constructor(
    private readonly svc: RhSolicitudesService,
    private readonly aprobaciones: SolicitudAprobacionService,
  ) {}

  @Get()
  @RBAC({ anyPermissions: [PERMISSIONS.HR_VIEW, PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.HR_APPROVE_LEAVE] })
  listar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('estado') estado?: string,
  ) {
    return this.svc.listar(user, Number(companyId), estado);
  }

  @Get('mis-pendientes')
  @RBAC({})
  misPendientes(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.svc.misPendientes(user, Number(companyId));
  }

  /** Regresar a pendiente un permiso o vacaciones ya decididos (motivo obligatorio; reglas en el servicio). */
  @Post(':id/regresar')
  @RBAC({})
  regresar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { motivo?: string },
  ) {
    return this.aprobaciones.regresar(id, Number(companyId), Number(user?.id), body?.motivo ?? '');
  }
}
