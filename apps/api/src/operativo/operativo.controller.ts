import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { OperativoService, type ActorOperativo } from './operativo.service.js';
import { ProspectosService, type ActorProspectos } from './prospectos.service.js';

/**
 * Operativo (`/erp/operativo`): clientes finales, actividades comerciales y tareas de la oficina.
 * La matriz de URLs abre el camino a quien cotiza (dirección, administración y encargados).
 */
@Controller('operativo')
@UseGuards(UrlAccessGuard, StaffOnlyGuard)
export class OperativoController {
  constructor(
    private readonly service: OperativoService,
    private readonly prospectosSvc: ProspectosService,
  ) {}

  @Get('resumen')
  resumen(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.resumen(companyId, this.actor(req));
  }

  @Get('actividades')
  actividades(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.actividades(this.actor(req), companyId, q);
  }

  @Post('actividades')
  crearActividad(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: unknown) {
    return this.service.crearActividad(this.actor(req), companyId, cuerpo);
  }

  @Get('clientes')
  clientes(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.clientes(this.actor(req), companyId, q);
  }

  /** `?nombre=&rfc=`: ¿ya existe? Va antes de `clientes/:id`. */
  @Get('clientes/parecidos')
  clientesParecidos(@CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.clientesParecidos(companyId, q);
  }

  @Post('clientes')
  crearCliente(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: Record<string, unknown>) {
    return this.service.crearCliente(this.actor(req), companyId, cuerpo);
  }

  @Get('clientes/:id')
  cliente(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.cliente(this.actor(req), companyId, id);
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

  /** Prospectos que siguen esperando, con el cliente que ya existe si lo reconocemos. */
  @Get('prospectos')
  prospectos(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.prospectosSvc.lista(this.actorProspectos(req), companyId);
  }

  /** Lo manda directo a un proyecto o a un ticket de servicio de un cliente que ya existe. */
  @Post('prospectos/:id/mandar')
  mandarProspecto(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: unknown) {
    return this.prospectosSvc.mandar(this.actorProspectos(req), companyId, id, cuerpo);
  }

  private actorProspectos(req: any): ActorProspectos {
    return { ...this.actor(req), orgRoleKey: req?.user?.orgRoleKey ?? null };
  }

  private actor(req: any): ActorOperativo {
    const u = req?.user ?? {};
    return {
      id: Number(u.id),
      roleKey: req?.rbac?.role ?? u.roleKey ?? null,
      email: u.email ?? null,
      isSuperAdmin: Boolean(u.isSuperAdmin || u.superadmin),
      permissions: Array.isArray(u.permissions) ? u.permissions : null,
      accesos: Array.isArray(u.accesos) ? u.accesos : null,
    };
  }
}
