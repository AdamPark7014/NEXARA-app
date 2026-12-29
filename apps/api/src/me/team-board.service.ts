import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere } from '../common/tenant/tenant-scope.js';
import { evidenceProgressPct } from '../activities/evidence/evidence-flow.helpers.js';
import {
  parseWorkDate,
  workDateColumn,
  workDateKey,
  workDayBounds,
  workDayEnd,
} from '../common/time/workday.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { isNonEmployeeEmail, sinActividades } from '../common/platform-accounts.js';
import {
  limiteDeActividad,
  periodoDeActividad,
  periodoDto,
  type PeriodoDto,
} from '../activities/actividad-periodo.js';
import {
  esDeTodaLaEmpresa,
  extrasDeTablero,
  puedeAsignarA,
  subarbolIds,
  tiposVisibles,
} from './equipo-alcance.js';
import {
  cerrarSesionesVencidas,
  leerSesiones,
  sesionesDe,
} from '../activities/sessions/activity-sessions.service.js';
import { estadoDeTrabajo, type MotivoFinSesion } from '../activities/sessions/sesiones-trabajo.js';
import { limiteDeEntrega, type MotivoSemaforo } from '../activities/semaforo-actividad.js';
import { deQuienEs, dondeVive, type ClaseActividad, type DeQueEs, type Vertiente } from '../panel-actividades/quien-hace-que.js';
import {
  calculaActividad,
  enRango,
  kpisDePersona,
  minutosAsistidos,
  estimadoParaKpi,
  minutosPlanDe,
  tiemposReales,
  type ActividadCalculada,
  type Comida,
  type Jornada,
  type KpisPersona,
  type Prioridad,
  type Semaforo,
  ventanasLaboradas,
} from './pizarra-kpi.js';
import {
  accumulateWorkflow,
  clasificarActividad,
  emptyWorkflowPipeline,
  finalizeWorkflow,
  withPeerRejects,
  type WorkflowBucket,
  type WorkflowPipelineCounts,
} from './workflow-kpis.js';

export type BoardActivityBucket = 'daily' | 'projects' | 'services';
/**
 * activo/atrasado: tiene algo abierto (atrasado = alguna abierta con semáforo rojo).
 * libre: hoy entregó al menos una (evidencia / finReal) y no tiene nada abierto para hoy.
 * sin_actividad: no tiene nada abierto para hoy y no entregó nada hoy (un cierre o
 * aprobación administrativa de días anteriores no la vuelve libre).
 * inactivo: ya no se asigna (clientes viejos).
 */
export type BoardUserStatus = 'activo' | 'inactivo' | 'atrasado' | 'libre' | 'sin_actividad';

/**
 * Antes «libre» duraba 15 min. Ahora libre = entregó hoy y no tiene más para hoy
 * (Adam, 20-11). Se conserva el export por si algo externo lo importaba.
 */
export const LIBRE_TRAS_TERMINAR_MS = 15 * 60_000;

/** Rango de la pizarra, ya resuelto a instantes de la jornada mexicana. */
export type BoardRange = { desde: Date; hasta: Date };

export type BoardAceptacion = 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA';

export type TeamBoardActivity = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  fechaMaxima: Date | null;
  bucket: BoardActivityBucket;
  /** Actividad de varios días: «Día 3 de 10 · termina vie 25 sep». */
  periodo: PeriodoDto | null;
  /** Ya la inició pero su reloj está detenido (pausa, salida del día o corte automático). */
  enPausa?: boolean;
};

export type TeamBoardOpenActivity = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  evidenceStatus: string;
  progressPct: number;
  coreKind: string | null;
  /** De campo o administrativa (punto 6.2): cotizar, armar un plano, lo comercial y las tareas son administrativas. */
  clase: ClaseActividad;
  /** Dónde vive (punto 6.3): proyecto, servicio u operativo, y el lugar en palabras («Proyecto IPADE»). */
  vertiente: Vertiente;
  /** Proyecto, servicio, traslado o tarea: el desglose de Operativo › Actividades (Adam, 16-12-2026). */
  deQueEs: DeQueEs;
  lugar: string;
  /** De qué proyecto y de qué cliente es, para filtrar (Adam, 17-12-2026). `clienteClave`: `op:<id>` o `cf:<id>`. */
  proyectoId: number | null;
  proyecto: string | null;
  clienteClave: string | null;
  cliente: string | null;
  assignmentCharge: string | null;
  fechaFinalizacion: Date | null;
  indicaciones?: string | null;
  /** Emails del equipo activo: dice si un despacho ya se repartió. */
  teamEmails: string[];
  /** En despacho esta persona (LEAD) solo reparte: no es su trabajo en campo. */
  reparte: boolean;
  /** Día/hora programada (reprogramable por quien reparte). */
  fechaInicio: Date | null;
  /** Contrato C: semáforo y tiempos de cada tarjeta. */
  prioridad: Prioridad;
  semaforo: Semaforo;
  minutosPlan: number | null;
  minutosReales: number | null;
  excedida: boolean;
  /** Roja: pasó la hora de inicio sin arrancar, o el tope sin terminarse. */
  atrasada: boolean;
  /** Minutos de ese atraso, para el chip «Atrasada · 2 h». */
  minutosAtraso: number | null;
  /** Hora real de arranque (foto de entrada o `inicioRealAt`), no la programada. */
  inicioRealAt: Date | null;
  finRealAt: Date | null;
  asignadoPor: { id: number; nombre: string } | null;
  /** Sección B; sin sus columnas todo sale PENDIENTE. */
  aceptacion: BoardAceptacion;
  /** Actividad de varios días: sigue en la pizarra cada día hasta su fin. */
  periodo: PeriodoDto | null;
  /**
   * Sesiones de trabajo. `enCurso`: su reloj corre ahora (es lo que un jefe puede pausar).
   * `enPausa`: ya la inició y está detenida; no es un estatus, sigue «En Proceso».
   */
  enCurso?: boolean;
  enPausa?: boolean;
  /** PAUSA | SALIDA | TOPE_12H | CORTE_DIA. */
  pausaTipo?: MotivoFinSesion | null;
  pausadaAt?: Date | null;
  pausadaPor?: { id: number; nombre: string } | null;
  motivoPausa?: string | null;
  sesionAbiertaDesde?: Date | null;
};

export type TeamBoardUser = {
  id: number;
  nombre: string;
  email: string;
  avatarUrl: string | null;
  puesto: string | null;
  /** Teléfono del perfil (`UserProfile.telefono`) para llamar o escribir; `null` si la persona no lo capturó. */
  telefono: string | null;
  status: BoardUserStatus;
  currentActivity: TeamBoardActivity | null;
  openActivities: TeamBoardOpenActivity[];
  clockInAt: Date | null;
  workedMinutes: number | null;
  activityStartedAt: Date | null;
  activityElapsedMinutes: number | null;
  /** Atrasado: minutos pasados de la fecha máxima de lo que está haciendo. */
  currentLateMinutes: number | null;
  /** Atrasado: por qué (no la ha iniciado, pasó su límite o pasó su tiempo planeado). */
  currentLateReason: MotivoSemaforo | null;
  /** Hoy (hora de México), sin importar el rango: primera entrada y última salida. */
  entradaHoyAt: Date | null;
  salidaHoyAt: Date | null;
  /**
   * Desde cuándo hoy no tiene nada abierto. Libre: desde que terminó. Sin nada asignado: lo
   * más tarde entre su entrada de hoy y lo último que terminó hoy (si es su entrada, lo dejaron
   * sin nada desde que llegó). null si hoy no checó o ya salió.
   */
  idleSinceAt: Date | null;
  /**
   * Última actividad que terminó y con cuánto atraso (0 = a tiempo; null = sin límite).
   * Libre: la de hoy. Sin nada asignado: la última, de cualquier día.
   */
  lastFinished: {
    id: number;
    anNumber: string;
    titulo: string;
    finishedAt: Date;
    lateMinutes: number | null;
  } | null;
  /** Actividades suyas entregadas que nadie ha aprobado. */
  enEsperaAprobacion: number;
  /** Actividades con evidencia devuelta que está corrigiendo. */
  enCorreccion: number;
  /** Contrato C: cómo le fue en el rango consultado. */
  kpis: KpisPersona;
  /** Quien consulta puede pausarle una actividad (mismo alcance que para asignarle). */
  puedePausar?: boolean;
};

