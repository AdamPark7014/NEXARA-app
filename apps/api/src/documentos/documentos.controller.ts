import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { UrlAccessGuard } from '../common/rbac/url-access.guard.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { esDireccion } from '../me/equipo-alcance.js';
import { DocumentosService, type ActorDocumentos } from './documentos.service.js';

/** Documentos (`/erp/documentos`): cartas, oficios, informes… con la portada de la cotización. */
@Controller('documentos')
@UseGuards(UrlAccessGuard, StaffOnlyGuard)
export class DocumentosController {
  constructor(private readonly service: DocumentosService) {}

  @Get()
  listar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.listar(companyId, q, Number(req?.user?.id) || null);
  }

  /** Los contadores de las pestañas. */
  @Get('resumen')
  resumen(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Query() q: Record<string, unknown>) {
    return this.service.resumen(companyId, q, Number(req?.user?.id) || null);
  }

  /** Antes de `:id`. */
  @Get('opciones')
  opciones(@CurrentCompanyId() companyId: number | null) {
    return this.service.opciones(companyId);
  }

  @Post('vista-previa')
  @HttpCode(200)
  async vistaPrevia(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: Record<string, unknown>, @Res() res: Response) {
    const pdf = await this.service.vistaPrevia(this.actor(req), companyId, cuerpo);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename=vista-previa.pdf');
    res.send(pdf);
  }

  @Get(':id')
  uno(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.uno(companyId, id, this.actor(req));
  }

  @Get(':id/pdf')
  async pdf(@CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const { nombre, pdf } = await this.service.pdf(companyId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=${nombre}`);
    res.send(pdf);
  }

  @Post()
  crear(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Body() cuerpo: Record<string, unknown>) {
    return this.service.crear(this.actor(req), companyId, cuerpo);
  }

  @Patch(':id')
  editar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number, @Body() cuerpo: Record<string, unknown>) {
    return this.service.editar(this.actor(req), companyId, id, cuerpo);
  }

  @Post(':id/emitir')
  emitir(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.emitir(this.actor(req), companyId, id);
  }

  @Delete(':id')
  eliminar(@Req() req: any, @CurrentCompanyId() companyId: number | null, @Param('id', ParseIntPipe) id: number) {
    return this.service.eliminar(this.actor(req), companyId, id);
  }

  private actor(req: any): ActorDocumentos {
    const u = req?.user ?? {};
    return { id: Number(u.id), isSuperAdmin: esDireccion(u) };
  }
}
