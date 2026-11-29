import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { LabService } from './lab.service.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { esSuperAdmin } from '../common/tenant/module-policy.js';

/**
 * Las banderas de /api/lab son de la PLATAFORMA (`companyId` nulo): una sola fila rige para todas las empresas
 * (`lab.ai.live` prende el gasto de IA, `product.ai.triage` el triage con IA). `lab.access` lo tiene el CEO de cada
 * empresa, así que el permiso no basta: cambiar, crear o borrar una bandera exige ser super administrador.
 * Leerlas (`listFlags`) sigue como siempre.
 */
const MENSAJE_BANDERA_DE_PLATAFORMA =
  'Las banderas rigen para todas las empresas: solo las cambia un administrador de la plataforma.';

function exigirPlataforma(user: unknown): void {
  if (!esSuperAdmin(user as never)) throw new ForbiddenException(MENSAJE_BANDERA_DE_PLATAFORMA);
}

@Controller('lab')
@UseGuards(RbacGuard)
export class LabController {
  constructor(private readonly svc: LabService) {}

  // ── Feature Flags ────────────────────────────────────────────────
  @Get('flags')
  @RBAC({ anyPermissions: [PERMISSIONS.LAB_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  listFlags(@Query('scope') scope?: string) {
    return this.svc.listFlags(scope);
  }

  @Patch('flags/:key')
  @RBAC({ anyPermissions: [PERMISSIONS.LAB_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  setFlag(@Param('key') key: string, @Body('enabled') enabled: boolean, @CurrentUser() user?: unknown) {
    exigirPlataforma(user);
    return this.svc.setFlag(key, Boolean(enabled));
  }

  @Post('flags')
  @RBAC({ anyPermissions: [PERMISSIONS.LAB_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  upsertFlag(
    @Body() dto: { key: string; scope: string; description?: string; enabled?: boolean; metadata?: any },
    @CurrentUser() user?: unknown,
  ) {
    exigirPlataforma(user);
    return this.svc.upsertFlag(dto);
  }

  @Delete('flags/:key')
  @RBAC({ anyPermissions: [PERMISSIONS.LAB_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  deleteFlag(@Param('key') key: string, @CurrentUser() user?: unknown) {
    exigirPlataforma(user);
    return this.svc.deleteFlag(key);
  }

  // ── AI Sandbox ────────────────────────────────────────────────────
  @Post('ai')
  @RBAC({ anyPermissions: [PERMISSIONS.LAB_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  ai(@Body() dto: { model: string; prompt: string; systemPrompt?: string }) {
    return this.svc.runAiPrompt(dto);
  }

  // ── Health resumido ───────────────────────────────────────────────
  @Get('health-summary')
  @RBAC({ anyPermissions: [PERMISSIONS.LAB_ACCESS, PERMISSIONS.CONSOLE_ADMIN] })
  health() {
    return this.svc.getHealthSummary();
  }
}
