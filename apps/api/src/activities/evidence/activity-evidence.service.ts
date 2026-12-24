import { VisibilidadService } from '../../common/visibilidad/visibilidad.service.js';
import { PLATFORM_SUPER_ADMIN_EMAILS } from '../../common/platform-accounts.js';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  HttpException,
  Logger,
  Optional,
} from '@nestjs/common';
import { Prisma, type ActivityEvidence } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { saveBase64Photo } from '../../common/file-upload.util';
import {
  rechazoActividadAprobada,
  rechazoActividadCancelada,
  rechazoActividadNoCumplida,
  rechazoEvidenciaAprobada,
  rechazoEvidenciaEnRevision,
  rechazoFotoEntradaYaGuardada,
  rechazoPasoIncorrecto,
} from './evidencia-mensajes';
import { ActivitiesService } from '../activities.service.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { NotificationHierarchyService } from '../../notifications/notification-hierarchy.service.js';
import { ActivityGeofenceService } from '../geofence/activity-geofence.service.js';
import { ActivitySessionsService } from '../sessions/activity-sessions.service.js';
import { abrirJornadaDeGuardia } from '../../attendance/entrada-guardia.js';
import { ActivityEvidenceFieldsService } from './activity-evidence-fields.service.js';
import { progresoDeCampos } from './evidence-fields.helpers.js';
import { claveVentanaAdjuntar, ventanaAdjuntarEntradaSalida } from './adjuntar-entrada-salida.js';
import {
  debeAutoAceptar,
  esCerrada,
  rangoPrioridad,
  RADIO_SITIO_M,
} from '../actividad-tiempos.js';
import { distanciaAlSitio, sitioDeActividad, type PrismaSitio } from '../sitio-actividad.js';
import { ACTIVITY_STATUS, normalizeActivityStatus } from '../activity-status.js';
import { esNoCumplida } from '../incumplimiento.js';
import { ReglasNuevasService } from '../../common/reglas-nuevas/reglas-nuevas.service.js';
import { archivoEnFila, candidataARepeticion, esRepeticion, type EnvioNuevo, type PasoRepetido } from './evidencia-repetida.js';
import { ChatService } from '../../chat/chat.service.js';
import { avisoEvidenciaPorRevisar, avisoRevision } from '../../chat/avisos-chat.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../../common/tenant/tenant-scope.js';
import {
  clampEvidencePhotoRequired,
  requiresServiceSheetPdf,
  nextEvidenceStep,
  puedeRegresarA,
  isPdfUrl,
  evidenceProgressPct,
  evidenceStepsForKind,
  fotosAlCerrarPaso,
  pasoCubiertoPorCotizacion,
  type EvidenceStep,
} from './evidence-flow.helpers.js';
import { MENSAJE_EVIDENCIA_COTIZACION, cotizacionYaEnviada } from '../../cotizaciones/actividad-de-cotizacion.js';
import { leerRevisores } from '../../me/revision-evidencias.js';
import { ETIQUETA_PRIORIDAD, etiquetaDe } from '../../common/excel/etiquetas.js';
import { generarReporteHistorialEvidencias, type FilaDeHistorial } from './reporte-historial-evidencias-pdf.js';
import fs from 'fs';
import path from 'path';
import { parseWorkDate, parseWorkDateEnd, workDayStart } from '../../common/time/workday.js';

import { esDeEscritorio, tipoDeActividad } from '../tipos-actividad.js';
import { faltantesDelFormulario } from '../formulario-por-tipo.js';

/** Lo que hace falta para saber si una actividad es de escritorio o de campo. */
const CAMPOS_LUGAR = {
  tipoClave: true, titulo: true, ticketType: true, ticketTypeCustom: true, projectId: true, clientId: true, clienteFinalId: true,
} as const;


type ActivityEvidenceStatus = EvidenceStep;

/** Largo de `entryPhotoUrl` / `exitPhotoUrl` en la base (VARCHAR(500)). */
const LARGO_MAX_URL_FOTO = 500;

/**
 * Coordenadas de una foto, vengan como número o como texto ("19.0414"): las apps y la
 * web mandan números, pero un cliente viejo o un reenvío en JSON pueden traer cadenas y
 * `Number.isFinite('19.04')` es `false`. Devuelve `null` si no es una lectura real.
 */
