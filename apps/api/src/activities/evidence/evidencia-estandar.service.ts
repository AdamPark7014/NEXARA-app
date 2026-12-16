import { Injectable, Optional } from '@nestjs/common';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { TRAMO_MAX_FABRICA_M, camposEstandar, type CantidadesEvidencia } from './evidencia-estandar.js';

/** Propone los puntos a fotografiar con el tramo máximo de la empresa (Parámetros › Evidencias). */
@Injectable()
export class EvidenciaEstandarService {
  constructor(@Optional() private readonly parametros?: ParametrosService) {}

  async proponer(cantidades: CantidadesEvidencia & { tipo?: unknown; subtipo?: unknown }, companyId: number | null) {
    const tramoMaxM = this.parametros
      ? await this.parametros.numero('evidencias.tramo_max_m', companyId).catch(() => TRAMO_MAX_FABRICA_M)
      : TRAMO_MAX_FABRICA_M;
    const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null);
    return camposEstandar(cantidades ?? {}, { tramoMaxM, tipo: texto(cantidades?.tipo), subtipo: texto(cantidades?.subtipo) });
  }
}
