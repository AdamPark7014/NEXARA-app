import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { DelegacionAprobacionesService } from './delegacion-aprobaciones.service.js';
import { PERMISOS_DECIDIR_FLUJO } from './delegacion-aprobaciones.js';

/**
 * «Cuando no esté»: delegar mis aprobaciones del flujo a otra persona entre dos días. Siempre trabaja con la
 * persona de la sesión (no hay «delegar por otro»). Crear exige poder decidir aprobaciones; ver lo mío y cancelar
 * solo piden sesión (el servicio revisa que la delegación sea mía, de quien la recibió o de la dirección).
 */
@Controller('workflow/delegaciones')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class DelegacionAprobacionesController {
  constructor(private readonly service: DelegacionAprobacionesService) {}

  /** `{ delegadoId, desde, hasta, motivo }` con días `AAAA-MM-DD` (México), ambos inclusive. */
  @Post()
  @RBAC({ anyPermissions: PERMISOS_DECIDIR_FLUJO })
  crear(
    @CurrentUser() user: any,
    @Body() body: { delegadoId?: unknown; desde?: unknown; hasta?: unknown; motivo?: unknown },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.crear({ id: Number(user.id) }, body, companyId);
  }

  /** `[{ id, nombre }]`: a quién puedo delegar (activos de la empresa que sí pueden aprobar, sin mí). */
  @Get('candidatos')
  @RBAC({ anyPermissions: PERMISOS_DECIDIR_FLUJO })
  candidatos(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.candidatos({ id: Number(user.id) }, companyId);
  }

  /** `{ hoy, dadas, recibidas }`; con `?historial=1`, también lo cancelado o vencido de los últimos 90 días. */
  @Get('mias')
  @RBAC({})
  mias(
    @CurrentUser() user: any,
    @Query('historial') historial: string | undefined,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.mias({ id: Number(user.id) }, companyId, { historial: historial === '1' || historial === 'true' });
  }

  @Post(':id/cancelar')
  @RBAC({})
  cancelar(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.cancelar({ id: Number(user.id) }, id, companyId);
  }
}
