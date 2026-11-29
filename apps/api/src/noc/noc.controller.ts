import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { NocService } from './noc.service.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';

/**
 * Cada ruta lee solo lo de la empresa activa de quien pregunta (`@CurrentCompanyId`). Antes ninguna la mandaba y el
 * NOC leía los sitios, cámaras, puertas y equipos de todas las empresas. Sin empresa, no devuelve nada.
 */
@Controller('noc')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class NocController {
  constructor(private readonly service: NocService) {}

  @Get('summary')
  @RBAC({ anyPermissions: [PERMISSIONS.NOC_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  summary(@CurrentCompanyId() companyId: number | null) {
    return this.service.getSummary(companyId);
  }

  @Get('devices')
  @RBAC({ anyPermissions: [PERMISSIONS.NOC_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  devices(
    @CurrentCompanyId() companyId: number | null,
    @Query('type') type?: string,
    @Query('status') status?: string,
  ) {
    return this.service.listDevices({ type, status, companyId });
  }

  @Get('alerts')
  @RBAC({ anyPermissions: [PERMISSIONS.NOC_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  alerts(@CurrentCompanyId() companyId: number | null) {
    return this.service.listAlerts(companyId);
  }
}
