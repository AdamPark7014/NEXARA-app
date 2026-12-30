import { limiteDeEntrega } from '../activities/semaforo-actividad.js';
import { lecturaGuardada, prerevisar, type Prerevision } from '../ai/revision/prerevision-evidencia.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { alertaDto } from '../activities/geofence/activity-geofence.service.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { ActivityTeamService, type AssigneeRole } from '../activities/activity-team.service.js';
import { ActivityEvidenceService } from '../activities/evidence/activity-evidence.service.js';
import { ActivityToolsService } from '../activities/tools/activity-tools.service.js';
import { esNoCumplida } from '../activities/incumplimiento.js';
import { esDeEscritorio } from '../activities/tipos-actividad.js';
import { evidenceProgressPct } from '../activities/evidence/evidence-flow.helpers.js';
import type { CreateActivityDto } from '../activities/dto/create-activity.dto.js';
import type { Prisma } from '@prisma/client';
import { esActividadDeCotizacion } from '../cotizaciones/actividad-de-cotizacion.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere } from '../common/tenant/tenant-scope.js';
import { isCeoEquivalentEmail, sinChecador } from '../common/platform-accounts.js';
import { TURNO_DE_NOCHE_MS, workDateColumn, workDayBounds, workDayStart } from '../common/time/workday.js';
import { esCerradaParaLaCola, loQueSeMuestra } from './lo-que-se-muestra.js';
import { anterioresEnRango, leerRangoAnteriores, type RangoAnteriores } from './anteriores-rango.js';
import {
  cambiosAlIniciar,
  horasPlanValidas,
  MENSAJE_SIN_RECHAZO,
  rangoPrioridad,
  tiemposDto,
  type Aceptacion,
  type MotivoSemaforo,
  type Prioridad,
  type Semaforo,
} from '../activities/actividad-tiempos.js';
import { periodoDto, type PeriodoDto } from '../activities/actividad-periodo.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { sinEvidenciaAjena } from '../common/rbac/solo-lo-suyo.js';
import { extrasDeAsignacion, reportesDirectos, type Alcanzador } from './equipo-alcance.js';
import {
  actividadCerradaParaRevision,
  revisionEscalada,
  revisionParaTi,
  leTocaRevisarA,
  conRevisores,
  leerRevisores,
  cadenaConResponsable,
  cadenasDeMando,
  esperaRevision,
  MISMO_MOMENTO_MS,
  ordenarPorEspera,
  reglaDeRevision,
  revisaTodo,
  rangosDe,
  puedeRegresarEvidencia,
} from './revision-evidencias.js';
import {
  ActivitySessionsService,
  cerrarSesionesVencidas,
  leerSesiones,
  sesionesDe,
} from '../activities/sessions/activity-sessions.service.js';
import { errorDeHorasPlan, type MotivoFinSesion } from '../activities/sessions/sesiones-trabajo.js';
import { TrayectosService } from '../activities/trayectos/trayectos.service.js';

const CEO_EMAIL = 'gerencia@nexara.com.mx';

/** Encargados de área: ordenan su cola (con justificación). Autoasignarse lo puede cualquiera. */
export const AREA_MANAGER_EMAILS = new Set<string>([
  'developer@nexara.com.mx',
  'operaciones@nexara.com.mx',
  'direccion.operaciones@nexara.com.mx',
  'jose.ramirez@nexara.com.mx',
  'infraestructura@nexara.com.mx',
  'daniela.hernandez@nexara.com.mx',
  'soluciones@nexara.com.mx',
]);

/** A quién puede pasar cada encargado un despacho (espejo de dispatchPoolEmails en web). */
/** Quien reparte un despacho: tiene gente a su cargo, o es Luis pasándole servicios a José Antonio. */
async function equipoDeDespacho(
  prisma: PrismaService,
  viewer: { id: number; email?: string | null },
  companyId: number | null,
): Promise<Set<number>> {
  // Solo la gente de esta empresa: un jefe que une su árbol con otra empresa no lleva el despacho hasta allá.
  const activos = await prisma.user.findMany({
    where: { isActive: true, ...usuariosDeEstaEmpresa(companyId) },
    select: { id: true, email: true, managerId: true },
  });
  const directos = reportesDirectos(viewer.id, activos).filter((id) => id !== viewer.id);
  const extras = extrasDeAsignacion(viewer.email)
    .map((correo) => activos.find((u) => u.email.toLowerCase() === correo)?.id)
    .filter((id): id is number => typeof id === 'number');
  return new Set([...directos, ...extras]);
}

export type DispatchMyActivityDto = {
  userIds: number[];
  indicaciones?: string;
  /** Tiempo estimado para cada persona del reparto (la web de asignar lo pide). */
  horasPlan?: number | null;
};

export type ReprogramarDespachoDto = { fecha: string; motivo?: string };

/** Revisión de evidencia desde la cadena de mando. */
/** Aprobar varias evidencias a la vez con la misma regla del botón «Aprobar». */
export type AprobarLoteDto = {
  items: Array<{ activityId: number; userId: number }>;
  /** Opcional: sin nota queda «Todo correcto.». */
  observaciones?: string;
  /** Opcional: sin estrellas cuenta 5. */
  calificacion?: number;
};

/** Nota que queda cuando se aprueba sin escribir nada. */
export const NOTA_APROBAR_POR_OMISION = 'Todo correcto.';

/**
 * Aprobar en un toque (Adam, 19-12: «aplica todo de la forma más profesional»): la nota es opcional
 * («Todo correcto.» si viene vacía o muy corta) y sin estrellas cuenta 5. Una calificación enviada se respeta.
 */
export function conValoresDeAprobar(observaciones: unknown, calificacion: unknown): { observaciones: string; calificacion: number } {
  const nota = String(observaciones ?? '').trim();
  const sinEstrellas = calificacion === undefined || calificacion === null || calificacion === '';
  return {
    observaciones: nota.length >= 5 ? nota : nota ? `${NOTA_APROBAR_POR_OMISION} ${nota}` : NOTA_APROBAR_POR_OMISION,
    calificacion: sinEstrellas ? 5 : Number(calificacion),
  };
}

/** Hasta cuántas evidencias por llamada. */
export const APROBAR_LOTE_MAX = 100;

export type RevisarEvidenciaDto = {
  decision: 'aprobar' | 'devolver';
  /** Pasos a corregir (devolución parcial). */
  pasos?: string[];
  /** Devolver todo: rehace sus evidencias desde cero. */
  todo?: boolean;
  observaciones: string;
  /** Eficiencia de quien la realizó, 1–5. */
  calificacion: number;
};

/** Quien consulta evidencias del equipo (rol y permisos deciden el alcance). */
export type TeamEvidenceViewer = {
  id: number;
  email?: string | null;
  roleKey?: string | null;
  isSuperAdmin?: boolean;
  permissions?: string[] | null;
};

export type MyActivitiesViewer = { id: number; email?: string | null };

type PersonaRevision = { id: number; nombre: string; avatarUrl: string | null; puesto: string | null };

/** Una evidencia enviada que quien mira puede aprobar o devolver. */
export type RevisionPendienteItem = {
  activityId: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  coreKind: string | null;
  ticketTypeCustom: string | null;
  assignmentCharge: string | null;
  prioridad: string | null;
  /** Dueño de la evidencia. */
  persona: PersonaRevision;
  /** Desde cuándo espera: la corrección reenviada o, si no la hubo, el envío. */
  enviadaAt: Date | null;
  /** Es una corrección de algo que se le devolvió. */
  correccion: boolean;
  /** Le toca a quien mira. Si no, va en «De otros jefes» (`revisionParaTi`). */
  paraTi: boolean;
  /** Lleva más de 24 h sin revisar. */
  escalada: boolean;
  /** Su jefe directo, para decir a quién le toca cuando no es a quien mira. */
  jefe: string | null;
  /** Hasta 4 fotos (entrada, sitio, salida) para revisar el lote sin abrir cada una. */
  fotos: string[];
  /** Revisión previa (20-12-2026): «Revísalo» o «Se ve bien», con sus motivos. La IA sugiere; decide el jefe. */
  prerevision: Prerevision;
};

/** Hasta 4 fotos para ver de un vistazo: entrada, dos del sitio y salida. */
export function fotosParaLote(ev: { entryPhotoUrl?: string | null; evidencePhotos?: string[] | null; exitPhotoUrl?: string | null }): string[] {
  const sitio = (ev.evidencePhotos ?? []).filter(Boolean).slice(0, 2);
  return [ev.entryPhotoUrl, ...sitio, ev.exitPhotoUrl].filter((u): u is string => typeof u === 'string' && u.length > 0).slice(0, 4);
}

/** Una revisión que hizo quien mira (aprobó o devolvió). */
export type RevisionHechaItem = {
  id: number;
  activityId: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  coreKind: string | null;
  ticketTypeCustom: string | null;
  persona: PersonaRevision;
  /** APROBADA | DEVUELTA_PASOS | DEVUELTA_TODO */
  decision: string;
  calificacion: number | null;
  observaciones: string;
  at: Date;
};

export type RevisionesResponse = {
  pendientes: RevisionPendienteItem[];
  revisadas: RevisionHechaItem[];
};