export type TeamBoardResponse = {
  scope: 'company' | 'subtree';
  /** Rango consultado, en `AAAA-MM-DD` (por omisión, hoy). */
  desde: string;
  hasta: string;
  users: TeamBoardUser[];
  /** Pipeline de flujo (Ola C); ausente en clientes viejos. */
  workflow?: WorkflowPipelineCounts;
};

export type TeamBoardHistoryItem = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  coreKind: string | null;
  /** Subtipo de tarea (Levantamiento, Junta…) o texto libre de «Otro». */
  ticketTypeCustom: string | null;
  /** Sobre qué sistema se trabaja (Cámaras, Control de acceso…), si el tipo lo pide. */
  sistema?: string | null;
  assignmentCharge: string | null;
  fechaAsignacion: Date;
  fechaFinalizacion: Date | null;
  /** La sacaron del equipo: sigue en su historial, no en sus KPI. */
  retirado: boolean;
  retiradoAt: Date | null;
  prioridad: Prioridad;
  semaforo: Semaforo;
  minutosPlan: number | null;
  minutosReales: number | null;
  evidence: {
    status: string;
    progressPct: number;
    entryPhotoUrl: string | null;
    evidencePhotos: string[];
    exitPhotoUrl: string | null;
    serviceSheetPdfUrl: string | null;
    serviceSheetData: unknown;
  } | null;
};

/** Contrato C: lo que el que mira repartió a su gente en el rango. */
export type AsignadaPorMiItem = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  coreKind: string | null;
  assignmentCharge: string | null;
  fechaAsignacion: Date;
  fechaMaxima: Date | null;
  fechaFinalizacion: Date | null;
  persona: { id: number; nombre: string; avatarUrl: string | null; puesto: string | null };
  prioridad: Prioridad;
  semaforo: Semaforo;
  minutosPlan: number | null;
  minutosReales: number | null;
  /** Tiempo estándar de la actividad (tabla + título): cuánto debía tardar. */
  minutosEstandar: number | null;
  excedida: boolean;
  terminada: boolean;
  retirado: boolean;
  aceptacion: BoardAceptacion;
  motivoRechazo: string | null;
  /** Hora real en que la inició («Iniciar actividad» o foto de entrada); null = sin iniciar. */
  inicioRealAt: Date | null;
  periodo: PeriodoDto | null;
};

export type AsignadasPorMiResponse = {
  desde: string;
  hasta: string;
  items: AsignadaPorMiItem[];
};

/** Una fila del detalle de un balde del pipeline de flujo (Ola C). */
export type WorkflowBucketItem = {
  /** Id de la actividad (o del rechazo peer, si no hay actividad ligada). */
  id: number;
  /** Para enlazar a `/erp/actividades/:id`; null si el rechazo no quedó ligado a una actividad. */
  activityId: number | null;
  anNumber: string | null;
  titulo: string;
  estatus: string | null;
  persona: { id: number; nombre: string; avatarUrl: string | null; puesto: string | null } | null;
  /** Fecha que explica por qué cayó en este balde (asignación, cierre o rechazo). */
  fecha: Date;
  /** Texto corto extra (p. ej. «De Fulano a Mengano · motivo»), solo en `peerRejected`. */
  detalle: string | null;
  /** De campo o administrativa, vertiente y lugar (puntos 6.2 y 6.3). No vienen en `peerRejected`. */
  clase?: ClaseActividad;
  vertiente?: Vertiente;
  deQueEs?: DeQueEs;
  lugar?: string;
  proyectoId?: number | null;
  proyecto?: string | null;
  clienteClave?: string | null;
  cliente?: string | null;
};

export type WorkflowBucketResponse = {
  scope: 'company' | 'subtree';
  desde: string;
  hasta: string;
  bucket: WorkflowBucket;
  items: WorkflowBucketItem[];
};

type Viewer = {
  id: number;
  roleKey?: string | null;
  email?: string | null;
  isSuperAdmin?: boolean;
};

type ScopedUser = {
  id: number;
  nombre: string;
  email: string;
  roleKey: string | null;
  avatarUrl: string | null;
  puesto: string | null;
  managerId: number | null;
  /** Solo para el teléfono de la tarjeta; no se usa para decidir alcance. */
  perfil?: { telefono: string | null } | null;
};

/**
 * Columnas de la sección B (`aceptadaAt`, `inicioRealAt`…): las añade la otra migración.
 * Se leen a mano para que la pizarra funcione igual antes y después de que aterrice.
 */
