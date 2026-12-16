import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ServicioPortalGuard } from './servicio-portal.guard.js';
import { ServiciosPortalService } from './servicios-portal.service.js';
import { SalaService } from './sala.service.js';

/** Sala del cliente desde la ficha del cliente: la crea o la pone al día y devuelve el canal del Chat. */
@Controller('servicios')
@UseGuards(UrlAccessGuard)
export class SalaController {
  constructor(private readonly sala: SalaService) {}

  @Get('clientes/:id/sala')
  abrir(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.sala.salaNexara(u, c, id);
  }
}

/** La sala vista desde el portal: el cliente escribe en «Cliente directo» o en sus sucursales; cada sucursal, en la suya. */
@Controller('servicios/portal/sala')
@UseGuards(ServicioPortalGuard)
export class SalaPortalController {
  constructor(
    private readonly sala: SalaService,
    private readonly portal: ServiciosPortalService,
  ) {}

  private async sesion(req: any) {
    await this.portal.vigente(req.servicioPortal);
    return req.servicioPortal;
  }

  @Get()
  async ver(@Req() req: any, @Query('desde') desde?: string) {
    const n = Number(desde);
    return this.sala.verPortal(await this.sesion(req), Number.isInteger(n) && n > 0 ? n : undefined);
  }

  @Post()
  async escribir(@Req() req: any, @Body() body: any) {
    return this.sala.escribirPortal(await this.sesion(req), body ?? {});
  }
}
