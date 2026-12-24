/**
 * «Programar actividades del proyecto».
 *
 * Regla del dueño (18-09): el tiempo de ejecución del proyecto define los periodos de
 * sus actividades, para no cargarlas cada día cuando el trabajo dura semanas. Aquí se
 * proponen las etapas del cronograma (o etapa × sitio), cada una con su periodo
 * encadenado —la siguiente empieza cuando termina la anterior—, y al confirmar se crean
 * todas de una vez.
 *
 * Desde el 20-11 una actividad dura un solo día, así que cada etapa se parte en UNA
 * ACTIVIDAD POR DÍA de trabajo (lunes a viernes), todas de la misma serie
 * (`proyecto-programacion-dias.ts`). Antes se mandaba el periodo entero y cualquier etapa
 * de más de un día respondía 422.
 *
 * Se crean con `ActivitiesService.create` (folio AN-xxxx, fila LEAD y evidencia) y el
 * apoyo con `ActivityTeamService.addMember`: es el mismo camino que la pizarra, no uno
 * paralelo. Los avisos por actividad se callan y al final sale UNO por persona.
 *
 * Los días que ya pasaron (antes de hoy, día de México) no se crean: nacerían vencidos y el cierre de la
 * jornada los pasaría a «No cumplida». Se informan en `omitidas`. Tampoco se crea en un festivo que
 * no le toca trabajar a quien lleva la etapa; también va a `omitidas`.
 */
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { ActivityTeamService } from '../activities/activity-team.service.js';
import type { CreateActivityDto } from '../activities/dto/create-activity.dto.js';
import { esCerrada } from '../activities/actividad-tiempos.js';
import { MINUTOS_JORNADA_NETOS } from '../activities/actividad-un-solo-dia.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { appUrls } from '../common/app-urls.js';
import { workDateKey } from '../common/time/workday.js';
import { leerFestivos } from '../festivos/festivos-datos.js';
import { comoLeToca } from '../festivos/festivos-reglas.js';
import { cubreDia, diasDeEtapa, planearDias } from './proyecto-programacion-dias.js';
import {
  claveDia,
  encadenarEtapas,
  periodoDto,
  validarPeriodo,
  type Periodo,
  type PeriodoDto,
} from '../activities/actividad-periodo.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ProyectosProfesionalService } from './proyectos-profesional.service.js';
import type { ProgramarActividadesDto } from './dto/programar-actividades.dto.js';

/** Tope de actividades por llamada (días de cada etapa × sitios): más que esto se programa por tramos. */
export const MAX_ACTIVIDADES_POR_PROGRAMACION = 200;

export type ActividadProgramada = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  sitio: string | null;
  responsableId: number;
  periodo: PeriodoDto | null;
};

export type EtapaPropuesta = {
  hitoId: number;
  nombre: string;
  descripcion: string | null;
  estado: string;
  responsableId: number | null;
  inicio: string;
  fin: string;
  dias: number;
  /** La fecha planeada quedaba antes de que terminara la etapa anterior: se recorrió. */
  ajustada: boolean;
  /** Actividades que ya ejecutan esta etapa (no se vuelven a crear). */
  programadas: ActividadProgramada[];
  /** ¿Conviene incluirla? No si ya se cumplió, se canceló o ya tiene actividad en todos sus días. */
  sugerida: boolean;
};

export type PropuestaProgramacion = {
  proyecto: {
    id: number;
    title: string;
    status: string;
    inicio: string | null;
    fin: string | null;
    siteCount: number | null;
    responsableId: number | null;
    /** Hoy (día de México): lo anterior no se programa. La pantalla cuenta con este mismo día. */
    hoy: string;
  };
  etapas: EtapaPropuesta[];
};

type Actor = { id: number; isSuperAdmin?: boolean };

const ETAPA_TERMINADA = new Set(['CUMPLIDO', 'CANCELADO']);

/** Por qué falló algo: el texto del servidor si es de validación; si no, uno genérico (sin enseñar detalles internos). */
function motivoDeFallo(e: unknown, porOmision: string): string {
  const conTexto = e instanceof BadRequestException || Boolean((e as { status?: number })?.status);
  return conTexto ? String((e as Error).message).slice(0, 200) : porOmision;
}

