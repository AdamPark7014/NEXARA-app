import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AccountingService } from './accounting.service.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { ModulePolicyService } from '../common/tenant/module-policy.service.js';
import { accesoDeLaPortada, type UsuarioMesa } from './mesa-contable/mesa-contable.controller.js';

@Controller('accounting/workspace')
@UseGuards(UrlAccessGuard)
export class AccountingWorkspaceController {
  constructor(
    private readonly service: AccountingService,
    private readonly policy: ModulePolicyService,
  ) {}

  @Get('dashboard')
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONTABILIDAD_VIEW,
      PERMISSIONS.INVOICING_VIEW,
      PERMISSIONS.CONSOLE_ADMIN,
    ],
  })
  async dashboard(
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: UsuarioMesa,
  ) {
    const panel = await this.service.getWorkspaceDashboard(companyId, from, to);
    const politica = await this.policy.puedeUsar('employee-payments', user, companyId);
    if (accesoDeLaPortada(user, politica).nomina) return panel;
    // Cuánto se paga al personal solo lo ve quien abre Nómina: aquí llegaba a todo el que veía Contabilidad.
    return { ...panel, prenominaDraftTotal: 0, alerts: panel.alerts.filter((a) => a.id !== 'prenomina-draft') };
  }
}
