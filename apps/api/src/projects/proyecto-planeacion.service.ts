import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import {
  REGLAS_PLANEACION_FABRICA, fechaEsperada, impactoDeCambiarPersonas, partidasSugeridas, planear, reglasPlaneacionDesde, rendimiento,
  type PartidaPlan, type ReglasPlaneacion, type Turno,
} from './proyecto-planeacion.js';
import type { GuardarPlaneacionDto } from './dto/proyecto-planeacion.dto.js';
import { claveDia } from '../activities/actividad-periodo.js';
import { workDateKey } from '../common/time/workday.js';

/** Quienes ponen las horas de campo del plan. Responsable, coordinador y administrativo gestionan: no suman manos. */
const ROLES_DE_CAMPO = new Set(['INGENIERO', 'INSTALADOR', 'APOYO']);

type PlanGuardado = { personas?: number; diasPorSemana?: number; partidas?: PartidaPlan[] };

/** Partidas de arranque con los rendimientos de fábrica; las de cada empresa salen de Parámetros › Proyectos. */
export const PARTIDAS_SUGERIDAS: PartidaPlan[] = partidasSugeridas();

@Injectable()
export class ProyectoPlaneacionService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** Parámetros › Proyectos; si no se pueden leer rigen las reglas de fábrica (la planeación no se cae). */
  private async reglas(companyId: number): Promise<{ reglas: ReglasPlaneacion; sugeridas: PartidaPlan[] }> {
    const crudas = await this.parametros?.planeacionProyectos(companyId).catch(() => null);
    if (!crudas) return { reglas: REGLAS_PLANEACION_FABRICA, sugeridas: PARTIDAS_SUGERIDAS };
    return { reglas: reglasPlaneacionDesde(crudas), sugeridas: partidasSugeridas(crudas.rendimientos) };
  }

  private async cargar(id: number, tenantId: number) {
    const fila = await this.prisma.operationalProject.findFirst({
      where: { id, ...(companyWhere(tenantId) as Prisma.OperationalProjectWhereInput) },
      select: {
        id: true, companyId: true, foraneo: true, turno: true, horasPorDia: true, planeacion: true,
        status: true, startDate: true, endDate: true, responsableId: true, members: { select: { role: true } },
      },
    });
    assertCompanyAccess(fila as any, tenantId, 'Proyecto');
    return fila as NonNullable<typeof fila>;
  }

  async leer(id: number, companyId?: number | null, ahora: Date = new Date()) {
    const tenantId = requireCompanyId(companyId);
    const [p, { reglas, sugeridas }] = await Promise.all([this.cargar(id, tenantId), this.reglas(tenantId)]);
    const guardado = (p.planeacion ?? null) as PlanGuardado | null;
    const partidas = Array.isArray(guardado?.partidas) ? guardado.partidas : [];
    const plan = planear(
      {
        partidas,
        personas: guardado?.personas ?? 1,
        diasPorSemana: guardado?.diasPorSemana,
        horasPorDia: p.horasPorDia,
        foraneo: p.foraneo,
        turno: p.turno as Turno,
      },
      reglas,
    );
    const horas = await this.prisma.activityAssignee.aggregate({
      where: { activity: { companyId: tenantId, projectId: p.id, deletedAt: null } },
      _sum: { horasReales: true, horasPlan: true },
    });
    const horasReales = Number(horas._sum.horasReales ?? 0);

    // Fecha esperada (punto 3.11): se alarga o se acorta con lo que falta, la gente de campo que hay hoy en el
    // equipo (si aún no hay nadie, la del plan) y la jornada. Un proyecto cerrado o cancelado ya no espera nada.
    const deCampo = (p.members ?? []).filter((m) => ROLES_DE_CAMPO.has(String(m.role))).length;
    const personasHoy = deCampo || plan.personas;
    const hoy = workDateKey(ahora);
    const inicio = claveDia(p.startDate);
    const vivo = p.status !== 'COMPLETED' && p.status !== 'CANCELLED';
    const esperada =
      vivo && partidas.length > 0
        ? {
            ...fechaEsperada(
              {
                horasRestantes: Math.max(0, plan.horasPersona - horasReales),
                personas: personasHoy,
                horasPorDia: p.horasPorDia,
                diasPorSemana: guardado?.diasPorSemana,
                desde: p.status === 'PLANNED' && inicio && inicio > hoy ? inicio : hoy,
                finPlaneado: claveDia(p.endDate),
              },
              reglas,
            ),
            personas: personasHoy,
            personasDelPlan: plan.personas,
          }
        : null;
    return {
      proyectoId: p.id,
      tienePlan: partidas.length > 0,
      diasPorSemana: guardado?.diasPorSemana ?? reglas.diasPorSemana,
      sugeridas,
      ...plan,
      /** Jornada, tope de horas por día y holgura que rigen en la empresa: la pantalla los enseña, no los adivina. */
      jornadaNormal: reglas.jornadaNormalH,
      jornadaMaxima: reglas.jornadaMaximaH,
      holguraPct: Math.round(reglas.holgura * 100),
      horasAsignadas: Number(horas._sum.horasPlan ?? 0),
      horasReales,
      rendimiento: rendimiento(plan.horasPersona, horasReales, reglas),
      fechaEsperada: esperada,
    };
  }

  /**
   * Antes de sumar a alguien al proyecto: en qué otros proyectos vivos está (como miembro o con actividades
   * abiertas) y cuántos días se atrasaría cada uno si se le quita de ahí (Adam: «que le aparezca que está en otro
   * proyecto… y el retraso que le generas al otro»).
   */
  async ocupacion(id: number, userId: number, companyId?: number | null, actor?: { id: number; isSuperAdmin?: boolean | null } | null) {
    const tenantId = requireCompanyId(companyId);
    const [este, { reglas }] = await Promise.all([this.cargar(id, tenantId), this.reglas(tenantId)]);
    const otros = await this.prisma.operationalProject.findMany({
      where: {
        companyId: tenantId,
        deletedAt: null,
        id: { not: id },
        status: { in: ['PLANNED', 'ACTIVE', 'ON_HOLD'] as any },
        OR: [
          { members: { some: { userId } } },
          { responsableId: userId },
          { activities: { some: { deletedAt: null, fechaFinalizacion: null, OR: [{ responsableId: userId }, { assignees: { some: { userId } } }] } } },
        ],
      },
      select: {
        id: true, title: true, status: true, endDate: true, horasPorDia: true, planeacion: true, responsableId: true,
        client: { select: { name: true } },
        _count: { select: { members: true } },
        members: { where: { userId }, select: { id: true } },
      },
      orderBy: { id: 'desc' },
      take: 20,
    });
    const filas = await Promise.all(
      otros.map(async (o) => {
        const abiertas = await this.prisma.activity.count({
          where: { projectId: o.id, deletedAt: null, fechaFinalizacion: null, OR: [{ responsableId: userId }, { assignees: { some: { userId } } }] },
        });
        const guardado = (o.planeacion ?? null) as PlanGuardado | null;
        const personas = Math.max(guardado?.personas ?? 0, o._count.members, 1);
        const plan = planear({ partidas: guardado?.partidas ?? [], personas, horasPorDia: o.horasPorDia }, reglas);
        const hechas = await this.prisma.activityAssignee.aggregate({
          where: { activity: { projectId: o.id, deletedAt: null } },
          _sum: { horasReales: true },
        });
        const restantes = Math.max(0, plan.horasPersona - Number(hechas._sum.horasReales ?? 0));
        const atraso = restantes > 0 && personas > 1 ? impactoDeCambiarPersonas(restantes, personas, personas - 1, o.horasPorDia, reglas) : null;
        return {
          proyectoId: o.id, titulo: o.title, cliente: o.client?.name ?? null, estado: o.status, finPlaneado: o.endDate,
          actividadesAbiertas: abiertas,
          /** Está en el equipo de aquel proyecto: de ahí sale si se le trae a este. */
          enEquipo: (o.members?.length ?? 0) > 0,
          /** Lleva aquel proyecto: no se le puede sacar sin nombrar antes a otro responsable. */
          esResponsable: o.responsableId === userId,
          /** Días de jornada que se recorre ese proyecto si esta persona sale; `null` si no tiene plan con qué calcular. */
          diasDeAtrasoSiSale: atraso,
        };
      }),
    );
    return {
      userId,
      ocupado: filas.length > 0,
      /** Traerla de otro proyecto solo lo hace quien lleva este, o dirección (Adam, 13-12-2026). */
      puedesTraerla: Boolean(actor && (actor.isSuperAdmin || este.responsableId === actor.id)),
      proyectos: filas,
    };
  }

  async guardar(id: number, dto: GuardarPlaneacionDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const [, { reglas }] = await Promise.all([this.cargar(id, tenantId), this.reglas(tenantId)]);
    const partidas = dto.partidas
      .map((x) => ({ concepto: x.concepto.trim(), cantidad: Number(x.cantidad), horasPorUnidad: Number(x.horasPorUnidad) }))
      .filter((x) => x.concepto);
    await this.prisma.operationalProject.update({
      where: { id },
      data: {
        foraneo: dto.foraneo,
        turno: dto.turno,
        horasPorDia: Math.min(reglas.jornadaMaximaH, dto.horasPorDia),
        planeacion: { personas: dto.personas, diasPorSemana: dto.diasPorSemana ?? reglas.diasPorSemana, partidas } as Prisma.InputJsonValue,
      },
    });
    return this.leer(id, tenantId);
  }
}