export function coordenadasDeFoto(
  latitude: unknown,
  longitude: unknown,
): { latitude: number; longitude: number } | null {
  const lat = latitude == null || latitude === '' ? NaN : Number(latitude);
  const lng = longitude == null || longitude === '' ? NaN : Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  // El (0,0) exacto es un teléfono sin permiso de ubicación, no un punto del golfo de Guinea.
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

/**
 * La columna guarda una **ruta**, nunca la imagen. Si llega un data URL (el controlador
 * no lo convirtió) se rechaza con un mensaje que se entiende, en vez de dejar que
 * Postgres tire `value too long for type character varying(500)` y el paso muera con un 500.
 */
export function urlDeFotoGuardable(photoUrl: unknown, paso: string): string {
  const url = typeof photoUrl === 'string' ? photoUrl.trim() : '';
  if (!url) {
    throw new BadRequestException(`No llegó la foto de ${paso}: vuelve a tomarla.`);
  }
  if (url.startsWith('data:') || url.includes(';base64,') || url.length > LARGO_MAX_URL_FOTO) {
    throw new BadRequestException(
      `No se pudo guardar la foto de ${paso}: la imagen no se subió correctamente, vuelve a tomarla.`,
    );
  }
  return url;
}

const EVIDENCE_STEP_ORDER: ActivityEvidenceStatus[] = [
  'ENTRY_PHOTO',
  'EVIDENCE_PHOTOS',
  'SERVICE_SHEET_PDF',
  'SERVICE_SHEET_DATA',
  'EXIT_PHOTO',
];

type PhotoGeo = { latitude: number; longitude: number; capturedAt: string | null };

/**
 * Ubicación por foto de evidencia enviada por el cliente: se alinea al número de fotos y
 * descarta coordenadas inválidas (null en su lugar). undefined si no mandó nada útil.
 */
function sanitizePhotoGeo(raw: unknown, count: number): Array<PhotoGeo | null> | undefined {
  if (!Array.isArray(raw) || count <= 0) return undefined;
  const out: Array<PhotoGeo | null> = [];
  for (let i = 0; i < count; i++) {
    const g = raw[i] as { latitude?: unknown; longitude?: unknown; capturedAt?: unknown } | null;
    const lat = Number(g?.latitude);
    const lng = Number(g?.longitude);
    const valid =
      g != null &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180 &&
      !(lat === 0 && lng === 0);
    out.push(
      valid
        ? {
            latitude: lat,
            longitude: lng,
            capturedAt: typeof g?.capturedAt === 'string' ? g.capturedAt.slice(0, 40) : null,
          }
        : null,
    );
  }
  return out.some(Boolean) ? out : undefined;
}

@Injectable()
export class ActivityEvidenceService {
  private readonly logger = new Logger(ActivityEvidenceService.name);

  constructor(
    private prisma: PrismaService,
    private activitiesService: ActivitiesService,
    private notificationHierarchy: NotificationHierarchyService,
    @Optional() private geofence?: ActivityGeofenceService,
    @Optional() private campos?: ActivityEvidenceFieldsService,
    @Optional() private sesiones?: ActivitySessionsService,
    @Optional() private chat?: ChatService,
    @Optional() private visibilidad?: VisibilidadService,
    /** Regla en aprendizaje `idempotencia_evidencia`. Opcional: sin ella todo se porta como siempre. */
    @Optional() private reglas?: ReglasNuevasService,
  ) {}

  /**
   * ¿Este envío es EXACTAMENTE lo que esta persona ya guardó en ese paso? Entonces, con la regla
   * `idempotencia_evidencia` activa, se responde con la fila ya guardada (como si hubiera funcionado) en vez de
   * rechazar: casi siempre es la cola sin conexión de la app o un doble toque. En aprendizaje solo se cuenta y todo
   * sigue rechazando como hoy.
   *
   * No hace NADA más: no reanuda el reloj, no escribe, no avisa ni cierra tiempos. Va antes de
   * `getOrCreateActivityEvidence` justamente por eso. Devuelve `null` (y el flujo de siempre decide) si:
   *  - no hay regla inyectada, o algo falla al revisar;
   *  - la actividad está aprobada, cancelada o «No cumplida», o la persona ya no está en ella;
   *  - la evidencia no existe, está APROBADA o devuelta a corregir (eso va por `resubmitStep`);
   *  - la persona no ha pasado de ese paso (primer envío, o regresó con volver-paso) o el contenido no es idéntico.
   * Solo mira la fila de quien manda (`userId`) y de su empresa: nunca la de otra persona.
   */
  private async respuestaSiYaGuardada(
    paso: PasoRepetido,
    p: { activityId: number; userId: number; companyId?: number | null; nuevo: EnvioNuevo },
  ): Promise<ActivityEvidence | null> {
    if (!this.reglas) return null;
    try {
      // Apagada no hace ni cuenta nada: ni siquiera se gastan consultas (el modo se guarda 30 s en memoria).
      if (typeof this.reglas.modo === 'function' && (await this.reglas.modo('idempotencia_evidencia')) === 'apagada') {
        return null;
      }
      const tenantId = requireCompanyId(p.companyId);
      const fila = await this.prisma.activityEvidence.findFirst({
        where: { activityId: p.activityId, userId: p.userId, ...companyWhere(tenantId) },
      });
      if (!fila || fila.reviewStatus === 'APPROVED' || fila.reviewStatus === 'REJECTED') return null;
      // Un primer envío normal termina aquí: sin leer archivos ni consultar nada más.
      if (!candidataARepeticion(paso, fila)) return null;

      const activity = await this.loadActivityForTenant(p.activityId, tenantId);
      if (activity.estatus === 'Aprobada' || /cancel/i.test(activity.estatus || '') || esNoCumplida(activity.estatus)) {
        return null;
      }
      // Quien pasó la actividad a otro compañero ya no sube nada (mismo candado que `getOrCreateActivityEvidence`).
      if (activity.responsableId !== p.userId) {
        const asignacion = await this.prisma.activityAssignee.findFirst({
          where: { activityId: p.activityId, userId: p.userId },
          select: { retiradoAt: true },
        });
        if (asignacion?.retiradoAt) return null;
      }

      const igual = await esRepeticion(paso, fila, p.nuevo);
      const decision = await this.reglas.decidir('idempotencia_evidencia', { companyId: tenantId, chocaria: igual });
      return igual && decision.aplicar ? fila : null;
    } catch (error) {
      // Un 403/404 (sin empresa, actividad de otra empresa) es lo esperado: el flujo de siempre responde lo mismo.
      if (!(error instanceof HttpException)) {
        this.logger.warn(`idempotencia_evidencia ${p.activityId}/${p.userId}/${paso}: ${String(error)}`);
      }
      return null;
    }
  }

  /**
   * ¿La evidencia de esta persona usa ese archivo? Lo pregunta el controlador antes de borrar uno que acaba de escribir
   * y no sirvió. Si no se puede saber, responde que sí (el archivo se queda: un sobrante es mejor que una foto perdida).
   */
  async archivoEnUso(
    activityId: number,
    userId: number,
    companyId: number | null | undefined,
    url: string,
  ): Promise<boolean> {
    try {
      const fila = await this.prisma.activityEvidence.findFirst({
        where: { activityId, userId, ...companyWhere(requireCompanyId(companyId)) },
      });
      return archivoEnFila(fila, url);
    } catch {
      return true;
    }
  }

  private async notifyEvidenceReadyForReview(
    activityId: number,
    submitterId?: number | null,
    /** Reenvío de lo que se le devolvió: el aviso lo dice para que la revisen de nuevo. */
    correccion = false,
  ) {
    try {
      const activity = await this.prisma.activity.findUnique({
        where: { id: activityId },
        include: { responsable: { select: { id: true, nombre: true, avatarUrl: true } } },
      });
      if (!activity?.responsable) return;
      // Autor real = quien subió la evidencia (antes se reportaba al responsable).
      const submitter = submitterId
        ? await this.prisma.user.findUnique({
            where: { id: submitterId },
            select: { id: true, nombre: true },
          })
        : null;
      // También revisan los encargados de la cadena (LEAD) y el jefe directo de quien la subió.
      const leads = await this.prisma.activityAssignee.findMany({
        where: { activityId, retiradoAt: null, rol: 'LEAD' },
        select: { userId: true },
      });
      const jefe = submitter
        ? await this.prisma.user.findUnique({ where: { id: submitter.id }, select: { managerId: true } })
        : null;
      // Quien revisa por encargo va en lugar de su jefe (`RevisorDeEvidencia`).
      const revisor = submitter
        ? (await leerRevisores(this.prisma as never, activity.companyId)).find((r) => r.userId === submitter.id)?.revisorId
        : undefined;
      const revisoresChat = [
        ...leads.map((l) => l.userId),
        ...(revisor ? [revisor] : jefe?.managerId ? [jefe.managerId] : []),
      ];
      await this.notificationHierarchy.notifyEvidenceSubmitted(
        submitter?.id ?? activity.responsableId,
        activityId,
        activity.titulo || '',
        submitter?.nombre || activity.responsable.nombre || 'Usuario',
        activity.anNumber,
        activity.responsableId,
        revisoresChat,
        correccion,
      );
      if (this.chat) {
        const texto = avisoEvidenciaPorRevisar(
          { id: activity.id, anNumber: activity.anNumber, titulo: activity.titulo || 'Actividad' },
          submitter?.nombre || activity.responsable.nombre || 'Usuario',
        );
        const de = submitter?.id ?? activity.responsableId;
        for (const para of new Set(revisoresChat)) {
          if (!para || para === de) continue;
          void this.chat.avisoDirecto(de, para, texto, activity.companyId).catch(() => undefined);
        }
      }
    } catch {
      /* no bloquear flujo de evidencias */
    }
  }

  private mapReviewStatus(reviewStatus: string | null | undefined) {
    if (reviewStatus === 'APPROVED') return 'Aprobada';
    if (reviewStatus === 'REJECTED') return 'Rechazada';
    return 'Pendiente';
  }

  private parseRejectedSteps(evidence: { rejectedSteps?: unknown; rejectedStep?: string | null }): string[] {
    if (Array.isArray(evidence.rejectedSteps) && evidence.rejectedSteps.length > 0) {
      return evidence.rejectedSteps.filter((step): step is string => typeof step === 'string');
    }
    if (evidence.rejectedStep) return [evidence.rejectedStep];
    return [];
  }

  private firstRejectedStep(steps: string[]): ActivityEvidenceStatus {
    const found = EVIDENCE_STEP_ORDER.find((step) => steps.includes(step));
    return (found || steps[0]) as ActivityEvidenceStatus;
  }

  private nextAfterCorrection(
    completedStep: string,
    remainingSteps: string[],
  ): Pick<
    {
      status: ActivityEvidenceStatus | 'COMPLETED';
      reviewStatus: string;
      rejectedSteps: string[] | null;
      rejectedStep: string | null;
    },
    'status' | 'reviewStatus' | 'rejectedSteps' | 'rejectedStep'
  > {
    if (remainingSteps.length === 0) {
      return {
        status: 'COMPLETED',
        reviewStatus: 'PENDING',
        rejectedSteps: null,
        rejectedStep: null,
      };
    }
    const next = this.firstRejectedStep(remainingSteps);
    return {
      status: next,
      reviewStatus: 'REJECTED',
      rejectedSteps: remainingSteps,
      rejectedStep: next,
    };
  }

  private clearEvidenceData() {
    return {
      entryPhotoUrl: null,
      entryLatitude: null,
      entryLongitude: null,
      entryPhotoUploadedAt: null,
      evidencePhotos: [],
      evidencePhotosUploadedAt: null,
      serviceSheetPdfUrl: null,
      serviceSheetUploadedAt: null,
      serviceSheetData: Prisma.DbNull,
      serviceSheetCompletedAt: null,
      exitPhotoUrl: null,
      exitLatitude: null,
      exitLongitude: null,
      exitPhotoUploadedAt: null,
      completedAt: null,
    };
  }

  private mapReviewComment(reviewStatus: string | null | undefined, reviewNotes?: string | null) {
    if (reviewStatus === 'APPROVED') {
      return reviewNotes || 'Evidencia aprobada por administración';
    }
    if (reviewStatus === 'REJECTED') {
      return reviewNotes || 'Evidencia desaprobada. Vuelva a adjuntar sus evidencias';
    }
    return 'Pendiente de revisión por administración';
  }

  private normalizeUploadUrl(url?: string | null) {
    if (!url) return '';
    if (url.startsWith('http')) return url;

    const sanitized = url
      .replace(/\\+/g, '/')
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/api(?=\/uploads\/)/i, '')
      .replace(/^\/?uploads\//i, '')
      .replace(/^\/+/, '');

    return `/uploads/${sanitized}`.replace(/\/uploads\/+/i, '/uploads/');
  }

  private hasPermission(user: { permissions?: string[]; isSuperAdmin?: boolean } | null | undefined, permission: string) {
    if (!user) return false;
    if (user.isSuperAdmin) return true;
    return Boolean(user.permissions?.includes(permission));
  }

  private async getAccessibleResponsibleIds(currentUser: {
    id: number;
    departmentId: number;
    permissions?: string[];
    isSuperAdmin?: boolean;
  }) {
    if (currentUser.isSuperAdmin) {
      const users = await this.prisma.user.findMany({
        where: {
          email: {
            notIn: [...PLATFORM_SUPER_ADMIN_EMAILS],
          },
        },
        select: { id: true },
      });
      return users.map((u) => u.id);
    }

      if (this.hasPermission(currentUser, PERMISSIONS.CONSOLE_ADMIN)) {
        const users = await this.prisma.user.findMany({
          where: {
            email: { notIn: [...PLATFORM_SUPER_ADMIN_EMAILS] },
          },
          select: { id: true },
        });
        return users.map((u) => u.id);
      }

    if (!this.hasPermission(currentUser, PERMISSIONS.EVIDENCES_REVIEW)) {
      return [currentUser.id];
    }

    const users = await this.prisma.user.findMany({
      where: {
        departmentId: currentUser.departmentId,
        role: {
          accesoEvidencias: true,
        },
      },
      select: { id: true },
    });

    return [currentUser.id, ...users.map((u) => u.id)];
  }

  private mapEvidenceHistoryRow(evidence: any) {
    const entryPhotoUrl = this.normalizeUploadUrl(evidence.entryPhotoUrl);
    const exitPhotoUrl = this.normalizeUploadUrl(evidence.exitPhotoUrl);
    const serviceSheetPdfUrl = this.normalizeUploadUrl(evidence.serviceSheetPdfUrl);
    const evidencePhotoUrls = (evidence.evidencePhotos || []).map((photoUrl: string) => this.normalizeUploadUrl(photoUrl));

    return {
      id: evidence.id,
      tipoEvidencia: 'Flujo de actividad',
      archivoUrl:
        serviceSheetPdfUrl ||
        exitPhotoUrl ||
        entryPhotoUrl ||
        evidencePhotoUrls[0] ||
        '',
      archivos: [
        ...(entryPhotoUrl ? [{ label: 'Entrada', type: 'image', url: entryPhotoUrl }] : []),
        ...evidencePhotoUrls.map((url: string, index: number) => ({
          label: `Evidencia ${index + 1}`,
          type: 'image',
          url,
        })),
        ...(serviceSheetPdfUrl ? [{ label: 'PDF', type: 'pdf', url: serviceSheetPdfUrl }] : []),
        ...(exitPhotoUrl ? [{ label: 'Salida', type: 'image', url: exitPhotoUrl }] : []),
      ],
      aprobada: evidence.reviewStatus === 'APPROVED',
      estatus: this.mapReviewStatus(evidence.reviewStatus),
      comentarios: this.mapReviewComment(evidence.reviewStatus, evidence.reviewNotes),
      observacionesRevision: evidence.reviewStatus === 'REJECTED' ? evidence.reviewNotes : null,
      calificacionEficiencia: null,
      fechaEvidencia: evidence.completedAt || evidence.updatedAt || evidence.createdAt,
      revisadoEn: evidence.reviewedAt,
      entryPhotoUrl,
      entryPhotoUploadedAt: evidence.entryPhotoUploadedAt,
      entryLatitude: evidence.entryLatitude != null ? Number(evidence.entryLatitude) : null,
      entryLongitude: evidence.entryLongitude != null ? Number(evidence.entryLongitude) : null,
      evidencePhotos: evidencePhotoUrls,
      evidencePhotosUploadedAt: evidence.evidencePhotosUploadedAt,
      serviceSheetPdfUrl,
      serviceSheetUploadedAt: evidence.serviceSheetUploadedAt,
      serviceSheetData: evidence.serviceSheetData,
      serviceSheetCompletedAt: evidence.serviceSheetCompletedAt,
      exitPhotoUrl,
      exitPhotoUploadedAt: evidence.exitPhotoUploadedAt,
      exitLatitude: evidence.exitLatitude != null ? Number(evidence.exitLatitude) : null,
      exitLongitude: evidence.exitLongitude != null ? Number(evidence.exitLongitude) : null,
      completedAt: evidence.completedAt,
      createdAt: evidence.createdAt,
      updatedAt: evidence.updatedAt,
      latitud:
        evidence.exitLatitude != null
          ? Number(evidence.exitLatitude)
          : evidence.entryLatitude != null
            ? Number(evidence.entryLatitude)
            : null,
      longitud:
        evidence.exitLongitude != null
          ? Number(evidence.exitLongitude)
          : evidence.entryLongitude != null
            ? Number(evidence.entryLongitude)
            : null,
      actividad: {
        id: evidence.activity.id,
        anNumber: evidence.activity.anNumber,
        titulo: evidence.activity.titulo,
        indicaciones: evidence.activity.indicaciones,
        branchName: evidence.activity.branchName,
        branchCity: evidence.activity.branchCity,
        branchState: evidence.activity.branchState,
        branchAddress: evidence.activity.branchAddress,
        creador: evidence.activity.creador,
        responsable: evidence.activity.responsable,
      },
      user: evidence.activity.responsable,
      aprobadoPor: evidence.reviewedBy,
    };
  }

  private ensureActorUserId(user: any): number {
    const id = Number(user?.id);
    if (!Number.isFinite(id) || id <= 0) {
      throw new BadRequestException('Usuario no autenticado');
    }
    return id;
  }

  private async loadActivityForTenant(activityId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const activity = await this.prisma.activity.findFirst({
      where: { id: activityId, ...companyWhere(tenantId) },
      select: {
        id: true,
        estatus: true,
        companyId: true,
        workType: true,
        coreKind: true,
        evidencePhotoRequired: true,
        responsableId: true,
        indicaciones: true,
        cotizacionId: true,
        ...CAMPOS_LUGAR,
      },
    });
    assertCompanyAccess(activity, tenantId, 'Actividad');
    return activity!;
  }

  /**
   * Actividad de cotización (Adam, 18-12-2026: «la evidencia de esa actividad debe de ser hacer la cotización y
   * enviársela al cliente»): si su cotización ya salió, el paso de hoja queda cubierto con ella; si no, null.
   */
  private async hojaCubiertaPorCotizacion(activity: { coreKind?: string | null; cotizacionId?: number | null }) {
    if (!activity.cotizacionId || !pasoCubiertoPorCotizacion(activity.coreKind)) return null;
    const c = await this.prisma.cotizacion.findUnique({
      where: { id: activity.cotizacionId },
      select: { id: true, quoteNumber: true, status: true, sentAt: true },
    });
    if (!c || !cotizacionYaEnviada(c.status)) return null;
    return {
      serviceSheetData: { tipo: 'cotizacion', cotizacionId: c.id, folio: c.quoteNumber, enviadaAt: c.sentAt ?? new Date() } as Prisma.InputJsonValue,
      serviceSheetCompletedAt: new Date(),
      status: 'EXIT_PHOTO' as const,
    };
  }

  /**
   * Obtener o crear el registro de evidencias de una actividad (por usuario)
   */
  async getOrCreateActivityEvidence(activityId: number, userId: number, companyId?: number | null) {
    const activity = await this.loadActivityForTenant(activityId, companyId);

    if (activity.estatus === 'Aprobada') {
      throw new ForbiddenException(rechazoActividadAprobada());
    }
    if (/cancel/i.test(activity.estatus || '')) {
      throw new ForbiddenException(rechazoActividadCancelada());
    }
    if (esNoCumplida(activity.estatus)) {
      throw new ForbiddenException(rechazoActividadNoCumplida());
    }

    // Quien pasó la actividad a otro compañero ya no sube evidencia: su avance quedó guardado.
    if (activity.responsableId !== userId) {
      const fila = await this.prisma.activityAssignee.findFirst({
        where: { activityId, userId },
        select: { retiradoAt: true },
      });
      if (fila?.retiradoAt) {
        throw new ForbiddenException(
          'Ya no estás en esta actividad: se la pasaron a otro compañero y tu avance quedó guardado.',
        );
      }
    }

    let evidence = await this.prisma.activityEvidence.findFirst({
      where: { activityId, userId, ...companyWhere(activity.companyId) },
    });

    if (evidence?.reviewStatus === 'APPROVED') {
      throw new ForbiddenException(rechazoEvidenciaAprobada());
    }

    if (evidence?.status === 'COMPLETED' && evidence?.reviewStatus !== 'REJECTED') {
      throw new ForbiddenException(rechazoEvidenciaEnRevision());
    }

    if (!evidence) {
      // Solo sube evidencia quien está en la actividad (auditoría 19-12): antes cualquiera de la empresa podía
      // empezar la actividad de otro con su foto.
      if (Number(activity.responsableId) !== Number(userId)) {
        const esta = await this.prisma.activityAssignee.findFirst({ where: { activityId, userId, retiradoAt: null }, select: { id: true } });
        if (!esta) throw new ForbiddenException('No estás asignado a esta actividad.');
      }
      // En despacho, el LEAD solo reparte: la evidencia la sube quien la ejecuta.
      const reparte = await this.prisma.activityAssignee.findFirst({
        where: {
          activityId,
          userId,
          retiradoAt: null,
          rol: 'LEAD',
          activity: { assignmentCharge: 'despacho' },
        },
        select: { id: true },
      });
      if (reparte) {
        throw new ForbiddenException(
          'En despacho solo repartes la actividad: la evidencia la sube quien la ejecuta',
        );
      }
      evidence = await this.prisma.activityEvidence.create({
        data: {
          activityId,
          userId,
          companyId: activity.companyId,
          status: 'ENTRY_PHOTO',
        },
      });
    }

    // Las apps publicadas no tienen «Reanudar»: tocar la evidencia de una actividad ya
    // iniciada y con el reloj detenido la reanuda sola (sesiones de trabajo).
    await this.sesiones?.asegurarAbierta({ activityId, userId, companyId: activity.companyId });

    return evidence;
  }

  /**
   * Sesiones de trabajo: reanuda el reloj de la persona si lo tenía detenido (para los
   * pasos que no pasan por `getOrCreateActivityEvidence`, como la foto de un campo).
   */
  async reanudarSesion(activityId: number, userId: number, companyId?: number | null): Promise<void> {
    await this.sesiones?.asegurarAbierta({ activityId, userId, companyId });
  }

  /**
   * Quienes deben subir evidencia: assignees activos + responsable.
   * En despacho, quien reparte (LEAD, incluido el responsable) no ejecuta: no se le exige evidencia.
   */
  private async requiredExecutorIds(activityId: number): Promise<number[]> {
    const activity = await this.prisma.activity.findUnique({
      where: { id: activityId },
      select: { responsableId: true, assignmentCharge: true },
    });
    if (!activity) return [];
    const assignees = await this.prisma.activityAssignee.findMany({
      where: { activityId, retiradoAt: null },
      select: { userId: true, rol: true },
    });
    const reparten = new Set<number>(
      activity.assignmentCharge === 'despacho'
        ? [activity.responsableId, ...assignees.filter((a) => a.rol === 'LEAD').map((a) => a.userId)]
        : [],
    );
    return Array.from(
      new Set([...assignees.map((a) => a.userId), activity.responsableId].filter(Boolean)),
    ).filter((id) => !reparten.has(id));
  }

  /**
   * Cuando todo el equipo completó su evidencia la actividad pasa a Por Validar (antes se cerraba sola).
   * Queda 100 % finalizada al aprobarse: ver finalizeIfAllApproved.
   */
  private async maybeFinalizeActivity(
    activityId: number,
    companyId?: number | null,
    lastUserId?: number | null,
  ) {
    const activity = await this.loadActivityForTenant(activityId, companyId);
    const meta = await this.prisma.activity.findUnique({
      where: { id: activityId },
      select: { titulo: true, anNumber: true },
    });
    const requiredUserIds = await this.requiredExecutorIds(activityId);
    if (requiredUserIds.length === 0) return;

    const completed = await this.prisma.activityEvidence.findMany({
      where: {
        activityId,
        userId: { in: requiredUserIds },
        status: 'COMPLETED',
        ...companyWhere(activity.companyId),
      },
      select: { userId: true },
    });
    const completedIds = new Set(completed.map((e) => e.userId));
    if (!requiredUserIds.every((id) => completedIds.has(id))) return;

    // Todo el equipo terminó: queda Por Validar hasta que un superior la apruebe.
    await this.prisma.activity.update({
      where: { id: activityId },
      data: { estatus: 'Por Validar' },
    });

    // Luis (responsable) y Christian se enteran de que ya pueden revisarla.
    void this.notificationHierarchy.notifyActivityAutoCompleted(
      activityId,
      // El aviso nombra la actividad por su título, nunca por el folio.
      meta?.titulo || '',
      activity.responsableId,
      lastUserId ?? null,
    );
  }

  /**
   * Guardar foto de entrada
   */
  /** ¿La actividad es de escritorio? (su tipo; ver `tipos-actividad.ts`). */
  private async esDeEscritorioPorId(activityId: number): Promise<boolean> {
    const act = await this.prisma.activity.findFirst({
      where: { id: activityId },
      select: { tipoClave: true, coreKind: true, ticketType: true, ticketTypeCustom: true, titulo: true, projectId: true, clientId: true, clienteFinalId: true },
    });
    return Boolean(act && esDeEscritorio(act));
  }

  async saveEntryPhoto(
    activityId: number,
    userId: number,
    photoUrl: string,
    latitude: number,
    longitude: number,
    companyId?: number | null,
    /** Por qué la empieza antes que otra de más prioridad (opcional; no bloquea). */
    justificacionOrden?: string | null,
    /**
     * El teléfono marcó como simulada la ubicación de esta foto. No bloquea —de aquí sale
     * el tiempo productivo, no la nómina— pero queda escrito: sin la columna, una obra
     * entera «hecha» con GPS falso se ve idéntica a una real.
     */
    mockLocation?: boolean | null,
  ) {
    // Auditoría 19-12: el trabajo de escritorio empieza con un botón, sin foto ni GPS. En campo la foto sigue.
    const sinFoto = !String(photoUrl ?? '').trim();
    if (sinFoto && !(await this.esDeEscritorioPorId(activityId))) {
      throw new BadRequestException('No llegó la foto de entrada: vuelve a tomarla.');
    }
    // El segundo envío idéntico de lo ya guardado responde con la fila (regla activa): antes de tocar nada.
    const previa = sinFoto ? null : await this.respuestaSiYaGuardada('entrada', { activityId, userId, companyId, nuevo: { photoUrl } });
    if (previa) return previa;

    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);

    if (evidence.status !== 'ENTRY_PHOTO') {
      // Doble toque en «Empezar»: ya empezó, se responde lo guardado.
      if (sinFoto) return evidence;
      throw new BadRequestException(rechazoFotoEntradaYaGuardada(evidence.status));
    }

    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        entryPhotoUrl: sinFoto ? null : photoUrl,
        entryLatitude: Number.isFinite(Number(latitude)) && latitude != null ? latitude : null,
        entryLongitude: Number.isFinite(Number(longitude)) && longitude != null ? longitude : null,
        entryPhotoUploadedAt: new Date(),
        entryMockLocation: typeof mockLocation === 'boolean' ? mockLocation : null,
        status: 'EVIDENCE_PHOTOS',
      },
    });
    // La foto de entrada es el inicio real: acepta sola, pone «En Proceso» y mide el sitio.
    await this.registrarInicioReal({
      activityId,
      userId,
      at: updated.entryPhotoUploadedAt ?? new Date(),
      latitude,
      longitude,
      justificacionOrden,
    });
    await this.entradaDeGuardia({
      activityId,
      userId,
      companyId: updated.companyId,
      at: updated.entryPhotoUploadedAt ?? new Date(),
      latitude,
      longitude,
      photoUrl,
    });
    this.avisarAvance({ activityId, actorId: userId, paso: 'inicio', at: updated.entryPhotoUploadedAt ?? undefined });
    return updated;
  }

  /**
   * Con guardia de fin de semana, iniciar su primer servicio o tarea del día es también su
   * entrada: misma hora, misma ubicación y misma foto. Sus jefes se enteran como de
   * cualquier entrada. Nunca tumba la foto de entrada.
   */
  private async entradaDeGuardia(p: {
    activityId: number;
    userId: number;
    companyId: number;
    at: Date;
    latitude: number;
    longitude: number;
    photoUrl: string;
  }) {
    const entrada = await abrirJornadaDeGuardia(this.prisma, p);
    if (!entrada.creada) return;
    try {
      await this.notificationHierarchy.notifyAttendanceChange(
        p.userId,
        'ATTENDANCE_CHECKIN',
        entrada.nombre || 'Usuario',
        entrada.deviceInfo,
        p.at,
      );
    } catch (error) {
      this.logger.warn(`entradaDeGuardia ${p.activityId}/${p.userId}: ${String(error)}`);
    }
  }

  /**
   * Inicio real de una persona en una actividad (sección B del contrato):
   * acepta sola si nadie había aceptado (las apps publicadas no tienen el botón),
   * guarda `inicioRealAt`, pasa la actividad de «Pendiente» a «En Proceso»,
   * mide la distancia al sitio del cliente y marca si se saltó el orden de prioridad.
   *
   * Nada de esto bloquea: si algo falla, la foto de entrada ya quedó guardada.
   */
  private async registrarInicioReal(params: {
    activityId: number;
    userId: number;
    at: Date;
    latitude: number;
    longitude: number;
    justificacionOrden?: string | null;
  }) {
    const { activityId, userId, at } = params;
    try {
      const activity = await this.prisma.activity.findUnique({
        where: { id: activityId },
        select: {
          id: true,
          companyId: true,
          estatus: true,
          prioridad: true,
          fechaInicio: true,
          clientId: true,
          branchName: true,
          branchNumber: true,
        },
      });
      if (!activity) return;

      const fila = await this.prisma.activityAssignee.findFirst({
        where: { activityId, userId },
        select: { id: true, aceptadaAt: true, inicioRealAt: true },
      });

      const sitio = await sitioDeActividad(this.prisma as unknown as PrismaSitio, activity);
      const distancia = distanciaAlSitio(sitio, params.latitude, params.longitude);
      const salto = await this.otraDeMasPrioridadSinTerminar(activity, userId, at);
      const justificacion =
        typeof params.justificacionOrden === 'string' && params.justificacionOrden.trim()
          ? params.justificacionOrden.trim().slice(0, 500)
          : null;

      if (fila) {
        await this.prisma.activityAssignee.update({
          where: { id: fila.id },
          data: {
            // Empezar el trabajo vale como aceptación (app 1.0.2 no tiene el botón).
            ...(debeAutoAceptar(fila) ? { aceptadaAt: at, rechazadaAt: null, motivoRechazo: null } : {}),
            ...(fila.inicioRealAt ? {} : { inicioRealAt: at }),
            ...(distancia != null ? { distanciaSitioInicioM: distancia } : {}),
            ...(salto ? { saltoPrioridad: true } : {}),
            ...(justificacion ? { justificacionOrden: justificacion } : {}),
          },
        });
      }
      // El inicio real abre su sesión de trabajo: de las sesiones sale el tiempo real.
      await this.sesiones?.abrir({ activityId, userId, at, companyId: activity.companyId });

      // «Pendiente» → «En Proceso» en cuanto alguien la empieza (el resto de estatus no se toca).
      if (/^pendiente/i.test(activity.estatus || '')) {
        await this.prisma.activity.update({
          where: { id: activityId },
          data: {
            estatus: 'En Proceso',
            ...(activity.fechaInicio ? {} : { fechaInicio: at }),
          },
        });
      }

      const lejos = distancia != null && distancia > RADIO_SITIO_M;
      if (lejos || salto) {
        void Promise.resolve(
          this.notificationHierarchy.notifyActivityStartFlagged({
            activityId,
            userId,
            distanciaSitioM: lejos ? distancia : null,
            saltoPrioridad: salto,
            justificacion,
          }),
        ).catch(() => undefined);
      }
    } catch (error) {
      // El inicio real es registro, no requisito: nunca tumba la foto de entrada.
      this.logger.warn(`registrarInicioReal ${activityId}/${userId}: ${String(error)}`);
    }
  }

  /**
   * ¿Tiene ese mismo día otra actividad de más prioridad sin terminar?
   * No se bloquea nada: solo se marca `saltoPrioridad` y se avisa a los jefes.
   */
  private async otraDeMasPrioridadSinTerminar(
    activity: { id: number; prioridad: string | null },
    userId: number,
    at: Date,
  ): Promise<boolean> {
    // El día de la empresa, no el del servidor (hora universal): si no, a partir de las 6 de la
    // tarde «ese mismo día» ya era mañana y el aviso comparaba contra el día equivocado.
    const inicioDia = workDayStart(at);
    const finDia = new Date(inicioDia.getTime() + 24 * 60 * 60 * 1000);
    const rangoActual = rangoPrioridad(activity.prioridad);
    if (rangoActual === 0) return false;

    const otras = await this.prisma.activityAssignee.findMany({
      where: {
        userId,
        retiradoAt: null,
        activityId: { not: activity.id },
        finRealAt: null,
        activity: {
          deletedAt: null,
          OR: [
            { fechaInicio: { gte: inicioDia, lt: finDia } },
            { fechaInicio: null, fechaAsignacion: { gte: inicioDia, lt: finDia } },
          ],
        },
      },
      select: { activity: { select: { prioridad: true, estatus: true } } },
      take: 50,
    });
    return otras.some(
      (o) => !esCerrada(o.activity.estatus) && rangoPrioridad(o.activity.prioridad) < rangoActual,
    );
  }

  /** Avance en campo para responsable, encargados y jefes; un fallo del aviso nunca rompe el guardado. */
  private avisarAvance(params: Parameters<NotificationHierarchyService['notifyActivityProgress']>[0]) {
    try {
      void Promise.resolve(this.notificationHierarchy.notifyActivityProgress(params)).catch(() => undefined);
    } catch {
      /* sin aviso */
    }
  }

  /**
   * Guardar fotos de evidencia (N fotos según evidencePhotoRequired)
   */
  async saveEvidencePhotos(
    activityId: number,
    userId: number,
    photoUrls: string[],
    companyId?: number | null,
    /** Ubicación donde se tomó cada foto (opcional; clientes viejos no la mandan). */
    photoGeo?: unknown,
  ) {
    const previa = await this.respuestaSiYaGuardada('fotos', { activityId, userId, companyId, nuevo: { photoUrls } });
    if (previa) return previa;

    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);
    const activity = await this.loadActivityForTenant(activityId, companyId);
    const isInventoryFlow = activity?.workType === 'PREVENTIVE_INVENTORY';
    const required = clampEvidencePhotoRequired(activity.evidencePhotoRequired);

    if (evidence.status !== 'EVIDENCE_PHOTOS') {
      throw new BadRequestException(rechazoPasoIncorrecto('EVIDENCE_PHOTOS', evidence.status));
    }

    // Con campos definidos, lo que se exige son los huecos que pidió quien asignó
    // («Cámara 1 antes», «Rack después»), no un número de fotos sueltas. Las libres
    // quedan como extra opcional. Sin campos, todo sigue como antes.
    const campos = await this.camposDeActividad(activityId, activity.companyId);
    const porCampos = progresoDeCampos(campos);

    // Cerrar el paso no borra lo que ya se guardó foto por foto (ver `fotosAlCerrarPaso`).
    const cierre = fotosAlCerrarPaso(evidence.evidencePhotos, photoUrls);
    const fotos = cierre.fotos;

    if (porCampos.requeridas > 0) {
      if (!porCampos.completo) {
        throw new BadRequestException(
          `Falta documentar: ${porCampos.faltantes.slice(0, 6).join(', ')}` +
            (porCampos.faltantes.length > 6 ? ` y ${porCampos.faltantes.length - 6} más` : ''),
        );
      }
    } else if (isInventoryFlow) {
      if (fotos.length < 1) {
        throw new BadRequestException('Para mantenimiento e inventario se requiere al menos 1 evidencia visual');
      }
    } else if (esDeEscritorio(activity)) {
      // De escritorio (Adam, 18-12-2026): basta un archivo o una foto de lo hecho.
      if (fotos.length + (await this.archivosDeActividad(activityId, activity.companyId)) < 1) {
        throw new BadRequestException('Adjunta el archivo de lo que hiciste (PDF, Excel, Word) o una foto.');
      }
    } else if (fotos.length < required) {
      // Al menos las requeridas: mandar de más no debe bloquear el paso.
      throw new BadRequestException(`Se requieren al menos ${required} fotos de evidencia`);
    }

    // Si se conservan las guardadas, su ubicación también: la que llega no está alineada con ellas.
    const geo = cierre.conservaGuardadas ? undefined : sanitizePhotoGeo(photoGeo, fotos.length);
    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        evidencePhotos: fotos,
        evidencePhotosUploadedAt: new Date(),
        ...(geo ? { evidencePhotosGeo: geo } : {}),
        status: nextEvidenceStep('EVIDENCE_PHOTOS', activity.coreKind),
        // La cotización ya se envió: su paso de hoja está hecho y sigue la foto de salida.
        ...((await this.hojaCubiertaPorCotizacion(activity)) ?? {}),
      },
    });
    this.avisarAvance({ activityId, actorId: userId, paso: 'evidencias', fotos: fotos.length });
    return updated;
  }

  /**
   * Agregar UNA foto de evidencia libre en cuanto se toma, sin cerrar el paso. Mismo espíritu que
   * las fotos por campo: cada una se manda de inmediato, así nada se pierde si la persona sale de
   * la pantalla (o la app muere en segundo plano) antes de tocar «enviar». El envío final
   * (`saveEvidencePhotos`) sigue siendo el que valida el mínimo y avanza el paso.
   */
  async addEvidencePhoto(
    activityId: number,
    userId: number,
    photoUrl: string,
    geo: { latitude?: unknown; longitude?: unknown; capturedAt?: unknown } | null | undefined,
    companyId?: number | null,
  ) {
    if (!photoUrl) {
      throw new BadRequestException('Falta la foto.');
    }
    // El doble toque con los mismos bytes no suma otra foto a la lista: responde la fila tal cual (regla activa).
    const previa = await this.respuestaSiYaGuardada('borrador', { activityId, userId, companyId, nuevo: { photoUrl } });
    if (previa) return previa;

    // getOrCreate fuera de la transacción (puede crear fila); el append sí va
    // serializado: dos fotos a la vez no pueden leer la misma lista y pisarse.
    const seeded = await this.getOrCreateActivityEvidence(activityId, userId, companyId);
    if (seeded.status !== 'EVIDENCE_PHOTOS') {
      throw new BadRequestException(rechazoPasoIncorrecto('EVIDENCE_PHOTOS', seeded.status));
    }

    const punto = sanitizePhotoGeo([geo ?? null], 1)?.[0] ?? null;

    return this.prisma.$transaction(async (tx) => {
      // Relee dentro de la tx para no perder una foto que acaba de entrar.
      const evidence = await tx.activityEvidence.findFirst({
        where: { id: seeded.id },
      });
      if (!evidence || evidence.status !== 'EVIDENCE_PHOTOS') {
        throw new BadRequestException(rechazoPasoIncorrecto('EVIDENCE_PHOTOS', evidence?.status));
      }

      const actuales = evidence.evidencePhotos || [];
      // Reenvío offline de la misma foto: no duplicar.
      if (actuales.includes(photoUrl)) {
        return evidence;
      }

      const photos = [...actuales, photoUrl];
      const existingGeo: Array<PhotoGeo | null> = Array.isArray(evidence.evidencePhotosGeo)
        ? [...(evidence.evidencePhotosGeo as Array<PhotoGeo | null>)]
        : [];
      while (existingGeo.length < photos.length - 1) existingGeo.push(null);
      existingGeo.push(punto);

      return tx.activityEvidence.update({
        where: { id: evidence.id },
        data: {
          evidencePhotos: photos,
          evidencePhotosGeo: existingGeo.some(Boolean)
            ? (existingGeo as Prisma.InputJsonValue)
            : Prisma.DbNull,
        },
      });
    });
  }

  /**
   * Guardar hoja de servicio PDF
   */
  async saveServiceSheetPdf(
    activityId: number,
    userId: number,
    pdfUrl: string,
    companyId?: number | null,
  ) {
    const previa = await this.respuestaSiYaGuardada('hoja_pdf', { activityId, userId, companyId, nuevo: { pdfUrl } });
    if (previa) return previa;

    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);
    const activity = await this.loadActivityForTenant(activityId, companyId);

    if (evidence.status !== 'SERVICE_SHEET_PDF') {
      throw new BadRequestException(rechazoPasoIncorrecto('SERVICE_SHEET_PDF', evidence.status));
    }

    if (!isPdfUrl(pdfUrl)) {
      throw new BadRequestException('La hoja de servicio debe ser un PDF');
    }

    if (!requiresServiceSheetPdf(activity.coreKind)) {
      throw new BadRequestException('Este tipo de actividad no requiere hoja de servicio PDF');
    }

    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        serviceSheetPdfUrl: pdfUrl,
        serviceSheetUploadedAt: new Date(),
        status: nextEvidenceStep('SERVICE_SHEET_PDF', activity.coreKind),
      },
    });
    this.avisarAvance({ activityId, actorId: userId, paso: 'hoja' });
    return updated;
  }

  /**
   * Completar plantilla de hoja de servicio interna
   */
  async completeServiceSheetForm(
    activityId: number,
    userId: number,
    data: any,
    companyId?: number | null,
  ) {
    const previa = await this.respuestaSiYaGuardada('formulario', { activityId, userId, companyId, nuevo: { data } });
    if (previa) return previa;

    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);
    const activity = await this.loadActivityForTenant(activityId, companyId);

    if (evidence.status !== 'SERVICE_SHEET_DATA') {
      throw new BadRequestException(rechazoPasoIncorrecto('SERVICE_SHEET_DATA', evidence.status));
    }
    if (activity.cotizacionId && pasoCubiertoPorCotizacion(activity.coreKind)) {
      // Actividad de cotización: la hoja ES la cotización enviada, no un formulario.
      const cubierta = await this.hojaCubiertaPorCotizacion(activity);
      if (!cubierta) throw new BadRequestException(MENSAJE_EVIDENCIA_COTIZACION);
      const hecha = await this.prisma.activityEvidence.update({ where: { id: evidence.id }, data: cubierta });
      this.avisarAvance({ activityId, actorId: userId, paso: 'formulario' });
      return hecha;
    }

    const faltan = faltantesDelFormulario(tipoDeActividad(activity).clave, data);
    if (faltan.length) {
      throw new BadRequestException(`Falta llenar: ${faltan.join(', ')}.`);
    }

    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        serviceSheetData: data,
        serviceSheetCompletedAt: new Date(),
        status: nextEvidenceStep('SERVICE_SHEET_DATA', activity.coreKind),
      },
    });
    this.avisarAvance({ activityId, actorId: userId, paso: 'formulario' });
    return updated;
  }

  /** Regresar a un paso ya pasado (se le olvidó una foto, o la quiere repetir). Nada se borra. */
  async regresarDePaso(activityId: number, userId: number, destino: string, companyId?: number | null) {
    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);
    const activity = await this.loadActivityForTenant(activityId, companyId);
    if (evidence.reviewStatus === 'REJECTED') {
      throw new BadRequestException('Estás corrigiendo lo que te devolvieron: corrige ese paso');
    }
    if (!puedeRegresarA(activity.coreKind, evidence.status, destino)) {
      throw new BadRequestException('No se puede regresar a ese paso');
    }
    return this.prisma.activityEvidence.update({ where: { id: evidence.id }, data: { status: destino } as any });
  }

  /**
   * Guardar foto de salida
   */
  async saveExitPhoto(
    activityId: number,
    userId: number,
    photoUrl: string,
    latitude: number,
    longitude: number,
    companyId?: number | null,
    /** Igual que en la foto de entrada: se guarda marcada, no se bloquea. */
    mockLocation?: boolean | null,
  ) {
    const sinFoto = !String(photoUrl ?? '').trim();
    const deEscritorio = sinFoto || !coordenadasDeFoto(latitude, longitude) ? await this.esDeEscritorioPorId(activityId) : false;
    if (sinFoto && !deEscritorio) {
      throw new BadRequestException('No llegó la foto de salida: vuelve a tomarla.');
    }
    const previa = sinFoto ? null : await this.respuestaSiYaGuardada('salida', { activityId, userId, companyId, nuevo: { photoUrl } });
    if (previa) return previa;

    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);

    if (sinFoto && evidence.status === 'COMPLETED') return evidence;
    if (evidence.status !== 'EXIT_PHOTO') {
      throw new BadRequestException(rechazoPasoIncorrecto('EXIT_PHOTO', evidence.status));
    }

    const punto = coordenadasDeFoto(latitude, longitude);
    if (!punto) {
      // Auditoría 19-12: el trabajo de escritorio (cotizar, documentar, dar seguimiento por teléfono) cierra sin GPS;
      // en campo la ubicación sigue siendo obligatoria.
      if (!deEscritorio) {
        throw new BadRequestException('La ubicación GPS es obligatoria para la foto de salida');
      }
    }
    const urlFoto = sinFoto ? null : urlDeFotoGuardable(photoUrl, 'salida');
    // Geocerca: según el tipo de actividad, la salida solo se registra dentro del radio de donde inició.
    if (punto) await this.geofence?.validarSalida(activityId, userId, punto.latitude, punto.longitude);

    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        exitPhotoUrl: urlFoto,
        exitLatitude: punto?.latitude ?? null,
        exitLongitude: punto?.longitude ?? null,
        exitPhotoUploadedAt: new Date(),
        exitMockLocation: typeof mockLocation === 'boolean' ? mockLocation : null,
        status: 'COMPLETED',
        completedAt: new Date(),
      },
    });

    // La foto de salida cierra el tiempo real de esa persona (y sus horas reales).
    await this.registrarFinReal(activityId, userId, updated.exitPhotoUploadedAt ?? new Date());
    await this.sesiones?.terminar({
      activityId,
      userId,
      at: updated.exitPhotoUploadedAt ?? new Date(),
      companyId: updated.companyId ?? companyId ?? null,
    });

    await this.maybeFinalizeActivity(activityId, companyId, updated.userId);
    void this.notifyEvidenceReadyForReview(activityId, updated.userId);

    return updated;
  }

  /**
   * Fin real de una persona: la foto de salida cierra su tiempo y deja las horas
   * reales calculadas (útiles para el costo del servicio). Nunca bloquea la foto.
   */
  private async registrarFinReal(activityId: number, userId: number, at: Date) {
    try {
      const fila = await this.prisma.activityAssignee.findFirst({
        where: { activityId, userId },
        select: { id: true, inicioRealAt: true, finRealAt: true, horasReales: true },
      });
      if (!fila || fila.finRealAt) return;
      const minutos = fila.inicioRealAt
        ? Math.max(0, Math.round((at.getTime() - fila.inicioRealAt.getTime()) / 60_000))
        : null;
      await this.prisma.activityAssignee.update({
        where: { id: fila.id },
        data: {
          finRealAt: at,
          ...(minutos != null && fila.horasReales == null
            ? { horasReales: Math.round((minutos / 60) * 100) / 100 }
            : {}),
        },
      });
    } catch (error) {
      this.logger.warn(`registrarFinReal ${activityId}/${userId}: ${String(error)}`);
    }
  }

  /**
   * Obtener evidencias de una actividad (del usuario actor)
   */
  async getActivityEvidence(
    activityId: number,
    requester?: { id: number; permissions?: string[]; isSuperAdmin?: boolean },
    companyId?: number | null,
  ) {
    const userId = this.ensureActorUserId(requester);
    const evidence = await this.prisma.activityEvidence.findFirst({
      where: { activityId, userId, ...companyWhere(companyId ?? null) },
      include: {
        activity: {
          select: {
            id: true,
            indicaciones: true,
            coreKind: true,
            evidencePhotoRequired: true,
            responsableId: true,
            companyId: true,
            estatus: true,
            ...CAMPOS_LUGAR,
            assignees: {
              where: { userId, retiradoAt: null },
              select: { userId: true, indicaciones: true, rol: true },
            },
          },
        },
      },
    });

    if (!evidence) {
      throw new NotFoundException('Evidencias no encontradas');
    }

    assertCompanyAccess(evidence, companyId, 'Evidencia');

    const isOwner = evidence.userId === userId;
    const isResponsible = evidence.activity.responsableId === userId;
    const canReview =
      Boolean(requester?.isSuperAdmin) ||
      this.hasPermission(requester, PERMISSIONS.CONSOLE_ADMIN) ||
      this.hasPermission(requester, PERMISSIONS.EVIDENCES_REVIEW);
    if (!isOwner && !isResponsible && !canReview) {
      throw new ForbiddenException('No tienes acceso a las evidencias de esta actividad');
    }

    const coreKind = evidence.activity.coreKind;
    // Qué hay que documentar en esta actividad. Sin campos, `campos: []` y la persona
    // ve el flujo de siempre: N fotos libres.
    const campos = await this.camposDeActividad(activityId, evidence.activity.companyId);
    const ventanaAdjuntar = await this.leerVentanaAdjuntar(activityId, evidence.activity.companyId);
    return {
      ...evidence,
      assigneeIndicaciones: evidence.activity.assignees[0]?.indicaciones ?? null,
      stepsForKind: evidenceStepsForKind(coreKind),
      progressPct: evidenceProgressPct(evidence.status, coreKind),
      campos,
      camposProgreso: progresoDeCampos(campos),
      avancesAnteriores: await this.previousProgress(activityId, evidence.userId),
      allowAttach: ventanaAdjuntar.abierta,
      allowAttachUntil: ventanaAdjuntar.hasta ? ventanaAdjuntar.hasta.toISOString() : null,
      // De escritorio: la evidencia puede ser un archivo; en campo, solo fotos (Adam, 18-12-2026).
      deEscritorio: esDeEscritorio(evidence.activity),
      // Campos del paso «Formulario» según el tipo (auditoría 19-12); web y apps los pintan tal cual.
      formulario: tipoDeActividad(evidence.activity).formulario,
      tipoClave: tipoDeActividad(evidence.activity).clave,
      archivos: await this.archivosDeActividad(activityId, evidence.activity.companyId),
    };
  }

  /** Archivos (PDF, Excel, Word…) adjuntos a la actividad. Nunca tumba el flujo. */
  private async archivosDeActividad(activityId: number, companyId: number): Promise<number> {
    try {
      return await this.prisma.activityAttachment.count({ where: { activityId, deletedAt: null, ...companyWhere(companyId) } });
    } catch {
      return 0;
    }
  }

  /**
   * Excepción puntual (Adam, por WhatsApp) a que la entrada/salida solo se tomen con cámara en
   * vivo: una actividad con la excepción abierta puede adjuntar esas dos en vez de tomarlas. Se
   * guarda como `system_settings` con vencimiento — se cierra sola, no hay que acordarse de
   * quitarla.
   */
  private async leerVentanaAdjuntar(activityId: number, companyId: number | null) {
    try {
      const fila = await this.prisma.systemSetting.findFirst({
        where: { key: claveVentanaAdjuntar(activityId), ...(companyId != null ? companyWhere(companyId) : {}) },
        select: { value: true },
      });
      return ventanaAdjuntarEntradaSalida(fila?.value, new Date());
    } catch {
      return { abierta: false, hasta: null };
    }
  }

  /**
   * Campos de evidencia de la actividad. Nunca tumba el flujo: si algo falla se
   * devuelve vacío y la persona sigue con las fotos libres de siempre.
   */
  private async camposDeActividad(activityId: number, companyId: number) {
    if (!this.campos) return [];
    try {
      return await this.campos.listarCamposDeActividad(activityId, companyId);
    } catch (error) {
      this.logger.warn(`camposDeActividad ${activityId}: ${String(error)}`);
      return [];
    }
  }

  /**
   * «Avance anterior de <nombre>»: lo que dejó quien tenía la actividad antes de que se la pasaran
   * a esta persona (y, si hubo varias entregas, a quien la tuvo antes). Solo lectura: quien continúa
   * toma su propia foto de entrada y de salida.
   */
  async previousProgress(activityId: number, userId: number) {
    const out: Array<{
      userId: number;
      nombre: string;
      titulo: string;
      motivo: string | null;
      reasignadaAt: Date;
      movidaPor: string | null;
      progressPct: number;
      evidence: {
        status: string;
        entryPhotoUrl: string | null;
        entryPhotoUploadedAt: Date | null;
        evidencePhotos: string[];
        evidencePhotosUploadedAt: Date | null;
        serviceSheetPdfUrl: string | null;
        serviceSheetData: unknown;
        serviceSheetCompletedAt: Date | null;
        exitPhotoUrl: string | null;
        exitPhotoUploadedAt: Date | null;
      } | null;
    }> = [];
    const vistos = new Set<number>([userId]);
    let frontera = [userId];
    for (let nivel = 0; nivel < 5 && frontera.length; nivel++) {
      const entregas = await this.prisma.activityReassignment.findMany({
        where: { activityId, aUsuarioId: { in: frontera }, deUsuarioId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: {
          deUsuarioId: true,
          motivo: true,
          createdAt: true,
          deUsuario: { select: { nombre: true, avatarUrl: true } },
          movidaPor: { select: { nombre: true, avatarUrl: true } },
        },
      });
      const siguiente: number[] = [];
      for (const r of entregas) {
        if (r.deUsuarioId == null || vistos.has(r.deUsuarioId)) continue;
        vistos.add(r.deUsuarioId);
        siguiente.push(r.deUsuarioId);
        const [ev, activity] = await Promise.all([
          this.prisma.activityEvidence.findFirst({
            where: { activityId, userId: r.deUsuarioId },
            select: {
              status: true,
              entryPhotoUrl: true,
              entryPhotoUploadedAt: true,
              evidencePhotos: true,
              evidencePhotosUploadedAt: true,
              serviceSheetPdfUrl: true,
              serviceSheetData: true,
              serviceSheetCompletedAt: true,
              exitPhotoUrl: true,
              exitPhotoUploadedAt: true,
            },
          }),
          this.prisma.activity.findUnique({ where: { id: activityId }, select: { coreKind: true } }),
        ]);
        const nombre = r.deUsuario?.nombre?.trim() || 'un compañero';
        out.push({
          userId: r.deUsuarioId,
          nombre,
          titulo: `Avance anterior de ${nombre}`,
          motivo: r.motivo ?? null,
          reasignadaAt: r.createdAt,
          movidaPor: r.movidaPor?.nombre ?? null,
          progressPct: ev ? evidenceProgressPct(ev.status, activity?.coreKind ?? null) : 0,
          evidence: ev ? { ...ev, evidencePhotos: ev.evidencePhotos ?? [] } : null,
        });
      }
      frontera = siguiente;
    }
    return out;
  }

  /**
   * Historial propio para la vista "Mis Evidencias"
   */
  async getOwnEvidenceHistory(userId: number) {
    if (!userId) {
      throw new BadRequestException('Usuario no autenticado');
    }

    const evidences = await this.prisma.activityEvidence.findMany({
      where: {
        activity: {
          responsableId: userId,
        },
      },
      include: {
        activity: {
          include: {
            creador: {
              select: { nombre: true, avatarUrl: true },
            },
            responsable: {
              select: { nombre: true, avatarUrl: true },
            },
          },
        },
        reviewedBy: {
          select: { nombre: true, avatarUrl: true },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    return evidences.map((evidence) => this.mapEvidenceHistoryRow(evidence));
  }

  async getReviewEvidenceHistory(currentUser: {
    id: number;
    departmentId: number;
    permissions?: string[];
    isSuperAdmin?: boolean;
  }) {
    if (!currentUser?.id) {
      throw new BadRequestException('Usuario no autenticado');
    }

    // Quién ve qué (20-11-2026): evidencias de quien mira y de su gente hacia abajo (cadena managerId);
    // superadmin, todas. Antes: los responsables de todo el departamento.
    let where: Record<string, unknown>;
    if (this.visibilidad && (await this.visibilidad.activas())) {
      const autores = await this.visibilidad.autoresVisibles(currentUser);
      where = autores === null ? {} : { userId: { in: autores } };
    } else {
      const responsibleIds = await this.getAccessibleResponsibleIds(currentUser);
      where = { activity: { responsableId: { in: responsibleIds } } };
    }

    const evidences = await this.prisma.activityEvidence.findMany({
      where,
      include: {
        activity: {
          include: {
            creador: {
              select: { nombre: true, avatarUrl: true },
            },
            responsable: {
              select: { nombre: true, avatarUrl: true },
            },
          },
        },
        reviewedBy: {
          select: { nombre: true, avatarUrl: true },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    return evidences.map((evidence) => this.mapEvidenceHistoryRow(evidence));
  }

  async generateOwnTicketReport(activityId: number, userId: number) {
    if (!userId) {
      throw new BadRequestException('Usuario no autenticado');
    }

    const evidence = await this.prisma.activityEvidence.findFirst({
      where: { activityId, userId },
      include: {
        activity: {
          select: {
            responsableId: true,
            companyId: true,
          },
        },
      },
    });

    if (!evidence) {
      throw new NotFoundException('No se encontró evidencia para esta actividad');
    }

    if (evidence.userId !== userId && evidence.activity.responsableId !== userId) {
      throw new ForbiddenException('No tienes permisos para descargar este reporte');
    }

    // Con la empresa de la actividad: sin ella el generador no la encuentra y el reporte no bajaba.
    const result = await this.activitiesService.generateTicketReport(activityId, evidence.activity.companyId);
    if (!result) {
      throw new NotFoundException('No se pudo generar el reporte del ticket');
    }

    return result;
  }

  async generateOwnHistorySummaryReport(userId: number, from?: string, to?: string) {
    if (!userId) {
      throw new BadRequestException('Usuario no autenticado');
    }

    // Días de la empresa, no del servidor (que corre en UTC).
    const start = from ? parseWorkDate(from) : null;
    const end = to ? parseWorkDateEnd(to) : null;

    if (start && Number.isNaN(start.getTime())) {
      throw new BadRequestException('Fecha inicial inválida');
    }
    if (end && Number.isNaN(end.getTime())) {
      throw new BadRequestException('Fecha final inválida');
    }

    const evidences = await this.prisma.activityEvidence.findMany({
      where: {
        activity: {
          responsableId: userId,
        },
        ...(start || end
          ? {
              updatedAt: {
                ...(start ? { gte: start } : {}),
                ...(end ? { lte: end } : {}),
              },
            }
          : {}),
      },
      include: {
        activity: {
          select: {
            anNumber: true,
            titulo: true,
            branchName: true,
            branchCity: true,
            branchState: true,
            estatus: true,
            prioridad: true,
            responsable: {
              select: {
                nombre: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    const normalizeUploadUrl = (value?: string | null) => {
      if (!value) return '';
      const raw = value.trim();
      if (!raw) return '';

      if (/^https?:\/\//i.test(raw)) {
        try {
          const parsed = new URL(raw);
          return parsed.pathname || '';
        } catch {
          return raw;
        }
      }

      const normalized = raw
        .replace(/\\+/g, '/')
        .replace(/^\/api(?=\/uploads\/)/i, '')
        .replace(/^\/?uploads\//i, '')
        .replace(/^\/?activities\//i, 'activities/')
        .replace(/^\/+/, '');

      return normalized ? `/uploads/${normalized}`.replace(/\/uploads\/+/, '/uploads/') : '';
    };

    const resolveUploadPath = (fileUrl?: string | null) => {
      if (!fileUrl) return null;
      const raw = fileUrl.trim();
      if (!raw) return null;

      const sanitized = raw.replace(/\\+/g, '/').replace(/[?#].*$/, '').trim();
      if (!sanitized) return null;

      const resolveExisting = (relativePath: string) => {
        const cleaned = relativePath.replace(/^\/+/, '');
        const candidates = [
          path.resolve(process.cwd(), 'uploads', cleaned),
          path.resolve(process.cwd(), '..', 'uploads', cleaned),
          path.resolve(process.cwd(), '..', '..', 'uploads', cleaned),
          path.resolve(process.cwd(), 'apps', 'api', 'uploads', cleaned),
          path.resolve(__dirname, '..', '..', '..', 'uploads', cleaned),
          path.resolve(__dirname, '..', '..', '..', '..', 'uploads', cleaned),
        ];

        for (const candidate of candidates) {
          try {
            if (fs.existsSync(candidate)) return candidate;
          } catch {
            // Continue trying next candidate.
          }
        }
        return null;
      };

      if (sanitized.startsWith('/uploads/')) return resolveExisting(sanitized.replace(/^\/uploads\//, ''));
      if (sanitized.startsWith('/activities/')) return resolveExisting(sanitized.replace(/^\//, ''));
      if (sanitized.startsWith('activities/')) return resolveExisting(sanitized);
      if (sanitized.startsWith('/api/uploads/')) return resolveExisting(sanitized.replace(/^\/api\/uploads\//, ''));

      if (/^https?:\/\//i.test(sanitized)) {
        try {
          const parsed = new URL(sanitized);
          if (parsed.pathname.startsWith('/uploads/')) return resolveExisting(parsed.pathname.replace(/^\/uploads\//, ''));
          if (parsed.pathname.startsWith('/activities/')) return resolveExisting(parsed.pathname.replace(/^\//, ''));
        } catch {
          return null;
        }
      }

      return null;
    };

    const approvedCount = evidences.filter((item) => item.reviewStatus === 'APPROVED').length;
    const rejectedCount = evidences.filter((item) => item.reviewStatus === 'REJECTED').length;
    const pendingCount = evidences.length - approvedCount - rejectedCount;

    const filas: FilaDeHistorial[] = evidences.map((evidence) => {
      const medios = [
        ...(evidence.entryPhotoUrl ? [{ etiqueta: 'Entrada', tipo: 'imagen' as const, url: normalizeUploadUrl(evidence.entryPhotoUrl) }] : []),
        ...(evidence.evidencePhotos || []).map((url, idx) => ({
          etiqueta: `Evidencia ${idx + 1}`,
          tipo: 'imagen' as const,
          url: normalizeUploadUrl(url),
        })),
        ...(evidence.serviceSheetPdfUrl
          ? [{ etiqueta: 'Hoja de servicio', tipo: 'pdf' as const, url: normalizeUploadUrl(evidence.serviceSheetPdfUrl) }]
          : []),
        ...(evidence.exitPhotoUrl ? [{ etiqueta: 'Salida', tipo: 'imagen' as const, url: normalizeUploadUrl(evidence.exitPhotoUrl) }] : []),
      ]
        .filter((medio) => Boolean(medio.url))
        .map(({ etiqueta, tipo, url }) => {
          const esPdf = tipo === 'pdf' || url.toLowerCase().endsWith('.pdf');
          return { etiqueta, tipo: esPdf ? ('pdf' as const) : ('imagen' as const), ruta: esPdf ? null : resolveUploadPath(url) };
        });
      return {
        fecha: evidence.completedAt || evidence.updatedAt || evidence.createdAt || null,
        ticket: evidence.activity?.anNumber || `#${evidence.activityId}`,
        actividad: evidence.activity?.titulo || evidence.activity?.branchName || 'Sin título',
        responsable: evidence.activity?.responsable?.nombre || '-',
        sucursal: [evidence.activity?.branchName, evidence.activity?.branchCity, evidence.activity?.branchState].filter(Boolean).join(', ') || '-',
        estatus: this.mapReviewStatus(evidence.reviewStatus),
        prioridad: etiquetaDe(ETIQUETA_PRIORIDAD, evidence.activity?.prioridad),
        medios,
      };
    });

    return generarReporteHistorialEvidencias({
      desde: from,
      hasta: to,
      generadoEn: new Date(),
      aprobadas: approvedCount,
      rechazadas: rejectedCount,
      pendientes: pendingCount,
      filas,
    });
  }

  /**
   * Actualizar foto de evidencia (remover y reemplazar)
   */
  async updateEvidencePhoto(
    activityId: number,
    userId: number,
    index: number,
    newPhotoUrl: string,
    companyId?: number | null,
  ) {
    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);

    if (!evidence.evidencePhotos || evidence.evidencePhotos.length === 0) {
      throw new BadRequestException('No hay fotos de evidencia para actualizar');
    }

    if (index < 0 || index >= evidence.evidencePhotos.length) {
      throw new BadRequestException('Índice de foto inválido');
    }

    const updatedPhotos = [...evidence.evidencePhotos];
    updatedPhotos[index] = newPhotoUrl;

    return this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        evidencePhotos: updatedPhotos,
      },
    });
  }

  /**
   * Remover foto de evidencia
   */
  async removeEvidencePhoto(
    activityId: number,
    userId: number,
    index: number,
    companyId?: number | null,
  ) {
    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);

    if (!evidence.evidencePhotos || evidence.evidencePhotos.length === 0) {
      throw new BadRequestException('No hay fotos de evidencia para remover');
    }

    if (index < 0 || index >= evidence.evidencePhotos.length) {
      throw new BadRequestException('Índice de foto inválido');
    }

    // Todavía capturando (no se ha enviado el paso): se puede bajar hasta 0, el envío final ya
    // exige el mínimo. El mínimo solo aplica editando una evidencia que ya se envió.
    if (evidence.status !== 'EVIDENCE_PHOTOS') {
      const activity = await this.loadActivityForTenant(activityId, companyId);
      const minPhotos =
        activity?.workType === 'PREVENTIVE_INVENTORY'
          ? 1
          : clampEvidencePhotoRequired(activity.evidencePhotoRequired);
      if (evidence.evidencePhotos.length <= minPhotos) {
        throw new BadRequestException(`Mínimo ${minPhotos} foto${minPhotos > 1 ? 's' : ''} de evidencia son requeridas`);
      }
    }

    const updatedPhotos = evidence.evidencePhotos.filter((_: string, i: number) => i !== index);
    const existingGeo = Array.isArray(evidence.evidencePhotosGeo)
      ? (evidence.evidencePhotosGeo as Array<PhotoGeo | null>)
      : [];
    const updatedGeo = existingGeo.filter((_, i) => i !== index);

    return this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        evidencePhotos: updatedPhotos,
        evidencePhotosGeo: updatedGeo.some(Boolean) ? (updatedGeo as Prisma.InputJsonValue) : Prisma.DbNull,
      },
    });
  }

  /**
   * Aprobar evidencias (Admin)
   */
  async approveEvidence(
    activityId: number,
    userId: number,
    reviewerId: number,
    notes?: string,
    companyId?: number | null,
    /** Eficiencia de quien la realizó (1–5). */
    score?: number | null,
    /** Por lote: sin el aviso por actividad (quien llama manda uno agrupado por persona). */
    opciones: { silencioso?: boolean } = {},
  ) {
    // `isSuperAdmin` NO es columna de `User` —se calcula en el JWT
    // (`rbac.guard.ts`) o desde el correo (`platform-accounts.ts`)—, así que
    // pedirlo aquí no compilaba. El objeto solo se usa para comprobar que el
    // revisor existe: quién puede revisar ya lo exige `EVIDENCES_REVIEW` en el
    // controlador. Se selecciona solo lo que se lee.
    const reviewer = await this.prisma.user.findUnique({
      where: { id: reviewerId },
      select: { id: true },
    });
    // Bloquea un `reviewerId` inventado cuando se llama desde dentro del servidor.
    if (!reviewer) {
      throw new ForbiddenException('Revisor inválido');
    }

    const evidence = await this.prisma.activityEvidence.findFirst({
      where: { activityId, userId, ...companyWhere(companyId ?? null) },
    });
    if (!evidence) {
      throw new NotFoundException('Evidencias no encontradas');
    }

    if (evidence.status !== 'COMPLETED') {
      throw new BadRequestException('Las evidencias deben estar completadas antes de aprobar');
    }

    if (evidence.reviewStatus === 'APPROVED') {
      throw new BadRequestException('Esta evidencia ya fue aprobada');
    }

    await this.recordReview(evidence, reviewerId, 'APROBADA', null, notes, score);
    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        reviewStatus: 'APPROVED',
        reviewNotes: notes || null,
        reviewedById: reviewerId,
        reviewedAt: new Date(),
        rejectedStep: null,
        rejectedSteps: Prisma.DbNull,
        ...(score != null ? { eficienciaScore: score } : {}),
      },
    });

    // 100 % finalizada solo cuando la evidencia de todo el equipo está aprobada.
    const finalizada = await this.finalizeIfAllApproved(activityId);
    if (opciones.silencioso) return updated;

    try {
      const activity = await this.prisma.activity.findUnique({
        where: { id: activityId },
        select: { responsableId: true, titulo: true },
      });
      const reviewerUser = await this.prisma.user.findUnique({
        where: { id: reviewerId },
        select: { nombre: true },
      });
      if (activity && reviewerUser?.nombre) {
        await this.notificationHierarchy.notifyEvidenceReview(
          activity.responsableId,
          activityId,
          activity.titulo || '',
          'approved',
          reviewerUser.nombre,
          notes,
          [userId],
          reviewerId,
          { score, closed: finalizada },
        );
      }
    } catch {
      /* seguir */
    }

    return updated;
  }

  /**
   * Rechazar evidencias (Admin) - seleccionar paso(s) a corregir o reiniciar flujo
   */
  async rejectEvidence(
    activityId: number,
    userId: number,
    reviewerId: number,
    notes: string,
    options: {
      rejectedStep?: string;
      rejectedSteps?: string[];
      resetFullFlow?: boolean;
    },
    companyId?: number | null,
    /** Eficiencia de quien la realizó (1–5). */
    score?: number | null,
  ) {
    const activity = await this.loadActivityForTenant(activityId, companyId);
    // Solo los pasos que aplican a este tipo de actividad (una tarea no lleva hoja PDF).
    const kindSteps = EVIDENCE_STEP_ORDER.filter((s) =>
      (evidenceStepsForKind(activity.coreKind) as string[]).includes(s),
    );

    const evidence = await this.prisma.activityEvidence.findFirst({
      where: { activityId, userId, ...companyWhere(companyId ?? null) },
    });

    if (!evidence || evidence.status !== 'COMPLETED') {
      throw new BadRequestException('Las evidencias deben estar completadas antes de rechazar');
    }

    const validSteps = kindSteps.length ? kindSteps : [...EVIDENCE_STEP_ORDER];

    if (options.resetFullFlow) {
      // Rehacer desde cero: se vacía su evidencia (la copia queda en el registro de revisiones).
      const allSteps = [...validSteps];
      await this.recordReview(evidence, reviewerId, 'DEVUELTA_TODO', allSteps, notes, score);
      const updated = await this.prisma.activityEvidence.update({
        where: { id: evidence.id },
        data: {
          ...this.clearEvidenceData(),
          evidencePhotosGeo: Prisma.DbNull,
          reviewStatus: 'REJECTED',
          rejectedStep: allSteps[0],
          rejectedSteps: allSteps,
          reviewNotes: notes,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          status: allSteps[0],
          ...(score != null ? { eficienciaScore: score } : {}),
        },
      });

      await this.prisma.activity.update({
        where: { id: activityId },
        data: { estatus: 'En Proceso', fechaFinalizacion: null },
      });

      await this.notifyReject(activityId, reviewerId, notes, userId, { full: true, steps: allSteps, score });
      return updated;
    }

    const steps = options.rejectedSteps?.length
      ? options.rejectedSteps
      : options.rejectedStep
        ? [options.rejectedStep]
        : [];

    if (steps.length === 0) {
      throw new BadRequestException('Debes seleccionar al menos un paso a rechazar');
    }

    for (const step of steps) {
      if (!validSteps.includes(step as ActivityEvidenceStatus)) {
        throw new BadRequestException('Paso inválido para rechazo');
      }
    }

    const firstStep = this.firstRejectedStep(steps);

    await this.recordReview(evidence, reviewerId, 'DEVUELTA_PASOS', steps, notes, score);
    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: {
        reviewStatus: 'REJECTED',
        rejectedStep: firstStep,
        rejectedSteps: steps,
        reviewNotes: notes,
        reviewedById: reviewerId,
        reviewedAt: new Date(),
        status: firstStep,
        ...(score != null ? { eficienciaScore: score } : {}),
      },
    });

    // Vuelve a En Proceso (no «Rechazada», que cuenta como cerrada): corrige solo esos pasos.
    await this.prisma.activity.update({
      where: { id: activityId },
      data: { estatus: 'En Proceso', fechaFinalizacion: null },
    });

    await this.notifyReject(activityId, reviewerId, notes, userId, { steps, score });
    return updated;
  }

  private async notifyReject(
    activityId: number,
    reviewerId: number,
    notes: string,
    ownerId?: number,
    extra: { steps?: string[]; full?: boolean; score?: number | null } = {},
  ) {
    try {
      const activity = await this.prisma.activity.findUnique({
        where: { id: activityId },
        select: { responsableId: true, titulo: true },
      });
      const reviewer = await this.prisma.user.findUnique({
        where: { id: reviewerId },
        select: { nombre: true },
      });
      if (activity && reviewer?.nombre) {
        await this.notificationHierarchy.notifyEvidenceReview(
          activity.responsableId,
          activityId,
          activity.titulo || '',
          'rejected',
          reviewer.nombre,
          notes,
          ownerId ? [ownerId] : [],
          reviewerId,
          extra,
        );
      }
    } catch {
      /* seguir */
    }
  }

  /** Registro de la revisión con copia de lo revisado: sobrevive aunque la persona rehaga todo. */
  private async recordReview(
    evidence: ActivityEvidence,
    reviewerId: number,
    decision: 'APROBADA' | 'DEVUELTA_PASOS' | 'DEVUELTA_TODO',
    steps: string[] | null,
    notes: string | undefined,
    score: number | null | undefined,
  ) {
    const num = (v: Prisma.Decimal | null) => (v == null ? null : Number(v));
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    await this.prisma.activityEvidenceReview.create({
      data: {
        activityId: evidence.activityId,
        companyId: evidence.companyId,
        evidenceUserId: evidence.userId,
        reviewerId,
        decision,
        steps: steps ?? Prisma.DbNull,
        notes: (notes || '').trim() || 'Sin observaciones',
        score: score ?? null,
        snapshot: {
          entryPhotoUrl: evidence.entryPhotoUrl,
          entryLatitude: num(evidence.entryLatitude),
          entryLongitude: num(evidence.entryLongitude),
          entryPhotoUploadedAt: iso(evidence.entryPhotoUploadedAt),
          evidencePhotos: evidence.evidencePhotos,
          evidencePhotosGeo: (evidence.evidencePhotosGeo as Prisma.InputJsonValue) ?? null,
          evidencePhotosUploadedAt: iso(evidence.evidencePhotosUploadedAt),
          serviceSheetPdfUrl: evidence.serviceSheetPdfUrl,
          serviceSheetUploadedAt: iso(evidence.serviceSheetUploadedAt),
          serviceSheetData: (evidence.serviceSheetData as Prisma.InputJsonValue) ?? null,
          serviceSheetCompletedAt: iso(evidence.serviceSheetCompletedAt),
          exitPhotoUrl: evidence.exitPhotoUrl,
          exitLatitude: num(evidence.exitLatitude),
          exitLongitude: num(evidence.exitLongitude),
          exitPhotoUploadedAt: iso(evidence.exitPhotoUploadedAt),
          completedAt: iso(evidence.completedAt),
        },
      },
    });
    // A quien la hizo le llega por el chat, de quien la revisó (15-11).
    if (this.chat) {
      const actividad = await this.prisma.activity
        .findUnique({ where: { id: evidence.activityId }, select: { id: true, anNumber: true, titulo: true } })
        .catch(() => null);
      if (actividad) void this.chat.avisoDirecto(reviewerId, evidence.userId, avisoRevision(actividad, decision, notes, score), evidence.companyId);
    }
  }

  /**
   * Una actividad queda 100 % finalizada cuando la evidencia de cada quien la ejecutó está aprobada.
   * Si falta alguien queda Por Validar (todos terminaron) o En Proceso (alguien sigue trabajando).
   * Guarda la eficiencia promedio del equipo (1–5 → 0–100) en la actividad.
   */
  private async finalizeIfAllApproved(activityId: number): Promise<boolean> {
    const required = await this.requiredExecutorIds(activityId);
    if (required.length === 0) return false;
    const rows = await this.prisma.activityEvidence.findMany({
      where: { activityId, userId: { in: required } },
      select: { status: true, reviewStatus: true, eficienciaScore: true },
    });
    const aprobadas = rows.filter((r) => r.reviewStatus === 'APPROVED');
    if (aprobadas.length < required.length) {
      const terminaron = rows.filter((r) => r.status === 'COMPLETED').length >= required.length;
      await this.prisma.activity.update({
        where: { id: activityId },
        data: { estatus: terminaron ? 'Por Validar' : 'En Proceso' },
      });
      return false;
    }
    const scores = aprobadas
      .map((r) => r.eficienciaScore)
      .filter((s): s is number => typeof s === 'number');
    await this.prisma.activity.update({
      where: { id: activityId },
      data: {
        estatus: 'Finalizada',
        fechaFinalizacion: new Date(),
        ...(scores.length
          ? { eficienciaScore: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 20) }
          : {}),
      },
    });
    return true;
  }

  /**
   * Retirar la entrega propia mandada por error (24-12-2026): el mismo día y mientras nadie la haya revisado. Vuelve al
   * último paso (la foto de salida), la actividad deja de estar «Por Validar» y, si fue hace un momento, su reloj sigue
   * como si no se hubiera cerrado. La fila de antes queda en `audit_logs`. Cuándo se ofrece: `correcciones/modulos/actividad.ts`.
   */
  async retirarEntrega(p: { activityId: number; userId: number; motivo: string; reabrirReloj: boolean; companyId?: number | null }) {
    const alcance = companyWhere(p.companyId ?? null);
    const [evidence, activity] = await Promise.all([
      this.prisma.activityEvidence.findFirst({ where: { activityId: p.activityId, userId: p.userId, ...alcance } }),
      this.prisma.activity.findFirst({ where: { id: p.activityId, deletedAt: null, ...alcance }, select: { id: true, estatus: true } }),
    ]);
    if (!evidence || !activity) throw new NotFoundException('Evidencias no encontradas');
    if (evidence.status !== 'COMPLETED') throw new BadRequestException('Todavía no entregas esta actividad');
    if (evidence.reviewStatus !== 'PENDING') throw new BadRequestException('Ya la revisaron: pídele a quien la revisó que la regrese');
    const estatus = normalizeActivityStatus(activity.estatus);
    if (estatus !== ACTIVITY_STATUS.POR_VALIDAR && estatus !== ACTIVITY_STATUS.EN_PROCESO) {
      throw new BadRequestException('La actividad ya está cerrada');
    }
    await this.prisma.$transaction(async (tx) => {
      // La condición viaja en el UPDATE: si la revisan en este instante, gana la revisión.
      const r = await tx.activityEvidence.updateMany({
        where: { id: evidence.id, status: 'COMPLETED', reviewStatus: 'PENDING' },
        data: {
          status: 'EXIT_PHOTO',
          exitPhotoUrl: null,
          exitLatitude: null,
          exitLongitude: null,
          exitPhotoUploadedAt: null,
          exitMockLocation: null,
          completedAt: null,
          correctionSubmittedAt: null,
        },
      });
      if (!r.count) throw new BadRequestException('La acaban de revisar: actualiza la pantalla');
      const asignado = await tx.activityAssignee.findFirst({
        where: { activityId: p.activityId, userId: p.userId },
        select: { id: true, finRealAt: true, horasReales: true },
      });
      await tx.auditLog.create({
        data: {
          entityType: 'activity_evidence',
          entityId: evidence.id,
          action: 'entrega_retirada',
          previousData: JSON.parse(JSON.stringify({ evidence, asignado, estatusActividad: activity.estatus })),
          changes: { motivo: p.motivo, activityId: p.activityId },
          userId: p.userId,
          companyId: evidence.companyId,
          source: 'correccion',
        },
      });
      if (asignado) await tx.activityAssignee.update({ where: { id: asignado.id }, data: { finRealAt: null, horasReales: null } });
      if (estatus === ACTIVITY_STATUS.POR_VALIDAR) {
        await tx.activity.update({ where: { id: activity.id }, data: { estatus: ACTIVITY_STATUS.EN_PROCESO } });
      }
      if (p.reabrirReloj) {
        const corriendo = await tx.activityWorkSession.count({ where: { userId: p.userId, endedAt: null } });
        const ultima = await tx.activityWorkSession.findFirst({
          where: { activityId: p.activityId, userId: p.userId, endReason: 'FIN' },
          orderBy: { endedAt: 'desc' },
          select: { id: true },
        });
        if (ultima && !corriendo) await tx.activityWorkSession.update({ where: { id: ultima.id }, data: { endedAt: null, endReason: null } });
      }
    });
    return { message: 'Entrega retirada: puedes seguir y volver a entregarla' };
  }

  /**
   * Regresar a revisión una evidencia aprobada por error (Adam, 20-12-2026: que los altos mandos lo corrijan sin
   * pedirlo por código). Vuelve a «Por revisar»; si la actividad quedó «Finalizada» por esa aprobación, vuelve a
   * «Por Validar». Queda en el historial de revisiones como `REGRESADA` con el motivo y quién lo hizo.
   * Quién puede lo decide `MyActivitiesService.regresarEvidencia`.
   */
  async regresarARevision(p: {
    activityId: number;
    evidenceUserId: number;
    porId: number;
    motivo: string;
    companyId?: number | null;
  }) {
    const evidence = await this.prisma.activityEvidence.findFirst({
      where: { activityId: p.activityId, userId: p.evidenceUserId, ...companyWhere(p.companyId ?? null) },
    });
    if (!evidence) throw new NotFoundException('Evidencias no encontradas');
    if (evidence.reviewStatus !== 'APPROVED') {
      throw new BadRequestException('Solo se regresa a revisión una evidencia aprobada');
    }
    const activity = await this.prisma.activity.findFirst({
      where: { id: p.activityId, ...companyWhere(p.companyId ?? null) },
      select: { id: true, estatus: true },
    });
    if (!activity) throw new NotFoundException('Actividad no encontrada');
    const estabaFinalizada = /finaliz/i.test(String(activity.estatus ?? ''));
    await this.prisma.$transaction(async (tx) => {
      await tx.activityEvidenceReview.create({
        data: {
          activityId: evidence.activityId,
          companyId: evidence.companyId,
          evidenceUserId: evidence.userId,
          reviewerId: p.porId,
          decision: 'REGRESADA',
          steps: Prisma.DbNull,
          notes: p.motivo,
          score: null,
          snapshot: { reviewedAt: evidence.reviewedAt ? evidence.reviewedAt.toISOString() : null, reviewedById: evidence.reviewedById, eficienciaScore: evidence.eficienciaScore, estatusActividad: activity.estatus },
        },
      });
      await tx.activityEvidence.update({
        where: { id: evidence.id },
        data: { reviewStatus: 'PENDING', reviewNotes: null, reviewedById: null, reviewedAt: null, eficienciaScore: null },
      });
      if (estabaFinalizada) {
        await tx.activity.update({
          where: { id: activity.id },
          data: { estatus: 'Por Validar', fechaFinalizacion: null, eficienciaScore: null },
        });
      }
    });
    return { message: 'La evidencia volvió a revisión', actividadReabierta: estabaFinalizada };
  }

  /**
   * Revisión desde la cadena de mando (Christian, responsable, encargados, jefe directo).
   * Quién puede revisar a quién lo decide MyActivitiesService; observaciones y calificación son obligatorias.
   */
  async reviewEvidence(params: {
    activityId: number;
    evidenceUserId: number;
    reviewerId: number;
    decision: 'aprobar' | 'devolver';
    pasos?: string[];
    todo?: boolean;
    observaciones: string;
    calificacion: number;
    companyId?: number | null;
    /** Aprobación por lote: sin el aviso por actividad. */
    silencioso?: boolean;
  }) {
    const { activityId, evidenceUserId, reviewerId, observaciones, calificacion, companyId } = params;
    if (params.decision === 'aprobar') {
      return this.approveEvidence(activityId, evidenceUserId, reviewerId, observaciones, companyId, calificacion, {
        silencioso: params.silencioso,
      });
    }
    return this.rejectEvidence(
      activityId,
      evidenceUserId,
      reviewerId,
      observaciones,
      { rejectedSteps: params.todo ? undefined : params.pasos, resetFullFlow: Boolean(params.todo) },
      companyId,
      calificacion,
    );
  }

  /**
   * Reenviar paso específico (Usuario corrige)
   */
  async resubmitStep(
    activityId: number,
    userId: number,
    step: string,
    data: any,
    companyId?: number | null,
  ) {
    // Sin cuerpo no se puede corregir nada: antes se leía `data.latitude` sobre `undefined`
    // y el paso moría con un 500 sin explicación («no se cargaron los parámetros»).
    if (!data || typeof data !== 'object') {
      throw new BadRequestException('No llegaron los datos de la corrección: vuelve a intentarlo.');
    }

    const evidence = await this.getOrCreateActivityEvidence(activityId, userId, companyId);

    if (evidence.reviewStatus !== 'REJECTED') {
      throw new BadRequestException('Solo puedes reenviar si fue rechazada');
    }

    const rejectedList = this.parseRejectedSteps(evidence);
    if (!rejectedList.includes(step)) {
      throw new BadRequestException(
        `Debes corregir uno de los pasos rechazados: ${rejectedList.join(', ')}`,
      );
    }

    const remainingAfter = rejectedList.filter((s) => s !== step);
    const transition = this.nextAfterCorrection(step, remainingAfter);

    let updateData: any = {
      correctionSubmittedAt: new Date(),
      ...transition,
    };

    switch (step) {
      case 'ENTRY_PHOTO': {
        const punto = coordenadasDeFoto(data.latitude, data.longitude);
        if (!punto) {
          throw new BadRequestException('La ubicación GPS es obligatoria para la foto de entrada');
        }
        updateData = {
          ...updateData,
          entryPhotoUrl: urlDeFotoGuardable(data.photoUrl, 'entrada'),
          entryLatitude: punto.latitude,
          entryLongitude: punto.longitude,
          entryPhotoUploadedAt: new Date(),
        };
        break;
      }

      case 'EVIDENCE_PHOTOS': {
        const activity = await this.loadActivityForTenant(activityId, companyId);
        const isInventoryFlow = activity?.workType === 'PREVENTIVE_INVENTORY';
        const required = clampEvidencePhotoRequired(activity.evidencePhotoRequired);
        const porCampos = progresoDeCampos(
          await this.camposDeActividad(activityId, activity.companyId),
        );

        if (porCampos.requeridas > 0) {
          if (!porCampos.completo) {
            throw new BadRequestException(`Falta documentar: ${porCampos.faltantes.join(', ')}`);
          }
          if (!Array.isArray(data.photoUrls)) data.photoUrls = [];
        } else if (isInventoryFlow) {
          if (!Array.isArray(data.photoUrls) || data.photoUrls.length < 1) {
            throw new BadRequestException('Requiere al menos 1 evidencia visual');
          }
        } else if (!Array.isArray(data.photoUrls) || data.photoUrls.length < required) {
          throw new BadRequestException(`Se requieren al menos ${required} fotos de evidencia`);
        }
        {
          // Corregir el paso tampoco borra lo ya guardado: por campos llega `[]` y eso
          // vaciaba las fotos libres (ver `fotosAlCerrarPaso`).
          const cierre = fotosAlCerrarPaso(evidence.evidencePhotos, data.photoUrls);
          const geo = cierre.conservaGuardadas
            ? undefined
            : sanitizePhotoGeo(data.photoGeo, cierre.fotos.length);
          updateData = {
            ...updateData,
            evidencePhotos: cierre.fotos,
            evidencePhotosUploadedAt: new Date(),
            ...(geo ? { evidencePhotosGeo: geo } : {}),
          };
        }
        break;
      }

      case 'SERVICE_SHEET_PDF':
        if (!isPdfUrl(String(data.pdfUrl || ''))) {
          throw new BadRequestException('La hoja de servicio debe ser un PDF');
        }
        updateData = {
          ...updateData,
          serviceSheetPdfUrl: data.pdfUrl,
          serviceSheetUploadedAt: new Date(),
        };
        break;

      case 'SERVICE_SHEET_DATA':
        updateData = {
          ...updateData,
          serviceSheetData: data.formData,
          serviceSheetCompletedAt: new Date(),
        };
        break;

      case 'EXIT_PHOTO': {
        const punto = coordenadasDeFoto(data.latitude, data.longitude);
        if (!punto) {
          throw new BadRequestException('La ubicación GPS es obligatoria para la foto de salida');
        }
        const urlFoto = urlDeFotoGuardable(data.photoUrl, 'salida');
        await this.geofence?.validarSalida(activityId, userId, punto.latitude, punto.longitude);
        updateData = {
          ...updateData,
          exitPhotoUrl: urlFoto,
          exitLatitude: punto.latitude,
          exitLongitude: punto.longitude,
          exitPhotoUploadedAt: new Date(),
        };
        if (transition.status === 'COMPLETED') {
          updateData.completedAt = new Date();
        }
        break;
      }

      default:
        throw new BadRequestException('Paso inválido');
    }

    const updated = await this.prisma.activityEvidence.update({
      where: { id: evidence.id },
      data: updateData,
    });

    if (transition.status === 'COMPLETED') {
      // Igual que la foto de salida normal: corregirla también cierra el tiempo real.
      await this.registrarFinReal(activityId, userId, updated.exitPhotoUploadedAt ?? new Date());
      await this.sesiones?.terminar({
        activityId,
        userId,
        at: updated.exitPhotoUploadedAt ?? new Date(),
        companyId: updated.companyId ?? companyId ?? null,
      });
      await this.maybeFinalizeActivity(activityId, companyId, updated.userId);
      // Corrigió todo lo devuelto: vuelve a «Por revisar» y sus superiores pueden aprobar o devolver otra vez.
      void this.notifyEvidenceReadyForReview(activityId, updated.userId, true);
    } else {
      await this.prisma.activity.update({
        where: { id: activityId },
        data: {
          estatus: 'En Proceso',
        },
      });
    }

    return updated;
  }
}
