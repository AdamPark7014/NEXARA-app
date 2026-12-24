import { Controller, Get, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Response } from 'express';
import { StaffOnlyGuard } from '../../common/security/staff-only.guard.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { ReportesService } from './reportes.service.js';

/**
 * La pantalla «Reportes». Cualquiera del personal puede preguntar qué reportes le tocan (quien no tiene ninguno recibe
 * la lista vacía); cada descarga vuelve a revisar su puesto en el servicio.
 */
@Controller('exports/reportes')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard)
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  @Get()
  pantalla(@Req() req: any, @CurrentCompanyId() companyId: number | null) {
    return this.reportes.pantalla(req.user, companyId);
  }

  @Get(':clave')
  async descargar(
    @Req() req: any,
    @CurrentCompanyId() companyId: number | null,
    @Param('clave') clave: string,
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
    @Query('formato') formato: string | undefined,
    @Res() res: Response,
  ) {
    const archivo = await this.reportes.descargar(req.user, companyId, clave, { desde, hasta, formato });
    res.setHeader('Content-Type', archivo.tipo);
    res.setHeader('Content-Disposition', `attachment; filename="${archivo.nombre}"`);
    res.setHeader('Content-Length', String(archivo.buffer.length));
    // Trae datos de gente y dinero: que no se quede guardado en el camino.
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(archivo.buffer);
  }
}
