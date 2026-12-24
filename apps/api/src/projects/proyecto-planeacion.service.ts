import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import {
  REGLAS_PLANEACION_FABRICA, fechaEsperada, impactoDeCambiarPersonas, partidasSugeridas, planear, reglasPlaneacionDesde, rendimiento,
  type PartidaPlan, type ReglasPlaneacion, type Turno,
} from './proyecto-planeacion.js';
import { diasEstipulados, leerReparto, validarReparto, type RepartoGuardado } from './proyecto-reparto.js';
import type { GuardarPlaneacionDto, GuardarRepartoDto } from './dto/proyecto-planeacion.dto.js';
import { claveDia } from '../activities/actividad-periodo.js';
import { workDateKey } from '../common/time/workday.js';

/** Quienes ponen las horas de campo del plan. Responsable, coordinador y administrativo gestionan: no suman manos. */
const ROLES_DE_CAMPO = new Set(['INGENIERO', 'INSTALADOR', 'APOYO']);

type PlanGuardado = { personas?: number; diasPorSemana?: number; partidas?: PartidaPlan[]; reparto?: RepartoGuardado };

/** Partidas de arranque con los rendimientos de fábrica; las de cada empresa salen de Parámetros › Proyectos. */
export const PARTIDAS_SUGERIDAS: PartidaPlan[] = partidasSugeridas();

/**
 * ¿Se cruzan las fechas planeadas de dos proyectos? Los días de la orilla cuentan. Sin inicio en alguno no se
 * sabe (`null`); sin fin, el proyecto sigue de su inicio en adelante.
 */
export function seCruzanFechas(
  a: { inicio?: Date | null; fin?: Date | null },
  b: { inicio?: Date | null; fin?: Date | null },
): boolean | null {
  if (!a.inicio || !b.inicio) return null;
  const finA = a.fin?.getTime() ?? Infinity;
  const finB = b.fin?.getTime() ?? Infinity;
  return a.inicio.getTime() <= finB && b.inicio.getTime() <= finA;
}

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
        status: true, startDate: true, endDate: true, responsableId: true,
        members: { select: { role: true, userId: true, user: { select: { nombre: true } } }, orderBy: { id: 'asc' } },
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
      // Solo un proyecto terminado se juzga completo; vivo, llevar pocas horas no es ser eficiente.
      rendimiento: rendimiento(plan.horasPersona, horasReales, reglas, { terminado: !vivo }),
      fechaEsperada: esperada,
      /**
       * Reparto por persona (punto 3.5): el parejo entre la gente de campo del equipo, o el ajuste de quien lleva el
       * proyecto, con lo que le toca a cada quien por día para terminar en los días estipulados. Sin plan, `null`.
       */
      reparto: partidas.length > 0
        ? leerReparto({
            partidas,
            personas: this.genteDeCampo(p.members),
            guardado: guardado?.reparto ?? null,
            dias: diasEstipulados({
              inicio,
              fin: claveDia(p.endDate),
              diasPorSemana: guardado?.diasPorSemana ?? reglas.diasPorSemana,
              diasDelPlan: plan.diasDeTrabajo,
            }),
            jornada: plan.jornada,
          })
        : null,
    };
  }

  /** Quienes ponen manos en campo, una vez cada quien y en el orden en que entraron al equipo. */
  private genteDeCampo(members: Array<{ role: unknown; userId?: number | null; user?: { nombre: string | null } | null }> | null | undefined) {
    const vistos = new Set<number>();
    const gente: Array<{ userId: number; nombre: string }> = [];
    for (const m of members ?? []) {
      if (!ROLES_DE_CAMPO.has(String(m.role)) || m.userId == null || vistos.has(m.userId)) continue;
      vistos.add(m.userId);
      gente.push({ userId: m.userId, nombre: m.user?.nombre?.trim() || `Persona ${m.userId}` });
    }
    return gente;
  }

  /**
   * Guarda el ajuste por persona dentro del plan, sin tocar partidas, personas ni días. `parejo: true` quita el
   * ajuste y el sistema vuelve a proponer el reparto parejo.
   */
  async guardarReparto(id: number, dto: GuardarRepartoDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const p = await this.cargar(id, tenantId);
    const guardado = (p.planeacion ?? null) as PlanGuardado | null;
    const partidas = Array.isArray(guardado?.partidas) ? guardado.partidas : [];
    if (!partidas.length) throw new BadRequestException('Primero guarda el plan del proyecto.');
    const { reparto: _anterior, ...resto } = guardado ?? {};
    let planeacion: PlanGuardado = resto;
    if (!dto.parejo) {
      const revisado = validarReparto(partidas, this.genteDeCampo(p.members).map((x) => x.userId), dto.reparto ?? []);
      if (!revisado.ok) throw new BadRequestException(revisado.error);
      planeacion = { ...resto, reparto: revisado.reparto };
    }
    await this.prisma.operationalProject.update({ where: { id }, data: { planeacion: planeacion as Prisma.InputJsonValue } });
    return this.leer(id, tenantId);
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
        id: true, title: true, status: true, startDate: true, endDate: true, horasPorDia: true, planeacion: true, responsableId: true,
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
          proyectoId: o.id, titulo: o.title, cliente: o.client?.name ?? null, estado: o.status,
          inicioPlaneado: o.startDate ?? null, finPlaneado: o.endDate,
          /** Sus fechas planeadas se cruzan con las de este (Adam, 16-12-2026); `null` si falta alguna fecha. */
          seCruza: seCruzanFechas({ inicio: este?.startDate, fin: este?.endDate }, { inicio: o.startDate, fin: o.endDate }),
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
    // Lo que choca con las fechas de este va primero.
    filas.sort((x, y) => Number(y.seCruza === true) - Number(x.seCruza === true));
    return {
      userId,
      ocupado: filas.length > 0,
      /** Cuántos de esos proyectos caen en las mismas fechas que este. */
      cruces: filas.filter((f) => f.seCruza === true).length,
      /** Traerla de otro proyecto solo lo hace quien lleva este, o dirección (Adam, 13-12-2026). */
      puedesTraerla: Boolean(actor && (actor.isSuperAdmin || este.responsableId === actor.id)),
      proyectos: filas,
    };
  }

  async guardar(id: number, dto: GuardarPlaneacionDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const [actual, { reglas }] = await Promise.all([this.cargar(id, tenantId), this.reglas(tenantId)]);
    // El ajuste por persona vive dentro del plan: guardar el plan otra vez no lo borra (lo que ya no cuadre se ve
    // como «falta por repartir» al leerlo).
    const anterior = (actual?.planeacion ?? null) as PlanGuardado | null;
    const reparto = anterior?.reparto;
    const partidas = dto.partidas
      .map((x) => ({ concepto: x.concepto.trim(), cantidad: Number(x.cantidad), horasPorUnidad: Number(x.horasPorUnidad) }))
      .filter((x) => x.concepto);
    await this.prisma.operationalProject.update({
      where: { id },
      data: {
        foraneo: dto.foraneo,
        turno: dto.turno,
        horasPorDia: Math.min(reglas.jornadaMaximaH, dto.horasPorDia),
        planeacion: {
          personas: dto.personas, diasPorSemana: dto.diasPorSemana ?? anterior?.diasPorSemana ?? reglas.diasPorSemana, partidas,
          ...(reparto ? { reparto } : {}),
        } as Prisma.InputJsonValue,
      },
    });
    return this.leer(id, tenantId);
  }
}
