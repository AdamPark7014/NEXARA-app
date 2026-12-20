import type { Request, Response } from 'express';
import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RbacGuard } from '../../common/rbac.guard.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { FileInterceptor } from '../../common/files/interceptores-subida.js';
import { getClientIpFromRequestMeta } from '../../common/security/security.utils.js';
import { FIRMA_MAX } from './recibo-reglas.js';
import { RecibosNominaService, type ViewerRecibo } from './recibos-nomina.service.js';

/**
 * «Mis recibos de nómina» (`/api/me/recibos-nomina`): todo el personal, solo lo suyo. Dirección y contabilidad con
 * montos también abren los ajenos por aquí (el servicio decide). Firmar es solo de la persona del recibo.
 */
@Controller('me/recibos-nomina')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class MisRecibosNominaController {
  constructor(private readonly recibos: RecibosNominaService) {}

  private viewer(user: any): ViewerRecibo {
    return {
      id: Number(user?.id),
      email: user?.email ?? null,
      roleKey: user?.roleKey ?? null,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      permissions: Array.isArray(user?.permissions) ? user.permissions : [],
    };
  }

  @Get()
  mios(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.recibos.mios(this.viewer(user), companyId);
  }

  @Get(':id')
  ver(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.recibos.ver(this.viewer(user), companyId, id);
  }

  @Get(':id/pdf')
  async pdf(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const a = await this.recibos.pdf(this.viewer(user), companyId, id);
    res.header('Content-Type', 'application/pdf');
    res.header('Content-Disposition', `inline; filename="${a.nombre}"`);
    res.header('Cache-Control', 'private, no-store');
    res.header('X-Content-Type-Options', 'nosniff');
    res.send(a.buffer);
  }

  @Get(':id/firma')
  async firma(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const b = await this.recibos.firmaPng(this.viewer(user), companyId, id);
    res.header('Content-Type', 'image/png');
    res.header('Cache-Control', 'private, no-store');
    res.header('X-Content-Type-Options', 'nosniff');
    res.send(b);
  }

  /** El correo tal como salió, para mostrarlo embebido (iframe con `sandbox` / WebView sin JavaScript). */
  @Get(':id/correos/:correoId/html')
  async correo(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Param('correoId', ParseIntPipe) correoId: number,
    @Res() res: Response,
  ) {
    const html = await this.recibos.correoHtml(this.viewer(user), companyId, id, correoId);
    res.header('Content-Type', 'text/html; charset=utf-8');
    res.header('Cache-Control', 'private, no-store');
    res.header('X-Content-Type-Options', 'nosniff');
    // Lo que se guardó es HTML nuestro, pero se sirve sin scripts ni formularios por si acaso.
    res.header('Content-Security-Policy', "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; frame-ancestors 'self' https://app.nexara.com.mx");
    res.send(html);
  }

  /** POST …/:id/firmar — multipart: `firma` (PNG del trazo) y `acepto=true`. */
  @Post(':id/firmar')
  @UseInterceptors(FileInterceptor('firma', { limits: { fileSize: FIRMA_MAX, files: 1 } }))
  firmar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { acepto?: string | boolean },
    @UploadedFile() archivo: { buffer?: Buffer } | undefined,
    @Req() req: Request,
  ) {
    const equipo = [req.headers['x-app-version'], req.headers['user-agent']].filter(Boolean).join(' · ');
    return this.recibos.firmar(this.viewer(user), companyId, id, {
      firma: archivo?.buffer ?? null,
      acepto: body?.acepto,
      ip: getClientIpFromRequestMeta(req.headers['x-forwarded-for'], req.ip) || null,
      equipo: String(equipo || ''),
    });
  }
}
