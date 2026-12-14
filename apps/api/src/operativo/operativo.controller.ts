import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { OperativoService, type ActorOperativo } from './operativo.service.js';

/**
 * Operativo (`/erp/operativo`): clientes finales, actividades comerciales y tareas de la oficina.
 * La matriz de URLs abre el camino a quien cotiza (dirección, administración y encargados).
 */
@Controller('operativo')
@UseGuards(UrlAccessGuard, StaffOnlyGuard)
export class OperativoController {
  constructor(private readonly service: OperativoService) {}

  @Get('resumen')
  resumen(@CurrentCompanyId() companyId: number | null) {
    return this.service.resumen(companyId);
  }

  @Get('actividades')
  actividades(@CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.actividades(companyId, q);
  }

  @Post('actividades')
  crearActividad(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: unknown) {
    return this.service.crearActividad(this.actor(req), companyId, cuerpo);
  }

  @Get('clientes')
  clientes(@CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.clientes(companyId, q);
  }

  @Post('clientes')
  crearCliente(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: Record<string, unknown>) {
    return this.service.crearCliente(this.actor(req), companyId, cuerpo);
  }

  @Get('clientes/:id')
  cliente(@CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.cliente(companyId, id);
  }

  @Patch('clientes/:id')
  editarCliente(@CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: Record<string, unknown>) {
    return this.service.editarCliente(companyId, id, cuerpo);
  }

  @Post('clientes/:id/archivar')
  archivar(@CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.archivarCliente(companyId, id, true);
  }

  @Post('clientes/:id/reactivar')
  reactivar(@CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.archivarCliente(companyId, id, false);
  }

  private actor(req: any): ActorOperativo {
    const u = req?.user ?? {};
    return {
      id: Number(u.id),
      roleKey: req?.rbac?.role ?? u.roleKey ?? null,
      isSuperAdmin: Boolean(u.isSuperAdmin || u.superadmin),
      permissions: Array.isArray(u.permissions) ? u.permissions : null,
    };
  }
}
