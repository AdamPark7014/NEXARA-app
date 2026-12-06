import { Body, Controller, ForbiddenException, Get, Param, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ReglasAprobacionService } from './reglas-aprobacion.service.js';

/**
 * `GET /api/reglas-aprobacion` (cualquiera con sesión: dice quién firma, no datos de personas) y
 * `PUT /api/reglas-aprobacion/:flujo` con `{ pasos: [{ rolKey, etiqueta, montoDesde? }] }`
 * (solo dirección; `pasos: []` = volver a la de fábrica). Cada cambio queda en la bitácora.
 */
@Controller('reglas-aprobacion')
@UseGuards(AuthGuard('jwt'))
export class ReglasAprobacionController {
  constructor(private readonly reglas: ReglasAprobacionService) {}

  @Get()
  vigentes(@CurrentCompanyId() companyId: number | null) {
    return this.reglas.vigentes(companyId);
  }

  @Put(':flujo')
  guardar(
    @Param('flujo') flujo: string,
    @Body() body: { pasos?: unknown },
    @CurrentUser() user: { id: number; isSuperAdmin?: boolean },
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!user?.isSuperAdmin) throw new ForbiddenException('Quién firma cada flujo lo decide dirección');
    return this.reglas.guardar(requireCompanyId(companyId), flujo, body?.pasos ?? null, user.id);
  }
}
