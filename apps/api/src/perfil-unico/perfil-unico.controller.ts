import { Controller, Get, Param, ParseIntPipe, UnauthorizedException, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import type { Alcanzador } from '../me/equipo-alcance.js';
import { PerfilUnicoService } from './perfil-unico.service.js';

/**
 * Perfil único de instaladores y soporte (punto 6.6): sus actividades, viáticos, vehículo, herramienta, kit y
 * rendimiento en una sola respuesta. Bajo `/api/me`, que ya se abre en lectura a todo el personal.
 */
@Controller('me')
@UseGuards(AuthGuard('jwt'))
export class PerfilUnicoController {
  constructor(private readonly service: PerfilUnicoService) {}

  private viewer(user: any): Alcanzador {
    // Un cliente también puede traer sesión de usuario normal: ahí lo único que lo distingue es su rol.
    if (!user?.id || user?.isClient || user?.isBranchUser || user?.roleKey === ROLES.CLIENTE) throw new UnauthorizedException('Token de usuario inválido');
    return { id: Number(user.id), email: user.email ?? null, roleKey: user.roleKey ?? null, isSuperAdmin: Boolean(user.isSuperAdmin) };
  }

  @Get('perfil')
  mio(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.service.mio(this.viewer(user), companyId);
  }

  /** El de otra persona: solo quien la alcanza (dirección, su jefe o su despacho). */
  @Get('perfil/de/:id')
  de(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.de(this.viewer(user), companyId, id);
  }

  /** La ficha que se abre al tocar una foto o un nombre: quién es, para cualquier compañero, y qué más puede abrir quien mira. */
  @Get('persona/:id')
  ficha(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.ficha(this.viewer(user), companyId, id);
  }
}
