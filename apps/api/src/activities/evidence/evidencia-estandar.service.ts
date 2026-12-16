import { Injectable, Optional } from '@nestjs/common';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { TRAMO_MAX_FABRICA_M, camposEstandar, type CantidadesEvidencia } from './evidencia-estandar.js';

/** Propone los puntos a fotografiar con el tramo máximo de la empresa (Parámetros › Evidencias). */
@Injectable()
export class EvidenciaEstandarService {
  constructor(@Optional() private readonly parametros?: ParametrosService) {}

  async proponer(cantidades: CantidadesEvidencia, companyId: number | null) {
    const tramoMaxM = this.parametros
      ? await this.parametros.numero('evidencias.tramo_max_m', companyId).catch(() => TRAMO_MAX_FABRICA_M)
      : TRAMO_MAX_FABRICA_M;
    return camposEstandar(cantidades ?? {}, { tramoMaxM });
  }
}
