import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { EvidenciaEstandarService } from './evidencia-estandar.service.js';

/**
 * «Antes y después por cámara; cable y tubería por tramo de máximo 30 m; también NVR y racks» (Adam, punto 3.8).
 * Es el mismo estándar de «Asignar con IA» (`ai/asistente/elementos.ts`); con `tipo` y `subtipo` rigen los momentos de
 * ese trabajo. Solo calcula la propuesta: no guarda nada. Quien arma la actividad la revisa y la manda con sus campos.
 */
@Controller('activities/evidencia-estandar')
@UseGuards(AuthGuard('jwt'), RbacGuard)
export class EvidenciaEstandarController {
  constructor(private readonly service: EvidenciaEstandarService) {}

  @Post()
  @HttpCode(200)
  @RBAC({ permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })
  proponer(
    @Body() body: { camaras?: number; cableM?: number; tuberiaM?: number; nvr?: number; racks?: number; tipo?: string; subtipo?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.service.proponer(body ?? {}, companyId);
  }
}
