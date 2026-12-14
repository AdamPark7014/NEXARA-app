import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { planear, rendimiento, type PartidaPlan, type Turno } from './proyecto-planeacion.js';
import type { GuardarPlaneacionDto } from './dto/proyecto-planeacion.dto.js';

type PlanGuardado = { personas?: number; diasPorSemana?: number; partidas?: PartidaPlan[] };

/** Partidas que se proponen a un proyecto sin plan: las cantidades que Adam nombró, con horas-persona de arranque. */
export const PARTIDAS_SUGERIDAS: PartidaPlan[] = [
  { concepto: 'Cámaras', cantidad: 0, horasPorUnidad: 1.5 },
  { concepto: 'Tubería (metros)', cantidad: 0, horasPorUnidad: 0.2 },
  { concepto: 'Cable (metros)', cantidad: 0, horasPorUnidad: 0.05 },
  { concepto: 'Monitores', cantidad: 0, horasPorUnidad: 1 },
  { concepto: 'NVR y racks', cantidad: 0, horasPorUnidad: 4 },
];

@Injectable()
export class ProyectoPlaneacionService {
  constructor(private readonly prisma: PrismaService) {}

  private async cargar(id: number, tenantId: number) {
    const fila = await this.prisma.operationalProject.findFirst({
      where: { id, ...(companyWhere(tenantId) as Prisma.OperationalProjectWhereInput) },
      select: { id: true, companyId: true, foraneo: true, turno: true, horasPorDia: true, planeacion: true },
    });
    assertCompanyAccess(fila as any, tenantId, 'Proyecto');
    return fila as NonNullable<typeof fila>;
  }

  async leer(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const p = await this.cargar(id, tenantId);
    const guardado = (p.planeacion ?? null) as PlanGuardado | null;
    const partidas = Array.isArray(guardado?.partidas) ? guardado.partidas : [];
    const plan = planear({
      partidas,
      personas: guardado?.personas ?? 1,
      diasPorSemana: guardado?.diasPorSemana,
      horasPorDia: p.horasPorDia,
      foraneo: p.foraneo,
      turno: p.turno as Turno,
    });
    const horas = await this.prisma.activityAssignee.aggregate({
      where: { activity: { companyId: tenantId, projectId: p.id, deletedAt: null } },
      _sum: { horasReales: true, horasPlan: true },
    });
    const horasReales = Number(horas._sum.horasReales ?? 0);
    return {
      proyectoId: p.id,
      tienePlan: partidas.length > 0,
      diasPorSemana: guardado?.diasPorSemana ?? 6,
      sugeridas: PARTIDAS_SUGERIDAS,
      ...plan,
      horasAsignadas: Number(horas._sum.horasPlan ?? 0),
      horasReales,
      rendimiento: rendimiento(plan.horasPersona, horasReales),
    };
  }

  async guardar(id: number, dto: GuardarPlaneacionDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.cargar(id, tenantId);
    const partidas = dto.partidas
      .map((x) => ({ concepto: x.concepto.trim(), cantidad: Number(x.cantidad), horasPorUnidad: Number(x.horasPorUnidad) }))
      .filter((x) => x.concepto);
    await this.prisma.operationalProject.update({
      where: { id },
      data: {
        foraneo: dto.foraneo,
        turno: dto.turno,
        horasPorDia: dto.horasPorDia,
        planeacion: { personas: dto.personas, diasPorSemana: dto.diasPorSemana ?? 6, partidas } as Prisma.InputJsonValue,
      },
    });
    return this.leer(id, tenantId);
  }
}
