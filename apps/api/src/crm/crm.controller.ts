import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { CrmService, type ActorCrm } from './crm.service.js';
import { VendedorGuard } from './vendedor.guard.js';

/**
 * Ventas (`/erp/ventas`, y `ventas.nexara.com.mx`): prospectos y embudo de quien vende.
 * Entra quien vende por su puesto o por el acceso «También vende»; cada quien ve lo suyo.
 */
@Controller('crm')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, VendedorGuard)
export class CrmController {
  constructor(private readonly service: CrmService) {}

  @Get('resumen')
  resumen(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.resumen(this.actor(req), companyId);
  }

  @Get('prospectos')
  prospectos(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.prospectos(this.actor(req), companyId, q ?? {});
  }

  @Post('prospectos')
  crearProspecto(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: unknown) {
    return this.service.crearProspecto(this.actor(req), companyId, cuerpo);
  }

  @Post('prospectos/:id/tomar')
  tomar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.tomar(this.actor(req), companyId, id);
  }

  /** Calificar, perder (con motivo) o reabrir. */
  @Patch('prospectos/:id')
  cambiarProspecto(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: unknown) {
    return this.service.cambiarProspecto(this.actor(req), companyId, id, cuerpo);
  }

  @Post('prospectos/:id/oportunidad')
  convertir(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: unknown) {
    return this.service.convertir(this.actor(req), companyId, id, cuerpo);
  }

  /** Si ya es cliente: directo a su proyecto o a su ticket de servicio (misma regla que Operativo). */
  @Post('prospectos/:id/mandar')
  mandar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: unknown) {
    return this.service.mandar(this.actor(req), companyId, id, cuerpo);
  }

  @Get('embudo')
  embudo(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.embudo(this.actor(req), companyId, q ?? {});
  }

  /** Mover de etapa, o corregir título, monto y fecha de cierre. */
  @Patch('oportunidades/:id')
  cambiarOportunidad(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: unknown) {
    return this.service.cambiarOportunidad(this.actor(req), companyId, id, cuerpo);
  }

  /** Lo que toca hoy (y lo atrasado): a quién llamar, escribir o visitar. */
  @Get('seguimientos')
  seguimientos(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.seguimientos(this.actor(req), companyId, q ?? {});
  }

  /** Programa el siguiente contacto con un prospecto o una oportunidad; reemplaza al que estaba pendiente. */
  @Post('seguimientos')
  programar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: unknown) {
    return this.service.programarSeguimiento(this.actor(req), companyId, cuerpo);
  }

  /** Se hizo: qué dijo y, si va, cuándo sigue. */
  @Post('seguimientos/:id/hecho')
  hecho(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: unknown) {
    return this.service.seguimientoHecho(this.actor(req), companyId, id, cuerpo);
  }

  private actor(req: any): ActorCrm {
    const u = req?.user ?? {};
    return {
      id: Number(u.id),
      roleKey: u.roleKey ?? null,
      orgRoleKey: u.orgRoleKey ?? null,
      isSuperAdmin: Boolean(u.isSuperAdmin),
      permissions: Array.isArray(u.permissions) ? u.permissions : null,
      accesos: Array.isArray(u.accesos) ? u.accesos : [],
    };
  }
}
