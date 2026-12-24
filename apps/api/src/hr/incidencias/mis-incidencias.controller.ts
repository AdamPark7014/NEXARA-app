import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { IncidenciasTableroService, type Sesion } from './incidencias-tablero.service.js';

/** Lo de cada quien: ver sus incidencias, escribir su versión y, si tiene gente a cargo, consultar las de su gente. */
@Controller('me/incidencias')
@UseGuards(AuthGuard('jwt'), UrlAccessGuard)
export class MisIncidenciasController {
  constructor(private readonly svc: IncidenciasTableroService) {}

  @Get()
  mias(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null, @Query('mes') mes?: string) {
    return this.svc.mias(user, companyId, mes);
  }

  @Get(':id')
  detalle(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.svc.detalle(user, companyId, id);
  }

  @Post(':id/version')
  version(@CurrentUser() user: Sesion, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: { texto?: unknown }) {
    return this.svc.escribirVersion(user, companyId, id, body);
  }
}
