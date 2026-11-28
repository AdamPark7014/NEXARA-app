import { Controller, Get, NotFoundException, Param, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { versionActual } from '../common/version';
import { LlaveSaludGuard } from './llave-salud.guard';
import { SaludIntegracionesService } from './salud-integraciones.service';
import { estadoGeneral } from './salud-integraciones';

/**
 * Salud de las integraciones para el monitor. Sin sesión, con llave de solo lectura (`HEALTH_READ_TOKEN`); sin la
 * variable estas rutas no existen (404).
 *
 *   GET /api/health/integraciones       → todas. 503 solo si hay un rojo exigido.
 *   GET /api/health/integraciones/:id   → una sola (una alerta por causa en el monitor).
 */
@ApiExcludeController()
@Controller('health/integraciones')
@UseGuards(LlaveSaludGuard)
export class EstadoController {
  constructor(private readonly salud: SaludIntegracionesService) {}

  @Get()
  async resumen(@Res({ passthrough: true }) res: Response) {
    const checks = await this.salud.todos();
    const general = estadoGeneral(checks);
    if (!general.ok) res.status(503);
    const v = versionActual();
    return {
      estado: general.estado,
      generadoAt: new Date().toISOString(),
      version: { sha: v.corto, construidoAt: v.construidoAt, arranqueAt: v.arranqueAt },
      checks,
    };
  }

  @Get(':id')
  async uno(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    if (!this.salud.esId(id)) throw new NotFoundException();
    const check = await this.salud.uno(id);
    if (!check.ok) res.status(503);
    return { id, generadoAt: new Date().toISOString(), ...check };
  }
}
