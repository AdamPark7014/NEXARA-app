import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ServicioPortalGuard } from './servicio-portal.guard.js';
import { ServiciosPortalService } from './servicios-portal.service.js';

/** Portal de cada cliente de servicio y de cada sucursal: levantar y seguir sus tickets. */
@Controller('servicios/portal')
export class ServiciosPortalController {
  constructor(private readonly portal: ServiciosPortalService) {}

  @Post('entrar')
  @HttpCode(200)
  entrar(@Body() body: any) {
    return this.portal.entrar(body?.correo, body?.contrasena);
  }

  @Get('yo')
  @UseGuards(ServicioPortalGuard)
  yo(@Req() req: any) {
    return this.portal.yo(req.servicioPortal);
  }

  @Get('tickets')
  @UseGuards(ServicioPortalGuard)
  tickets(@Req() req: any, @Query('vista') vista?: string) {
    return this.portal.tickets(req.servicioPortal, String(vista ?? 'abiertos'));
  }

  @Post('tickets')
  @UseGuards(ServicioPortalGuard)
  levantar(@Req() req: any, @Body() body: any) {
    return this.portal.levantar(req.servicioPortal, body ?? {});
  }

  @Get('tickets/:id')
  @UseGuards(ServicioPortalGuard)
  ticket(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.portal.ticket(req.servicioPortal, id);
  }

  @Post('tickets/:id/conformidad')
  @UseGuards(ServicioPortalGuard)
  @HttpCode(200)
  conformidad(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.portal.conformidad(req.servicioPortal, id, body ?? {});
  }

  @Post('sucursales')
  @UseGuards(ServicioPortalGuard)
  sucursal(@Req() req: any, @Body() body: any) {
    return this.portal.nuevaSucursal(req.servicioPortal, body ?? {});
  }
}
