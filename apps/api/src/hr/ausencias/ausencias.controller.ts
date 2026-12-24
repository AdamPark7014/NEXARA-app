import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { StaffOnlyGuard } from '../../common/security/staff-only.guard.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { AusenciasService, type AsignarAusencias, type SolicitarAusencia } from './ausencias.service.js';
import type { ActorAusencias } from './ausencias-reglas.js';

/** Vacaciones y permisos. Lo propio, cualquiera del personal; lo de otros lo revisa el servicio por persona. */
@Controller('ausencias')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard)
export class AusenciasController {
  constructor(private readonly svc: AusenciasService) {}

  private actor(req: any): ActorAusencias {
    const u = req?.user ?? {};
    return { id: Number(u.id ?? u.userId ?? 0), email: u.email ?? null, roleKey: u.roleKey ?? u.role?.key ?? null, isSuperAdmin: !!u.isSuperAdmin };
  }

  @RBAC({})
  @Get('mias')
  mias(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.svc.mias(this.actor(req), companyId);
  }

  @RBAC({})
  @Get('calendario')
  calendario(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    return this.svc.calendario(this.actor(req), { desde, hasta }, companyId);
  }

  @RBAC({})
  @Post('solicitar')
  solicitar(@Req() req: any, @Body() body: SolicitarAusencia, @CurrentCompanyId() companyId: number | null) {
    return this.svc.solicitar(this.actor(req), body ?? {}, companyId);
  }

  @RBAC({})
  @Post('asignar')
  asignar(@Req() req: any, @Body() body: AsignarAusencias, @CurrentCompanyId() companyId: number | null) {
    return this.svc.asignar(this.actor(req), body ?? {}, companyId);
  }

  @RBAC({})
  @Post('quitar')
  quitar(@Req() req: any, @Body() body: any, @CurrentCompanyId() companyId: number | null) {
    return this.svc.quitar(this.actor(req), body ?? {}, companyId);
  }

  @RBAC({})
  @Post(':id/decidir')
  decidir(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() body: any, @CurrentCompanyId() companyId: number | null) {
    return this.svc.decidir(this.actor(req), id, body ?? {}, companyId);
  }

  @RBAC({})
  @Post(':id/cancelar')
  cancelar(@Req() req: any, @Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.svc.cancelar(this.actor(req), id, companyId);
  }
}
