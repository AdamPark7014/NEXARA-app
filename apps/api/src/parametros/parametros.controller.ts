import { Body, Controller, ForbiddenException, Get, Param, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ParametrosService } from './parametros.service.js';

/**
 * `GET /api/parametros` (cualquiera con sesión: son reglas, no datos de personas) y
 * `PUT /api/parametros/:clave` (solo dirección; vacío = valor de fábrica). Cada cambio queda en la
 * bitácora de auditoría.
 */
@Controller('parametros')
@UseGuards(AuthGuard('jwt'))
export class ParametrosController {
  constructor(private readonly parametros: ParametrosService) {}

  @Get()
  todos(@CurrentCompanyId() companyId: number | null) {
    return this.parametros.todos(companyId);
  }

  @Put(':clave')
  guardar(
    @Param('clave') clave: string,
    @Body() body: { valor?: unknown },
    @CurrentUser() user: { id: number; isSuperAdmin?: boolean },
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!user?.isSuperAdmin) throw new ForbiddenException('Los parámetros de la empresa los cambia dirección');
    return this.parametros.guardar(requireCompanyId(companyId), clave, body?.valor, user.id);
  }
}