export type MyActivityItem = {
  id: number;
  anNumber: string;
  titulo: string;
  descripcion: string | null;
  estatus: string;
  /** Normalizada: ALTA | MEDIA | BAJA (los textos viejos se traducen). */
  prioridad: Prioridad;
  coreKind: string | null;
  ticketTypeCustom: string | null;
  /** Sobre qué sistema se trabaja (Cámaras, Control de acceso…), si el tipo lo pide. */
  sistema?: string | null;
  assignmentCharge: string | null;
  fechaInicio: Date | null;
  fechaMaxima: Date | null;
  fechaAsignacion: Date;
  fechaFinalizacion: Date | null;
  tiempoEstimadoMin: number | null;
  /** Tiempo estándar (tabla + título) y su desglose: la analítica de «estándar contra real». */
  tiempoEstandarMin: number | null;
  estandarDesglose: Array<{ concepto: string; minutos: number }> | null;
  tiempoMaximoMin: number | null;
  rol: string;
  /** Indicaciones personales de esta persona en la actividad. */
  indicaciones: string | null;
  asignadaPor: { id: number; nombre: string } | null;
  autoAsignada: boolean;
  proyecto: string | null;
  cliente: string | null;
  evidenceStatus: string | null;
  /** De escritorio no se pide foto de entrada ni de salida: las apps no deben anunciarla. */
  deEscritorio: boolean;
  orden: number | null;
  ordenJustificacion: string | null;
  ordenActualizadoAt: Date | null;
  /** En despacho, este usuario solo reparte (no sube evidencia). */
  despachador: boolean;
  /** Despachador que todavía no la pasa a nadie. */
  porRepartir: boolean;
  /** Registro de despacho: a quién se pasó después de este usuario. */
  pasadaA: Array<{
    nombre: string;
    rol: string;
    at: Date;
    por: string | null;
    evidenceStatus: string | null;
  }>;
  /** Última reprogramación de día/hora (quién, cuándo, de → a). */
  ultimaReprogramacion: {
    at: Date;
    por: string | null;
    de: Date | null;
    a: Date;
    motivo: string | null;
  } | null;
  /** Aceptación de la asignación: iniciarla (o la foto de entrada) la marca como ACEPTADA. */
  aceptacion: Aceptacion;
  motivoRechazo: string | null;
  semaforo: Semaforo;
  minutosAtraso: number | null;
  minutosParaVencer: number | null;
  motivoSemaforo: MotivoSemaforo | null;
  /** Tiempo estimado en minutos (horasPlan × 60) y tiempo realmente dedicado. */
  minutosPlan: number | null;
  minutosReales: number | null;
  excedida: boolean;
  inicioRealAt: Date | null;
  finRealAt: Date | null;
  /** Quien sumó a esta persona a la actividad (o quien la creó). */
  asignadoPor: { id: number; nombre: string } | null;
  /** Inició teniendo otra del día con más prioridad sin terminar. */
  saltoPrioridad: boolean;
  /**
   * Actividad de varios días: «Día 3 de 10 · termina vie 25 sep». Sigue aquí cada día
   * hasta que se termina; null si es de un solo momento.
   */
  periodo: PeriodoDto | null;
  /**
   * Sesiones de trabajo (campos nuevos, opcionales para las apps ya instaladas).
   * `enPausa`: ya la inició, no la ha entregado y su reloj está detenido; hay que reanudarla.
   * No es un estatus: la actividad sigue «En Proceso».
   */
  enCurso?: boolean;
  enPausa?: boolean;
  /** PAUSA (alguien la detuvo) | SALIDA (checó salida) | TOPE_12H | CORTE_DIA (se cortó sola). */
  pausaTipo?: MotivoFinSesion | null;
  pausadaAt?: Date | null;
  /** Quién la pausó: la propia persona o su jefe. */
  pausadaPor?: { id: number; nombre: string } | null;
  motivoPausa?: string | null;
  sesionAbiertaDesde?: Date | null;
};

export type MyActivitiesResponse = {
  canReorder: boolean;
  canSelfAssign: boolean;
  open: MyActivityItem[];
  /** Despachadas por este usuario: ya hizo su parte, da seguimiento. */
  seguimiento: MyActivityItem[];
  doneToday: MyActivityItem[];
  /** Se cerraron sin entregarse en los últimos 7 días: la persona las ve, no le desaparecen. */
  noCumplidas?: MyActivityItem[];
  /** Solo con `?from=` o `?to=` («mis anteriores»): lo cerrado en ese rango, paginado. Las demás listas van vacías. */
  anteriores?: MyActivitiesAnteriores;
};

export type MyActivitiesAnteriores = {
  /** Rango aplicado, en días de la empresa (`AAAA-MM-DD`), ya con los valores por omisión. */
  from: string;
  to: string;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  /** Más reciente primero (por fecha de cierre; las «No cumplida» sin cierre, al final de su página). */
  data: MyActivityItem[];
};

export type ReorderMyActivitiesDto = {
  activityIds: number[];
  movedActivityId: number;
  justificacion: string;
};

const norm = (email?: string | null) => (email || '').trim().toLowerCase();

const isClosed = esCerradaParaLaCola;

/** null/undefined al final. */
const nullsLast = (a: number | null | undefined, b: number | null | undefined) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
};

/**
 * Lo que se lee de cada asignación para armar una fila de «Mis actividades». Lo comparten la cola de hoy
 * (`list`) y «mis anteriores» (`list` con `from`/`to`) para que las dos devuelvan exactamente la misma forma.
 */
const SELECT_ASIGNACION = {
  rol: true,
  asignadoAt: true,
  indicaciones: true,
  ordenEjecucion: true,
  ordenJustificacion: true,
  ordenActualizadoAt: true,
  aceptadaAt: true,
  rechazadaAt: true,
  motivoRechazo: true,
  inicioRealAt: true,
  finRealAt: true,
  horasPlan: true,
  saltoPrioridad: true,
  asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
  activity: {
    select: {
      id: true,
      anNumber: true,
      titulo: true,
      descripcion: true,
      estatus: true,
      prioridad: true,
      coreKind: true,
      tipoClave: true,
      ticketType: true,
      projectId: true,
      clientId: true,
      clienteFinalId: true,
      ticketTypeCustom: true,
      sistema: true,
      assignmentCharge: true,
      fechaInicio: true,
      fechaMaxima: true,
      fechaEntregaEsperada: true,
      fechaAsignacion: true,
      fechaFinalizacion: true,
      periodoInicio: true,
      periodoFin: true,
      tiempoEstimadoMin: true,
      tiempoEstandarMin: true,
      estandarDesglose: true,
      estandarCambiadoMotivo: true,
      tiempoMaximoMin: true,
      creadoPorId: true,
      creador: { select: { id: true, nombre: true, avatarUrl: true } },
      project: { select: { title: true } },
      client: { select: { name: true } }, clienteFinal: { select: { nombre: true } },
      activityEvidences: { select: { userId: true, status: true } },
      scheduleChanges: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          createdAt: true,
          fechaAnterior: true,
          fechaNueva: true,
          motivo: true,
          cambiadoPor: { select: { nombre: true, avatarUrl: true } },
        },
      },
      assignees: {
        where: { retiradoAt: null },
        select: {
          userId: true,
          rol: true,
          asignadoAt: true,
          user: { select: { nombre: true, avatarUrl: true } },
          asignadoPor: { select: { nombre: true, avatarUrl: true } },
        },
        orderBy: { asignadoAt: 'asc' },
      },
    },
  },
} satisfies Prisma.ActivityAssigneeSelect;

type FilaAsignacion = Prisma.ActivityAssigneeGetPayload<{ select: typeof SELECT_ASIGNACION }>;

