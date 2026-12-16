import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { TraspasoCotizacionesService } from './traspaso-cotizaciones.service.js';

function empresa(companyId: number | null): number {
  if (companyId == null) throw new BadRequestException('No se pudo determinar la empresa activa.');
  return companyId;
}

/** Usuarios › Desactivar: a quién pasan las cotizaciones abiertas de la persona (fila 1.6). */
@Controller('users')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class TraspasoCotizacionesController {
  constructor(private readonly traspaso: TraspasoCotizacionesService) {}

  @Get(':id/cotizaciones-abiertas')
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async abiertas(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.traspaso.abiertas(id, empresa(companyId));
  }

  @Post(':id/cotizaciones-abiertas/pasar')
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async pasar(
    @CurrentUser() actor: { id?: number; nombre?: string },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { aUserId?: unknown },
    @CurrentCompanyId() companyId: number | null,
  ) {
    const cid = empresa(companyId);
    return this.traspaso.pasar(id, Number(body?.aUserId), { id: actor?.id, nombre: actor?.nombre }, cid);
  }
}