@Injectable()
export class ProyectoProgramacionService {
  private readonly logger = new Logger(ProyectoProgramacionService.name);
  /**
   * Proyectos que se están programando en este momento en ESTE proceso: una segunda petición recibe 409 en vez de
   * leer lo que la primera lleva a medias y volver a crear sus días. Con dos contenedores (o dos procesos) este
   * candado no basta: la defensa real es la idempotencia por día (lo que ya existe para etapa, sitio y día se omite).
   */
  private readonly programando = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivitiesService,
    private readonly team: ActivityTeamService,
    private readonly proyectos: ProyectosProfesionalService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private async cargar(projectId: number, tenantId: number) {
    const proyecto = await this.prisma.operationalProject.findFirst({
      where: { id: projectId, ...(companyWhere(tenantId) as Prisma.OperationalProjectWhereInput) },
      select: {
        id: true,
        title: true,
        description: true,
        scopeSummary: true,
        status: true,
        startDate: true,
        endDate: true,
        siteCount: true,
        responsableId: true,
        clientId: true,
        companyId: true,
        // El mismo orden que el cronograma del detalle.
        milestones: {
          orderBy: [{ orden: 'asc' }, { plannedDate: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            name: true,
            description: true,
            plannedDate: true,
            status: true,
            responsableId: true,
          },
        },
        activities: {
          where: { deletedAt: null, projectMilestoneId: { not: null } },
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            branchNumber: true,
            responsableId: true,
            projectMilestoneId: true,
            periodoInicio: true,
            periodoFin: true,
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    assertCompanyAccess(proyecto as any, tenantId, 'Proyecto');
    return proyecto as NonNullable<typeof proyecto>;
  }

  private programadasPorEtapa(
    actividades: Awaited<ReturnType<ProyectoProgramacionService['cargar']>>['activities'],
    ahora: Date,
  ): Map<number, ActividadProgramada[]> {
    const porEtapa = new Map<number, ActividadProgramada[]>();
    for (const a of actividades) {
      // Una cancelada no cuenta: esa etapa se puede volver a programar.
      if (!a.projectMilestoneId || /cancel/i.test(a.estatus || '')) continue;
      const lista = porEtapa.get(a.projectMilestoneId) ?? [];
      lista.push({
        id: a.id,
        anNumber: a.anNumber,
        titulo: a.titulo,
        estatus: a.estatus,
        sitio: a.branchNumber ?? null,
        responsableId: a.responsableId,
        periodo: periodoDto(a, ahora, esCerrada(a.estatus)),
      });
      porEtapa.set(a.projectMilestoneId, lista);
    }
    return porEtapa;
  }

  /** La propuesta: etapas con su periodo encadenado y lo que ya está programado. */
  async propuesta(projectId: number, companyId?: number | null): Promise<PropuestaProgramacion> {
    const tenantId = requireCompanyId(companyId);
    const p = await this.cargar(projectId, tenantId);
    const cadena = encadenarEtapas(p.milestones, p.startDate, p.endDate);
    const ahora = new Date();
    const hoy = workDateKey(ahora);
    const programadas = this.programadasPorEtapa(p.activities, ahora);

    return {
      proyecto: {
        id: p.id,
        title: p.title,
        status: p.status,
        inicio: claveDia(p.startDate),
        fin: claveDia(p.endDate),
        siteCount: p.siteCount ?? null,
        responsableId: p.responsableId ?? null,
        hoy,
      },
      etapas: p.milestones.map((h, i) => {
        const tramo = cadena[i];
        const yaTiene = programadas.get(h.id) ?? [];
        return {
          hitoId: h.id,
          nombre: h.name,
          descripcion: h.description ?? null,
          estado: h.status,
          responsableId: h.responsableId ?? p.responsableId ?? null,
          inicio: tramo?.inicio ?? claveDia(p.startDate) ?? '',
          fin: tramo?.fin ?? claveDia(p.startDate) ?? '',
          dias: tramo?.dias ?? 1,
          ajustada: tramo?.ajustada ?? false,
          programadas: yaTiene,
          // Falta programar si algún día de trabajo de la etapa, de hoy en adelante, no lo cubre ninguna actividad
          // (los días que ya pasaron no se programan).
          sugerida:
            !ETAPA_TERMINADA.has(h.status) &&
            (!tramo ||
              diasDeEtapa(tramo).some((dia) => dia >= hoy && !yaTiene.some((a) => cubreDia(a, dia)))),
        };
      }),
    };
  }

  /**
   * Crea las actividades de las etapas elegidas, una por día de trabajo. Todo se valida
   * antes de crear la primera. Lo que ya existe para la misma etapa, sitio y día se omite:
   * pulsar dos veces no duplica, y si un día falla los demás siguen y basta volver a
   * pulsar para completar lo que faltó. Los días que ya pasaron no se crean (van a `omitidas`).
   * Mientras corre una programación del mismo proyecto, otra recibe 409.
   */
  async programar(
    projectId: number,
    dto: ProgramarActividadesDto,
    actor: Actor,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    // El candado se toma ANTES de leer lo ya programado: si no, la segunda petición vería la mitad de los días.
    if (this.programando.has(projectId)) {
      throw new ConflictException('Ya se están programando las actividades de este proyecto');
    }
    this.programando.add(projectId);
    try {
      return await this.programarConCandado(projectId, dto, actor, tenantId);
    } finally {
      this.programando.delete(projectId);
    }
  }

  private async programarConCandado(projectId: number, dto: ProgramarActividadesDto, actor: Actor, tenantId: number) {
    const p = await this.cargar(projectId, tenantId);

    if (p.status === 'CANCELLED' || p.status === 'COMPLETED') {
      throw new BadRequestException(
        p.status === 'CANCELLED'
          ? 'El proyecto está cancelado: reactívalo para programar actividades'
          : 'El proyecto ya se terminó: reábrelo para programar actividades',
      );
    }
    const etapas = dto?.etapas ?? [];
    if (!etapas.length) throw new BadRequestException('Elige al menos una etapa');

    const hitos = new Map(p.milestones.map((h) => [h.id, h]));
    const vistos = new Set<number>();
    const planes: Array<{
      hito: (typeof p.milestones)[number];
      periodo: Periodo;
      responsableId: number;
      apoyoIds: number[];
      titulo: string | null;
      indicaciones: string | null;
    }> = [];
    for (const e of etapas) {
      const hito = hitos.get(Number(e.hitoId));
      if (!hito) throw new NotFoundException('Una de las etapas no es de este proyecto');
      if (vistos.has(hito.id)) throw new BadRequestException(`La etapa «${hito.name}» viene dos veces`);
      vistos.add(hito.id);
      const leido = validarPeriodo(e.inicio, e.fin);
      if (leido.error || !leido.periodo) {
        throw new BadRequestException(`Etapa «${hito.name}»: ${leido.error ?? 'falta el periodo'}`);
      }
      const responsableId = Number(e.responsableId);
      if (!Number.isInteger(responsableId) || responsableId <= 0) {
        throw new BadRequestException(`Etapa «${hito.name}»: falta quién la lleva`);
      }
      const apoyoIds = [...new Set((e.apoyoIds ?? []).map(Number))].filter(
        (id) => Number.isInteger(id) && id > 0 && id !== responsableId,
      );
      planes.push({
        hito,
        periodo: leido.periodo,
        responsableId,
        apoyoIds,
        titulo: e.titulo?.trim() || null,
        indicaciones: e.indicaciones?.trim() || null,
      });
    }

    const personas = [...new Set(planes.flatMap((x) => [x.responsableId, ...x.apoyoIds]))];
    await this.proyectos.assertAlcanzaA(actor, personas);
    const activas = await this.prisma.user.findMany({
      where: { id: { in: personas }, isActive: true },
      select: { id: true },
    });
    if (activas.length !== personas.length) {
      throw new BadRequestException('Alguna de las personas elegidas ya no está activa');
    }

    const sitios: Array<number | null> =
      dto.porSitio && (p.siteCount ?? 0) > 0
        ? Array.from({ length: p.siteCount as number }, (_, i) => i + 1)
        : [null];
    const ahora = new Date();
    // Hoy en México. Lo anterior ya pasó: no se crea (nacería vencido y el cierre lo daría por «No cumplida»).
    const hoy = workDateKey(ahora);
    // El tope y el conteo ya no incluyen los días pasados.
    const diasPorEtapa = planes.reduce((suma, plan) => suma + diasDeEtapa(plan.periodo).filter((d) => d >= hoy).length, 0);
    if (diasPorEtapa === 0) {
      throw new BadRequestException(`Mueve las fechas: todo lo elegido ya pasó (hoy es ${hoy}).`);
    }
    const totalReal = diasPorEtapa * sitios.length;
    if (totalReal > MAX_ACTIVIDADES_POR_PROGRAMACION) {
      throw new BadRequestException(
        `Serían ${totalReal} actividades (${diasPorEtapa} días × ${sitios.length} ${sitios.length === 1 ? 'sitio' : 'sitios'} en ${planes.length} ${planes.length === 1 ? 'etapa' : 'etapas'}); el tope por programación es ${MAX_ACTIVIDADES_POR_PROGRAMACION}. Programa por tramos.`,
      );
    }

    const yaProgramadas = this.programadasPorEtapa(p.activities, ahora);
    const claves = planes.flatMap((plan) => diasDeEtapa(plan.periodo)).sort();
    const festivos = await leerFestivos(this.prisma, tenantId, claves[0], claves[claves.length - 1]);
    const creadas: Array<ActividadProgramada & { hitoId: number }> = [];
    /** `activityId` es null cuando no se creó por otra razón que «ya existe» (los días que ya pasaron). */
    const omitidas: Array<{ hitoId: number; sitio: string | null; motivo: string; activityId: number | null }> = [];
    const fallidas: Array<{ hitoId: number; sitio: string | null; dia: string; motivo: string }> = [];
    /** La actividad SÍ se creó (va en `creadas`); solo falló sumar a alguien de apoyo. */
    const apoyosFallidos: Array<{ activityId: number; userId: number; motivo: string }> = [];
    /** Cuántas actividades nuevas le tocan a cada persona (para un solo aviso). */
    const porPersona = new Map<number, { n: number; primera: number }>();
    const anotar = (userId: number, activityId: number) => {
      const actual = porPersona.get(userId);
      if (actual) actual.n += 1;
      else porPersona.set(userId, { n: 1, primera: activityId });
    };

    for (const plan of planes) {
      for (const sitio of sitios) {
        const sitioTexto = sitio == null ? null : String(sitio);
        const existentes = (yaProgramadas.get(plan.hito.id) ?? []).filter(
          (a) => sitioTexto == null || a.sitio === sitioTexto,
        );
        const tituloBase =
          plan.titulo ?? `${p.title} — ${plan.hito.name}${sitio == null ? '' : ` · Sucursal ${sitio}`}`;
        // Se planea la etapa completa (así «día 3 de 10» y la serie no cambian de una corrida a otra) y luego se
        // quitan los días que ya pasaron.
        const planeados = planearDias({
          periodo: plan.periodo,
          titulo: tituloBase,
          proyectoId: p.id,
          hitoId: plan.hito.id,
          sitio,
        });
        const vigentes = planeados.filter((dia) => dia.fecha >= hoy);
        const pasados = planeados.length - vigentes.length;
        const descansa = (fecha: string) =>
          festivos.find((f) => f.fecha === fecha && !f.finDeSemana && !comoLeToca(f, { userId: plan.responsableId }).trabaja);
        const dias = vigentes.filter((dia) => !descansa(dia.fecha));
        const deDescanso = vigentes.map((dia) => descansa(dia.fecha)).filter((f): f is NonNullable<typeof f> => Boolean(f));
        if (deDescanso.length > 0) {
          omitidas.push({
            hitoId: plan.hito.id,
            sitio: sitioTexto,
            motivo: `No se labora: ${deDescanso.map((f) => `${f.nombre} (${f.fecha.slice(8)}/${f.fecha.slice(5, 7)})`).join(', ')}`,
            activityId: null,
          });
        }
        if (pasados > 0) {
          omitidas.push({
            hitoId: plan.hito.id,
            sitio: sitioTexto,
            motivo: pasados === 1 ? '1 día ya pasó' : `${pasados} días ya pasaron`,
            activityId: null,
          });
        }
        const pendientes = dias.filter((dia) => !existentes.some((a) => cubreDia(a, dia.fecha)));
        if (pendientes.length < dias.length && existentes.length > 0) {
          const cubiertos = dias.length - pendientes.length;
          omitidas.push({
            hitoId: plan.hito.id,
            sitio: sitioTexto,
            motivo:
              pendientes.length === 0 && existentes.length === 1
                ? `Ya tiene la actividad ${existentes[0].anNumber}`
                : `Ya tenía ${cubiertos} de ${dias.length} días`,
            activityId: existentes[0].id,
          });
        }

        for (const dia of pendientes) {
          try {
            const creada = await this.activities.create(
              {
                titulo: dia.titulo,
                descripcion: plan.hito.description || p.scopeSummary || p.description || undefined,
                indicaciones: plan.indicaciones ?? undefined,
                projectId: p.id,
                clientId: p.clientId,
                activityType: 'CLIENT',
                ticketType: 'INSTALACION',
                workType: 'ISSUE',
                coreKind: 'proyecto',
                assignmentCharge: 'ejecucion',
                prioridad: 'MEDIA',
                creadoPorId: actor.id,
                responsableId: plan.responsableId,
                // Un solo día: es lo que exige `validarUnSoloDia`.
                periodoInicio: dia.fecha,
                periodoFin: dia.fecha,
                // La jornada completa, ya con su estándar: no se le pregunta a la IA por cada día.
                tiempoEstimadoMin: MINUTOS_JORNADA_NETOS,
                tiempoEstandarMin: MINUTOS_JORNADA_NETOS,
                estandarDesglose: [{ concepto: 'Jornada del proyecto', minutos: MINUTOS_JORNADA_NETOS }],
                ...(dia.serieClave ? { serieClave: dia.serieClave, serieDia: dia.dia, serieTotal: dia.total } : {}),
                projectMilestoneId: plan.hito.id,
                ...(sitio == null ? {} : { branchName: `Sucursal ${sitio}`, branchNumber: String(sitio) }),
              } as unknown as CreateActivityDto,
              p.companyId,
              { sinAviso: true, tiempoFijoMin: MINUTOS_JORNADA_NETOS },
            );
            anotar(plan.responsableId, creada.id);
            // La actividad ya existe: si sumar a alguien falla, no es un día fallido. Se avisa aparte y la
            // actividad va en `creadas` (al reintentar, ese día ya cuenta como cubierto).
            for (const userId of plan.apoyoIds) {
              try {
                await this.team.addMember(creada.id, { userId, rol: 'TECNICO' }, p.companyId, actor.id, {
                  sinAviso: true,
                });
                anotar(userId, creada.id);
              } catch (e) {
                const motivo = motivoDeFallo(e, 'No se pudo sumar');
                if (motivo === 'No se pudo sumar') {
                  this.logger.warn(`Programar proyecto ${p.id}: apoyo ${(e as Error)?.name ?? 'error'}`);
                }
                apoyosFallidos.push({ activityId: creada.id, userId, motivo });
              }
            }
            creadas.push({
              hitoId: plan.hito.id,
              id: creada.id,
              anNumber: creada.anNumber,
              titulo: creada.titulo,
              estatus: creada.estatus,
              sitio: sitioTexto,
              responsableId: creada.responsableId,
              periodo: periodoDto(creada, ahora),
            });
          } catch (e) {
            // Un día que falla no tira los demás: se reporta y se puede reintentar (lo ya creado se omite).
            const motivo = motivoDeFallo(e, 'No se pudo crear');
            if (motivo === 'No se pudo crear') this.logger.warn(`Programar proyecto ${p.id}: ${(e as Error)?.name ?? 'error'}`);
            fallidas.push({ hitoId: plan.hito.id, sitio: sitioTexto, dia: dia.fecha, motivo });
          }
        }
      }
    }

    await this.avisar(p.title, porPersona, actor, p.companyId);

    return {
      creadas,
      omitidas,
      fallidas,
      apoyosFallidos,
      proyecto: await this.proyectos.detalle(projectId, tenantId),
    };
  }

  /** Un solo aviso por persona, no uno por día. Quien programa no se avisa a sí mismo. */
  private async avisar(
    proyecto: string,
    porPersona: Map<number, { n: number; primera: number }>,
    actor: Actor,
    companyId: number,
  ) {
    if (!this.notifications) return;
    for (const [userId, { n, primera }] of porPersona) {
      if (userId === actor.id) continue;
      await this.notifications
        .createNotification({
          userId,
          type: 'ACTIVITY_ASSIGNED',
          category: 'activities',
          title:
            n === 1
              ? `Te programaron una actividad del proyecto «${proyecto}»`
              : `Te programaron ${n} actividades del proyecto «${proyecto}»`,
          message: 'Cada una es de un día. Ábrelas en Mis actividades para ver cuándo te toca cada una.',
          entityType: 'Activity',
          relatedEntityId: primera,
          relatedUrl: n === 1 ? appUrls.erpActividad(primera) : appUrls.erpMisActividades(),
          triggerUserId: actor.id,
          companyId,
          dedupeSeconds: 0,
        } as never)
        .catch((e) => this.logger.warn(`Aviso de programación: ${(e as Error)?.name ?? 'error'}`));
    }
  }
}