@Injectable()
export class MyActivitiesService {
  private readonly logger = new Logger(MyActivitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activities: ActivitiesService,
    private readonly team: ActivityTeamService,
    private readonly evidence: ActivityEvidenceService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    private readonly activityTools: ActivityToolsService,
    @Optional() private readonly sesiones?: ActivitySessionsService,
    @Optional() private readonly trayectos?: TrayectosService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /**
   * Iniciar la actividad asignada. Regla del dueño (18-09): quien la recibe no la
   * acepta ni la rechaza, únicamente la inicia.
   *
   * Marca el inicio real con la hora del servidor (trazabilidad: inicio aquí, fin con
   * la foto de salida), vale como aceptación y pasa la actividad de «Pendiente» a
   * «En Proceso». Tocarlo dos veces no mueve la hora. Quien solo reparte un despacho
   * no la ejecuta: queda constancia de que la vio, sin inicio real.
   */
  /**
   * Adam, 11-12-2026: «nadie puede estar trabajando sin entrada». Para iniciar una actividad hay
   * que haber registrado la entrada de hoy. No aplica a dirección, a quien no usa checador ni a
   * quien tiene guardia (ahí la foto de entrada abre su jornada).
   * Si la consulta falla no se frena el trabajo: el recordatorio de entrada sigue avisando.
   */
  private async asertarEntradaDeHoy(viewer: MyActivitiesViewer, ahora: Date): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: viewer.id },
        select: { email: true, roleKey: true },
      });
      if (!user || sinChecador(user) || isCeoEquivalentEmail(user.email)) return;
      const { start, end } = workDayBounds(ahora);
      // Con guardia, la foto de entrada de su primer servicio es también su entrada.
      const [marca, jornada, guardia] = await Promise.all([
        this.prisma.attendance.findFirst({
          where: { userId: viewer.id, type: 'entrada', timestamp: { gte: start, lte: end } },
          select: { id: true },
        }),
        this.prisma.attendanceDay.findFirst({
          where: { userId: viewer.id, date: workDateColumn(ahora) },
          select: { id: true },
        }),
        this.prisma.guardia.findFirst({
          where: { userId: viewer.id, fecha: workDateColumn(ahora) },
          select: { id: true },
        }),
      ]);
      if (marca || jornada || guardia) return;
      // Turno de noche: entró ayer y sigue dentro. La jornada es del día de su entrada, así que «hoy» no la encuentra.
      const deAnoche = await this.prisma.attendanceDay.findFirst({
        where: { userId: viewer.id, isOpen: true, lastEntryAt: { gte: new Date(ahora.getTime() - TURNO_DE_NOCHE_MS), lte: ahora } },
        select: { id: true },
      });
      if (deAnoche) return;
    } catch (error) {
      this.logger.warn(`Entrada de hoy u${viewer.id}: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    throw new UnprocessableEntityException({
      code: 'SIN_ENTRADA',
      message: 'Registra tu entrada antes de iniciar la actividad. Sin entrada no se cuenta el día.',
    });
  }

  async iniciar(viewer: MyActivitiesViewer, companyId: number | null, activityId: number) {
    const fila = await this.filaAsignada(viewer, companyId, activityId);
    // Regla del dueño: antes de atender la instalación se palomea el checklist de
    // herramientas. Solo aplica si la OT pide algo; el mensaje dice qué falta.
    await this.activityTools.asertarChecklistCompleto(activityId, companyId);
    const despachador =
      fila.activity.assignmentCharge === 'despacho' && String(fila.rol) === 'LEAD';
    const ahora = new Date();
    if (!despachador && !fila.inicioRealAt) await this.asertarEntradaDeHoy(viewer, ahora);
    const cambios = cambiosAlIniciar(fila, { despachador, ahora });
    if (Object.keys(cambios.data).length > 0) {
      await this.prisma.activityAssignee.update({ where: { id: fila.id }, data: cambios.data });
    }
    if (cambios.recienIniciada) {
      // Igual que la foto de entrada: «Pendiente» → «En Proceso»; el resto de estatus no se toca.
      if (/^pendiente/i.test(fila.activity.estatus || '')) {
        await this.prisma.activity.update({
          where: { id: activityId },
          data: {
            estatus: 'En Proceso',
            ...(fila.activity.fechaInicio ? {} : { fechaInicio: ahora }),
          },
        });
      }
      void this.notificationHierarchy.notifyActivityStartedByAssignee({
        activityId,
        userId: viewer.id,
        asignadoPorId: fila.asignadoPorId ?? null,
        inicioRealAt: ahora,
      });
    }
    // Su reloj empieza a correr (o se reanuda, si lo había detenido su salida de ayer).
    if (!despachador) {
      await this.sesiones?.abrir({ activityId, userId: viewer.id, at: ahora, companyId });
      // De escritorio no hay foto de entrada: iniciar ya es su «Empezar» y no se pide otro toque.
      try {
        await this.evidence.empezarDeEscritorio({ activityId, userId: viewer.id, companyId, at: ahora });
      } catch (error) {
        this.logger.warn(`Empezar de escritorio ${activityId}/${viewer.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // Llegó: si venía en camino a esta actividad, la ida termina aquí (el trayecto no es su reloj).
    await this.trayectos?.cerrarAbiertos({ userId: viewer.id, companyId, at: ahora, motivo: 'INICIO', activityId, tipo: 'IDA' });
    return {
      ok: true,
      aceptacion: 'ACEPTADA' as const,
      aceptadaAt: cambios.aceptadaAt,
      inicioRealAt: cambios.inicioRealAt,
    };
  }

  /**
   * `POST me/activities/:id/aceptar` de las apps ya instaladas: su botón
   * «Comenzar actividad» llama aquí, así que hace exactamente lo mismo que iniciar.
   */
  aceptar(viewer: MyActivitiesViewer, companyId: number | null, activityId: number) {
    return this.iniciar(viewer, companyId, activityId);
  }

  /**
   * Rechazar ya no existe para quien recibe la actividad (regla del dueño, 18-09).
   * La ruta sigue viva solo para que las apps instaladas muestren un mensaje claro
   * en vez de un error genérico. Pasarla a alguien más o cancelarla sigue siendo
   * de los superiores (`activities/:id/reasignar` y `cancelar`).
   */
  rechazar(): never {
    throw new ForbiddenException(MENSAJE_SIN_RECHAZO);
  }

  /**
   * Pausar mi actividad: detiene mi reloj sin terminarla (sigue «En Proceso»). El motivo
   * es opcional cuando la pausa uno mismo.
   */
  pausar(viewer: MyActivitiesViewer, companyId: number | null, activityId: number, motivo?: string | null) {
    return this.sesionesRequeridas().pausar({
      actor: { id: viewer.id, email: viewer.email ?? null },
      userId: viewer.id,
      activityId,
      motivo,
      companyId,
    });
  }

  /** Reanudar mi actividad: mi reloj vuelve a correr (cada día, y después de una pausa). */
  reanudar(viewer: MyActivitiesViewer, companyId: number | null, activityId: number) {
    return this.sesionesRequeridas().reanudar({ userId: viewer.id, activityId, companyId });
  }

  /**
   * Un jefe pausa la actividad de alguien de su equipo para que atienda otra que salió
   * urgente. Motivo obligatorio; queda quién la pausó y por qué, y la persona recibe aviso.
   */
  pausarDeEquipo(
    viewer: Alcanzador,
    companyId: number | null,
    userId: number,
    activityId: number,
    motivo?: string | null,
  ) {
    if (Number(userId) === Number(viewer.id)) {
      throw new BadRequestException('Tu propia actividad se pausa desde Mis actividades');
    }
    return this.sesionesRequeridas().pausar({ actor: viewer, userId, activityId, motivo, companyId });
  }

  private sesionesRequeridas(): ActivitySessionsService {
    if (!this.sesiones) throw new BadRequestException('Las sesiones de trabajo no están disponibles');
    return this.sesiones;
  }

  /** Su fila de equipo en una actividad abierta (la que inicia). */
  private async filaAsignada(
    viewer: MyActivitiesViewer,
    companyId: number | null,
    activityId: number,
  ) {
    const fila = await this.prisma.activityAssignee.findFirst({
      where: {
        activityId,
        userId: viewer.id,
        retiradoAt: null,
        ...companyWhere(companyId),
        activity: { deletedAt: null },
      },
      select: {
        id: true,
        rol: true,
        aceptadaAt: true,
        rechazadaAt: true,
        inicioRealAt: true,
        asignadoPorId: true,
        activity: { select: { estatus: true, assignmentCharge: true, fechaInicio: true } },
      },
    });
    if (!fila) throw new NotFoundException('Esta actividad no está asignada a ti');
    if (isClosed(fila.activity.estatus)) {
      throw new BadRequestException('La actividad ya está cerrada');
    }
    return fila;
  }

  /**
   * Quien reparte un despacho lo pasa a su gente sin ACTIVITIES_MANAGE (Antonio es
   * ingeniero de soporte). Solo si es LEAD activo de ese despacho y solo hacia su
   * grupo; la API decide el rol y addMember deja registro y avisos.
   */
  async dispatch(
    viewer: MyActivitiesViewer,
    companyId: number | null,
    activityId: number,
    dto: DispatchMyActivityDto,
  ) {
    const ids = Array.isArray(dto?.userIds) ? [...new Set(dto.userIds.map(Number))] : [];
    if (ids.length === 0 || ids.length > 10 || ids.some((n) => !Number.isInteger(n) || n <= 0)) {
      throw new BadRequestException('Elige al menos a una persona de tu equipo');
    }

    const lead = await this.prisma.activityAssignee.findFirst({
      where: {
        activityId,
        userId: viewer.id,
        retiradoAt: null,
        rol: 'LEAD',
        ...companyWhere(companyId),
        activity: { deletedAt: null, assignmentCharge: 'despacho' },
      },
      select: { id: true },
    });
    if (!lead) throw new ForbiddenException('Solo quien reparte este despacho puede asignarlo');

    // El departamento de quien creó la actividad no importa: Antonio reparte un
    // servicio que dejó Luis. El candado es el equipo de quien despacha.
    const pool = await equipoDeDespacho(this.prisma, viewer, companyId);
    const targets = await this.prisma.user.findMany({
      where: { id: { in: ids }, isActive: true, ...usuariosDeEstaEmpresa(companyId) },
      select: { id: true, email: true, managerId: true },
    });
    if (targets.length !== ids.length || targets.some((t) => !pool.has(t.id))) {
      throw new ForbiddenException('Solo puedes pasarla a gente de tu equipo');
    }

    const notas = typeof dto?.indicaciones === 'string' ? dto.indicaciones.trim().slice(0, 500) : '';
    const planInvalido = errorDeHorasPlan(dto?.horasPlan);
    if (planInvalido) throw new BadRequestException(planInvalido);
    const horasPlan = horasPlanValidas(dto?.horasPlan);
    for (const t of targets) {
      // Si quien recibe también reparte (Luis → Antonio) entra como LEAD; si no, la ejecuta.
      // Si quien recibe también tiene gente a su cargo entra como LEAD: él reparte.
      const rol: AssigneeRole = (await equipoDeDespacho(this.prisma, t, companyId)).size > 0 ? 'LEAD' : 'TECNICO';
      await this.team.addMember(
        activityId,
        {
          userId: t.id,
          rol,
          ...(notas ? { indicaciones: notas } : {}),
          ...(horasPlan != null ? { horasPlan } : {}),
        },
        companyId,
        viewer.id,
      );
    }
    return { ok: true, asignados: targets.length };
  }

  /** Quien reparte un despacho cambia su día y hora (queda en el registro de la actividad). */
  async reprogram(
    viewer: MyActivitiesViewer,
    companyId: number | null,
    activityId: number,
    dto: ReprogramarDespachoDto,
  ) {
    const nueva = new Date(String(dto?.fecha ?? ''));
    if (Number.isNaN(nueva.getTime())) {
      throw new BadRequestException('Indica un día y una hora válidos');
    }
    if (nueva.getTime() < Date.now() - 60_000) {
      throw new BadRequestException('La nueva fecha no puede quedar en el pasado');
    }
    const motivo = typeof dto?.motivo === 'string' ? dto.motivo.trim().slice(0, 500) : '';

    const lead = await this.prisma.activityAssignee.findFirst({
      where: {
        activityId,
        userId: viewer.id,
        retiradoAt: null,
        rol: 'LEAD',
        ...companyWhere(companyId),
        activity: { deletedAt: null, assignmentCharge: 'despacho' },
      },
      select: { activity: { select: { estatus: true } } },
    });
    if (!lead) throw new ForbiddenException('Solo quien reparte este despacho puede reprogramarlo');
    if (isClosed(lead.activity.estatus)) {
      throw new BadRequestException('La actividad ya está cerrada');
    }

    return this.team.reschedule(activityId, nueva, motivo || null, companyId, viewer.id);
  }

  /**
   * Evidencias del equipo de una actividad, por persona y en orden de la cadena (aunque esté cerrada).
   * Christian, revisores y el responsable ven a todos; cada encargado ve a quienes la recibieron
   * después de él (Antonio → su ingeniero); el resto solo lo suyo.
   */
  async teamEvidence(viewer: TeamEvidenceViewer, companyId: number | null, activityId: number) {
    const activity = await this.prisma.activity.findFirst({
      where: { id: activityId, deletedAt: null, ...companyWhere(companyId) },
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        estatus: true,
        coreKind: true,
        tipoClave: true,
        ticketType: true,
        ticketTypeCustom: true,
        projectId: true,
        clientId: true,
        clienteFinalId: true,
        assignmentCharge: true,
        responsableId: true,
        creadoPorId: true,
        fechaAsignacion: true,
        evidencePhotoRequired: true,
        fechaFinalizacion: true,
        creador: { select: { id: true, nombre: true, puesto: true, avatarUrl: true } },
        responsable: { select: { id: true, nombre: true, puesto: true, avatarUrl: true } },
        assignees: {
          select: {
            userId: true,
            rol: true,
            asignadoAt: true,
            asignadoPorId: true,
            retiradoAt: true,
            indicaciones: true,
            user: { select: { id: true, nombre: true, puesto: true, avatarUrl: true } },
            asignadoPor: { select: { nombre: true, avatarUrl: true } },
          },
          orderBy: { asignadoAt: 'asc' },
        },
        activityEvidences: {
          select: {
            userId: true,
            status: true,
            completedAt: true,
            entryPhotoUrl: true,
            entryLatitude: true,
            entryLongitude: true,
            entryPhotoUploadedAt: true,
            evidencePhotos: true,
            evidencePhotosGeo: true,
            evidencePhotosUploadedAt: true,
            serviceSheetPdfUrl: true,
            serviceSheetUploadedAt: true,
            serviceSheetData: true,
            serviceSheetCompletedAt: true,
            exitPhotoUrl: true,
            exitLatitude: true,
            exitLongitude: true,
            exitPhotoUploadedAt: true,
            reviewStatus: true,
            reviewNotes: true,
            reviewedAt: true,
            reviewedBy: { select: { nombre: true, avatarUrl: true } },
            rejectedStep: true,
            rejectedSteps: true,
            eficienciaScore: true,
            correctionSubmittedAt: true,
          },
        },
        reassignments: {
          select: {
            deUsuarioId: true,
            aUsuarioId: true,
            motivo: true,
            createdAt: true,
            aUsuario: { select: { nombre: true, avatarUrl: true } },
            movidaPor: { select: { nombre: true, avatarUrl: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        evidenceReviews: {
          select: {
            id: true,
            evidenceUserId: true,
            decision: true,
            steps: true,
            notes: true,
            score: true,
            snapshot: true,
            createdAt: true,
            reviewer: { select: { nombre: true, avatarUrl: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!activity) throw new NotFoundException('Actividad no encontrada');

    const despacho = activity.assignmentCharge === 'despacho';
    type Eslabon = (typeof activity.assignees)[number];
    const cadena: Eslabon[] = cadenaConResponsable(activity.assignees, activity.responsableId, () => ({
      userId: activity.responsableId,
      rol: 'LEAD' as Eslabon['rol'],
      asignadoAt: activity.fechaAsignacion,
      asignadoPorId: activity.creadoPorId,
      retiradoAt: null,
      indicaciones: null,
      user: activity.responsable,
      asignadoPor: activity.creador ? { nombre: activity.creador.nombre, avatarUrl: activity.creador.avatarUrl } : null,
    }));

    const todo = revisaTodo(viewer);
    const soloLaPropia = sinEvidenciaAjena(viewer);
    // RH (Tere) supervisa las actividades de todos: ve la evidencia, pero la decide el jefe de cada quien.
    const supervisa = viewer.roleKey === 'rh';
    const esResponsable = activity.responsableId === viewer.id;
    // Quien la creó ve todo, pero solo lectura (salvo que además sea superior de alguien).
    const esCreador = activity.creadoPorId === viewer.id;
    // Jefes por organigrama (managerId hacia arriba): el jefe de alguien también lo revisa.
    const jefesDe = await this.managerChains(cadena.map((m) => m.userId), companyId);
    const rangos = esResponsable
      ? rangosDe(
          await this.prisma.user.findMany({
            where: { id: { in: [viewer.id, ...cadena.map((m) => m.userId)] } },
            select: { id: true, roleKey: true },
          }),
        )
      : undefined;
    const { mine, soyEncargado, puedeRevisar, encimaDe } = reglaDeRevision({
      viewerId: viewer.id,
      todo,
      esResponsable,
      despacho,
      cadena,
      jefesDe,
      rangos,
      soloLaSuya: soloLaPropia,
    });
    // Dirección puede decidir cualquiera: se dice de qué jefe es cada una.
    const jefeDe = todo ? await this.jefesDirectos(cadena.map((m) => m.userId), companyId) : new Map<number, { id: number; nombre: string }>();
    // A quién reemplazó quien consulta (y a quién reemplazaron esos): ve su avance para continuarlo.
    const reemplazados = new Set<number>();
    {
      let frontera = [viewer.id];
      for (let nivel = 0; nivel < 5 && frontera.length; nivel++) {
        const siguiente = activity.reassignments
          .filter((r) => frontera.includes(r.aUsuarioId) && r.deUsuarioId != null && !reemplazados.has(r.deUsuarioId))
          .map((r) => r.deUsuarioId as number);
        siguiente.forEach((id) => reemplazados.add(id));
        frontera = siguiente;
      }
    }
    const puedeVer = (m: Eslabon) =>
      m.userId === viewer.id ||
      (!soloLaPropia &&
        (reemplazados.has(m.userId) ||
          todo ||
          supervisa ||
          esResponsable ||
          esCreador ||
          puedeRevisar(m) ||
          (soyEncargado &&
            mine != null &&
            m.asignadoAt.getTime() >= mine.asignadoAt.getTime() - MISMO_MOMENTO_MS)));

    const visibles = cadena.filter(puedeVer);
    if (!visibles.length && !todo && (soloLaPropia || (!esResponsable && !esCreador))) {
      throw new ForbiddenException('No participas en esta actividad');
    }

    const evidenciaDe = new Map(activity.activityEvidences.map((e) => [e.userId, e]));
    // Salidas de la zona de 100 m alrededor del punto de inicio de cada quien.
    const alertasZona = await this.prisma.activityGeofenceAlert.findMany({
      where: { activityId },
      orderBy: { detectedAt: 'desc' },
    });
    const alertasDe = new Map<number, ReturnType<typeof alertaDto>[]>();
    for (const a of alertasZona) {
      const list = alertasDe.get(a.userId) ?? [];
      list.push(alertaDto(a));
      alertasDe.set(a.userId, list);
    }
    const revisionesDe = new Map<number, typeof activity.evidenceReviews>();
    for (const r of activity.evidenceReviews) {
      const list = revisionesDe.get(r.evidenceUserId) ?? [];
      list.push(r);
      revisionesDe.set(r.evidenceUserId, list);
    }
    const textos = (v: unknown) =>
      Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
    const num = (v: unknown) => (v == null ? null : Number(v));

    const members = visibles.map((m) => {
      const e = evidenciaDe.get(m.userId) ?? null;
      // Salió porque se la pasaron a otro: su avance parcial se muestra como «Avance anterior».
      const entrega = m.retiradoAt
        ? [...activity.reassignments].reverse().find((r) => r.deUsuarioId === m.userId) ?? null
        : null;
      return {
        /** Se la pasaron a otro compañero: quién la continúa, quién la movió y por qué. */
        pasadaA: entrega
          ? {
              userId: entrega.aUsuarioId,
              nombre: entrega.aUsuario?.nombre ?? '—',
              motivo: entrega.motivo,
              at: entrega.createdAt,
              por: entrega.movidaPor?.nombre ?? null,
            }
          : null,
        /** «Avance anterior de <nombre>»: solo lectura para quien continúa y para revisores. */
        avanceAnterior: entrega ? `Avance anterior de ${m.user?.nombre ?? '—'}` : null,
        userId: m.userId,
        nombre: m.user?.nombre ?? '—',
        puesto: m.user?.puesto ?? null,
        avatarUrl: m.user?.avatarUrl ?? null,
        rol: String(m.rol),
        reparte: despacho && String(m.rol) === 'LEAD',
        asignadoAt: m.asignadoAt,
        asignadoPor: m.asignadoPor?.nombre ?? null,
        retiradoAt: m.retiradoAt,
        indicaciones: m.indicaciones,
        pasoA: activity.assignees
          .filter((o) => o.asignadoPorId === m.userId && o.userId !== m.userId)
          .map((o) => ({ nombre: o.user?.nombre ?? '—', at: o.asignadoAt })),
        progressPct: e ? evidenceProgressPct(e.status, activity.coreKind) : 0,
        /** Puedo aprobarla o devolverla (ya la envió y soy su superior en la cadena). */
        puedoRevisar: puedeRevisar(m) && e?.status === 'COMPLETED' && !entrega,
        /** Puedo decidirla, pero le toca a otro jefe: su nombre. */
        leTocaA:
          todo && puedeRevisar(m) && e && esperaRevision(e) && !entrega
            ? leTocaRevisarA({
                revisaTodo: todo,
                esJefeDirecto: jefeDe.get(m.userId)?.id === viewer.id,
                esResponsable,
                estaEncima: encimaDe(m),
                tieneJefe: jefeDe.has(m.userId),
                esJefeArriba: Boolean(jefesDe.get(m.userId)?.has(viewer.id)),
                escalada: revisionEscalada(e.correctionSubmittedAt ?? e.completedAt, new Date()),
                jefe: jefeDe.get(m.userId)?.nombre,
              })
            : null,
        rejectedSteps: e ? (textos(e.rejectedSteps).length ? textos(e.rejectedSteps) : e.rejectedStep ? [e.rejectedStep] : []) : [],
        eficienciaScore: e?.eficienciaScore ?? null,
        /** Salidas de zona (radio 100 m del punto de inicio), la más reciente primero. */
        alertasZona: alertasDe.get(m.userId) ?? [],
        revisiones: (revisionesDe.get(m.userId) ?? []).map((r) => ({
          id: r.id,
          decision: r.decision,
          pasos: textos(r.steps),
          observaciones: r.notes,
          calificacion: r.score,
          at: r.createdAt,
          revisor: r.reviewer?.nombre ?? null,
          // Copia de lo devuelto: permite ver lo que había aunque lo rehaga desde cero.
          snapshot: r.decision === 'APROBADA' ? null : r.snapshot,
        })),
        evidence: e
          ? {
              status: e.status,
              completedAt: e.completedAt,
              entryPhotoUrl: e.entryPhotoUrl,
              entryLatitude: num(e.entryLatitude),
              entryLongitude: num(e.entryLongitude),
              entryPhotoUploadedAt: e.entryPhotoUploadedAt,
              evidencePhotos: e.evidencePhotos ?? [],
              evidencePhotosGeo: Array.isArray(e.evidencePhotosGeo) ? e.evidencePhotosGeo : null,
              evidencePhotosUploadedAt: e.evidencePhotosUploadedAt,
              serviceSheetPdfUrl: e.serviceSheetPdfUrl,
              serviceSheetUploadedAt: e.serviceSheetUploadedAt,
              serviceSheetData: e.serviceSheetData,
              serviceSheetCompletedAt: e.serviceSheetCompletedAt,
              exitPhotoUrl: e.exitPhotoUrl,
              exitLatitude: num(e.exitLatitude),
              exitLongitude: num(e.exitLongitude),
              exitPhotoUploadedAt: e.exitPhotoUploadedAt,
              reviewStatus: e.reviewStatus,
              reviewNotes: e.reviewNotes,
              reviewedAt: e.reviewedAt,
              reviewedBy: e.reviewedBy?.nombre ?? null,
              /** Cuándo envió la corrección de lo que se le devolvió. */
              correctionSubmittedAt: e.correctionSubmittedAt,
              // De escritorio no lleva foto de entrada ni de salida: los pasos se nombran por lo que se hace.
              deEscritorio: esDeEscritorio(activity),
            }
          : null,
      };
    });

    return {
      activity: {
        id: activity.id,
        anNumber: activity.anNumber,
        titulo: activity.titulo,
        estatus: activity.estatus,
        coreKind: activity.coreKind,
        assignmentCharge: activity.assignmentCharge,
        evidencePhotoRequired: activity.evidencePhotoRequired,
        fechaFinalizacion: activity.fechaFinalizacion,
      },
      alcance: !soloLaPropia && (todo || supervisa || esResponsable || esCreador) ? 'todo' : visibles.length > 1 ? 'equipo' : 'propio',
      creador: activity.creador?.nombre ?? null,
      responsable: activity.responsable?.nombre ?? null,
      /** No puedo revisar a nadie de lo que veo (p. ej. quien la creó). */
      soloLectura: !visibles.some((m) => puedeRevisar(m)),
      resumen: {
        // Quien pasó la actividad a otro ya no cuenta como ejecutor.
        ejecutores: members.filter((m) => !m.reparte && !m.pasadaA).length,
        terminaron: members.filter((m) => !m.reparte && !m.pasadaA && m.evidence?.status === 'COMPLETED').length,
        aprobadas: members.filter((m) => !m.reparte && !m.pasadaA && m.evidence?.reviewStatus === 'APPROVED').length,
        porRevisarMias: members.filter(
          (m) => m.puedoRevisar && m.evidence?.reviewStatus !== 'APPROVED' && m.evidence?.reviewStatus !== 'REJECTED',
        ).length,
      },
      members,
    };
  }

  /**
   * Aprobar o devolver (algunos pasos o todo) la evidencia de alguien de la cadena.
   * Observaciones y calificación de eficiencia (1–5) son obligatorias. Devuelve la vista actualizada.
   */
  async reviewTeamEvidence(
    viewer: TeamEvidenceViewer,
    companyId: number | null,
    activityId: number,
    evidenceUserId: number,
    dto: RevisarEvidenciaDto,
  ) {
    await this.revisarUnaEvidencia(viewer, companyId, activityId, evidenceUserId, dto);
    return this.teamEvidence(viewer, companyId, activityId);
  }

  /**
   * Regresar a revisión una evidencia aprobada por error (Adam, 20-12-2026). Quien la aprobó, en las primeras
   * 24 horas; dirección (quien revisa todo), siempre. Nadie la suya. Motivo de al menos 10 letras.
   */
  async regresarEvidencia(
    viewer: TeamEvidenceViewer,
    companyId: number | null,
    activityId: number,
    evidenceUserId: number,
    body: { motivo?: string },
  ) {
    const motivo = String(body?.motivo ?? '').trim();
    if (motivo.length < 10) throw new BadRequestException('El motivo es obligatorio (al menos 10 caracteres)');
    if (evidenceUserId === viewer.id) throw new ForbiddenException('No puedes regresar a revisión tu propia evidencia');
    const ultima = await this.prisma.activityEvidenceReview.findFirst({
      where: { activityId, evidenceUserId, ...companyWhere(companyId) },
      orderBy: { createdAt: 'desc' },
      select: { decision: true, reviewerId: true, createdAt: true },
    });
    if (!ultima || ultima.decision !== 'APROBADA') {
      throw new BadRequestException('Solo se regresa a revisión una evidencia aprobada');
    }
    if (sinEvidenciaAjena(viewer)) throw new ForbiddenException('No revisas evidencias de otras personas');
    const permiso = puedeRegresarEvidencia({
      direccion: revisaTodo(viewer),
      aproboEl: ultima.reviewerId === viewer.id,
      aprobadaAt: ultima.createdAt,
      ahora: new Date(),
    });
    if (!permiso.ok) throw new ForbiddenException(permiso.motivo);
    return this.evidence.regresarARevision({ activityId, evidenceUserId, porId: viewer.id, motivo, companyId });
  }

  /**
   * Aprobar varias a la vez (Adam, 29-10: «guarda en la db las 90 actividades más viejas que falten de
   * revisión»). Cada una pasa por la misma regla del botón «Aprobar» (evidencia enviada, solo sus superiores,
   * historial y calificación); lo que no pasa se devuelve con su motivo. El aviso va agrupado: uno por persona.
   */
  async approveTeamEvidenceBatch(
    viewer: TeamEvidenceViewer,
    companyId: number | null,
    dto: AprobarLoteDto,
  ): Promise<{ aprobadas: Array<{ activityId: number; userId: number }>; fallidas: Array<{ activityId: number; userId: number; motivo: string }> }> {
    const items = Array.isArray(dto?.items) ? dto.items : [];
    // Parámetro de la empresa `evidencias.lote_max` (sin él, 100).
    const tope = this.parametros
      ? await this.parametros.numero('evidencias.lote_max', companyId).catch(() => APROBAR_LOTE_MAX)
      : APROBAR_LOTE_MAX;
    if (!items.length || items.length > tope) {
      throw new BadRequestException(`Manda de 1 a ${tope} evidencias`);
    }
    const revision: RevisarEvidenciaDto = {
      decision: 'aprobar',
      ...conValoresDeAprobar(dto.observaciones, dto.calificacion),
    };
    if (!Number.isInteger(revision.calificacion) || revision.calificacion < 1 || revision.calificacion > 5) {
      throw new BadRequestException('Califica su eficiencia de 1 a 5 estrellas');
    }

    const aprobadas: Array<{ activityId: number; userId: number }> = [];
    const fallidas: Array<{ activityId: number; userId: number; motivo: string }> = [];
    for (const it of items) {
      const activityId = Number(it?.activityId);
      const userId = Number(it?.userId);
      try {
        await this.revisarUnaEvidencia(viewer, companyId, activityId, userId, revision, { silencioso: true });
        aprobadas.push({ activityId, userId });
      } catch (e) {
        fallidas.push({ activityId, userId, motivo: e instanceof Error ? e.message : String(e) });
      }
    }

    // Un aviso por persona con todas sus actividades aprobadas.
    if (aprobadas.length) {
      const [actividades, revisor] = await Promise.all([
        this.prisma.activity.findMany({
          where: { id: { in: [...new Set(aprobadas.map((a) => a.activityId))] } },
          select: { id: true, anNumber: true, titulo: true },
        }),
        this.prisma.user.findUnique({ where: { id: viewer.id }, select: { nombre: true } }),
      ]);
      const porId = new Map(actividades.map((a) => [a.id, a]));
      const porPersona = new Map<number, Array<{ activityId: number; an: string | null; titulo: string | null }>>();
      for (const a of aprobadas) {
        const act = porId.get(a.activityId);
        const lista = porPersona.get(a.userId) ?? [];
        lista.push({ activityId: a.activityId, an: act?.anNumber ?? null, titulo: act?.titulo ?? null });
        porPersona.set(a.userId, lista);
      }
      for (const [userId, suyas] of porPersona) {
        await this.notificationHierarchy.notifyEvidenceBatchApproved({
          userId,
          reviewerId: viewer.id,
          reviewerName: revisor?.nombre ?? '',
          actividades: suyas,
          score: revision.calificacion,
          notes: revision.observaciones,
        });
      }
    }
    return { aprobadas, fallidas };
  }

  /** Lo que hace el botón «Aprobar»/«Devolver»: validación, permisos y la revisión (sin armar la vista). */
  private async revisarUnaEvidencia(
    viewer: TeamEvidenceViewer,
    companyId: number | null,
    activityId: number,
    evidenceUserId: number,
    dto: RevisarEvidenciaDto,
    opciones: { silencioso?: boolean } = {},
  ): Promise<void> {
    const decision = dto?.decision;
    if (decision !== 'aprobar' && decision !== 'devolver') {
      throw new BadRequestException('Indica si apruebas o devuelves la evidencia');
    }
    // Aprobar va en un toque: sin nota ni estrellas, «Todo correcto.» y 5★ (Adam, 19-12).
    // Devolver sigue pidiendo qué corregir y la calificación.
    const valores =
      decision === 'aprobar'
        ? conValoresDeAprobar(dto.observaciones, dto.calificacion)
        : { observaciones: String(dto.observaciones ?? '').trim(), calificacion: Number(dto.calificacion) };
    const observaciones = valores.observaciones;
    if (observaciones.length < 5) {
      throw new BadRequestException('Escribe qué debe corregir y por qué');
    }
    const calificacion = valores.calificacion;
    if (!Number.isInteger(calificacion) || calificacion < 1 || calificacion > 5) {
      throw new BadRequestException('Califica su eficiencia de 1 a 5 estrellas');
    }
    const todo = decision === 'devolver' && Boolean(dto.todo);
    const pasos = Array.isArray(dto.pasos) ? dto.pasos.map(String) : [];
    if (decision === 'devolver' && !todo && pasos.length === 0) {
      throw new BadRequestException('Elige qué pasos debe corregir o devuelve toda la actividad');
    }

    const vista = await this.teamEvidence(viewer, companyId, activityId);
    const m = vista.members.find((x) => x.userId === evidenceUserId);
    if (!m) throw new NotFoundException('Esa persona no está en esta actividad');
    const yaRevisada = m.evidence?.reviewedBy;
    if (!m.evidence || m.evidence.status !== 'COMPLETED') {
      throw new BadRequestException(
        m.evidence?.reviewStatus === 'REJECTED' && yaRevisada
          ? `${yaRevisada} ya la devolvió: se revisa otra vez cuando mande la corrección.`
          : 'Solo se revisa la evidencia que ya se envió',
      );
    }
    if (!m.puedoRevisar) {
      throw new ForbiddenException('Solo sus superiores en esta actividad pueden revisar esta evidencia');
    }
    // Ya aprobada (la respuesta se perdió o alguien se adelantó): no se registra otra vez; la vista dice quién la aprobó.
    if (decision === 'aprobar' && m.evidence.reviewStatus === 'APPROVED' && !opciones.silencioso) return;

    await this.evidence.reviewEvidence({
      activityId,
      evidenceUserId,
      reviewerId: viewer.id,
      decision,
      pasos,
      todo,
      observaciones,
      calificacion,
      companyId,
      silencioso: opciones.silencioso,
    });
  }

  /**
   * «En espera de revisión»: la evidencia enviada que quien mira puede aprobar o devolver
   * (misma regla que `teamEvidence`), lo que más lleva esperando primero. Con lo que revisó
   * él mismo en los últimos 30 días, para volver a abrirlo.
   */
  async pendingReviews(viewer: TeamEvidenceViewer, companyId: number | null): Promise<RevisionesResponse> {
    const todo = revisaTodo(viewer);
    const usuarios = conRevisores(
      // Solo la gente de esta empresa (antes leía todos los usuarios de todas las empresas en cada consulta).
      await this.prisma.user.findMany({ where: deLaEmpresa(companyId), select: { id: true, managerId: true, nombre: true, roleKey: true } }),
      await leerRevisores(this.prisma as never, companyId),
    );
    const jefesDe = cadenasDeMando(
      usuarios,
      usuarios.map((u) => u.id),
    );
    const usuarioPorId = new Map(usuarios.map((u) => [u.id, u]));
    const rangos = rangosDe(usuarios);
    const ahora = new Date();
    // Recorte barato antes de la regla fina: su gente por organigrama, lo que tiene como
    // responsable y donde es encargado. Quien revisa todo no se recorta.
    const debajo = usuarios.filter((u) => jefesDe.get(u.id)?.has(viewer.id)).map((u) => u.id);
    const deEmpresa = companyWhere(companyId);

    const evidencias = await this.prisma.activityEvidence.findMany({
      where: {
        ...deEmpresa,
        status: 'COMPLETED',
        reviewStatus: { notIn: ['APPROVED', 'REJECTED'] },
        userId: { not: viewer.id },
        activity: { deletedAt: null, ...deEmpresa },
        ...(todo
          ? {}
          : {
              OR: [
                { userId: { in: debajo } },
                { activity: { responsableId: viewer.id } },
                { activity: { assignees: { some: { userId: viewer.id, rol: 'LEAD', retiradoAt: null } } } },
              ],
            }),
      },
      select: {
        userId: true,
        status: true,
        reviewStatus: true,
        completedAt: true,
        correctionSubmittedAt: true,
        entryPhotoUrl: true,
        evidencePhotos: true,
        exitPhotoUrl: true,
        prerevision: true,
        user: { select: { id: true, nombre: true, avatarUrl: true, puesto: true } },
        activity: {
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            coreKind: true,
            ticketTypeCustom: true,
            assignmentCharge: true,
            prioridad: true,
            responsableId: true,
            fechaAsignacion: true,
            // Revisión previa (20-12-2026): fotos pedidas por campo y el límite de la actividad.
            fechaInicio: true,
            fechaMaxima: true,
            fechaEntregaEsperada: true,
            periodoInicio: true,
            periodoFin: true,
            evidenceFields: { select: { nombre: true, momentos: true, fotos: { select: { userId: true, momento: true } } }, orderBy: { orden: 'asc' } },
            assignees: { select: { userId: true, rol: true, asignadoAt: true, retiradoAt: true } },
            reassignments: { select: { deUsuarioId: true } },
          },
        },
      },
      // Sin tope propio: con 500 al azar, quien tenía más por revisar no veía todas ni sabía que faltaban.
      orderBy: { completedAt: 'desc' },
    });

    const pendientes: RevisionPendienteItem[] = [];
    for (const ev of evidencias) {
      const a = ev.activity;
      if (!esperaRevision(ev) || actividadCerradaParaRevision(a.estatus)) continue;
      const cadena = cadenaConResponsable(
        a.assignees.map((m) => ({ ...m, rol: String(m.rol) })),
        a.responsableId,
        () => ({ userId: a.responsableId, rol: 'LEAD', asignadoAt: a.fechaAsignacion, retiradoAt: null }),
      );
      const m = cadena.find((x) => x.userId === ev.userId);
      if (!m) continue;
      // Se la pasaron a otro compañero: su avance ya no se revisa (igual que en `teamEvidence`).
      if (m.retiradoAt && a.reassignments.some((r) => r.deUsuarioId === ev.userId)) continue;
      const { puedeRevisar, encimaDe } = reglaDeRevision({
        viewerId: viewer.id,
        todo,
        esResponsable: a.responsableId === viewer.id,
        despacho: a.assignmentCharge === 'despacho',
        cadena,
        jefesDe,
        rangos,
        soloLaSuya: sinEvidenciaAjena(viewer),
      });
      if (!puedeRevisar(m)) continue;
      const enviadaAt = ev.correctionSubmittedAt ?? ev.completedAt;
      const jefeId = usuarioPorId.get(ev.userId)?.managerId ?? null;
      const escalada = revisionEscalada(enviadaAt, ahora);
      pendientes.push({
        activityId: a.id,
        anNumber: a.anNumber,
        titulo: a.titulo,
        estatus: a.estatus,
        coreKind: a.coreKind,
        ticketTypeCustom: a.ticketTypeCustom,
        assignmentCharge: a.assignmentCharge,
        prioridad: a.prioridad,
        persona: ev.user,
        enviadaAt,
        correccion: ev.correctionSubmittedAt != null,
        escalada,
        jefe: jefeId != null ? (usuarioPorId.get(jefeId)?.nombre ?? null) : null,
        fotos: fotosParaLote(ev),
        prerevision: prerevisar(
          {
            campos: (a.evidenceFields ?? []).map((c) => ({
              nombre: c.nombre,
              momentos: c.momentos,
              subidos: c.fotos.filter((f) => f.userId === ev.userId).map((f) => f.momento),
            })),
            tieneEntrada: Boolean(ev.entryPhotoUrl),
            tieneSalida: Boolean(ev.exitPhotoUrl),
            fotosLibres: (ev.evidencePhotos ?? []).filter(Boolean).length,
            enviadaAt,
            limite: limiteDeEntrega(a),
          },
          lecturaGuardada(ev.prerevision),
        ),
        paraTi: revisionParaTi({
          revisaTodo: todo,
          esJefeDirecto: jefeId === viewer.id,
          esResponsable: a.responsableId === viewer.id,
          estaEncima: encimaDe(m),
          tieneJefe: jefeId != null,
          esJefeArriba: Boolean(jefesDe.get(ev.userId)?.has(viewer.id)),
          escalada,
        }),
      });
    }

    const hace30Dias = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const hechas = await this.prisma.activityEvidenceReview.findMany({
      where: {
        ...deEmpresa,
        reviewerId: viewer.id,
        createdAt: { gte: hace30Dias },
        activity: { deletedAt: null },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        decision: true,
        score: true,
        notes: true,
        createdAt: true,
        evidenceUser: { select: { id: true, nombre: true, avatarUrl: true, puesto: true } },
        activity: { select: { id: true, anNumber: true, titulo: true, estatus: true, coreKind: true, ticketTypeCustom: true } },
      },
    });

    return {
      pendientes: ordenarPorEspera(pendientes),
      revisadas: hechas.map((r) => ({
        id: r.id,
        activityId: r.activity.id,
        anNumber: r.activity.anNumber,
        titulo: r.activity.titulo,
        estatus: r.activity.estatus,
        coreKind: r.activity.coreKind,
        ticketTypeCustom: r.activity.ticketTypeCustom,
        persona: r.evidenceUser,
        decision: r.decision,
        calificacion: r.score,
        observaciones: r.notes,
        at: r.createdAt,
      })),
    };
  }

  /** Jefes (managerId hacia arriba) de cada usuario. */
  private async managerChains(userIds: number[], companyId?: number | null): Promise<Map<number, Set<number>>> {
    if (!userIds.length) return new Map();
    const users = conRevisores(
      await this.prisma.user.findMany({ where: deLaEmpresa(companyId), select: { id: true, managerId: true } }),
      await leerRevisores(this.prisma as never, companyId),
    );
    return cadenasDeMando(users, userIds);
  }

  /** El jefe directo de cada quien, con quien revisa en su lugar si lo hay (`conRevisores`). */
  private async jefesDirectos(userIds: number[], companyId?: number | null): Promise<Map<number, { id: number; nombre: string }>> {
    const usuarios = conRevisores(
      await this.prisma.user.findMany({ where: deLaEmpresa(companyId), select: { id: true, managerId: true, nombre: true } }),
      await leerRevisores(this.prisma as never, companyId),
    );
    const porId = new Map(usuarios.map((u) => [u.id, u]));
    const r = new Map<number, { id: number; nombre: string }>();
    for (const id of userIds) {
      const jefe = porId.get(porId.get(id)?.managerId ?? -1);
      if (jefe) r.set(id, { id: jefe.id, nombre: jefe.nombre });
    }
    return r;
  }

  isAreaManager(email?: string | null): boolean {
    return AREA_MANAGER_EMAILS.has(norm(email));
  }

  /**
   * Cualquier persona del equipo crea una actividad solo para sí misma (ejecución directa).
   * No pasa por ACTIVITIES_MANAGE porque responsable y creador se fuerzan al viewer.
   * Dirección general no usa esta cola.
   */
  async selfCreate(viewer: MyActivitiesViewer, companyId: number | null, dto: CreateActivityDto, opciones: { tiempoFijoMin?: number } = {}) {
    // Dirección no lleva cola de actividades, pero sí cotiza, y toda cotización sale de su actividad.
    if (!esActividadDeCotizacion(dto)) this.assertNotCeo(viewer);
    const propia = {
      ...dto,
      responsableId: viewer.id,
      creadoPorId: viewer.id,
      assignmentCharge: 'ejecucion',
    } as CreateActivityDto;
    return opciones.tiempoFijoMin ? this.activities.create(propia, companyId, opciones) : this.activities.create(propia, companyId);
  }

  private assertNotCeo(viewer: MyActivitiesViewer): void {
    if (isCeoEquivalentEmail(viewer.email)) {
      throw new ForbiddenException('Mis actividades no aplica a dirección general');
    }
  }

  /** Cada fila de la cola tal como la ve la persona: tiempos, semáforo, a quién se la pasó, sesión abierta. */
  private armarItems(
    rows: FilaAsignacion[],
    viewer: MyActivitiesViewer,
    ahora: Date,
    sesiones: Awaited<ReturnType<typeof leerSesiones>>,
  ): MyActivityItem[] {
    return rows.map((row) => {
      const a = row.activity;
      const tiempos = tiemposDto(row, a, ahora, sesionesDe(sesiones, viewer.id, a.id));
      const despachador = a.assignmentCharge === 'despacho' && String(row.rol) === 'LEAD';
      const statusByUser = new Map(a.activityEvidences.map((e) => [e.userId, e.status]));
      const pasadaA = a.assignees
        .filter((m) => m.userId !== viewer.id && m.asignadoAt.getTime() > row.asignadoAt.getTime())
        .map((m) => ({
          nombre: m.user?.nombre ?? '—',
          rol: String(m.rol),
          at: m.asignadoAt,
          por: m.asignadoPor?.nombre ?? null,
          evidenceStatus: statusByUser.get(m.userId) ?? null,
        }));
      return {
        id: a.id,
        anNumber: a.anNumber,
        titulo: a.titulo,
        descripcion: a.descripcion,
        estatus: a.estatus,
        prioridad: tiempos.prioridad,
        coreKind: a.coreKind,
        ticketTypeCustom: a.ticketTypeCustom,
        sistema: a.sistema,
        assignmentCharge: a.assignmentCharge,
        fechaInicio: a.fechaInicio,
        fechaMaxima: a.fechaMaxima,
        fechaAsignacion: a.fechaAsignacion,
        fechaFinalizacion: a.fechaFinalizacion,
        tiempoEstimadoMin: a.tiempoEstimadoMin,
        tiempoEstandarMin: a.tiempoEstandarMin ?? null,
        estandarDesglose: Array.isArray(a.estandarDesglose) ? (a.estandarDesglose as Array<{ concepto: string; minutos: number }>) : null,
        tiempoMaximoMin: a.tiempoMaximoMin,
        rol: String(row.rol),
        indicaciones: row.indicaciones,
        asignadaPor: a.creador ? { id: a.creador.id, nombre: a.creador.nombre, avatarUrl: a.creador.avatarUrl } : null,
        autoAsignada: a.creadoPorId === viewer.id,
        proyecto: a.project?.title ?? null,
        cliente: a.client?.name ?? a.clienteFinal?.nombre ?? null,
        evidenceStatus: statusByUser.get(viewer.id) ?? null,
        deEscritorio: esDeEscritorio(a),
        orden: row.ordenEjecucion,
        ordenJustificacion: row.ordenJustificacion,
        ordenActualizadoAt: row.ordenActualizadoAt,
        despachador,
        porRepartir: despachador && pasadaA.length === 0,
        pasadaA,
        ultimaReprogramacion: a.scheduleChanges[0]
          ? {
              at: a.scheduleChanges[0].createdAt,
              por: a.scheduleChanges[0].cambiadoPor?.nombre ?? null,
              de: a.scheduleChanges[0].fechaAnterior,
              a: a.scheduleChanges[0].fechaNueva,
              motivo: a.scheduleChanges[0].motivo,
            }
          : null,
        aceptacion: tiempos.aceptacion,
        motivoRechazo: tiempos.motivoRechazo,
        semaforo: tiempos.semaforo,
        minutosAtraso: tiempos.minutosAtraso,
        minutosParaVencer: tiempos.minutosParaVencer,
        motivoSemaforo: tiempos.motivoSemaforo,
        minutosPlan: tiempos.minutosPlan,
        minutosReales: tiempos.minutosReales,
        excedida: tiempos.excedida,
        inicioRealAt: tiempos.inicioRealAt,
        finRealAt: tiempos.finRealAt,
        // Quien la pasó a esta persona; si nadie consta, quien creó la actividad.
        asignadoPor: row.asignadoPor
          ? { id: row.asignadoPor.id, nombre: row.asignadoPor.nombre, avatarUrl: row.asignadoPor.avatarUrl }
          : a.creador
            ? { id: a.creador.id, nombre: a.creador.nombre, avatarUrl: a.creador.avatarUrl }
            : null,
        saltoPrioridad: tiempos.saltoPrioridad,
        periodo: periodoDto(a, ahora, isClosed(a.estatus)),
        enCurso: tiempos.enCurso,
        enPausa: tiempos.enPausa,
        pausaTipo: tiempos.pausaTipo,
        pausadaAt: tiempos.pausadaAt,
        pausadaPor: tiempos.pausadaPor,
        motivoPausa: tiempos.motivoPausa,
        sesionAbiertaDesde: tiempos.sesionAbiertaDesde,
      };
    });
  }

  /**
   * «Mis anteriores»: lo que esta persona ya cerró dentro de un rango, paginado (límite 100). Es la misma fila, con los
   * mismos campos, que la cola de hoy; solo cambia qué se pide. Solo lo asignado a la persona y a su empresa: no
   * incluye las «huérfanas» (responsable sin fila de equipo), que son altas viejas de contratos e importaciones.
   */
  async listAnteriores(
    viewer: MyActivitiesViewer,
    companyId: number | null,
    rango: RangoAnteriores = leerRangoAnteriores({}),
  ): Promise<MyActivitiesResponse> {
    this.assertNotCeo(viewer);
    const ahora = new Date();
    const where = {
      userId: viewer.id,
      retiradoAt: null,
      ...companyWhere(companyId),
      activity: anterioresEnRango(rango.desde, rango.hasta),
    };
    const [total, rows] = await Promise.all([
      this.prisma.activityAssignee.count({ where }),
      this.prisma.activityAssignee.findMany({
        where,
        select: SELECT_ASIGNACION,
        orderBy: [{ activity: { fechaFinalizacion: { sort: 'desc', nulls: 'last' } } }, { asignadoAt: 'desc' }, { activityId: 'desc' }],
        skip: (rango.page - 1) * rango.limit,
        take: rango.limit,
      }),
    ]);
    // Sesiones de trabajo de solo lectura: lo cerrado ya no tiene una abierta, pero la forma de la fila las lleva.
    const sesiones = await leerSesiones(this.prisma, {
      userIds: [viewer.id],
      activityIds: rows.map((row) => row.activity.id),
      companyId,
    });
    return {
      canReorder: this.isAreaManager(viewer.email),
      canSelfAssign: true,
      open: [],
      seguimiento: [],
      doneToday: [],
      noCumplidas: [],
      anteriores: {
        from: rango.from,
        to: rango.to,
        page: rango.page,
        limit: rango.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / rango.limit)),
        data: this.armarItems(rows, viewer, ahora, sesiones),
      },
    };
  }

  async list(viewer: MyActivitiesViewer, companyId: number | null): Promise<MyActivitiesResponse> {
    this.assertNotCeo(viewer);
    // Cola personal: todo lo que esta persona tiene asignado, también si se la
    // asignó ella misma (`creadoPorId` es el viewer). No se recorta por tipo
    // (Luis coordina servicios ajenos, pero una tarea a su nombre también es
    // suya) ni por el departamento de quien se la dejó. Sí se recorta por persona,
    // empresa y por haber salido del equipo.
    const tenant = companyWhere(companyId);
    const t0 = performance.now();
    const ahora = new Date();
    // El día de la empresa: con el reloj del servidor (UTC), «hoy» empezaba a las 18:00 de México.
    const dayStart = workDayStart(ahora);
    const hace7Dias = ahora.getTime() - 7 * 24 * 60 * 60 * 1000;
    // Solo lo que la pantalla enseña (abierto, cerrado hoy, «No cumplida» de 7 días). Ver lo-que-se-muestra.ts.
    const visible = loQueSeMuestra(dayStart, new Date(hace7Dias));
    const rows = await this.prisma.activityAssignee.findMany({
      where: {
        userId: viewer.id,
        retiradoAt: null,
        ...tenant,
        activity: { deletedAt: null, ...visible },
      },
      select: SELECT_ASIGNACION,
      // Con el filtro de arriba casi nadie se acerca a 300; si alguien lo rebasa, se corta lo más viejo y no al azar.
      orderBy: { asignadoAt: 'desc' },
      take: 300,
    });

    // Responsable sin fila de equipo (alta de un contrato, un import o un cambio
    // de responsable que no dejó `activity_assignees`). Si lo sacaron del equipo,
    // la fila retirada existe y esta consulta no lo revive.
    const cubiertas = new Set(rows.map((row) => row.activity.id));
    const huerfanas = await this.prisma.activity.findMany({
      where: {
        responsableId: viewer.id,
        deletedAt: null,
        ...tenant,
        ...visible,
        ...(cubiertas.size > 0 ? { id: { notIn: [...cubiertas] } } : {}),
        assignees: { none: { userId: viewer.id } },
      },
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        descripcion: true,
        estatus: true,
        prioridad: true,
        coreKind: true,
        ticketTypeCustom: true,
        sistema: true,
        assignmentCharge: true,
        fechaInicio: true,
        fechaMaxima: true,
        fechaEntregaEsperada: true,
        fechaAsignacion: true,
        fechaFinalizacion: true,
        periodoInicio: true,
        periodoFin: true,
        tiempoEstimadoMin: true,
        tiempoEstandarMin: true,
        estandarDesglose: true,
        tiempoMaximoMin: true,
        creadoPorId: true,
        creador: { select: { id: true, nombre: true, avatarUrl: true } },
        project: { select: { title: true } },
        client: { select: { name: true } }, clienteFinal: { select: { nombre: true } },
        activityEvidences: { select: { userId: true, status: true } },
        scheduleChanges: {
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: {
            createdAt: true,
            fechaAnterior: true,
            fechaNueva: true,
            motivo: true,
            cambiadoPor: { select: { nombre: true, avatarUrl: true } },
          },
        },
        assignees: {
          where: { retiradoAt: null },
          select: {
            userId: true,
            rol: true,
            asignadoAt: true,
            user: { select: { nombre: true, avatarUrl: true } },
            asignadoPor: { select: { nombre: true, avatarUrl: true } },
          },
          orderBy: { asignadoAt: 'asc' as const },
        },
      },
      take: 100,
    });
    for (const activity of huerfanas) {
      rows.push({
        rol: 'LEAD',
        asignadoAt: activity.fechaAsignacion,
        indicaciones: null,
        ordenEjecucion: null,
        ordenJustificacion: null,
        ordenActualizadoAt: null,
        aceptadaAt: null,
        rechazadaAt: null,
        motivoRechazo: null,
        inicioRealAt: null,
        finRealAt: null,
        horasPlan: null,
        saltoPrioridad: false,
        asignadoPor: activity.creador,
        activity,
      } as (typeof rows)[number]);
    }

    const tConsulta = performance.now();
    // Sesiones de trabajo: lo que quedó corriendo de ayer (o lleva 12 h) se cierra al leerlo.
    await cerrarSesionesVencidas(this.prisma, { userIds: [viewer.id], companyId }, ahora);
    const sesiones = await leerSesiones(this.prisma, {
      userIds: [viewer.id],
      activityIds: rows.map((row) => row.activity.id),
      companyId,
    });
    const tSesiones = performance.now();
    const items = this.armarItems(rows, viewer, ahora, sesiones);

    // Lo ya repartido sale de «Por hacer» y queda en seguimiento.
    const repartida = (item: MyActivityItem) => item.despachador && item.pasadaA.length > 0;
    const open = items.filter((item) => !isClosed(item.estatus) && !repartida(item));
    const seguimiento = items
      .filter((item) => !isClosed(item.estatus) && repartida(item))
      .sort((a, b) => a.fechaAsignacion.getTime() - b.fechaAsignacion.getTime());
    // Orden sugerido (nunca bloquea): lo ya iniciado primero, lo que todavía no empieza
    // su periodo al final, luego orden personal, prioridad, fecha programada y asignación.
    const programada = (item: MyActivityItem) => Number(item.periodo?.estado === 'programada');
    open.sort(
      (a, b) =>
        Number(Boolean(b.inicioRealAt)) - Number(Boolean(a.inicioRealAt)) ||
        programada(a) - programada(b) ||
        nullsLast(a.orden, b.orden) ||
        rangoPrioridad(a.prioridad) - rangoPrioridad(b.prioridad) ||
        nullsLast(a.fechaInicio?.getTime(), b.fechaInicio?.getTime()) ||
        a.fechaAsignacion.getTime() - b.fechaAsignacion.getTime(),
    );

    const doneToday = items
      .filter(
        (item) =>
          isClosed(item.estatus) &&
          item.fechaFinalizacion != null &&
          item.fechaFinalizacion.getTime() >= dayStart.getTime(),
      )
      .sort((a, b) => (b.fechaFinalizacion?.getTime() ?? 0) - (a.fechaFinalizacion?.getTime() ?? 0));

    const noCumplidas = items
      .filter(
        (item) =>
          esNoCumplida(item.estatus) &&
          (item.fechaInicio ?? item.fechaAsignacion).getTime() >= hace7Dias,
      )
      .sort(
        (a, b) =>
          (b.fechaInicio ?? b.fechaAsignacion).getTime() - (a.fechaInicio ?? a.fechaAsignacion).getTime(),
      );

    const manager = this.isAreaManager(viewer.email);
    // Una línea solo cuando es lenta: dice si el tiempo se fue en la base, en las sesiones o en armar la respuesta.
    const total = performance.now() - t0;
    if (total > 700) {
      this.logger.warn(
        `me/activities lento: filas=${rows.length} huerfanas=${huerfanas.length} consulta=${Math.round(tConsulta - t0)} ms ` +
          `sesiones=${Math.round(tSesiones - tConsulta)} ms armado=${Math.round(performance.now() - tSesiones)} ms`,
      );
    }
    return { canReorder: manager, canSelfAssign: true, open, seguimiento, doneToday, noCumplidas };
  }

  async reorder(
    viewer: MyActivitiesViewer,
    companyId: number | null,
    dto: ReorderMyActivitiesDto,
  ): Promise<MyActivitiesResponse> {
    this.assertNotCeo(viewer);
    if (!this.isAreaManager(viewer.email)) {
      throw new ForbiddenException('Solo los encargados de área ordenan su cola');
    }

    const justificacion = String(dto?.justificacion ?? '').trim();
    if (justificacion.length < 10) {
      throw new BadRequestException('Explica por qué la harás en ese lugar (mínimo 10 caracteres)');
    }
    if (justificacion.length > 500) {
      throw new BadRequestException('La justificación no puede pasar de 500 caracteres');
    }

    const ids = Array.isArray(dto?.activityIds) ? dto.activityIds.map(Number) : [];
    const moved = Number(dto?.movedActivityId);
    if (
      ids.length === 0 ||
      ids.some((n) => !Number.isInteger(n) || n <= 0) ||
      new Set(ids).size !== ids.length ||
      !ids.includes(moved)
    ) {
      throw new BadRequestException('Orden inválido');
    }

    const owned = await this.prisma.activityAssignee.findMany({
      where: {
        userId: viewer.id,
        retiradoAt: null,
        activityId: { in: ids },
        ...companyWhere(companyId),
        activity: { deletedAt: null },
      },
      select: { activityId: true },
    });
    if (owned.length !== ids.length) {
      throw new BadRequestException('Solo puedes ordenar tus propias actividades abiertas');
    }

    await this.prisma.$transaction(
      ids.map((activityId, index) =>
        this.prisma.activityAssignee.update({
          where: { activityId_userId: { activityId, userId: viewer.id } },
          data: {
            ordenEjecucion: index + 1,
            ...(activityId === moved
              ? { ordenJustificacion: justificacion, ordenActualizadoAt: new Date() }
              : {}),
          },
        }),
      ),
    );

    return this.list(viewer, companyId);
  }
}

/** Filtro de usuarios de una empresa (membresía); sin empresa no se recorta (super admin de plataforma). */
export function deLaEmpresa(companyId?: number | null) {
  return usuariosDeEstaEmpresa(companyId);
}

/**
 * Igual que `deLaEmpresa`, pero sin empresa no abre todo: no encuentra a nadie (como `companyWhere`). Para lo que
 * escribe o reparte entre personas, donde «sin empresa» nunca debe significar «todas las empresas».
 */
export function usuariosDeEstaEmpresa(companyId?: number | null) {
  const id = companyId != null && Number.isFinite(Number(companyId)) && Number(companyId) > 0 ? Number(companyId) : -1;
  return { companyMemberships: { some: { companyId: id } } };
}
