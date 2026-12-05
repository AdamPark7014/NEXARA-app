import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { parseWorkDate, parseWorkDateEnd, workDateKey } from '../common/time/workday.js';
import { resumenDe, resumirEntidades } from './entity-summary.js';
import {
  FIRMA_MAX_DECISIONES,
  armarFirma,
  rangoDeFirma,
  type DecisionFirma,
  type ResumenFirma,
  type SemanaFirma,
} from './mi-firma.js';

export type MiFirmaDto = {
  desde: string;
  hasta: string;
  /** De dónde salen las decisiones; hoy solo el flujo de aprobaciones. */
  fuentes: string[];
  semanas: SemanaFirma[];
  totales: ResumenFirma;
  /** `true` si había más de `FIRMA_MAX_DECISIONES` decisiones y se dejaron fuera las más antiguas. */
  truncado: boolean;
};

/**
 * «Tu firma»: lo que la persona de la sesión decidió (aprobó o rechazó) en el flujo de aprobaciones, por semana.
 * Siempre trabaja con sus propias decisiones y con su empresa; nadie consulta las de otra persona.
 */
@Injectable()
export class MiFirmaService {
  constructor(private readonly prisma: PrismaService) {}

  async resumen(
    userId: number,
    companyId: number | null | undefined,
    query: { desde?: unknown; hasta?: unknown },
    ahora: Date = new Date(),
  ): Promise<MiFirmaDto> {
    const tenantId = requireCompanyId(companyId);
    const rango = rangoDeFirma(query, workDateKey(ahora));
    if (!rango.ok) throw new BadRequestException(rango.error);

    const filas = await this.prisma.workflowApproval.findMany({
      where: {
        decidedById: userId,
        status: { in: ['APPROVED', 'REJECTED'] },
        decidedAt: { gte: parseWorkDate(rango.desde), lte: parseWorkDateEnd(rango.hasta) },
        instance: { ...companyWhere(tenantId) },
      },
      select: {
        status: true,
        createdAt: true,
        decidedAt: true,
        enNombreDeId: true,
        instance: { select: { entityType: true, entityId: true, startedById: true } },
      },
      orderBy: { decidedAt: 'desc' },
      take: FIRMA_MAX_DECISIONES + 1,
    });
    const truncado = filas.length > FIRMA_MAX_DECISIONES;
    const leidas = truncado ? filas.slice(0, FIRMA_MAX_DECISIONES) : filas;

    const resumenes = await resumirEntidades(
      this.prisma,
      leidas.map((f) => ({ entityType: f.instance.entityType, entityId: f.instance.entityId })),
      tenantId,
    );
    const decisiones: DecisionFirma[] = leidas.flatMap((f) => {
      if (!f.decidedAt || (f.status !== 'APPROVED' && f.status !== 'REJECTED')) return [];
      const r = resumenDe(resumenes, f.instance.entityType, f.instance.entityId);
      return [
        {
          status: f.status,
          pendienteDesde: f.createdAt,
          decididaAt: f.decidedAt,
          enNombreDeId: f.enNombreDeId ?? null,
          solicitanteId: f.instance.startedById,
          monto: r?.monto ?? null,
          moneda: r?.moneda ?? 'MXN',
        },
      ];
    });

    const { semanas, totales } = armarFirma(decisiones, rango.semanas);
    return { desde: rango.desde, hasta: rango.hasta, fuentes: ['workflow'], semanas, totales, truncado };
  }
}
