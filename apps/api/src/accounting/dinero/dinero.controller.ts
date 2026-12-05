import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { DineroService } from './dinero.service.js';

/** `GET /api/accounting/dinero`: caja, por cobrar, por pagar y flujo a 13 semanas (FIN-11). */
@Controller('accounting/dinero')
@UseGuards(UrlAccessGuard, RbacGuard)
export class DineroController {
  constructor(private readonly dinero: DineroService) {}

  @Get()
  @RBAC({ anyPermissions: [PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.CONTABILIDAD_MANAGE, PERMISSIONS.ACCOUNTING_VIEW] })
  resumen(@CurrentCompanyId() companyId: number | null) {
    return this.dinero.resumen(companyId);
  }
}
