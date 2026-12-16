import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { ServicioPortalGuard } from './servicio-portal.guard.js';
import { ServiciosPortalService } from './servicios-portal.service.js';
import { BovedaService } from './boveda.service.js';

/**
 * Caja fuerte de los clientes de servicio, del lado de Nexara. La ficha de 5 minutos viaja en el cuerpo (`ficha`),
 * nunca en la URL, y ver una contraseña es POST para que ningún caché ni bitácora de accesos la guarde.
 */
@Controller('servicios')
@UseGuards(UrlAccessGuard)
export class BovedaController {
  constructor(private readonly b: BovedaService) {}

  @Get('clientes/:id/caja')
  vista(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.b.vistaNexara(u, c, id);
  }

  @Get('clientes/:id/caja/bitacora')
  bitacora(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.b.bitacoraNexara(u, c, id);
  }

  @Post('caja/codigo')
  @HttpCode(200)
  codigo(@CurrentUser() u: any, @Body() body: any) {
    return this.b.pedirCodigo(u, body?.contrasena);
  }

  @Post('caja/abrir')
  @HttpCode(200)
  abrir(@CurrentUser() u: any, @Body() body: any) {
    return this.b.confirmarCodigo(u, body?.codigo);
  }

  @Post('caja/secretos/:id/ver')
  @HttpCode(200)
  ver(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.revelarNexara(u, c, id, body?.ficha);
  }

  @Post('clientes/:id/caja/equipos')
  equipo(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.guardarEquipoNexara(u, c, id, body ?? {}, body?.ficha);
  }

  @Patch('caja/secretos/:id')
  cambiar(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.cambiarEquipoNexara(u, c, id, body ?? {}, body?.ficha);
  }

  @Post('caja/secretos/:id/borrar')
  @HttpCode(200)
  borrar(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.borrarEquipoNexara(u, c, id, body?.ficha);
  }

  @Put('clientes/:id/caja/acceso')
  acceso(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.accesoNexara(u, c, id, body ?? {}, body?.ficha);
  }

  @Post('clientes/:id/caja/activar')
  @HttpCode(200)
  activar(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.activarNexara(u, c, id, body ?? {});
  }

  @Post('clientes/:id/caja/alta/previa')
  @HttpCode(200)
  altaPrevia(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.altaPrevia(u, c, id, body ?? {});
  }

  @Post('clientes/:id/caja/alta')
  alta(@CurrentUser() u: any, @CurrentCompanyId() c: number | null, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.altaMasiva(u, c, id, body ?? {}, body?.ficha);
  }
}

/** La caja fuerte vista desde el portal: el cliente ve todo lo suyo; cada sucursal, solo lo suyo. */
@Controller('servicios/portal/caja')
@UseGuards(ServicioPortalGuard)
export class BovedaPortalController {
  constructor(
    private readonly b: BovedaService,
    private readonly portal: ServiciosPortalService,
  ) {}

  /** Cada petición revisa que el acceso siga vivo: apagar un acceso corta también la caja. */
  private async sesion(req: any) {
    await this.portal.vigente(req.servicioPortal);
    return req.servicioPortal;
  }

  @Get()
  async vista(@Req() req: any) {
    return this.b.vistaPortal(await this.sesion(req));
  }

  @Get('bitacora')
  async bitacora(@Req() req: any) {
    return this.b.bitacoraPortal(await this.sesion(req));
  }

  @Post('configurar')
  @HttpCode(200)
  async configurar(@Req() req: any, @Body() body: any) {
    return this.b.configurarPortal(await this.sesion(req), body ?? {});
  }

  @Post('abrir')
  @HttpCode(200)
  async abrir(@Req() req: any, @Body() body: any) {
    return this.b.abrirPortal(await this.sesion(req), body?.contrasena);
  }

  @Post('secretos/:id/ver')
  @HttpCode(200)
  async ver(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.revelarPortal(await this.sesion(req), id, body?.ficha);
  }

  @Post('equipos')
  async equipo(@Req() req: any, @Body() body: any) {
    return this.b.guardarEquipoPortal(await this.sesion(req), body ?? {}, body?.ficha);
  }

  @Patch('secretos/:id')
  async cambiar(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.cambiarEquipoPortal(await this.sesion(req), id, body ?? {}, body?.ficha);
  }

  @Post('secretos/:id/borrar')
  @HttpCode(200)
  async borrar(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return this.b.borrarEquipoPortal(await this.sesion(req), id, body?.ficha);
  }

  @Put('acceso')
  async acceso(@Req() req: any, @Body() body: any) {
    return this.b.accesoPortal(await this.sesion(req), body ?? {}, body?.ficha);
  }

  @Post('activar')
  @HttpCode(200)
  async activar(@Req() req: any, @Body() body: any) {
    return this.b.activarPortal(await this.sesion(req), body ?? {}, body?.ficha);
  }

  @Post('recuperar')
  @HttpCode(200)
  async recuperar(@Req() req: any) {
    return this.b.recuperarPortal(await this.sesion(req));
  }

  @Post('restablecer')
  @HttpCode(200)
  async restablecer(@Req() req: any, @Body() body: any) {
    return this.b.restablecerPortal(await this.sesion(req), body ?? {});
  }
}