function fechaOpcional(fila: unknown, campo: string): Date | null {
  const v = (fila as Record<string, unknown> | null)?.[campo];
  if (v instanceof Date) return v;
  if (typeof v === 'string') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function textoOpcional(fila: unknown, campo: string): string | null {
  const v = (fila as Record<string, unknown> | null)?.[campo];
  return typeof v === 'string' && v.trim() ? v : null;
}

/** `Decimal` de Prisma → número normal. */
function numero(valor: unknown): number | null {
  if (valor == null) return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

function aceptacionDe(fila: unknown): BoardAceptacion {
  if (fechaOpcional(fila, 'rechazadaAt')) return 'RECHAZADA';
  if (fechaOpcional(fila, 'aceptadaAt')) return 'ACEPTADA';
  return 'PENDIENTE';
}

@Injectable()
export class TeamBoardService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * `desde`/`hasta` en `AAAA-MM-DD`; por omisión, hoy. Se resuelven en la zona de la
   * empresa: el contenedor corre en UTC y «hoy» cambiaba a las 18:00.
   */
  resolveRange(desde?: string | null, hasta?: string | null, now = new Date()): BoardRange {
    const { start, end } = workDayBounds(now);
    const valido = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null);
    const d = valido(desde);
    const h = valido(hasta);
    if (!d && !h) return { desde: start, hasta: end };
    const inicio = d ? parseWorkDate(d) : start;
    const fin = h ? workDayEnd(parseWorkDate(h)) : workDayEnd(inicio);
    return fin.getTime() < inicio.getTime()
      ? { desde: fin, hasta: workDayEnd(fin) }
      : { desde: inicio, hasta: fin };
  }

  async getBoard(
    viewer: Viewer,
    companyId: number | null,
    rango?: BoardRange,
  ): Promise<TeamBoardResponse> {
    const { companyWide, scoped: scopedAll, now } = await this.resolveScope(viewer, companyId);
    // RH (Tere) y dirección no llevan actividades: no salen en la pizarra.
    const scoped = scopedAll.filter((u) => !sinActividades(u));
    const rangoFinal = rango ?? this.resolveRange(null, null, now);
    const userIds = scoped.map((u) => u.id);
    const base = {
      scope: (companyWide ? 'company' : 'subtree') as 'company' | 'subtree',
      desde: workDateKey(rangoFinal.desde),
      hasta: workDateKey(rangoFinal.hasta),
    };
    if (userIds.length === 0) {
      return { ...base, users: [], workflow: finalizeWorkflow(emptyWorkflowPipeline()) };
    }
    const users = await this.buildCards(
      scoped,
      userIds,
      companyId,
      now,
      // La tarjeta de cada persona es SU trabajo: responsable, equipo,
      // autoasignada o de otro departamento. El filtro de tipo no aplica aquí.
      null,
      rangoFinal,
      viewer.id,
      soloSuAsistencia(viewer) ? [viewer.id] : null,
    );
    const workflow = await this.buildWorkflowPipeline(userIds, companyId, rangoFinal, now);
    return { ...base, users, workflow };
  }

  /**
   * Pipeline de flujo del equipo en el rango (asignada→iniciada→evidencia→cerrada + peer rejects + SLA).
   */
  async getWorkflow(
    viewer: Viewer,
    companyId: number | null,
    rango?: BoardRange,
  ): Promise<{
    scope: 'company' | 'subtree';
    desde: string;
    hasta: string;
    workflow: WorkflowPipelineCounts;
  }> {
    const { companyWide, scoped, now } = await this.resolveScope(viewer, companyId);
    const rangoFinal = rango ?? this.resolveRange(null, null, now);
    const userIds = scoped.filter((u) => !sinActividades(u)).map((u) => u.id);
    const workflow = await this.buildWorkflowPipeline(userIds, companyId, rangoFinal, now);
    return {
      scope: companyWide ? 'company' : 'subtree',
      desde: workDateKey(rangoFinal.desde),
      hasta: workDateKey(rangoFinal.hasta),
      workflow,
    };
  }

  /**
   * Detalle de un balde del pipeline (qué actividades son esas «30 cerradas»): mismas filas y el
   * mismo `clasificarActividad` que cuenta `buildWorkflowPipeline`, para que el número de la
   * franja y la lista que se abre al dar clic nunca se desacoplen.
   */
  async getWorkflowActivities(
    viewer: Viewer,
    companyId: number | null,
    bucket: WorkflowBucket,
    rango?: BoardRange,
  ): Promise<WorkflowBucketResponse> {
    const { companyWide, scoped, now } = await this.resolveScope(viewer, companyId);
    const rangoFinal = rango ?? this.resolveRange(null, null, now);
    const userIds = scoped.filter((u) => !sinActividades(u)).map((u) => u.id);
    const base = {
      scope: (companyWide ? 'company' : 'subtree') as 'company' | 'subtree',
      desde: workDateKey(rangoFinal.desde),
      hasta: workDateKey(rangoFinal.hasta),
      bucket,
    };
    if (userIds.length === 0) return { ...base, items: [] };

    if (bucket === 'peerRejected') {
      if (companyId == null) return { ...base, items: [] };
      const rechazos = await this.prisma.activityPeerRequest.findMany({
        where: {
          companyId,
          status: 'REJECTED',
          toUserId: { in: userIds },
          updatedAt: { gte: rangoFinal.desde, lte: rangoFinal.hasta },
        },
        include: {
          fromUser: { select: { id: true, nombre: true, avatarUrl: true, puesto: true } },
          toUser: { select: { id: true, nombre: true, avatarUrl: true, puesto: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 200,
      });
      const items: WorkflowBucketItem[] = rechazos.map((r) => ({
        id: r.id,
        activityId: r.activityId,
        anNumber: null,
        titulo: r.title,
        estatus: 'Rechazada',
        persona: r.toUser
          ? { id: r.toUser.id, nombre: r.toUser.nombre, avatarUrl: r.toUser.avatarUrl, puesto: r.toUser.puesto }
          : null,
        fecha: r.updatedAt,
        detalle: `De ${r.fromUser?.nombre ?? '—'} a ${r.toUser?.nombre ?? '—'}${r.rejectReason ? ` · ${r.rejectReason}` : ''}`,
      }));
      return { ...base, items };
    }

    const personas = new Map(scoped.map((u) => [u.id, u]));
    const rows = await this.prisma.activityAssignee.findMany({
      where: {
        userId: { in: userIds },
        retiradoAt: null,
        ...companyWhere(companyId),
        activity: { deletedAt: null, cancelledAt: null },
      },
      select: {
        userId: true,
        inicioRealAt: true,
        finRealAt: true,
        activity: {
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            fechaFinalizacion: true,
            fechaInicio: true,
            fechaMaxima: true,
            fechaEntregaEsperada: true,
            periodoInicio: true,
            periodoFin: true,
            tiempoEstimadoMin: true,
            estandarCambiadoMotivo: true,
            fechaAsignacion: true,
            cancelledAt: true,
            coreKind: true,
            tipoClave: true,
            projectId: true,
            clientId: true,
            cotizacionId: true,
            cctvDisenoId: true,
            project: { select: { title: true, client: { select: { id: true, name: true } } } },
          clienteFinalId: true,
          clienteFinal: { select: { nombre: true } },
            client: { select: { name: true } },
            activityEvidences: { select: { userId: true, status: true, completedAt: true } },
          },
        },
      },
      take: 2000,
    });

    const items: WorkflowBucketItem[] = [];
    for (const row of rows) {
      const a = row.activity;
      if (!a) continue;
      const enRangoAct =
        enRango(
          [a.fechaAsignacion, row.inicioRealAt, a.fechaFinalizacion, a.fechaMaxima],
          rangoFinal.desde,
          rangoFinal.hasta,
        ) || enRango([a.periodoFin], rangoFinal.desde, rangoFinal.hasta);
      if (!enRangoAct) continue;
      const miEv = a.activityEvidences.find((e) => e.userId === row.userId) ?? null;
      const clasif = clasificarActividad(
        {
          estatus: a.estatus,
          inicioRealAt: row.inicioRealAt,
          fechaFinalizacion: a.fechaFinalizacion,
          fechaInicio: a.fechaInicio,
          fechaMaxima: a.fechaMaxima,
          fechaEntregaEsperada: a.fechaEntregaEsperada,
          periodoInicio: a.periodoInicio,
          periodoFin: a.periodoFin,
          evidenceStatus: miEv?.status ?? null,
          entregadaAt: row.finRealAt ?? (miEv?.status === 'COMPLETED' ? miEv.completedAt : null),
          cancelada: Boolean(a.cancelledAt),
        },
        now,
      );
      if (!clasif[bucket]) continue;
      const persona = personas.get(row.userId);
      items.push({
        id: a.id,
        activityId: a.id,
        anNumber: a.anNumber,
        titulo: a.titulo,
        estatus: a.estatus,
        persona: persona
          ? { id: persona.id, nombre: persona.nombre, avatarUrl: persona.avatarUrl, puesto: persona.puesto }
          : null,
        fecha: a.fechaFinalizacion ?? a.fechaAsignacion,
        detalle: null,
        ...dondeVive(a),
        ...deQuienEs(a),
      });
    }
    items.sort((x, y) => y.fecha.getTime() - x.fecha.getTime());
    return { ...base, items: items.slice(0, 200) };
  }

  private async buildWorkflowPipeline(
    userIds: number[],
    companyId: number | null,
    rango: BoardRange,
    now: Date,
  ): Promise<WorkflowPipelineCounts> {
    const counts = emptyWorkflowPipeline();
    if (userIds.length === 0) return finalizeWorkflow(counts);

    const rows = await this.prisma.activityAssignee.findMany({
      where: {
        userId: { in: userIds },
        retiradoAt: null,
        ...companyWhere(companyId),
        activity: { deletedAt: null, cancelledAt: null },
      },
      select: {
        userId: true,
        inicioRealAt: true,
        finRealAt: true,
        activity: {
          select: {
            estatus: true,
            fechaFinalizacion: true,
            fechaInicio: true,
            fechaMaxima: true,
            fechaEntregaEsperada: true,
            periodoInicio: true,
            periodoFin: true,
            tiempoEstimadoMin: true,
            estandarCambiadoMotivo: true,
            fechaAsignacion: true,
            cancelledAt: true,
            activityEvidences: {
              select: { userId: true, status: true, completedAt: true },
            },
          },
        },
      },
      take: 2000,
    });

    for (const row of rows) {
      const a = row.activity;
      if (!a) continue;
      const enRangoAct =
        enRango(
          [a.fechaAsignacion, row.inicioRealAt, a.fechaFinalizacion, a.fechaMaxima],
          rango.desde,
          rango.hasta,
        ) ||
        enRango([a.periodoFin], rango.desde, rango.hasta);
      if (!enRangoAct) continue;
      const miEv = a.activityEvidences.find((e) => e.userId === row.userId) ?? null;
      accumulateWorkflow(
        counts,
        {
          estatus: a.estatus,
          inicioRealAt: row.inicioRealAt,
          fechaFinalizacion: a.fechaFinalizacion,
          fechaInicio: a.fechaInicio,
          fechaMaxima: a.fechaMaxima,
          fechaEntregaEsperada: a.fechaEntregaEsperada,
          periodoInicio: a.periodoInicio,
          periodoFin: a.periodoFin,
          evidenceStatus: miEv?.status ?? null,
          entregadaAt: row.finRealAt ?? (miEv?.status === 'COMPLETED' ? miEv.completedAt : null),
          cancelada: Boolean(a.cancelledAt),
        },
        now,
      );
    }

    let peerRejected = 0;
    if (companyId != null) {
      peerRejected = await this.prisma.activityPeerRequest.count({
        where: {
          companyId,
          status: 'REJECTED',
          toUserId: { in: userIds },
          updatedAt: { gte: rango.desde, lte: rango.hasta },
        },
      });
    }

    return finalizeWorkflow(withPeerRejects(counts, peerRejected));
  }

  async getBoardUser(
    viewer: Viewer,
    companyId: number | null,
    userId: number,
    rango?: BoardRange,
  ): Promise<TeamBoardUser> {
    const { scoped: scopedAll, now } = await this.resolveScope(viewer, companyId);
    const scoped = scopedAll.filter((u) => !sinActividades(u));
    const target = scoped.find((u) => u.id === userId);
    if (!target) throw new NotFoundException('Usuario fuera de tu alcance');
    const [card] = await this.buildCards(
      [target],
      [userId],
      companyId,
      now,
      null,
      rango ?? this.resolveRange(null, null, now),
      viewer.id,
      soloSuAsistencia(viewer) ? [viewer.id] : null,
    );
    return { ...card, puedePausar: await this.puedePausarA(viewer, userId, companyId) };
  }

  /**
   * ¿Quien mira puede pausarle una actividad a esta persona? Mismo alcance que para asignarle,
   * y mismo padrón que `resolveScope`: solo la gente de esta empresa. Sin empresa, no.
   */
  private async puedePausarA(viewer: Viewer, userId: number, companyId: number | null): Promise<boolean> {
    if (viewer.id === userId) return false;
    if (!companyId) return false;
    try {
      const activos = await this.prisma.user.findMany({
        where: { isActive: true, companyMemberships: { some: { companyId } } },
        select: { id: true, email: true, managerId: true },
      });
      const email = viewer.email ?? activos.find((u) => u.id === viewer.id)?.email ?? null;
      return puedeAsignarA({ ...viewer, email }, activos, userId);
    } catch {
      return false;
    }
  }

  /**
   * Historial de actividades del usuario (assignee o responsable), con evidencia propia.
   * Incluye aquellas de las que lo retiraron: si no, desaparecía media semana de trabajo.
   */
  async getUserHistory(
    viewer: Viewer,
    companyId: number | null,
    userId: number,
    take = 40,
  ): Promise<TeamBoardHistoryItem[]> {
    const { scoped, now } = await this.resolveScope(viewer, companyId);
    if (!scoped.some((u) => u.id === userId)) {
      throw new NotFoundException('Usuario fuera de tu alcance');
    }
    const assignees = await this.prisma.activityAssignee.findMany({
      where: {
        userId,
        ...companyWhere(companyId),
      },
    });
    const porActividad = new Map<number, (typeof assignees)[number]>();
    for (const a of assignees) porActividad.set(a.activityId, a);
    const ids = new Set(assignees.map((a) => a.activityId));
    const asLead = await this.prisma.activity.findMany({
      where: {
        responsableId: userId,
        deletedAt: null,
        ...companyWhere(companyId),
      },
      select: { id: true },
      take: 80,
    });
    for (const a of asLead) ids.add(a.id);

    // El historial propio no se recorta por tipo: es lo que le asignaron.
    const tipos = userId === viewer.id ? null : tiposVisibles(viewer);
    const activities = await this.prisma.activity.findMany({
      where: { id: { in: [...ids] }, deletedAt: null, ...(tipos ? { coreKind: { in: tipos } } : {}) },
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        estatus: true,
        prioridad: true,
        coreKind: true,
        tipoClave: true,
        ticketTypeCustom: true,
        sistema: true,
        assignmentCharge: true,
        fechaAsignacion: true,
        fechaInicio: true,
        fechaMaxima: true,
        fechaEntregaEsperada: true,
        fechaFinalizacion: true,
        periodoInicio: true,
        periodoFin: true,
        tiempoEstimadoMin: true,
            estandarCambiadoMotivo: true,
        activityEvidences: {
          where: { userId },
          select: {
            status: true,
            entryPhotoUrl: true,
            entryPhotoUploadedAt: true,
            evidencePhotos: true,
            exitPhotoUrl: true,
            exitPhotoUploadedAt: true,
            completedAt: true,
            serviceSheetPdfUrl: true,
            serviceSheetData: true,
          },
          take: 1,
        },
      },
      orderBy: { fechaAsignacion: 'desc' },
      take: Math.min(100, Math.max(1, take)),
    });
    const sesiones = await leerSesiones(this.prisma, {
      userIds: [userId],
      activityIds: activities.map((a) => a.id),
      companyId,
    });

    return activities.map((a) => {
      const ev = a.activityEvidences[0] ?? null;
      const fila = porActividad.get(a.id) ?? null;
      const cerrada = /finalizada|completada|cancelada|aprobada|no cumplida|incumplida/i.test(a.estatus || '');
      const tiempos = tiemposReales({
        inicioRealAt: fechaOpcional(fila, 'inicioRealAt'),
        finRealAt: fechaOpcional(fila, 'finRealAt'),
        entryPhotoUploadedAt: ev?.entryPhotoUploadedAt ?? null,
        exitPhotoUploadedAt: ev?.exitPhotoUploadedAt ?? null,
        evidenciaCompletedAt: ev?.completedAt ?? null,
        fechaFinalizacion: a.fechaFinalizacion,
        cerrada,
      });
      const calc = calculaActividad(
        {
          prioridad: a.prioridad,
          estatus: a.estatus,
          fechaInicio: a.fechaInicio,
          fechaMaxima: a.fechaMaxima,
          fechaEntregaEsperada: a.fechaEntregaEsperada,
          terminada: cerrada || ev?.status === 'COMPLETED',
          cancelada: /cancel/i.test(a.estatus || ''),
          rechazadaAt: fechaOpcional(fila, 'rechazadaAt'),
          retirado: fila?.retiradoAt != null,
          minutosPlan: minutosPlanDe(numero(fila?.horasPlan), estimadoParaKpi(a)),
          inicio: tiempos.inicio,
          fin: tiempos.fin,
          periodo: periodoDeActividad(a),
          sesiones: sesionesDe(sesiones, userId, a.id),
        },
        now,
      );
      return {
        id: a.id,
        anNumber: a.anNumber,
        titulo: a.titulo,
        estatus: a.estatus,
        coreKind: a.coreKind,
        ticketTypeCustom: a.ticketTypeCustom,
        sistema: a.sistema,
        assignmentCharge: a.assignmentCharge,
        fechaAsignacion: a.fechaAsignacion,
        fechaFinalizacion: a.fechaFinalizacion,
        retirado: fila?.retiradoAt != null,
        retiradoAt: fila?.retiradoAt ?? null,
        prioridad: calc.prioridad,
        semaforo: calc.semaforo,
        minutosPlan: calc.minutosPlan,
        minutosReales: calc.minutosReales,
        evidence: ev
          ? {
              status: ev.status,
              progressPct: evidenceProgressPct(ev.status, a.coreKind),
              entryPhotoUrl: ev.entryPhotoUrl,
              evidencePhotos: ev.evidencePhotos ?? [],
              exitPhotoUrl: ev.exitPhotoUrl,
              serviceSheetPdfUrl: ev.serviceSheetPdfUrl,
              serviceSheetData: ev.serviceSheetData,
            }
          : null,
      };
    });
  }

  /**
   * Lo que repartió quien consulta, en el rango. Incluye las filas viejas sin
   * `asignadoPorId` cuando él creó la actividad (antes no se guardaba quién la pasó).
   */
  async getAssignedByMe(
    viewer: Viewer,
    companyId: number | null,
    rango?: BoardRange,
  ): Promise<AsignadasPorMiResponse> {
    const now = new Date();
    const r = rango ?? this.resolveRange(null, null, now);
    const tipos = tiposVisibles(viewer);
    const filas = await this.prisma.activityAssignee.findMany({
      where: {
        ...companyWhere(companyId),
        OR: [
          { asignadoPorId: viewer.id },
          { asignadoPorId: null, activity: { creadoPorId: viewer.id } },
        ],
        activity: {
          deletedAt: null,
          ...(tipos ? { coreKind: { in: tipos } } : {}),
        },
      },
      include: {
        user: { select: { id: true, nombre: true, avatarUrl: true, puesto: true } },
        activity: {
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            prioridad: true,
            coreKind: true,
            tipoClave: true,
            assignmentCharge: true,
            fechaAsignacion: true,
            fechaInicio: true,
            fechaMaxima: true,
            fechaEntregaEsperada: true,
            fechaFinalizacion: true,
            periodoInicio: true,
            periodoFin: true,
            tiempoEstimadoMin: true,
            estandarCambiadoMotivo: true,
            tiempoEstandarMin: true,
            activityEvidences: {
              select: {
                userId: true,
                status: true,
                entryPhotoUploadedAt: true,
                exitPhotoUploadedAt: true,
                completedAt: true,
              },
            },
          },
        },
      },
      orderBy: { asignadoAt: 'desc' },
      take: 400,
    });
    const sesiones = await leerSesiones(this.prisma, {
      userIds: [...new Set(filas.map((f) => f.userId))],
      activityIds: [...new Set(filas.map((f) => f.activityId))],
      companyId,
    });

    const items: AsignadaPorMiItem[] = [];
    for (const fila of filas) {
      const act = fila.activity;
      if (!act) continue;
      const ev = act.activityEvidences.find((e) => e.userId === fila.userId) ?? null;
      const cerrada = /finalizada|completada|cancelada|aprobada|no cumplida|incumplida/i.test(act.estatus || '');
      const tiempos = tiemposReales({
        inicioRealAt: fechaOpcional(fila, 'inicioRealAt'),
        finRealAt: fechaOpcional(fila, 'finRealAt'),
        entryPhotoUploadedAt: ev?.entryPhotoUploadedAt ?? null,
        exitPhotoUploadedAt: ev?.exitPhotoUploadedAt ?? null,
        evidenciaCompletedAt: ev?.completedAt ?? null,
        fechaFinalizacion: act.fechaFinalizacion,
        cerrada,
      });
      const terminada = cerrada || ev?.status === 'COMPLETED';
      const dentro =
        enRango(
          [tiempos.inicio, tiempos.fin, act.fechaFinalizacion, act.fechaInicio, fila.asignadoAt],
          r.desde,
          r.hasta,
        ) || (!terminada && fila.asignadoAt.getTime() <= r.hasta.getTime());
      if (!dentro) continue;
      const calc = calculaActividad(
        {
          prioridad: act.prioridad,
          estatus: act.estatus,
          fechaInicio: act.fechaInicio,
          fechaMaxima: act.fechaMaxima,
          fechaEntregaEsperada: act.fechaEntregaEsperada,
          terminada,
          cancelada: /cancel/i.test(act.estatus || ''),
          rechazadaAt: fechaOpcional(fila, 'rechazadaAt'),
          retirado: fila.retiradoAt != null,
          minutosPlan: minutosPlanDe(numero(fila.horasPlan), estimadoParaKpi(act)),
          inicio: tiempos.inicio,
          fin: tiempos.fin,
          periodo: periodoDeActividad(act),
          sesiones: sesionesDe(sesiones, fila.userId, act.id),
        },
        now,
      );
      items.push({
        id: act.id,
        anNumber: act.anNumber,
        titulo: act.titulo,
        estatus: act.estatus,
        coreKind: act.coreKind,
        assignmentCharge: act.assignmentCharge,
        fechaAsignacion: fila.asignadoAt,
        fechaMaxima: act.fechaMaxima,
        fechaFinalizacion: act.fechaFinalizacion,
        persona: {
          id: fila.user.id,
          nombre: fila.user.nombre,
          avatarUrl: fila.user.avatarUrl,
          puesto: fila.user.puesto,
        },
        prioridad: calc.prioridad,
        semaforo: calc.semaforo,
        minutosPlan: calc.minutosPlan,
        minutosReales: calc.minutosReales,
        minutosEstandar: act.tiempoEstandarMin ?? null,
        excedida: calc.excedida,
        terminada: calc.terminada,
        retirado: calc.retirado,
        aceptacion: aceptacionDe(fila),
        motivoRechazo: textoOpcional(fila, 'motivoRechazo'),
        inicioRealAt: tiempos.inicio,
        periodo: periodoDto(act, now, terminada),
      });
    }

    return { desde: workDateKey(r.desde), hasta: workDateKey(r.hasta), items };
  }

  /**
   * A quién alcanza quien mira (organigrama + despacho; dirección = todos), sin cuentas que no son
   * empleados. Pública porque los KPI del equipo (`kpis-equipo.service.ts`) usan el mismo alcance.
   */
  /** [conAsistencia]: quien llama enseña horas, retardos o faltas; ahí, quien solo ve su asistencia se ve a sí mismo. */
  async resolveScope(viewer: Viewer, companyId: number | null, conAsistencia = false) {
    let email = viewer.email ?? null;
    if (!email && !viewer.isSuperAdmin && viewer.roleKey !== 'ceo') {
      const row = await this.prisma.user.findUnique({
        where: { id: viewer.id },
        select: { email: true },
      });
      email = row?.email ?? null;
    }
    const viewerResolved: Viewer = { ...viewer, email };
    // Sin empresa no se encuentra a nadie (antes: toda la gente de todas las empresas).
    const companyScope = { companyMemberships: { some: { companyId: companyId && companyId > 0 ? companyId : -1 } } };
    const allActive = await this.prisma.user.findMany({
      where: { isActive: true, ...companyScope },
      select: {
        id: true,
        nombre: true,
        email: true,
        roleKey: true,
        avatarUrl: true,
        puesto: true,
        managerId: true,
        perfil: { select: { telefono: true } },
      },
      orderBy: { nombre: 'asc' },
    });
    const companyWide = this.isCompanyWide(viewerResolved);
    let scoped: ScopedUser[] = companyWide
      ? allActive
      : allActive.filter((u) => this.subtreeIds(viewer.id, allActive).has(u.id));

    // Peers operativos por email (no solo managerId): Luis despacha a Antonio
    // aunque Antonio reporte a Christian en el organigrama.
    if (!companyWide) {
      const extras = this.boardExtraEmails(viewerResolved.email);
      if (extras.length) {
        const have = new Set(scoped.map((u) => u.id));
        for (const u of allActive) {
          if (have.has(u.id)) continue;
          if (!extras.includes(u.email.toLowerCase())) continue;
          scoped.push(u);
          have.add(u.id);
        }
      }
    }

    if (conAsistencia && soloSuAsistencia(viewerResolved)) scoped = scoped.filter((u) => u.id === viewer.id);

    // Quien no es empleado (Christian, Adam, Claudia de pruebas, cuenta demo) nunca sale en la pizarra.
    scoped = scoped.filter((u) => !isNonEmployeeEmail(u.email));

    // Company-wide (CEO/developer): pizarra = equipo ajeno.
    // Encargados/subtree: SÍ incluir al viewer para ver lo que Christian (u otros) les asignan.
    if (companyWide) {
      scoped = scoped.filter((u) => u.id !== viewer.id);
    } else {
      scoped = [
        ...scoped.filter((u) => u.id === viewer.id),
        ...scoped.filter((u) => u.id !== viewer.id),
      ];
    }

    return { companyWide, scoped, now: new Date() };
  }

  private async buildCards(
    scoped: ScopedUser[],
    userIds: number[],
    companyId: number | null,
    now: Date,
    /**
     * `null` = todas las actividades asignadas a la persona (la tarjeta de
     * Mi equipo). Un filtro solo recortaría el trabajo ajeno de un coordinador
     * y la tarjeta diría «Sin actividad asignada» con tareas reales encima.
     */
    tipos: string[] | null = null,
    rango?: BoardRange,
    propietarioId?: number | null,
    /** De quién se leen checadas, comida y GPS; `null` = de todos los que salen. */
    asistenciaDe: number[] | null = null,
  ): Promise<TeamBoardUser[]> {
    const conAsistencia = asistenciaDe ?? userIds;
    // Día de México: el contenedor corre en UTC y el «hoy» cambiaba a las 18:00.
    const { desde: dayStart, hasta: dayEnd } = rango ?? this.resolveRange(null, null, now);
    const gpsSince = new Date(now.getTime() - 2 * 60 * 60 * 1000);

    const closed = (estatus: string) => {
      const s = (estatus || '').toLowerCase();
      return (
        s.includes('finalizada') ||
        s.includes('completada') ||
        s.includes('cancelada') ||
        s.includes('aprobada') ||
        s.includes('no cumplida') ||
        s.includes('incumplida')
      );
    };

    const [assigneeRows, huerfanas, attendances, lunchBreaks, locationTrackings] = await Promise.all([
      // `include` en vez de `select`: así llegan también las columnas de la sección B
      // (`inicioRealAt`, `aceptadaAt`…) en cuanto exista su migración, sin tocar esto.
      this.prisma.activityAssignee.findMany({
        where: {
          userId: { in: userIds },
          retiradoAt: null,
          ...companyWhere(companyId),
          // El include no hereda el soft-delete de Activity: sin esto, AN-0001
          // (deletedAt puesto) seguiría en la tarjeta de Mi equipo.
          activity: { deletedAt: null },
          // El tipo recorta el trabajo ajeno. Lo propio entra aunque sea de otro
          // departamento o de un tipo que este coordinador no supervisa.
          ...(tipos
            ? {
                OR: [
                  ...(propietarioId != null ? [{ userId: propietarioId }] : []),
                  { activity: { coreKind: { in: tipos }, deletedAt: null } },
                ],
              }
            : {}),
        },
        include: {
          asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
          activity: {
            select: {
              id: true,
              anNumber: true,
              titulo: true,
              estatus: true,
              prioridad: true,
              fechaMaxima: true,
              fechaEntregaEsperada: true,
              projectId: true,
              clientId: true,
              cotizacionId: true,
              cctvDisenoId: true,
              project: { select: { title: true, client: { select: { id: true, name: true } } } },
          clienteFinalId: true,
          clienteFinal: { select: { nombre: true } },
              client: { select: { name: true } },
              responsableId: true,
              fechaAsignacion: true,
              fechaInicio: true,
              fechaFinalizacion: true,
              periodoInicio: true,
              periodoFin: true,
              tiempoEstimadoMin: true,
            estandarCambiadoMotivo: true,
              coreKind: true,
              tipoClave: true,
              assignmentCharge: true,
              deletedAt: true,
              assignees: {
                where: { retiradoAt: null },
                select: { user: { select: { email: true } } },
              },
              activityEvidences: {
                where: { userId: { in: userIds } },
                select: {
                  userId: true,
                  status: true,
                  completedAt: true,
                  reviewStatus: true,
                  entryPhotoUploadedAt: true,
                  exitPhotoUploadedAt: true,
                },
              },
            },
          },
        },
      }),
      // Responsable sin fila de equipo (contrato, import o alta que no dejó
      // `activity_assignees`). Si lo sacaron del equipo, la fila existe y no se revive.
      this.prisma.activity.findMany({
        where: {
          responsableId: { in: userIds },
          deletedAt: null,
          ...companyWhere(companyId),
        },
        select: {
          id: true,
          anNumber: true,
          titulo: true,
          estatus: true,
          prioridad: true,
          fechaMaxima: true,
          fechaEntregaEsperada: true,
          projectId: true,
          clientId: true,
          cotizacionId: true,
          cctvDisenoId: true,
          project: { select: { title: true, client: { select: { id: true, name: true } } } },
          clienteFinalId: true,
          clienteFinal: { select: { nombre: true } },
          client: { select: { name: true } },
          responsableId: true,
          fechaAsignacion: true,
          fechaInicio: true,
          fechaFinalizacion: true,
          periodoInicio: true,
          periodoFin: true,
          tiempoEstimadoMin: true,
            estandarCambiadoMotivo: true,
          coreKind: true,
          tipoClave: true,
          assignmentCharge: true,
          deletedAt: true,
          creador: { select: { id: true, nombre: true, avatarUrl: true } },
          assignees: {
            select: { userId: true, retiradoAt: true, user: { select: { email: true } } },
          },
          activityEvidences: {
            where: { userId: { in: userIds } },
            select: {
              userId: true,
              status: true,
              completedAt: true,
              reviewStatus: true,
              entryPhotoUploadedAt: true,
              exitPhotoUploadedAt: true,
            },
          },
        },
      }),
      // Entradas **y** salidas: las horas trabajadas se cortan en la salida real.
      this.prisma.attendance.findMany({
        where: {
          userId: { in: conAsistencia },
          timestamp: { gte: dayStart, lte: dayEnd },
          ...companyWhere(companyId),
        },
        select: { userId: true, type: true, timestamp: true, workDate: true },
        orderBy: { timestamp: 'asc' },
      }),
      this.prisma.lunchBreak.findMany({
        where: {
          userId: { in: conAsistencia },
          date: { gte: workDateColumn(dayStart), lte: workDateColumn(dayEnd) },
          ...companyWhere(companyId),
        },
        select: { userId: true, checkinTime: true, checkoutTime: true },
      }),
      this.prisma.locationTracking.findMany({
        where: {
          usuarioId: { in: conAsistencia },
          OR: [{ estaActivo: true }, { ultimaActualizacion: { gte: gpsSince } }],
          ...companyWhere(companyId),
        },
        select: { usuarioId: true },
      }),
    ]);

    // Sesiones de trabajo: lo que quedó corriendo de ayer (o lleva 12 h) se cierra al leerlo,
    // y de ellas sale el tiempo real de cada tarjeta.
    await cerrarSesionesVencidas(this.prisma, { userIds, companyId }, now);
    const sesiones = await leerSesiones(this.prisma, {
      userIds,
      activityIds: [
        ...new Set([...assigneeRows.map((r) => r.activityId), ...huerfanas.map((a) => a.id)]),
      ],
      companyId,
    });

    // Una jornada por persona y día: primera entrada, última salida.
    const jornadasPorUsuario = new Map<number, Map<string, Jornada>>();
    for (const a of attendances) {
      // `workDate` es `@db.Date`: Prisma la entrega a medianoche **UTC**, así que se
      // lee en UTC. Convertirla a hora de México la correría un día hacia atrás.
      const dia = a.workDate
        ? a.workDate.toISOString().slice(0, 10)
        : workDateKey(a.timestamp);
      const porDia = jornadasPorUsuario.get(a.userId) ?? new Map<string, Jornada>();
      const actual = porDia.get(dia);
      if (a.type === 'entrada') {
        if (!actual) porDia.set(dia, { entrada: a.timestamp, salida: null });
        else if (a.timestamp.getTime() < actual.entrada.getTime()) actual.entrada = a.timestamp;
      } else if (a.type === 'salida' && actual) {
        actual.salida = a.timestamp;
      }
      jornadasPorUsuario.set(a.userId, porDia);
    }
    const comidasPorUsuario = new Map<number, Comida[]>();
    for (const c of lunchBreaks) {
      const lista = comidasPorUsuario.get(c.userId) ?? [];
      lista.push({ inicio: c.checkinTime, fin: c.checkoutTime ?? null });
      comidasPorUsuario.set(c.userId, lista);
    }
    const present = new Set<number>([
      ...jornadasPorUsuario.keys(),
      ...locationTrackings.map((lt) => lt.usuarioId),
    ]);

    // Entrada y salida de HOY, se haya pedido el rango que se haya pedido: con ellas se sabe
    // quién está en la oficina sin nada que hacer, desde cuándo, y quién ya se fue.
    const hoyKey = workDateKey(now);
    const hoyEnRango = workDateKey(dayStart) <= hoyKey && hoyKey <= workDateKey(dayEnd);
    const jornadaDeHoy = new Map<number, Jornada>();
    if (hoyEnRango) {
      for (const [userId, porDia] of jornadasPorUsuario) {
        const j = porDia.get(hoyKey);
        if (j) jornadaDeHoy.set(userId, j);
      }
    } else {
      const { start, end } = workDayBounds(now);
      const deHoy = await this.prisma.attendance.findMany({
        where: {
          userId: { in: conAsistencia },
          timestamp: { gte: start, lte: end },
          ...companyWhere(companyId),
        },
        select: { userId: true, type: true, timestamp: true },
        orderBy: { timestamp: 'asc' },
      });
      for (const a of deHoy) {
        const actual = jornadaDeHoy.get(a.userId);
        if (a.type === 'entrada') {
          if (!actual) jornadaDeHoy.set(a.userId, { entrada: a.timestamp, salida: null });
        } else if (a.type === 'salida' && actual) {
          actual.salida = a.timestamp;
        }
      }
    }

    /** Lo calculado de cada fila (persona + actividad), para no repetir cuentas. */
    type Calculo = {
      calc: ActividadCalculada;
      inicio: Date | null;
      fin: Date | null;
      asignadoPor: { id: number; nombre: string } | null;
      aceptacion: BoardAceptacion;
      dentroDelRango: boolean;
      enPausa: boolean;
    };
    const calculoPorFila = new Map<string, Calculo>();
    const clave = (userId: number, activityId: number) => `${userId}:${activityId}`;

    const filas = [...assigneeRows];
    const yaEnEquipo = new Set(
      assigneeRows
        .filter((r) => r.activity && !r.activity.deletedAt)
        .map((r) => `${r.userId}:${r.activity.id}`),
    );
    for (const act of huerfanas) {
      const responsableId = act.responsableId;
      if (responsableId == null || !userIds.includes(responsableId)) continue;
      if (yaEnEquipo.has(`${responsableId}:${act.id}`)) continue;
      // Cualquier fila, aunque esté retirada, significa que ya no es el responsable suelto.
      if ((act.assignees ?? []).some((a) => a.userId === responsableId)) continue;
      filas.push({
        userId: responsableId,
        rol: 'LEAD',
        retiradoAt: null,
        horasPlan: null,
        indicaciones: null,
        asignadoPor: act.creador ?? null,
        activity: {
          ...act,
          assignees: (act.assignees ?? []).filter((a) => a.retiradoAt == null),
        },
      } as unknown as (typeof assigneeRows)[number]);
    }

    const openByUser = new Map<number, TeamBoardOpenActivity[]>();
    for (const row of filas) {
      const act = row.activity;
      if (!act || act.deletedAt) continue;
      const myEv =
        act.activityEvidences.find((e) => e.userId === row.userId) ?? act.activityEvidences[0];
      const isClosed = closed(act.estatus);
      const tiempos = tiemposReales({
        inicioRealAt: fechaOpcional(row, 'inicioRealAt'),
        finRealAt: fechaOpcional(row, 'finRealAt'),
        entryPhotoUploadedAt: myEv?.entryPhotoUploadedAt ?? null,
        exitPhotoUploadedAt: myEv?.exitPhotoUploadedAt ?? null,
        evidenciaCompletedAt: myEv?.completedAt ?? null,
        fechaFinalizacion: act.fechaFinalizacion,
        cerrada: isClosed,
      });
      const terminada = isClosed || myEv?.status === 'COMPLETED';
      const periodo = periodoDeActividad(act);
      const misSesiones = sesionesDe(sesiones, row.userId, act.id);
      const calc = calculaActividad(
        {
          prioridad: act.prioridad,
          estatus: act.estatus,
          fechaInicio: act.fechaInicio,
          fechaMaxima: act.fechaMaxima,
          fechaEntregaEsperada: act.fechaEntregaEsperada,
          terminada,
          cancelada: /cancel/i.test(act.estatus || ''),
          rechazadaAt: fechaOpcional(row, 'rechazadaAt'),
          minutosPlan: minutosPlanDe(numero(row.horasPlan), estimadoParaKpi(act)),
          inicio: tiempos.inicio,
          fin: tiempos.fin,
          periodo,
          sesiones: misSesiones,
        },
        now,
      );
      // ¿Corre su reloj o está detenido? (no hay estatus «En pausa»: se deduce de las sesiones)
      const trabajo = estadoDeTrabajo({
        inicio: tiempos.inicio,
        fin: tiempos.fin,
        sesiones: misSesiones,
        ahora: now,
        terminada,
      });
      // Una etapa que empieza después del rango todavía no es trabajo de esos días: si no,
      // al programar un proyecto todas sus etapas saldrían hoy en la pizarra.
      const programadaDespues = !terminada && periodo != null && periodo.inicio > workDateKey(dayEnd);
      // Entra al rango lo que pasó dentro y lo que sigue abierto de antes (así una actividad
      // de varios días sale todos los días de su periodo, y después, mientras siga abierta).
      const dentroDelRango =
        !programadaDespues &&
        (enRango(
          [tiempos.inicio, tiempos.fin, act.fechaFinalizacion, act.fechaInicio, act.fechaAsignacion],
          dayStart,
          dayEnd,
        ) ||
          (!terminada && act.fechaAsignacion.getTime() <= dayEnd.getTime()));
      const atrasada = !isClosed && calc.semaforo === 'rojo';
      calculoPorFila.set(clave(row.userId, act.id), {
        calc,
        inicio: tiempos.inicio,
        fin: tiempos.fin,
        asignadoPor: row.asignadoPor ? { id: row.asignadoPor.id, nombre: row.asignadoPor.nombre } : null,
        aceptacion: aceptacionDe(row),
        dentroDelRango,
        enPausa: trabajo.enPausa,
      });
      if (!dentroDelRango) continue;

      const evidenceStatus = myEv?.status ?? 'ENTRY_PHOTO';
      const item: TeamBoardOpenActivity = {
        id: act.id,
        anNumber: act.anNumber,
        titulo: act.titulo,
        estatus: act.estatus,
        evidenceStatus,
        progressPct: evidenceProgressPct(evidenceStatus, act.coreKind),
        coreKind: act.coreKind,
        ...dondeVive(act),
        ...deQuienEs(act),
        assignmentCharge: act.assignmentCharge,
        fechaFinalizacion: act.fechaFinalizacion,
        indicaciones: row.indicaciones ?? null,
        teamEmails: act.assignees
          .map((m) => (m.user?.email || '').trim().toLowerCase())
          .filter(Boolean),
        reparte: act.assignmentCharge === 'despacho' && String(row.rol) === 'LEAD',
        fechaInicio: act.fechaInicio,
        prioridad: calc.prioridad,
        semaforo: calc.semaforo,
        minutosPlan: calc.minutosPlan,
        minutosReales: calc.minutosReales,
        excedida: calc.excedida,
        atrasada,
        minutosAtraso: calc.minutosAtraso,
        inicioRealAt: tiempos.inicio,
        finRealAt: tiempos.fin,
        asignadoPor: row.asignadoPor
          ? { id: row.asignadoPor.id, nombre: row.asignadoPor.nombre }
          : null,
        aceptacion: aceptacionDe(row),
        periodo: periodoDto(act, now, terminada),
        enCurso: trabajo.enCurso,
        enPausa: trabajo.enPausa,
        pausaTipo: trabajo.pausaTipo,
        pausadaAt: trabajo.pausadaAt,
        pausadaPor: trabajo.pausadaPor,
        motivoPausa: trabajo.motivoPausa,
        sesionAbiertaDesde: trabajo.sesionAbiertaDesde,
      };
      // Cerrada no es «asignada» en la tarjeta: si no, el cupo de la lista se llena
      // de historial y las pendientes (AN-0001, AN-0002) no salen.
      if (isClosed) continue;
      const list = openByUser.get(row.userId) ?? [];
      if (!list.some((x) => x.id === item.id)) list.push(item);
      openByUser.set(row.userId, list);
    }

    return scoped.map((u) => {
      const allOpen = openByUser.get(u.id) ?? [];
      const openActivities = [...allOpen].sort((a, b) => {
        if (a.atrasada !== b.atrasada) return a.atrasada ? -1 : 1;
        const arrancoA = a.inicioRealAt ? 0 : 1;
        const arrancoB = b.inicioRealAt ? 0 : 1;
        if (arrancoA !== arrancoB) return arrancoA - arrancoB;
        return a.anNumber.localeCompare(b.anNumber);
      });
      const minutos = (ms: number) => Math.max(0, Math.floor(ms / 60_000));
      // Trabajo propio (un despacho que solo reparte no cuenta) y si esta persona ya lo terminó:
      // envió su evidencia o la actividad se cerró. Antes lo terminado seguía contando como «en curso»
      // y salía «Atrasado» aunque ya lo hubiera entregado.
      const propias = filas
        .filter((r) => r.userId === u.id && r.activity && !r.activity.deletedAt)
        .filter((r) => !(r.activity.assignmentCharge === 'despacho' && String(r.rol) === 'LEAD'))
        .map((r) => {
          const a = r.activity;
          const ev = a.activityEvidences.find((e) => e.userId === u.id) ?? null;
          const envio = ev?.status === 'COMPLETED';
          const cerrada = closed(a.estatus);
          const calculo = calculoPorFila.get(clave(u.id, a.id)) ?? null;
          // Solo la entrega de la persona (evidencia COMPLETED / finReal) mueve «Libre» y «Última».
          // Un cierre o aprobación administrativa (fechaFinalizacion, «Cerrada por dirección…») no.
          const terminoAt = envio
            ? (calculo?.fin ?? ev?.completedAt ?? null)
            : null;
          return {
            a,
            calculo,
            envio,
            aprobada: ev?.reviewStatus === 'APPROVED',
            devuelta: ev?.reviewStatus === 'REJECTED',
            terminada: envio || cerrada,
            cancelada: /cancel/i.test(a.estatus || ''),
            terminoAt,
          };
        });
      const enElRango = propias.filter((p) => p.calculo?.dentroDelRango);
      // En curso: primero lo que ya arrancó, luego lo que vence antes (con periodo, su fin).
      const arranco = (estatus: string) => (/proceso|validar/i.test(estatus || '') ? 0 : 1);
      const vence = (a: (typeof propias)[number]['a']) =>
        limiteDeActividad(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const enCurso =
        enElRango
          .filter((p) => !p.terminada)
          .sort(
            (x, y) =>
              arranco(x.a.estatus) - arranco(y.a.estatus) ||
              // Entre las ya iniciadas, la que tiene el reloj corriendo va antes que la pausada.
              Number(Boolean(x.calculo?.enPausa)) - Number(Boolean(y.calculo?.enPausa)) ||
              vence(x.a) - vence(y.a),
          )[0] ?? null;
      // Atrasado si CUALQUIER abierta está en rojo (no solo la «principal»). Así el resumen
      // coincide con las líneas de la tarjeta (Israel + varias abiertas; José Antonio + periodo).
      const atrasadaPeor =
        [...openActivities]
          .filter((a) => a.atrasada)
          .sort((a, b) => (b.minutosAtraso ?? 0) - (a.minutosAtraso ?? 0))[0] ?? null;
      const filaAtrasada = atrasadaPeor
        ? (enElRango.find((p) => p.a.id === atrasadaPeor.id) ?? null)
        : null;
      const act = (filaAtrasada ?? enCurso)?.a ?? null;
      // Entregó y nadie ha aprobado todavía / le devolvieron evidencia y la está corrigiendo.
      const enEsperaAprobacion = enElRango.filter((p) => p.envio && !p.aprobada && !p.cancelada).length;
      const enCorreccion = enElRango.filter((p) => p.devuelta && !p.terminada && !p.cancelada).length;
      let status: BoardUserStatus = 'sin_actividad';
      let currentActivity: TeamBoardActivity | null = null;
      let activityStartedAt: Date | null = null;
      let activityElapsedMinutes: number | null = null;
      let currentLateMinutes: number | null = null;
      let currentLateReason: MotivoSemaforo | null = null;
      let idleSinceAt: Date | null = null;
      let lastFinished: TeamBoardUser['lastFinished'] = null;
      const hoy = jornadaDeHoy.get(u.id) ?? null;
      // Una salida vieja de antes de volver a entrar no cuenta: sigue en jornada.
      const salioHoy = hoy?.salida != null && hoy.salida.getTime() >= hoy.entrada.getTime();
      const terminadaDatos = (p: (typeof propias)[number], terminoAt: Date) => {
        const limite = limiteDeEntrega(p.a);
        return {
          id: p.a.id,
          anNumber: p.a.anNumber,
          titulo: p.a.titulo,
          finishedAt: terminoAt,
          lateMinutes: limite ? minutos(terminoAt.getTime() - limite.getTime()) : null,
        };
      };
      // Entregas reales (no cierres administrativos), de cualquier día.
      const entregas = propias
        .filter((p) => p.envio && !p.cancelada && p.terminoAt != null && p.terminoAt.getTime() <= now.getTime())
        .sort((x, y) => (y.terminoAt?.getTime() ?? 0) - (x.terminoAt?.getTime() ?? 0));
      const entregasHoy = entregas.filter((p) => (p.terminoAt?.getTime() ?? 0) >= dayStart.getTime());

      if (act) {
        const overdue = Boolean(atrasadaPeor);
        const fuente = filaAtrasada ?? enCurso;
        status = overdue ? 'atrasado' : 'activo';
        currentLateMinutes = overdue
          ? (atrasadaPeor?.minutosAtraso ?? fuente?.calculo?.calc.minutosAtraso ?? null)
          : null;
        currentLateReason = overdue ? (fuente?.calculo?.calc.motivoAtraso ?? null) : null;
        currentActivity = {
          id: act.id,
          anNumber: act.anNumber,
          titulo: act.titulo,
          estatus: act.estatus,
          fechaMaxima: act.fechaMaxima,
          bucket: act.projectId ? 'projects' : act.clientId ? 'services' : 'daily',
          periodo: periodoDto(act, now, false),
          enPausa: Boolean(fuente?.calculo?.enPausa),
        };
        // El inicio es el real (foto de entrada / `inicioRealAt`), no la hora a la que la citaron.
        activityStartedAt = fuente?.calculo?.inicio ?? null;
        activityElapsedMinutes = fuente?.calculo?.calc.minutosReales ?? null;
      } else {
        // Libre: hoy entregó al menos una y no tiene nada abierto para hoy (Adam, 20-11).
        const ultimaHoy = entregasHoy[0];
        if (ultimaHoy?.terminoAt) {
          status = 'libre';
          idleSinceAt = ultimaHoy.terminoAt;
          lastFinished = terminadaDatos(ultimaHoy, ultimaHoy.terminoAt);
        } else {
          // Sin nada asignado: última entrega real (si la hay) y, si hoy checó y no ha salido,
          // desde cuándo está sin nada. Un cierre administrativo no llena lastFinished.
          const previa = entregas[0];
          if (previa?.terminoAt) lastFinished = terminadaDatos(previa, previa.terminoAt);
          if (hoy && !salioHoy) {
            const termino = previa?.terminoAt ?? null;
            idleSinceAt = termino && termino.getTime() > hoy.entrada.getTime() ? termino : hoy.entrada;
          }
        }
      }
      void present; // la presencia ya no define el estado (se sigue calculando la entrada del día)

      const jornadas = [...(jornadasPorUsuario.get(u.id)?.values() ?? [])].sort(
        (a, b) => a.entrada.getTime() - b.entrada.getTime(),
      );
      const comidas = comidasPorUsuario.get(u.id) ?? [];
      const clockInAt = jornadas.length ? jornadas[jornadas.length - 1].entrada : null;
      // Antes se contaba de la entrada hasta ahora aunque ya se hubiera ido.
      const workedMinutes = minutosAsistidos(jornadas, comidas, now);
      // Horas productivas = tiempo en actividades **dentro** de la jornada (entrada → salida).
      const kpis = kpisDePersona(
        enElRango.map((p) => p.calculo!.calc),
        workedMinutes,
        ventanasLaboradas(jornadas, comidas, now),
      );

      return {
        id: u.id,
        nombre: u.nombre,
        email: u.email,
        roleKey: u.roleKey ?? null,
        avatarUrl: u.avatarUrl,
        puesto: u.puesto,
        telefono: u.perfil?.telefono?.trim() || null,
        status,
        currentActivity,
        openActivities,
        clockInAt,
        workedMinutes,
        activityStartedAt,
        activityElapsedMinutes,
        currentLateMinutes,
        currentLateReason,
        entradaHoyAt: hoy?.entrada ?? null,
        salidaHoyAt: salioHoy ? hoy!.salida : null,
        idleSinceAt,
        lastFinished,
        enEsperaAprobacion,
        enCorreccion,
        kpis,
      };
    });
  }

  private isCompanyWide(viewer: Viewer): boolean {
    return esDeTodaLaEmpresa(viewer);
  }

  /** Flujo de despacho que no cuelga del organigrama (ver `equipo-alcance.ts`). */
  private boardExtraEmails(viewerEmail?: string | null): string[] {
    return extrasDeTablero(viewerEmail);
  }

  private subtreeIds(
    rootId: number,
    users: Array<{ id: number; managerId: number | null }>,
  ): Set<number> {
    return subarbolIds(rootId, users);
  }
}
