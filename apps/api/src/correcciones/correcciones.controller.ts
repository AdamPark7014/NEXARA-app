import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { RbacGuard } from '../common/rbac.guard.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import type { ActorCorreccion } from './correcciones-reglas.js';
import { CorreccionesService } from './correcciones.service.js';

/**
 * «Corregir»: qué se puede arreglar en un registro, arreglarlo o pedirlo, y contestar lo que otros piden.
 * Quién puede qué lo decide cada módulo (`modulos/`), con la misma regla que ya usaba.
 */
@Controller('correcciones')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard)
export class CorreccionesController {
  constructor(private readonly service: CorreccionesService) {}

  /** «Solicitar» de Asignar con IA: las actividades completas, con el cliente o el proyecto que falta crear. */
  @Post('altas')
  @HttpCode(200)
  pedirAlta(@Body() body: { actividades?: unknown; extras?: unknown }, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.pedirAlta(body ?? {}, actorDe(user), companyId);
  }

  @Post('solicitudes/:id/decidir')
  @HttpCode(200)
  decidir(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { aprobar?: boolean; nota?: string },
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.decidir(id, body ?? {}, actorDe(user), companyId);
  }

  @Post('solicitudes/:id/cancelar')
  @HttpCode(200)
  cancelar(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.cancelar(id, actorDe(user), companyId);
  }

  @Get(':modulo/:registro')
  opciones(
    @Param('modulo') modulo: string,
    @Param('registro') registro: string,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.opciones(modulo, registro, actorDe(user), companyId);
  }

  @Post(':modulo/:registro')
  @HttpCode(200)
  corregir(
    @Param('modulo') modulo: string,
    @Param('registro') registro: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.corregir(modulo, registro, body ?? {}, actorDe(user), companyId);
  }
}

function actorDe(user: any): ActorCorreccion {
  return {
    id: Number(user?.id),
    nombre: user?.nombre ?? null,
    email: user?.email ?? null,
    roleKey: user?.roleKey ?? null,
    isSuperAdmin: Boolean(user?.isSuperAdmin),
    permissions: Array.isArray(user?.permissions) ? user.permissions : [],
  };
}
