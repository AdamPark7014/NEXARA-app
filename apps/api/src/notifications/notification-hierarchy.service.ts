import { Injectable, Logger, Optional} from '@nestjs/common';
import { ParametrosService } from '../parametros/parametros.service.js';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { getRequestCompanyId } from '../common/tenant/tenant-context.js';
import { appUrls } from '../common/app-urls.js';
import { WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { expectedStartHm, isLateVsSchedule } from '../attendance/attendance-hybrid.match.js';
import { buildAccessScheduleAssignment } from '../integra/access-schedule-defaults.js';
import {
  portalTicketActionNotifyMeta,
  portalTicketCommentNotifyMeta,
  supportRequestStaffUrl,
  type PortalTicketClientAction,
} from './portal-ticket-notify.js';
import { fechaAviso, horaAviso, nombreCorto } from './notification-push-meta.js';
import { CEO_EQUIVALENT_EMAILS, DIRECCION_GENERAL_EMAIL, ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL, isDeveloperSuperAdminEmail, PLATFORM_DEVELOPER_EMAIL, PLATFORM_OWNER_EMAIL, PLATFORM_SUPER_ADMIN_EMAILS } from '../common/platform-accounts.js';
import { RADIO_ACTIVIDAD_M } from '../activities/geofence/geocerca.js';
import { esDestinatarioFinanzas } from '../common/finance-notification-recipient.js';
import { destinatariosAvisoGasto, textoAvisoGasto, TIPO_AVISO_GASTO, type DecisionGasto, type GastoParaAviso } from './aviso-gasto.js';
import { TOPE_GASTO_SIN_DIRECCION } from '../expenses/autorizacion-gasto.js';
import { canManageTools, TOOLS_MANAGE_EMAILS } from '../tool-requests/tools-access.js';
import { mensajeAsignacionParaAsignado, tituloAsignacion } from './avisos-inteligentes.js';

/**
 * Nombre de la actividad para el aviso. El folio (AN-0001) nunca es el identificador principal:
 * la gente reconoce «Mantenimiento de CCTV», no el código.
 */
function nombreActividad(titulo?: string | null): string {
  return (titulo && String(titulo).trim()) || 'Actividad sin nombre';
}

/** Une las partes presentes con « · »: «Mantenimiento de CCTV · Plaza Dorada». */
function unir(...partes: Array<string | null | undefined | false>): string {
  return partes
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)
    .join(' · ');
}

/** Nombre corto de una persona, con respaldo cuando no hay nombre. */
function persona(nombre: string | null | undefined, respaldo = 'Alguien del equipo'): string {
  return nombreCorto(nombre) || respaldo;
}

/** Minutos en lenguaje de campo: «2 h 35 min», «45 min». */
function minutosLargos(min: number): string {
  const total = Math.max(0, Math.round(min));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h <= 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * Servicio que maneja notificaciones jerárquicas
 * Determina a quién notificar en la cadena de mando
 */
/** Quien pide una compra la sigue en Almacén: no todos los que piden abren el módulo de Compras. */
const MIS_PEDIDOS_URL = '/erp/almacen?tab=pedidos';

@Injectable()
export class NotificationHierarchyService {
  private readonly logger = new Logger(NotificationHierarchyService.name);
  /** Correos con visión global (equivalente a “superadmin” de plataforma). */
  private readonly platformSuperEmails: string[] = [...PLATFORM_SUPER_ADMIN_EMAILS];

  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly prisma: PrismaService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /**
   * Obtener supervisores/administradores de un usuario
   */
  private async getSupervisors(userId: number) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        include: {
          department: {
            include: {
              users: {
                include: { role: true },
              },
            },
          },
          role: true,
        },
      });

      if (!user) return [];

      // Obtener administradores de la consola (ADMIN y SUPERADMIN)
      // Check for any role relationship indicating admin/supervisor status
      const supervisors = user.department?.users?.filter(u => {
        const isAdmin = u.role && (u.role as any)?.accesoConsoleAdmin === true;
        return u.id !== userId && isAdmin;
      }) ?? [];

      return supervisors;
    } catch (error) {
      this.logger.error(`Error getting supervisors for user ${userId}:`, error);
      return [];
    }
  }

  /**
   * Acota una búsqueda de destinatarios a la empresa en curso.
   *
   * `User` no lleva `companyId` —la pertenencia vive en `UserCompany`— así que
   * el middleware de aislamiento no puede acotarla, y estas búsquedas devolvían
   * los administradores de **todas** las empresas. Hoy sólo existe una, así que
   * no se nota; el día que se dé de alta la segunda, sus administradores
   * recibirían las notificaciones de la primera, con folios e importes dentro.
   *
   * Fuera de una petición HTTP —tareas programadas— no hay empresa en contexto
   * y devuelve filtro vacío, que es el comportamiento de siempre.
   *
   * No se aplica a los dueños de plataforma: esos sí ven todas las empresas a
   * propósito.
   */
  private companyScope() {
    const companyId = getRequestCompanyId();
    return companyId ? { companyMemberships: { some: { companyId } } } : {};
  }

  /**
   * Obtener solo SuperAdmins
   */
  private async getSuperAdmins() {
    try {
      return await this.prisma.user.findMany({
        where: {
          role: {
            accesoConsoleAdmin: true,
          },
          ...this.companyScope(),
        },
      });
    } catch {
      return [];
    }
  }

  /** Christian (CEO): todo aviso de actividades le llega también a él. */
  private async getCeoUserIds(): Promise<number[]> {
    try {
      const rows = await this.prisma.user.findMany({
        // Christian y su cuenta de pruebas (Claudia) reciben lo mismo.
        where: { email: { in: [...CEO_EQUIVALENT_EMAILS] }, isActive: true },
        select: { id: true },
      });
      return rows.map((r) => r.id);
    } catch {
      return [];
    }
  }

  /**
   * Notificar entrada/salida de usuario a su supervisor
   * Usuario entra -> Notificar al admin del depto
   * Admin entra -> Notificar al SuperAdmin
   */
  async notifyAttendanceChange(
    userId: number,
    type: 'ATTENDANCE_CHECKIN' | 'ATTENDANCE_CHECKOUT',
    userName: string,
    deviceInfo?: string,
    at: Date = new Date(),
  ) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          nombre: true,
          employeeNumber: true,
          roleKey: true,
          tipoContrato: true,
          role: { select: { orgRoleKey: true } },
          horario: { select: { horaEntrada: true, graciaMin: true } },
        },
      });
      if (!user) return;

      const nombre = persona(user.nombre || userName);
      const entrada = type === 'ATTENDANCE_CHECKIN';
      const hora = horaAviso(at);

      // Retardo contra su hora de entrada, en America/Mexico_City.
      // Si el editor le guardó horaEntrada, manda esa. Si no, la plantilla (10:00).
      // graciaMin guardada sustituye los 15 minutos; si no viene, se quedan.
      let horarioEsperado: string | null = null;
      const jornadaEmpresa = entrada ? (await this.parametros?.jornadaDeUsuario(userId).catch(() => null)) ?? null : null;
      if (entrada) {
        const plantilla = buildAccessScheduleAssignment({
          employeeNumber: user.employeeNumber,
          isActive: true,
          roleKey: user.roleKey,
          orgRoleKey: user.role?.orgRoleKey,
          tipoContrato: user.tipoContrato,
        });
        const horaEntrada = user.horario?.horaEntrada ?? null;
        const graciaMin = user.horario?.graciaMin ?? null;
        if (
          isLateVsSchedule(at.toISOString(), plantilla.key, {
            horaEntrada,
            graceMinutes: graciaMin,
            tz: WORKDAY_TIMEZONE,
            jornada: jornadaEmpresa,
          })
        ) {
          horarioEsperado = expectedStartHm(plantilla.key, horaEntrada, jornadaEmpresa);
        }
      }

      const title = !entrada
        ? `${nombre} terminó su jornada`
        : horarioEsperado
          ? `${nombre} llegó con retardo`
          : `${nombre} entró a trabajar`;
      const message = !entrada
        ? hora
        : horarioEsperado
          ? unir(hora, `Su horario inicia a las ${horarioEsperado.replace(/^0/, '')}`)
          : unir(hora, deviceInfo);
      const icon = !entrada ? 'salida' : horarioEsperado ? 'entrada_tarde' : 'entrada';

      for (const id of await this.losQueVenAsistencia(await this.shiftWatcherIds(userId))) {
        await this.notificationsService.createNotification({
          userId: id,
          type,
          category: 'attendance',
          title,
          message,
          icon,
          triggerUserId: userId,
          relatedEntityId: userId,
          entityType: 'User',
          relatedUrl: appUrls.erpAttendance(undefined, userId),
          priority: horarioEsperado ? 'high' : 'normal',
          dedupeSeconds: 60,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying attendance change:`, error);
    }
  }

  /**
   * Quienes siguen la jornada de alguien: sus jefes por organigrama (Antonio → Luis → …),
   * Christian y los administradores de su departamento.
   */
  private async shiftWatcherIds(userId: number): Promise<number[]> {
    const ids = new Set<number>(await this.lunchReviewerIds(userId));
    for (const s of await this.getSupervisors(userId)) ids.add(s.id);
    ids.delete(userId);
    return [...ids];
  }

  /**
   * Cadena de mando de una persona (jefes por organigrama, Christian y administradores de su
   * departamento), sin ella misma. Es la misma que usan los avisos de SLA y de comidas; se expone
   * para las tareas programadas que arman su propio resumen (p. ej. órdenes de compra atrasadas).
   * Ojo: no filtra por empresa; quien la usa debe acotar a los miembros de la empresa que le toca.
   */
  async cadenaDeMando(userId: number): Promise<number[]> {
    return this.shiftWatcherIds(userId);
  }

  /**
   * Quiénes se enteran de lo que hace o deja de hacer una persona (Adam, 11-12-2026): el Supervisor General
   * (rol `dir_operaciones`, Luis) de su empresa y su jefe directo (`managerId`; con los instaladores, David).
   * Nadie más, y nunca ella misma.
   */
  async supervisoresDirectos(userId: number): Promise<number[]> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { managerId: true, companyMemberships: { select: { companyId: true } } },
    });
    const empresas = (u?.companyMemberships ?? []).map((m) => m.companyId);
    const generales = empresas.length
      ? await this.prisma.user.findMany({
          where: { isActive: true, roleKey: 'dir_operaciones', companyMemberships: { some: { companyId: { in: empresas } } } },
          select: { id: true },
        })
      : [];
    const ids = new Set<number>(generales.map((g) => g.id));
    if (u?.managerId) ids.add(u.managerId);
    ids.delete(userId);
    return [...ids];
  }

  /**
   * Notificar entrada/regreso de comida
   */
  async notifyLunchBreakChange(
    userId: number,
    type: 'LUNCH_CHECKIN' | 'LUNCH_CHECKOUT',
    userName: string,
  ) {
    try {
      const sale = type === 'LUNCH_CHECKIN';
      const hora = horaAviso(new Date());
      const nombre = persona(userName);
      for (const id of await this.losQueVenAsistencia(await this.shiftWatcherIds(userId))) {
        await this.notificationsService.createNotification({
          userId: id,
          type,
          category: 'lunch_breaks',
          title: sale ? `${nombre} salió a comer` : `${nombre} regresó de comer`,
          message: hora,
          icon: sale ? 'comida_sale' : 'comida_regresa',
          triggerUserId: userId,
          relatedEntityId: userId,
          entityType: 'User',
          relatedUrl: appUrls.erpLunchBreaks(userId),
          dedupeSeconds: 60,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying lunch break change:`, error);
    }
  }

  /**
   * Notificar que un ingeniero inició trabajo en campo (estatus → En Proceso).
   * Supervisor ve quién arrancó qué OT.
   */
  async notifyActivityStarted(
    actorId: number,
    activityId: number,
    activityTitle: string,
    actorName: string,
    responsableId?: number | null,
  ) {
    try {
      const url = appUrls.opsActivity(activityId);
      const supervisors = await this.getSupervisors(actorId);
      const targets = new Set<number>();
      for (const s of supervisors) targets.add(s.id);
      if (responsableId && responsableId !== actorId) targets.add(responsableId);
      for (const ceoId of await this.getCeoUserIds()) {
        if (ceoId !== actorId) targets.add(ceoId);
      }

      const activity = await this.prisma.activity.findUnique({
        where: { id: activityId },
        select: { titulo: true, client: { select: { name: true } } },
      });
      const actividad = nombreActividad(activity?.titulo || activityTitle);
      const title = `${persona(actorName)} inició ${actividad}`;
      const message = unir(activity?.client?.name, `En proceso desde las ${horaAviso(new Date())}`);

      for (const userId of targets) {
        await this.notificationsService.createNotification({
          userId,
          type: 'ACTIVITY_STARTED',
          category: 'activities',
          title,
          message,
          icon: 'actividad_inicio',
          triggerUserId: actorId,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: url,
          priority: 'normal',
          channel: 'ops',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying activity started:`, error);
    }
  }

  /**
   * Avance en campo paso a paso: «Alejandro González inició Mantenimiento de CCTV», «subió 4 fotos», «subió la hoja de
   * servicio», «llenó el formulario». Lo reciben el responsable, quien la creó, los encargados de
   * la actividad, los jefes por organigrama de quien la hace y Christian. En el teléfono cada
   * paso reemplaza al anterior de la misma persona y actividad, así no se amontonan.
   * (La salida y «lista para revisión» las avisa `notifyEvidenceSubmitted`.)
   */
  async notifyActivityProgress(params: {
    activityId: number;
    actorId: number;
    paso: 'inicio' | 'evidencias' | 'hoja' | 'formulario';
    fotos?: number;
    at?: Date;
  }) {
    const { activityId, actorId, paso } = params;
    try {
      const [activity, actor, leads] = await Promise.all([
        this.prisma.activity.findUnique({
          where: { id: activityId },
          select: {
            titulo: true,
            coreKind: true,
            responsableId: true,
            creadoPorId: true,
            client: { select: { name: true } },
          },
        }),
        this.prisma.user.findUnique({ where: { id: actorId }, select: { nombre: true } }),
        this.prisma.activityAssignee.findMany({
          where: { activityId, rol: 'LEAD', retiradoAt: null },
          select: { userId: true },
        }),
      ]);
      if (!activity) return;

      const nombre = persona(actor?.nombre);
      const actividad = nombreActividad(activity.titulo);
      const cliente = activity.client?.name;
      const hora = horaAviso(params.at ?? new Date());
      const fotos = params.fotos ?? 0;

      const title = {
        inicio: `${nombre} inició ${actividad}`,
        evidencias: `${nombre} subió ${fotos === 1 ? '1 foto' : `${fotos} fotos`} de evidencia`,
        hoja: `${nombre} subió la hoja de servicio`,
        formulario: `${nombre} llenó el formulario de servicio`,
      }[paso];
      // Lo comercial no es trabajo en sitio: no «llega», inicia la actividad.
      const comercial = String(activity.coreKind ?? '').trim().toLowerCase() === 'comercial';
      const message =
        paso === 'inicio'
          ? unir(cliente, comercial ? `Inicio de actividad a las ${hora}` : `Llegó a las ${hora}`)
          : unir(actividad, cliente);
      const icon = {
        inicio: 'actividad_inicio',
        evidencias: 'fotos',
        hoja: 'documento',
        formulario: 'formulario',
      }[paso];

      const targets = new Set<number>(await this.lunchReviewerIds(actorId));
      if (activity.responsableId) targets.add(activity.responsableId);
      if (activity.creadoPorId) targets.add(activity.creadoPorId);
      for (const l of leads) targets.add(l.userId);
      targets.delete(actorId);

      for (const userId of targets) {
        await this.notificationsService.createNotification({
          userId,
          type: 'ACTIVITY_STARTED',
          category: 'activities',
          title,
          message,
          icon,
          triggerUserId: actorId,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activityId}`,
          priority: paso === 'inicio' ? 'high' : 'normal',
          channel: 'ops',
          // Mismo aviso en el teléfono para toda la visita de esta persona a esta actividad.
          collapseKey: `nx_act_${activityId}_by${actorId}`,
          // El inicio se deduplica con el de «En Proceso»; los pasos siguientes no se descartan.
          dedupeSeconds: paso === 'inicio' ? 120 : 0,
        });
      }
    } catch (error) {
      this.logger.error(`notifyActivityProgress ${paso}`, error);
    }
  }

  /** Quién sigue a alguien en una actividad: esa persona, sus jefes, Christian, responsable, creador y encargados. */
  /**
   * Quién se entera de una salida de zona (Adam, 30-11-2026): la persona (aparte), su jefe directo y quien programa
   * las actividades de todos (Luis, `dir_operaciones`). Antes iba también a responsables, creador, encargados y
   * cuentas de dirección: 4 a 6 avisos por alerta que casi nadie leía (auditoría de módulos, actividades fila 7).
   * Christian lo verá en un resumen diario (pendiente).
   */
  private async activityZoneWatcherIds(activityId: number, userId: number) {
    const [activity, persona, programadores] = await Promise.all([
      this.prisma.activity.findUnique({
        where: { id: activityId },
        select: { titulo: true, responsableId: true, creadoPorId: true, client: { select: { name: true } } },
      }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { managerId: true } }),
      this.prisma.user.findMany({ where: { roleKey: 'dir_operaciones', isActive: true }, select: { id: true } }),
    ]);
    const jefes = new Set<number>();
    if (persona?.managerId) jefes.add(persona.managerId);
    for (const p of programadores) jefes.add(p.id);
    jefes.delete(userId);
    return { activity, jefes: [...jefes] };
  }

  /**
   * Geocerca: la persona salió del radio del punto donde inició la actividad. Le llega a ella
   * (para que justifique) y a sus jefes, Christian y responsables de la actividad.
   */
  async notifyActivityOutOfZone(params: { activityId: number; userId: number; distanciaM: number; alertId: number }) {
    try {
      const { activity, jefes } = await this.activityZoneWatcherIds(params.activityId, params.userId);
      if (!activity) return;
      const persona_ = await this.prisma.user.findUnique({ where: { id: params.userId }, select: { nombre: true } });
      const nombre = persona(persona_?.nombre);
      const actividad = nombreActividad(activity.titulo);
      const hora = horaAviso(new Date());
      const url = `/erp/actividades/${params.activityId}/evidencias`;
      const comun = {
        type: 'ACTIVITY_OUT_OF_ZONE',
        category: 'activities',
        icon: 'fuera_zona',
        relatedEntityId: params.activityId,
        entityType: 'Activity',
        priority: 'high' as const,
        channel: 'ops',
        collapseKey: `nx_zona_${params.alertId}`,
        dedupeSeconds: 0,
      };
      await this.notificationsService.createNotification({
        ...comun,
        userId: params.userId,
        title: 'Estás fuera de la zona de tu actividad',
        message: unir(
          actividad,
          `Te alejaste ${params.distanciaM} m del punto de inicio (máx. ${RADIO_ACTIVIDAD_M} m) a las ${hora}`,
          'Justifica el motivo con una foto',
        ),
        relatedUrl: `/erp/actividades/${params.activityId}`,
      });
      for (const uid of jefes) {
        await this.notificationsService.createNotification({
          ...comun,
          userId: uid,
          triggerUserId: params.userId,
          title: `${nombre} salió de la zona de su actividad`,
          message: unir(actividad, activity.client?.name, `A ${params.distanciaM} m del punto de inicio · ${hora}`),
          relatedUrl: url,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityOutOfZone', error);
    }
  }

  /** Su jefe objetó la justificación de zona: a la persona, para que vuelva a justificar o regrese al punto. */
  async notifyActivityOutOfZoneObjected(params: { activityId: number; userId: number; actorId: number; nota: string; alertId: number }) {
    try {
      const activity = await this.prisma.activity.findUnique({ where: { id: params.activityId }, select: { titulo: true } });
      await this.notificationsService.createNotification({
        userId: params.userId,
        type: 'ACTIVITY_OUT_OF_ZONE',
        category: 'activities',
        icon: 'fuera_zona',
        triggerUserId: params.actorId,
        title: 'Tu jefe objetó tu justificación de zona',
        message: unir(nombreActividad(activity?.titulo), `«${params.nota.slice(0, 160)}»`, 'Regresa al punto de inicio o vuelve a justificar'),
        relatedEntityId: params.activityId,
        entityType: 'Activity',
        relatedUrl: `/erp/actividades/${params.activityId}`,
        priority: 'high',
        channel: 'ops',
        collapseKey: `nx_zona_${params.alertId}`,
        dedupeSeconds: 0,
      });
    } catch (error) {
      this.logger.error('notifyActivityOutOfZoneObjected', error);
    }
  }

  /** La persona justificó su salida de zona: jefes, Christian y responsables leen el motivo. */
  async notifyActivityOutOfZoneJustified(params: { activityId: number; userId: number; motivo: string; alertId: number }) {
    try {
      const { activity, jefes } = await this.activityZoneWatcherIds(params.activityId, params.userId);
      if (!activity) return;
      const persona_ = await this.prisma.user.findUnique({ where: { id: params.userId }, select: { nombre: true } });
      const nombre = persona(persona_?.nombre);
      for (const uid of jefes) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'ACTIVITY_OUT_OF_ZONE',
          category: 'activities',
          icon: 'fuera_zona',
          triggerUserId: params.userId,
          title: `${nombre} justificó su salida de zona`,
          message: unir(nombreActividad(activity.titulo), `«${params.motivo.slice(0, 160)}»`, 'Su jefe directo la acepta u objeta'),
          relatedEntityId: params.activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${params.activityId}/evidencias`,
          priority: 'normal',
          channel: 'ops',
          collapseKey: `nx_zona_${params.alertId}`,
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityOutOfZoneJustified', error);
    }
  }

  /** Admins de consola + cuentas plataforma (solicitudes de soporte sin actor User). */
  private async getSupportStaffRecipientIds(): Promise<number[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: { accesoConsoleAdmin: true }, ...this.companyScope() },
          { email: { in: this.platformSuperEmails.map((e) => e.toLowerCase()) } },
        ],
      },
      select: { id: true },
    });
    return [...new Set(rows.map((r) => r.id))];
  }

  /**
   * Cliente comentó una OT desde el portal → staff (responsable + fallback soporte).
   */
  async notifyPortalTicketComment(params: {
    activityId: number;
    anNumber?: string | null;
    message: string;
    responsableId?: number | null;
    companyId?: number | null;
  }) {
    try {
      const meta = portalTicketCommentNotifyMeta(params.activityId, params.anNumber, params.message);
      const targets = new Set<number>();
      if (params.responsableId) targets.add(params.responsableId);
      if (targets.size === 0) {
        for (const id of await this.getSupportStaffRecipientIds()) targets.add(id);
      } else if (params.responsableId) {
        for (const s of await this.getSupervisors(params.responsableId)) targets.add(s.id);
      }

      for (const userId of targets) {
        await this.notificationsService.createNotification({
          userId,
          type: meta.type,
          category: meta.category,
          channel: meta.channel,
          title: meta.title,
          message: meta.message,
          relatedEntityId: params.activityId,
          entityType: meta.entityType,
          relatedUrl: meta.relatedUrl,
          companyId: params.companyId,
          priority: 'high',
          excludeActor: true,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying portal ticket comment:`, error);
    }
  }

  /**
   * Cliente ACK / confirmó resolución / pidió reapertura → staff.
   */
  async notifyPortalTicketClientAction(params: {
    action: PortalTicketClientAction;
    activityId: number;
    anNumber?: string | null;
    title?: string | null;
    note?: string;
    responsableId?: number | null;
    companyId?: number | null;
  }) {
    try {
      const meta = portalTicketActionNotifyMeta(
        params.action,
        params.activityId,
        params.anNumber,
        params.title,
        params.note,
      );
      const targets = new Set<number>();
      if (params.responsableId) targets.add(params.responsableId);
      if (params.action === 'REQUEST_REOPEN') {
        for (const id of await this.getSupportStaffRecipientIds()) targets.add(id);
      }
      if (targets.size === 0) {
        for (const id of await this.getSupportStaffRecipientIds()) targets.add(id);
      }

      for (const userId of targets) {
        await this.notificationsService.createNotification({
          userId,
          type: meta.type,
          category: meta.category,
          channel: meta.channel,
          title: meta.title,
          message: meta.message,
          relatedEntityId: params.activityId,
          entityType: meta.entityType,
          relatedUrl: meta.relatedUrl,
          companyId: params.companyId,
          priority: meta.priority,
          excludeActor: true,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying portal ticket client action:`, error);
    }
  }

  /** Nueva solicitud de soporte desde portal → staff (ops/support). */
  async notifySupportRequestCreated(params: {
    requestId: number;
    description: string;
    clientName?: string | null;
    companyId: number;
    urgency?: string | null;
  }) {
    try {
      const who = (params.clientName && params.clientName.trim()) || 'Cliente';
      const urg = params.urgency ? ` [${params.urgency}]` : '';
      const url = supportRequestStaffUrl(params.requestId);
      for (const userId of await this.getSupportStaffRecipientIds()) {
        await this.notificationsService.createNotification({
          userId,
          type: 'ACTIVITY_ASSIGNED',
          category: 'tickets',
          channel: 'tickets',
          title: `Nueva solicitud de soporte${urg}`,
          message: `${who}: ${params.description.slice(0, 240)}`,
          relatedEntityId: params.requestId,
          entityType: 'ClientTicketRequest',
          relatedUrl: url,
          companyId: params.companyId,
          priority: params.urgency === 'HIGH' ? 'high' : 'normal',
          excludeActor: true,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying support request created:`, error);
    }
  }

  /**
   * Staff cambió estatus de ClientTicketRequest → responsable de la OT vinculada.
   */
  async notifySupportRequestStatusChanged(params: {
    requestId: number;
    status: string;
    actorUserId: number;
    activityResponsableId?: number | null;
    description?: string | null;
    companyId?: number | null;
  }) {
    try {
      if (
        !params.activityResponsableId ||
        params.activityResponsableId === params.actorUserId
      ) {
        return;
      }
      const url = supportRequestStaffUrl(params.requestId);
      await this.notificationsService.createNotification({
        userId: params.activityResponsableId,
        type: 'ACTIVITY_ASSIGNED',
        category: 'tickets',
        channel: 'tickets',
        title: `Soporte → ${params.status}`,
        message: (params.description || `Solicitud #${params.requestId}`).slice(0, 280),
        triggerUserId: params.actorUserId,
        relatedEntityId: params.requestId,
        entityType: 'ClientTicketRequest',
        relatedUrl: url,
        companyId: params.companyId,
        excludeActor: true,
      });
    } catch (error) {
      this.logger.error(`Error notifying support request status:`, error);
    }
  }

  /**
   * Notificar asignación de actividad
   * Usuario asignado -> Recibe notificación
   * Admin -> Notificación que se asignó una actividad
   */
  async notifyActivityAssigned(
    userId: number,
    activityId: number,
    activityTitle: string,
    assignedByName: string,
    assignedById?: number | null,
  ) {
    try {
      const [activity, asignado] = await Promise.all([
        this.prisma.activity.findUnique({
          where: { id: activityId },
          select: {
            titulo: true,
            fechaInicio: true,
            client: { select: { name: true } },
          },
        }),
        this.prisma.user.findUnique({ where: { id: userId }, select: { nombre: true } }),
      ]);
      const actividad = nombreActividad(activity?.titulo || activityTitle);
      const cliente = activity?.client?.name;
      const cuando = activity?.fechaInicio ? fechaAviso(activity.fechaInicio, WORKDAY_TIMEZONE) : null;
      const quienAsigna = persona(assignedByName, 'Sistema');
      const url = `/erp/actividades/${activityId}`;
      // Quien asigna no recibe su propio aviso (p. ej. al asignarse una tarea a sí mismo).
      const actor = assignedById ?? undefined;
      const autoasignada = assignedById != null && assignedById === userId;

      await this.notificationsService.createNotification({
        userId,
        type: 'ACTIVITY_ASSIGNED',
        category: 'activities',
        title: `Nueva actividad: ${actividad}`,
        message: unir(mensajeAsignacionParaAsignado({ quienAsigna, autoasignada }), cliente, cuando),
        icon: 'actividad_nueva',
        triggerUserId: actor,
        relatedEntityId: activityId,
        entityType: 'Activity',
        relatedUrl: url,
        priority: 'high',
      });

      // Solo el Supervisor General (Luis) y su jefe directo (Adam, 11-12-2026: «solamente a Luis… y a David
      // con los instaladores… muy concreto»). Antes iban también Christian y los administradores del departamento.
      const nombreAsignado = persona(asignado?.nombre, 'alguien del equipo');
      for (const id of await this.supervisoresDirectos(userId)) {
        if (id === assignedById) continue;
        await this.notificationsService.createNotification({
          userId: id,
          type: 'ACTIVITY_ASSIGNED',
          category: 'activities',
          title: tituloAsignacion({ quienAsigna, asignado: nombreAsignado, actividad, autoasignada }),
          message: unir(cliente, cuando) || 'Sin fecha programada',
          icon: 'actividad_nueva',
          triggerUserId: actor,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: url,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying activity assigned:`, error);
    }
  }

  /**
   * Notificar aprobación/rechazo de actividad
   */
  async notifyActivityReview(
    userId: number,
    activityId: number,
    activityTitle: string,
    status: 'approved' | 'rejected',
    reviewerName: string,
    reason?: string,
  ) {
    try {
      const type = status === 'approved' ? 'ACTIVITY_APPROVED' : 'ACTIVITY_REJECTED';
      const actividad = nombreActividad(activityTitle);
      const quien = persona(reviewerName, 'Tu supervisor');
      const title = status === 'approved' ? `${actividad} aprobada` : `${actividad} devuelta`;
      const message =
        status === 'approved'
          ? `${quien} la aprobó`
          : unir(`${quien} la devolvió`, reason ? `Motivo: ${reason}` : 'Revísala y corrígela');

      await this.notificationsService.createNotification({
        userId,
        type,
        category: 'activities',
        title,
        message,
        icon: status === 'approved' ? 'aprobada' : 'devuelta',
        relatedEntityId: activityId,
        entityType: 'Activity',
        relatedUrl: appUrls.erpActividad(activityId),
        priority: status === 'rejected' ? 'high' : 'normal',
      });
    } catch (error) {
      this.logger.error(`Error notifying activity review:`, error);
    }
  }

  /**
   * Revisores de evidencias: superadmins de plataforma, admins de consola, rol con acceso evidencias, y supervisores de depto.
   */
  private async getEvidenceReviewerUserIds(excludeUserId?: number): Promise<number[]> {
    const protectedEmails: string[] = [...PLATFORM_SUPER_ADMIN_EMAILS];
    const rows = await this.prisma.user.findMany({
      where: {
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        OR: [
          // Los correos protegidos son dueños de plataforma: ven todas las
          // empresas a proposito, por eso van fuera del filtro de empresa.
          { email: { in: protectedEmails } },
          { role: { accesoConsoleAdmin: true }, ...this.companyScope() },
          { role: { accesoEvidencias: true }, ...this.companyScope() },
        ],
      },
      select: { id: true },
    });
    return [...new Set(rows.map((r) => r.id))];
  }

  /**
   * Flujo de evidencias completado (listo para revisión administrativa)
   */
  async notifyEvidenceSubmitted(
    submitterUserId: number,
    activityId: number,
    activityTitle: string,
    submitterName: string,
    /** Folio: ya no se muestra; el aviso identifica la actividad por su nombre. */
    _anNumber?: string | null,
    /** Responsable (p. ej. Luis) que da seguimiento aunque no revise evidencias. */
    responsableId?: number | null,
    /** Encargados de la cadena y jefe directo: también revisan. */
    reviewerIds: number[] = [],
    /** Es la corrección de algo que se le devolvió. */
    correccion = false,
  ) {
    try {
      const actividad = nombreActividad(activityTitle);
      const quien = persona(submitterName);
      const title = correccion
        ? `${actividad} corregida, lista para revisión`
        : `${actividad} lista para revisión`;
      const message = correccion
        ? `${quien} corrigió lo que se le devolvió`
        : `${quien} envió sus evidencias`;

      // Le toca a su jefe directo, a sus encargados y al responsable (Adam, 01-11: «que todo lo vea
      // Cristian, pero Cristian no tenga que hacer nada»). Dirección solo es la red de quien no tiene jefe;
      // lo que pasa de 24 h sube por `EvidenciasEscaladasService`.
      const recipientIds = new Set<number>();
      if (responsableId && responsableId !== submitterUserId) recipientIds.add(responsableId);
      for (const id of reviewerIds) {
        if (id && id !== submitterUserId) recipientIds.add(id);
      }
      if (!recipientIds.size) {
        for (const id of await this.getEvidenceReviewerUserIds(submitterUserId)) recipientIds.add(id);
        for (const ceoId of await this.getCeoUserIds()) {
          if (ceoId !== submitterUserId) recipientIds.add(ceoId);
        }
      }

      for (const uid of recipientIds) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'EVIDENCE_SUBMITTED',
          category: 'evidences',
          title,
          message,
          icon: correccion ? 'correccion' : 'por_revisar',
          triggerUserId: submitterUserId,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activityId}/evidencias`,
          priority: 'normal',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying evidence submitted:`, error);
    }
  }

  /**
   * Notificar aprobación/rechazo de evidencia al responsable de la actividad
   */
  async notifyEvidenceReview(
    responsableUserId: number,
    activityId: number,
    activityTitle: string,
    status: 'approved' | 'rejected',
    reviewerName: string,
    notes?: string,
    /** Además del responsable: quien subió la evidencia. */
    alsoNotify: number[] = [],
    reviewerId?: number | null,
    /** Calificación (1–5), pasos devueltos, si se devolvió todo y si la actividad quedó finalizada. */
    extra: { score?: number | null; steps?: string[]; full?: boolean; closed?: boolean } = {},
  ) {
    try {
      const type = status === 'approved' ? 'EVIDENCE_APPROVED' : 'EVIDENCE_REJECTED';
      const actividad = nombreActividad(activityTitle);
      const title =
        status === 'approved'
          ? extra.closed
            ? `${actividad} finalizada`
            : `Evidencia aprobada: ${actividad}`
          : `Evidencia devuelta: ${actividad}`;
      const icon = status === 'approved' ? (extra.closed ? 'finalizada' : 'aprobada') : 'devuelta';
      const quien = persona(reviewerName, 'Tu supervisor');
      const stepNames: Record<string, string> = {
        ENTRY_PHOTO: 'foto de entrada',
        EVIDENCE_PHOTOS: 'fotos en sitio',
        SERVICE_SHEET_PDF: 'hoja de servicio PDF',
        SERVICE_SHEET_DATA: 'formulario',
        EXIT_PHOTO: 'foto de salida',
      };
      const pasos = (extra.steps ?? []).map((s) => stepNames[s] ?? s).join(', ');
      const calif = extra.score ? `Calificación ${extra.score} de 5` : null;
      const obs = notes?.trim() ? `Observaciones: ${notes.trim()}` : null;
      const accion =
        status === 'approved'
          ? extra.closed
            ? `${quien} aprobó las evidencias`
            : `${quien} aprobó la evidencia`
          : extra.full
            ? `${quien} pidió rehacer toda la evidencia`
            : pasos
              ? `${quien} pidió corregir: ${pasos}`
              : `${quien} pidió corregir la evidencia`;
      const message = unir(accion, calif, obs);

      const recipients = new Set<number>([responsableUserId, ...alsoNotify]);
      if (reviewerId) recipients.delete(reviewerId);
      for (const uid of recipients) {
        if (!uid) continue;
        await this.notificationsService.createNotification({
          userId: uid,
          type,
          category: 'evidences',
          title,
          message,
          icon,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activityId}/evidencias`,
          priority: status === 'rejected' ? 'high' : 'normal',
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying evidence review:`, error);
    }
  }

  /**
   * Aprobación por lote (Adam, 29-10): un solo aviso por persona, «Christian aprobó N de tus actividades».
   * El registro por actividad queda en la revisión de cada evidencia (historial y calificación).
   */
  async notifyEvidenceBatchApproved(params: {
    userId: number;
    reviewerId: number;
    reviewerName: string;
    actividades: Array<{ activityId: number; an: string | null; titulo: string | null }>;
    score?: number | null;
    notes?: string | null;
  }) {
    try {
      const { userId, reviewerId, actividades } = params;
      if (!actividades.length || userId === reviewerId) return;
      const quien = persona(params.reviewerName, 'Tu supervisor');
      const n = actividades.length;
      const una = n === 1 ? actividades[0] : null;
      const lista =
        actividades
          .slice(0, 8)
          .map((a) => a.an || `#${a.activityId}`)
          .join(', ') + (n > 8 ? ` y ${n - 8} más` : '');
      const calif = params.score ? `Calificación ${params.score} de 5` : null;
      const obs = params.notes?.trim() ? `Observaciones: ${params.notes.trim()}` : null;
      await this.notificationsService.createNotification({
        userId,
        type: 'EVIDENCE_APPROVED',
        category: 'evidences',
        title: una ? `Evidencia aprobada: ${nombreActividad(una.titulo || '')}` : `${quien} aprobó ${n} de tus actividades`,
        message: unir(una ? `${quien} aprobó la evidencia` : `${quien} aprobó: ${lista}`, calif, obs),
        icon: 'aprobada',
        ...(una ? { relatedEntityId: una.activityId, entityType: 'Activity' } : {}),
        relatedUrl: una ? `/erp/actividades/${una.activityId}/evidencias` : '/erp/actividades',
        priority: 'normal',
        dedupeSeconds: 0,
        triggerUserId: reviewerId,
      });
    } catch (error) {
      this.logger.error(`Error notifying batch evidence approval:`, error);
    }
  }

  /**
   * Despacho / asignación a equipo: avisa a quien recibe, al responsable (Luis) y a Christian.
   */
  async notifyActivityDispatched(params: {
    activityId: number;
    label: string;
    actorId: number | null;
    memberId: number;
    memberName: string;
    responsableId: number | null;
    /** En despacho el que recibe como LEAD solo reparte. */
    reparte: boolean;
  }) {
    try {
      const { activityId, label, actorId, memberId, memberName, responsableId, reparte } = params;
      const actorName = actorId ? persona(await this.resolveActorName(actorId), 'Dirección') : 'Dirección';
      const url = `/erp/actividades/${activityId}`;
      const activity = await this.prisma.activity.findUnique({
        where: { id: activityId },
        select: { titulo: true, client: { select: { name: true } } },
      });
      const actividad = nombreActividad(activity?.titulo || label);
      const cliente = activity?.client?.name;
      const miembro = persona(memberName, 'alguien del equipo');

      if (memberId !== actorId) {
        await this.notificationsService.createNotification({
          userId: memberId,
          type: 'ACTIVITY_ASSIGNED',
          category: 'activities',
          title: reparte ? `Actividad por repartir: ${actividad}` : `Nueva actividad: ${actividad}`,
          message: reparte
            ? unir(`${actorName} te la pasó para repartir a tu equipo`, cliente)
            : unir(`${actorName} te la asignó`, cliente),
          icon: reparte ? 'despacho' : 'actividad_nueva',
          triggerUserId: actorId ?? undefined,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: url,
          priority: 'high',
          dedupeSeconds: 0,
        });
      }

      const seguimiento = new Set<number>(await this.getCeoUserIds());
      if (responsableId) seguimiento.add(responsableId);
      seguimiento.delete(memberId);
      if (actorId) seguimiento.delete(actorId);
      for (const uid of seguimiento) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'ACTIVITY_ASSIGNED',
          category: 'activities',
          title: `${actorName} pasó ${actividad} a ${miembro}`,
          message: unir(cliente, reparte ? 'La reparte a su equipo' : 'La ejecuta directamente'),
          icon: 'despacho',
          triggerUserId: actorId ?? undefined,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: url,
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityDispatched', error);
    }
  }

  /** Sin quienes solo ven su propia asistencia (Adam, 29-12-2026): no les llega a qué hora entró, comió o faltó otro. */
  private async losQueVenAsistencia(ids: number[]): Promise<number[]> {
    if (!ids.length) return ids;
    const ciegos = (await this.prisma.user.findMany({
      where: { id: { in: ids }, roleKey: 'arquitecto' },
      select: { id: true, roleKey: true, email: true },
    })) ?? [];
    const fuera = new Set(ciegos.filter((u) => soloSuAsistencia(u)).map((u) => u.id));
    return ids.filter((id) => !fuera.has(id));
  }

  /** Jefes por organigrama (managerId hacia arriba) y Christian: quienes aprueban comidas a destiempo. */
  private async lunchReviewerIds(userId: number): Promise<number[]> {
    const ids = new Set<number>(await this.getCeoUserIds());
    const vistos = new Set<number>([userId]);
    let cur = (await this.prisma.user.findUnique({ where: { id: userId }, select: { managerId: true } }))
      ?.managerId;
    while (cur != null && !vistos.has(cur)) {
      ids.add(cur);
      vistos.add(cur);
      cur = (await this.prisma.user.findUnique({ where: { id: cur }, select: { managerId: true } }))?.managerId;
    }
    ids.delete(userId);
    return [...ids];
  }

  /**
   * Checada que hay que mirar: ubicación simulada, fuera de sitio, hora del teléfono que no
   * coincide o cierre automático de una salida olvidada. Le llega a sus jefes por organigrama y a
   * dirección; a la persona sólo cuando le afecta directamente (le cerraron la jornada, le
   * corrigieron la hora).
   */
  async notifyAttendanceFlagged(params: {
    userId: number;
    titulo: string;
    mensaje: string;
    attendanceId?: number | null;
    avisarPersona?: boolean;
  }) {
    try {
      const nombre = persona(await this.resolveActorName(params.userId));
      const comun = {
        type: 'ATTENDANCE_FLAGGED' as const,
        category: 'attendance',
        icon: 'asistencia_alerta',
        relatedEntityId: params.attendanceId ?? params.userId,
        entityType: params.attendanceId ? 'Attendance' : 'User',
        priority: 'high' as const,
        dedupeSeconds: 0,
      };
      if (params.avisarPersona) {
        await this.notificationsService.createNotification({
          ...comun,
          userId: params.userId,
          title: params.titulo,
          message: params.mensaje,
          relatedUrl: '/erp/asistencias',
        });
      }
      for (const jefe of await this.losQueVenAsistencia(await this.lunchReviewerIds(params.userId))) {
        await this.notificationsService.createNotification({
          ...comun,
          userId: jefe,
          triggerUserId: params.userId,
          title: `${nombre}: ${params.titulo.toLowerCase()}`,
          message: params.mensaje,
          relatedUrl: appUrls.erpAttendance(undefined, params.userId),
        });
      }
    } catch (error) {
      this.logger.error('notifyAttendanceFlagged', error);
    }
  }

  /**
   * Christian justificó la falta de un día: la persona lo sabe («Tu falta del jue 17 sep quedó
   * justificada · motivo») y sus jefes por organigrama también. Quien la justificó no recibe aviso.
   */
  async notifyAbsenceJustified(params: {
    userId: number;
    actorId: number;
    fecha: string;
    motivo: string;
    justificationId: number;
  }) {
    try {
      const nombre = persona(await this.resolveActorName(params.userId));
      const motivo = `Motivo: ${params.motivo.trim().slice(0, 200)}`;
      const comun = {
        type: 'ATTENDANCE_ABSENCE',
        category: 'attendance',
        icon: 'falta_justificada',
        triggerUserId: params.actorId,
        relatedEntityId: params.justificationId,
        entityType: 'AttendanceJustification',
        priority: 'normal' as const,
        dedupeSeconds: 0,
      };
      await this.notificationsService.createNotification({
        ...comun,
        userId: params.userId,
        title: `Tu falta del ${params.fecha} quedó justificada`,
        message: motivo,
        relatedUrl: '/erp/asistencias',
      });
      for (const jefe of await this.losQueVenAsistencia(await this.lunchReviewerIds(params.userId))) {
        await this.notificationsService.createNotification({
          ...comun,
          userId: jefe,
          title: `${nombre}: falta del ${params.fecha} justificada`,
          message: motivo,
          relatedUrl: appUrls.erpAttendance(undefined, params.userId),
        });
      }
    } catch (error) {
      this.logger.error('notifyAbsenceJustified', error);
    }
  }

  /** Comida a destiempo: sus jefes y Christian reciben el motivo para aprobarla o rechazarla. */
  async notifyLunchLate(params: {
    userId: number;
    userName: string;
    momento: 'salida' | 'regreso';
    hora: Date;
    justificacion: string;
    lunchId: number;
  }) {
    try {
      const nombre = persona(params.userName);
      const justificacion = params.justificacion?.trim() || 'Sin justificación';
      // Solo su jefe directo; quien no lo tiene, su cadena. Dirección lo ve en el resumen y en Asistencias.
      const directo = (
        await this.prisma.user.findUnique({ where: { id: params.userId }, select: { managerId: true } })
      )?.managerId;
      const suJefe = directo ? await this.losQueVenAsistencia([directo]) : [];
      for (const uid of suJefe.length ? suJefe : await this.losQueVenAsistencia(await this.lunchReviewerIds(params.userId))) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: params.momento === 'salida' ? 'LUNCH_CHECKIN' : 'LUNCH_CHECKOUT',
          category: 'lunch_breaks',
          title: 'Comida fuera de horario por revisar',
          message: `${nombre}: ${justificacion}`,
          icon: 'comida_tarde',
          triggerUserId: params.userId,
          relatedEntityId: params.lunchId,
          entityType: 'LunchBreak',
          relatedUrl: '/erp/asistencias?tab=comidas',
          priority: 'high',
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyLunchLate', error);
    }
  }

  /** Resultado de la revisión de una comida a destiempo, para quien comió. */
  async notifyLunchReviewed(params: {
    userId: number;
    reviewerId: number;
    aprobada: boolean;
    notas: string | null;
    lunchId: number;
  }) {
    try {
      const quien = persona(await this.resolveActorName(params.reviewerId), 'Tu supervisor');
      await this.notificationsService.createNotification({
        userId: params.userId,
        type: 'LUNCH_CHECKOUT',
        category: 'lunch_breaks',
        title: params.aprobada ? 'Aprobaron tu comida fuera de horario' : 'Rechazaron tu comida fuera de horario',
        message: unir(
          `${quien} ${params.aprobada ? 'aprobó' : 'rechazó'} tu justificación`,
          params.notas ? `Nota: ${params.notas}` : null,
        ),
        icon: params.aprobada ? 'comida_aprobada' : 'comida_rechazada',
        triggerUserId: params.reviewerId,
        relatedEntityId: params.lunchId,
        entityType: 'LunchBreak',
        relatedUrl: '/erp/asistencias?tab=comidas',
        priority: params.aprobada ? 'normal' : 'high',
        dedupeSeconds: 0,
      });
    } catch (error) {
      this.logger.error('notifyLunchReviewed', error);
    }
  }

  /** Todo el equipo subió su evidencia (queda Por Validar): responsable y Christian. */
  async notifyActivityAutoCompleted(
    activityId: number,
    label: string,
    responsableId: number | null,
    lastUserId?: number | null,
  ) {
    try {
      const targets = new Set<number>(await this.getCeoUserIds());
      if (responsableId) targets.add(responsableId);
      const who = lastUserId ? persona(await this.resolveActorName(lastUserId)) : null;
      const actividad = nombreActividad(label);
      for (const uid of targets) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'ACTIVITY_COMPLETED',
          category: 'activities',
          title: `${actividad} lista para revisión`,
          message: who
            ? `El equipo terminó; ${who} subió la última evidencia`
            : 'El equipo subió todas sus evidencias',
          icon: 'por_revisar',
          triggerUserId: lastUserId ?? undefined,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activityId}/evidencias`,
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityAutoCompleted', error);
    }
  }

  /**
   * Reasignación: el nuevo responsable recibe la actividad, el anterior sabe a quién pasó (y si
   * sigue de apoyo), y quien la creó y Christian ven el movimiento. Nadie recibe su propio aviso.
   */
  async notifyActivityReassigned(params: {
    activityId: number;
    actorId: number;
    deUsuarioId: number | null;
    aUsuarioId: number;
    motivo?: string | null;
    retiradoAnterior?: boolean;
  }) {
    const { activityId, actorId, deUsuarioId, aUsuarioId } = params;
    try {
      const [activity, personas] = await Promise.all([
        this.prisma.activity.findUnique({
          where: { id: activityId },
          select: { titulo: true, creadoPorId: true, responsableId: true, client: { select: { name: true } } },
        }),
        this.prisma.user.findMany({
          where: { id: { in: [actorId, aUsuarioId, ...(deUsuarioId ? [deUsuarioId] : [])] } },
          select: { id: true, nombre: true },
        }),
      ]);
      if (!activity) return;
      const nombreDe = (id: number | null) => persona(personas.find((p) => p.id === id)?.nombre, 'alguien');
      const actividad = nombreActividad(activity.titulo);
      const cliente = activity.client?.name;
      const motivo = params.motivo?.trim() ? `Motivo: ${params.motivo.trim()}` : null;
      const base = {
        type: 'ACTIVITY_ASSIGNED',
        category: 'activities',
        triggerUserId: actorId,
        relatedEntityId: activityId,
        entityType: 'Activity',
        relatedUrl: `/erp/actividades/${activityId}`,
        channel: 'ops',
        dedupeSeconds: 0,
        icon: 'reasignada',
      } as const;

      await this.notificationsService.createNotification({
        ...base,
        userId: aUsuarioId,
        title: `Te asignaron ${actividad} para continuarla`,
        message: unir(
          motivo,
          deUsuarioId ? `Continúas donde se quedó ${nombreDe(deUsuarioId)}` : null,
          `${nombreDe(actorId)} te la pasó`,
          cliente,
        ),
        priority: 'high',
      });

      if (deUsuarioId && deUsuarioId !== aUsuarioId) {
        await this.notificationsService.createNotification({
          ...base,
          userId: deUsuarioId,
          title: `${actividad} pasó a ${nombreDe(aUsuarioId)}`,
          message: unir(
            motivo,
            `${nombreDe(actorId)} la reasignó`,
            params.retiradoAnterior ? 'Tu avance quedó guardado' : 'Sigues en el equipo como apoyo',
          ),
        });
      }

      // Responsable, quien la creó, jefes de quien salió y de quien entra, y Christian.
      const observadores = new Set<number>(await this.getCeoUserIds());
      if (activity.creadoPorId) observadores.add(activity.creadoPorId);
      if (activity.responsableId) observadores.add(activity.responsableId);
      for (const id of [deUsuarioId, aUsuarioId]) {
        if (id) for (const jefe of await this.lunchReviewerIds(id)) observadores.add(jefe);
      }
      observadores.delete(actorId);
      observadores.delete(aUsuarioId);
      if (deUsuarioId) observadores.delete(deUsuarioId);
      for (const userId of observadores) {
        await this.notificationsService.createNotification({
          ...base,
          userId,
          title: `${nombreDe(actorId)} reasignó ${actividad}`,
          message: unir(
            deUsuarioId
              ? `De ${nombreDe(deUsuarioId)} a ${nombreDe(aUsuarioId)}`
              : `Ahora la tiene ${nombreDe(aUsuarioId)}`,
            cliente,
            motivo,
          ),
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityReassigned', error);
    }
  }

  /**
   * Un superior canceló la actividad: «Mantenimiento de CCTV fue cancelada · motivo». Lo reciben
   * quienes la ejecutaban (y quien salió del equipo no), el responsable, quien la creó, los jefes
   * por organigrama de cada uno y Christian. Nadie recibe su propio aviso.
   */
  async notifyActivityCancelled(params: { activityId: number; actorId: number; motivo: string }) {
    const { activityId, actorId } = params;
    try {
      const [activity, team] = await Promise.all([
        this.prisma.activity.findUnique({
          where: { id: activityId },
          select: { titulo: true, responsableId: true, creadoPorId: true, client: { select: { name: true } } },
        }),
        this.prisma.activityAssignee.findMany({
          where: { activityId, retiradoAt: null },
          select: { userId: true },
        }),
      ]);
      if (!activity) return;
      const personas = new Set<number>([activity.responsableId, ...team.map((t) => t.userId)]);
      const targets = new Set<number>(personas);
      if (activity.creadoPorId) targets.add(activity.creadoPorId);
      for (const id of personas) {
        for (const jefe of await this.lunchReviewerIds(id)) targets.add(jefe);
      }
      for (const ceo of await this.getCeoUserIds()) targets.add(ceo);
      targets.delete(actorId);

      const quien = persona(await this.resolveActorName(actorId));
      const title = `${nombreActividad(activity.titulo)} fue cancelada`;
      const message = unir(`Motivo: ${params.motivo.trim().slice(0, 200)}`, `${quien} la canceló`, activity.client?.name);
      for (const userId of targets) {
        await this.notificationsService.createNotification({
          userId,
          type: 'ACTIVITY_CANCELLED',
          category: 'activities',
          title,
          message,
          icon: 'cancelada',
          triggerUserId: actorId,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activityId}/historial`,
          priority: 'high',
          channel: 'ops',
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityCancelled', error);
    }
  }

  /**
   * Una hora antes del cierre de jornada: a quien todavía no la entrega, que si no la entrega
   * quedará registrada como no cumplida. Una sola vez (la marca la lleva el cierre de jornada).
   */
  async notifyActivityClosingSoon(params: { activityId: number; pendientesIds: number[]; cierre: Date }) {
    try {
      const activity = await this.prisma.activity.findUnique({
        where: { id: params.activityId },
        select: { titulo: true, companyId: true, client: { select: { name: true } } },
      });
      if (!activity) return;
      const hora = horaAviso(params.cierre);
      for (const userId of new Set(params.pendientesIds)) {
        await this.notificationsService.createNotification({
          userId,
          type: 'ACTIVITY_OVERDUE',
          category: 'activities',
          title: `${nombreActividad(activity.titulo)} cierra a las ${hora}`,
          message: unir(
            'Si no la entregas antes del cierre de la jornada, quedará registrada como no cumplida',
            activity.client?.name,
          ),
          icon: 'vencida',
          relatedEntityId: params.activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${params.activityId}`,
          priority: 'high',
          channel: 'ops',
          collapseKey: `nx_cierre_${params.activityId}`,
          dedupeSeconds: 0,
          companyId: activity.companyId,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityClosingSoon', error);
    }
  }

  /**
   * Quedó registrada como no cumplida. Al cierre de jornada (`actorId` null) le llega a quienes no
   * la entregaron, al responsable, a quien la asignó y al jefe directo de cada pendiente. Si la
   * registró un superior, además a la cadena de mando, como una cancelación.
   */
  async notifyActivityNonCompliance(params: {
    activityId: number;
    actorId: number | null;
    pendientesIds: number[];
    causa: string;
    observaciones?: string | null;
    cierre?: Date | null;
  }) {
    const { activityId, actorId } = params;
    try {
      const [activity, team] = await Promise.all([
        this.prisma.activity.findUnique({
          where: { id: activityId },
          select: {
            titulo: true,
            companyId: true,
            responsableId: true,
            creadoPorId: true,
            client: { select: { name: true } },
          },
        }),
        this.prisma.activityAssignee.findMany({
          where: { activityId, retiradoAt: null },
          select: { userId: true },
        }),
      ]);
      if (!activity) return;
      const pendientes = new Set<number>(params.pendientesIds.length ? params.pendientesIds : [activity.responsableId]);
      const targets = new Set<number>([...pendientes, activity.responsableId]);
      if (activity.creadoPorId) targets.add(activity.creadoPorId);
      if (actorId == null) {
        const jefes = await this.prisma.user.findMany({
          where: { id: { in: [...pendientes] } },
          select: { managerId: true },
        });
        for (const j of jefes) if (j.managerId) targets.add(j.managerId);
      } else {
        for (const t of team) targets.add(t.userId);
        for (const id of pendientes) {
          for (const jefe of await this.lunchReviewerIds(id)) targets.add(jefe);
        }
        targets.delete(actorId);
      }

      const nombres = await this.prisma.user.findMany({
        where: { id: { in: [...pendientes] } },
        select: { id: true, nombre: true },
      });
      const quienesNo = nombres.map((n) => persona(n.nombre)).join(', ');
      const title = `${nombreActividad(activity.titulo)}: no cumplida`;
      const origen =
        actorId == null
          ? `Sin entrega al cierre de la jornada${params.cierre ? ` (${horaAviso(params.cierre)})` : ''}`
          : `${persona(await this.resolveActorName(actorId))} la registró: ${params.causa}`;
      for (const userId of targets) {
        const esPendiente = pendientes.has(userId);
        await this.notificationsService.createNotification({
          userId,
          type: 'ACTIVITY_OVERDUE',
          category: 'activities',
          title,
          message: unir(
            origen,
            !esPendiente && quienesNo ? `Pendiente de ${quienesNo}` : null,
            params.observaciones ? params.observaciones.trim().slice(0, 160) : null,
            activity.client?.name,
          ),
          icon: 'vencida',
          triggerUserId: actorId ?? undefined,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activityId}`,
          priority: 'high',
          channel: 'ops',
          collapseKey: `nx_cierre_${activityId}`,
          dedupeSeconds: 0,
          companyId: activity.companyId,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityNonCompliance', error);
    }
  }

  /**
   * Inició la actividad que le asignaron (quien la recibe ya no acepta ni rechaza,
   * solo inicia): le llega a quien se la pasó y al responsable, con la hora real.
   * El tipo sigue siendo ACTIVITY_ACCEPTED_BY_ASSIGNEE para no tocar el enum de la base.
   */
  async notifyActivityStartedByAssignee(params: {
    activityId: number;
    userId: number;
    asignadoPorId: number | null;
    inicioRealAt?: Date;
  }) {
    try {
      const activity = await this.prisma.activity.findUnique({
        where: { id: params.activityId },
        select: { titulo: true, responsableId: true, creadoPorId: true, client: { select: { name: true } } },
      });
      if (!activity) return;
      const quien = persona(await this.resolveActorName(params.userId));
      const targets = new Set<number>(
        [params.asignadoPorId, activity.responsableId, activity.creadoPorId].filter(
          (id): id is number => Boolean(id),
        ),
      );
      targets.delete(params.userId);
      for (const userId of targets) {
        await this.notificationsService.createNotification({
          userId,
          type: 'ACTIVITY_ACCEPTED_BY_ASSIGNEE',
          category: 'activities',
          title: `${quien} inició ${nombreActividad(activity.titulo)}`,
          message: unir(activity.client?.name, `Inició a las ${horaAviso(params.inicioRealAt ?? new Date())}`),
          icon: 'aceptada',
          triggerUserId: params.userId,
          relatedEntityId: params.activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${params.activityId}`,
          priority: 'normal',
          channel: 'ops',
          collapseKey: `nx_acept_${params.activityId}_u${params.userId}`,
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityStartedByAssignee', error);
    }
  }

  /**
   * Pasó de su tiempo estimado: le llega a la persona y a sus superiores, una sola vez
   * por actividad (la tarea marca `alertaExcesoAt` para no repetirlo).
   */
  async notifyActivityOvertime(params: {
    activityId: number;
    userId: number;
    minutosPlan: number;
    minutosReales: number;
  }) {
    try {
      const { activity, jefes } = await this.activityZoneWatcherIds(params.activityId, params.userId);
      if (!activity) return;
      const quien = persona(await this.resolveActorName(params.userId));
      const actividad = nombreActividad(activity.titulo);
      const plan = minutosLargos(params.minutosPlan);
      const real = minutosLargos(params.minutosReales);
      const comun = {
        type: 'ACTIVITY_OVERTIME' as const,
        category: 'activities',
        icon: 'tiempo_excedido' as const,
        relatedEntityId: params.activityId,
        entityType: 'Activity',
        priority: 'high' as const,
        channel: 'ops',
        collapseKey: `nx_exceso_${params.activityId}_u${params.userId}`,
        dedupeSeconds: 0,
      };
      await this.notificationsService.createNotification({
        ...comun,
        userId: params.userId,
        title: `${actividad} excedió su tiempo estimado`,
        message: unir(`Plan ${plan} · llevas ${real}`, activity.client?.name),
        relatedUrl: `/erp/actividades/${params.activityId}`,
      });
      for (const uid of jefes) {
        await this.notificationsService.createNotification({
          ...comun,
          userId: uid,
          triggerUserId: params.userId,
          title: `${actividad} excedió su tiempo estimado`,
          message: unir(`${quien}: plan ${plan} · lleva ${real}`, activity.client?.name),
          relatedUrl: `/erp/actividades/${params.activityId}/evidencias`,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityOvertime', error);
    }
  }

  /**
   * SLA breach de ticket: notifica a la persona responsable y a su cadena
   * de mando. Alta prioridad, con dedupe ~2 h para evitar spam desde el cron.
   */
  async notifyTicketSlaBreach(params: { activityId: number; userId: number }) {
    try {
      const { activity, jefes } = await this.activityZoneWatcherIds(params.activityId, params.userId);
      if (!activity) return;
      const actividad = nombreActividad(activity.titulo);
      const quien = persona(await this.resolveActorName(params.userId));
      const comun = {
        type: 'SLA_BREACH' as const,
        category: 'sla-breach',
        icon: 'vencida' as const,
        relatedEntityId: params.activityId,
        entityType: 'Activity',
        priority: 'high' as const,
        // El cron corre cada hora: con 2 h de dedupe cada actividad vencida avisaba ~12 veces al
        // día a cada jefe. Una vez al día basta; la tarjeta del teléfono se reemplaza, no se apila.
        dedupeSeconds: 20 * 60 * 60,
      };
      // Responsable
      await this.notificationsService.createNotification({
        ...comun,
        userId: params.userId,
        collapseKey: `nx_vencida_${params.activityId}_u${params.userId}`,
        title: `${actividad} está vencida`,
        message: unir(activity.client?.name),
        relatedUrl: appUrls.erpActividad(params.activityId),
      });
      // Cadena de mando
      for (const uid of jefes) {
        await this.notificationsService.createNotification({
          ...comun,
          userId: uid,
          collapseKey: `nx_vencida_${params.activityId}_u${uid}`,
          triggerUserId: params.userId,
          title: `${actividad} está vencida`,
          message: unir(`${quien} — responsable`, activity.client?.name),
          relatedUrl: appUrls.erpActividad(params.activityId),
        });
      }
    } catch (error) {
      this.logger.error('notifyTicketSlaBreach', error);
    }
  }

  /**
   * Inicio marcado: empezó lejos del sitio del cliente o antes que otra de más prioridad.
   * Nunca bloquea la foto de entrada; solo deja constancia a los superiores.
   */
  async notifyActivityStartFlagged(params: {
    activityId: number;
    userId: number;
    distanciaSitioM?: number | null;
    saltoPrioridad?: boolean;
    justificacion?: string | null;
  }) {
    try {
      const { activity, jefes } = await this.activityZoneWatcherIds(params.activityId, params.userId);
      if (!activity || !jefes.length) return;
      const quien = persona(await this.resolveActorName(params.userId));
      const actividad = nombreActividad(activity.titulo);
      const motivos = [
        params.distanciaSitioM != null
          ? `Inició a ${params.distanciaSitioM} m del sitio del cliente`
          : null,
        params.saltoPrioridad ? 'Tenía otra de más prioridad sin terminar' : null,
        params.justificacion ? `«${params.justificacion.slice(0, 160)}»` : null,
      ];
      for (const uid of jefes) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'ACTIVITY_START_FLAGGED',
          category: 'activities',
          title: `${quien} inició ${actividad} fuera de lo previsto`,
          message: unir(...motivos, activity.client?.name),
          icon: 'inicio_marcado',
          triggerUserId: params.userId,
          relatedEntityId: params.activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${params.activityId}/evidencias`,
          priority: 'normal',
          channel: 'ops',
          collapseKey: `nx_inicio_marcado_${params.activityId}_u${params.userId}`,
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityStartFlagged', error);
    }
  }

  /** Reprogramación de día/hora: responsable, equipo y Christian (menos quien la movió). */
  async notifyActivityRescheduled(params: {
    activityId: number;
    label: string;
    actorId: number;
    de: Date | null;
    a: Date;
    motivo: string | null;
    recipientIds: number[];
  }) {
    try {
      const { activityId, label, actorId, de, a, motivo, recipientIds } = params;
      const actorName = persona(await this.resolveActorName(actorId));
      const targets = new Set<number>([...recipientIds, ...(await this.getCeoUserIds())]);
      targets.delete(actorId);
      const title = `${nombreActividad(label)} reprogramada`;
      const message = unir(
        `${actorName} la movió al ${fechaAviso(a)}`,
        de ? `Antes: ${fechaAviso(de)}` : null,
        motivo?.trim() ? `Motivo: ${motivo.trim()}` : null,
      );
      for (const uid of targets) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'ACTIVITY_RESCHEDULED',
          category: 'activities',
          title,
          message,
          icon: 'reprogramada',
          triggerUserId: actorId,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activityId}/historial`,
          priority: 'high',
          dedupeSeconds: 0,
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityRescheduled', error);
    }
  }

  /**
   * Notificar solicitud de viático
   */
  private async destinatariosFinanzas(companyId: number | null | undefined, filtro: Record<string, unknown>) {
    if (!Number.isSafeInteger(companyId) || !companyId || companyId <= 0) return [];
    const rows = await this.prisma.user.findMany({
      where: { ...filtro, isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, email: true, puesto: true },
    });
    return rows.filter(esDestinatarioFinanzas);
  }

  /**
   * A quién se le pide una decisión: los puestos que la firman, y si es de dirección, a quienes la tienen (Christian,
   * Getzemani y Adam: «los perfiles más altos», 24-12-2026). Son los mismos a los que les sale en «Te toca decidir».
   * A la cuenta de Adam no le llegaba ninguna porque el filtro de cuentas reales la quitaba. Nunca a quien lo pidió.
   */
  private async quienesDeciden(companyId: number | null | undefined, roles: readonly string[], sinId?: number | null): Promise<Array<{ id: number }>> {
    if (!Number.isSafeInteger(companyId) || !companyId || companyId <= 0) return [];
    const direccion = roles.includes('ceo') ? [{ email: { in: [PLATFORM_OWNER_EMAIL, DIRECCION_GENERAL_EMAIL, PLATFORM_DEVELOPER_EMAIL] } }] : [];
    const rows = await this.prisma.user.findMany({
      where: { OR: [{ roleKey: { in: [...roles] } }, ...direccion], isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, email: true, puesto: true },
    });
    return rows.filter((u) => u.id !== sinId && (esDestinatarioFinanzas(u) || (roles.includes('ceo') && isDeveloperSuperAdminEmail(u.email))));
  }

  async notifyViaticRequested(
    userId: number,
    viaticId: number,
    requesterName: string,
    amount: number,
    /** Rol del primer paso de la cadena (`reglas_aprobacion`); de fábrica, el project manager. */
    roleKey: string = 'coord_operaciones',
    /** Cuando el paso es de una persona y no de su puesto: el arquitecto que lleva el proyecto. */
    personaId?: number,
  ) {
    try {
      const viatico = await this.prisma.viatico.findFirst({ where: { id: viaticId }, select: { companyId: true } });
      const supervisors = personaId
        ? await this.destinatariosFinanzas(viatico?.companyId, { id: personaId })
        : await this.quienesDeciden(viatico?.companyId, [roleKey], userId);

      for (const supervisor of supervisors) {
        await this.notificationsService.createNotification({
          userId: supervisor.id,
          type: 'VIATICO_ASSIGNED',
          category: 'viatics',
          title: 'Solicitud de viático',
          companyId: viatico?.companyId ?? undefined,
          message: `${requesterName} solicitó un viático de $${amount.toFixed(2)}`,
          relatedEntityId: viaticId,
          entityType: 'Viatico',
          relatedUrl: appUrls.erpFinanceViatics(viaticId),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying viatico requested:`, error);
    }
  }

  /**
   * Avisa a quien le toca el SIGUIENTE paso de un viático (p. ej. el CEO, paso final). Antes solo se
   * avisaba a los supervisores al pedirlo y, al terminar, al solicitante: quien firmaba al final no se
   * enteraba de que ya le tocaba. Se busca por rol dentro de la empresa (`quienesDeciden`).
   */
  async notifyViaticNextApprover(p: {
    viaticId: number;
    requesterName: string;
    amount: number;
    /** Rol del paso que sigue (`ceo`, `dir_admin`…). */
    role: string;
    /** El paso es de esta persona, no de todo su puesto. */
    personaId?: number;
    companyId?: number | null;
  }): Promise<number> {
    try {
      const viatico = await this.prisma.viatico.findFirst({ where: { id: p.viaticId }, select: { companyId: true, usuarioId: true } });
      if (p.companyId != null && p.companyId !== viatico?.companyId) return 0;
      const destinatarios = p.personaId
        ? await this.destinatariosFinanzas(viatico?.companyId, { id: p.personaId })
        : await this.quienesDeciden(viatico?.companyId, [p.role], viatico?.usuarioId);
      for (const u of destinatarios) {
        await this.notificationsService.createNotification({
          userId: u.id,
          type: 'VIATICO_ASSIGNED',
          category: 'viatics',
          title: 'Viático esperando tu autorización',
          message: `${p.requesterName} pidió un viático de $${p.amount.toFixed(2)} y ya llegó a tu paso.`,
          relatedEntityId: p.viaticId,
          entityType: 'Viatico',
          relatedUrl: appUrls.erpFinanceViatics(p.viaticId),
          priority: 'high',
          companyId: viatico?.companyId ?? undefined,
        });
      }
      return destinatarios.length;
    } catch (error) {
      this.logger.error('Error notifying next viatic approver:', error);
      return 0;
    }
  }

  /** Ya tiene todas sus firmas: administración lo paga (21-12-2026: no aprueba, atiende y paga). */
  async notifyViaticPorPagar(p: { viaticId: number; requesterName: string; amount: number }): Promise<number> {
    try {
      const viatico = await this.prisma.viatico.findFirst({ where: { id: p.viaticId }, select: { companyId: true } });
      const destinatarios = await this.destinatariosFinanzas(viatico?.companyId, { roleKey: 'coord_admin' });
      for (const u of destinatarios) {
        await this.notificationsService.createNotification({
          userId: u.id,
          type: 'VIATICO_APPROVED',
          category: 'viatics',
          title: 'Viático autorizado, falta pagarlo',
          message: `El viático de ${p.requesterName} por $${p.amount.toFixed(2)} ya tiene sus firmas.`,
          relatedEntityId: p.viaticId,
          entityType: 'Viatico',
          relatedUrl: appUrls.erpFinanceViatics(p.viaticId),
          priority: 'high',
          companyId: viatico?.companyId ?? undefined,
        });
      }
      return destinatarios.length;
    } catch (error) {
      this.logger.error('Error notifying viatic ready to pay:', error);
      return 0;
    }
  }

  /** Notifica al beneficiario cuando un manager le asigna un viático. */
  async notifyViaticAssignedToUser(
    userId: number,
    viaticId: number,
    assignerName: string,
    amount: number,
    motivo?: string | null,
  ) {
    try {
      const viatico = await this.prisma.viatico.findFirst({ where: { id: viaticId }, select: { companyId: true } });
      if (!(await this.destinatariosFinanzas(viatico?.companyId, { id: userId })).length) return;
      const detail = motivo ? ` · ${motivo}` : '';
      await this.notificationsService.createNotification({
        userId,
        type: 'VIATICO_ASSIGNED',
        category: 'viatics',
        title: 'Viático asignado',
        companyId: viatico?.companyId ?? undefined,
        message: `${assignerName} te asignó un viático de $${amount.toFixed(2)}${detail}`,
        relatedEntityId: viaticId,
        entityType: 'Viatico',
        relatedUrl: appUrls.opsMyViatics(viaticId),
        priority: 'high',
      });
    } catch (error) {
      this.logger.error(`Error notifying viatico assigned to user:`, error);
    }
  }

  /**
   * Notificar aprobación/rechazo de viático
   */
  async notifyViaticReview(
    userId: number,
    viaticId: number,
    status: 'approved' | 'rejected' | 'paid',
    amount: number,
    /** Por qué se rechazó: antes el técnico solo sabía que se rechazó y tenía que preguntar. */
    motivo?: string | null,
  ) {
    try {
      const viatico = await this.prisma.viatico.findFirst({ where: { id: viaticId }, select: { companyId: true } });
      if (!(await this.destinatariosFinanzas(viatico?.companyId, { id: userId })).length) return;
      const type = status === 'approved' ? 'VIATICO_APPROVED' : status === 'paid' ? 'VIATICO_PAID' : 'VIATICO_REJECTED';
      const title = status === 'approved' ? 'Viático aprobado' : status === 'paid' ? 'Viático depositado' : 'Viático rechazado';
      const nota = motivo?.trim() ? `: ${motivo.trim().slice(0, 200)}` : '';
      const message = status === 'approved'
        ? `Tu viático de $${amount.toFixed(2)} ha sido aprobado`
        : status === 'paid'
          ? `Ya se depositó tu viático de $${amount.toFixed(2)}. Sube tus tickets conforme gastes.`
          : `Tu viático de $${amount.toFixed(2)} ha sido rechazado${nota}`;

      await this.notificationsService.createNotification({
        userId,
        type,
        category: 'viatics',
        companyId: viatico?.companyId ?? undefined,
        title,
        message,
        relatedEntityId: viaticId,
        entityType: 'Viatico',
        relatedUrl: appUrls.erpFinanceViatics(viaticId),
        priority: 'high',
      });
    } catch (error) {
      this.logger.error(`Error notifying viatico review:`, error);
    }
  }

  /**
   * Avisos de gastos (plan a 10, ola 2, 20-12-2026): a quien pidió el gasto (y a quien lo capturó, si fue otro) cuando se
   * autoriza, se rechaza, se paga o se regresa la decisión. Nunca a quien decidió. Texto y destinatarios en `aviso-gasto.ts`.
   */
  async notifyExpenseDecision(gasto: GastoParaAviso & { companyId?: number | null }, decision: DecisionGasto, actorId?: number | null, motivo?: string | null) {
    try {
      const ids = destinatariosAvisoGasto(gasto, actorId);
      if (!ids.length) return;
      const reales = await this.destinatariosFinanzas(gasto.companyId, { id: { in: ids } });
      const { title, message } = textoAvisoGasto(gasto, decision, motivo);
      for (const persona of reales) {
        await this.notificationsService.createNotification({
          userId: persona.id,
          type: TIPO_AVISO_GASTO[decision],
          category: 'expenses',
          companyId: gasto.companyId ?? undefined,
          title,
          message,
          relatedEntityId: gasto.id,
          entityType: 'Expense',
          relatedUrl: appUrls.erpExpenses(gasto.id),
          priority: 'high',
          triggerUserId: actorId ?? undefined,
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying expense ${decision}:`, error);
    }
  }

  /**
   * Un gasto recién registrado espera autorización: antes no se enteraba nadie. Hasta el tope lo autoriza contabilidad
   * o administración; arriba de él, dirección (`motivoParaNoAutorizar`) y ese ya lo avisa el flujo de firmas.
   */
  async notifyExpenseRequested(gasto: { id: number; companyId?: number | null; usuarioId?: number | null; createdById?: number | null; concepto?: string | null; montoSolicitado: unknown }, quien?: string | null) {
    const monto = Number(gasto.montoSolicitado ?? 0);
    if (monto > TOPE_GASTO_SIN_DIRECCION) return;
    const personas = await this.quienesDeciden(gasto.companyId, ['ceo', 'dir_admin', 'contabilidad'], gasto.usuarioId).catch(() => []);
    await this.pedirDecision(personas.map((p) => p.id).filter((id) => id !== gasto.createdById), {
      title: 'Gasto por autorizar',
      message: unir(`${persona(quien)} registró un gasto de $${monto.toFixed(2)}`, gasto.concepto),
      category: 'expenses',
      entityType: 'Expense',
      relatedEntityId: gasto.id,
      relatedUrl: appUrls.erpExpenses(gasto.id),
      companyId: gasto.companyId ?? undefined,
    });
  }

  /** Alguien espera una respuesta y ese trámite no tiene un tipo de aviso propio: suena siempre y abre lo que se decide. */
  async pedirDecision(
    ids: readonly number[],
    aviso: { title: string; message: string; category: string; entityType: string; relatedEntityId: number; relatedUrl: string; companyId?: number; triggerUserId?: number },
  ) {
    for (const userId of new Set(ids)) {
      await this.notificationsService
        .createNotification({ ...aviso, userId, type: 'WORKFLOW_PENDING', channel: 'approvals', priority: 'high' })
        .catch((error) => this.logger.error(`pedirDecision ${aviso.entityType}`, error));
    }
  }

  /** Ya se contestó: el «por decidir» de `pedirDecision` se quita de la bandeja. */
  async decisionTomada(entityType: string, relatedEntityId: number, companyId: number) {
    await this.prisma.notification.deleteMany({ where: { type: 'WORKFLOW_PENDING', entityType, relatedEntityId, companyId } }).catch(() => undefined);
  }

  /** Lo que solo decide dirección (p. ej. un cargo por pérdida). */
  async pedirDecisionADireccion(companyId: number, sinId: number | null, aviso: Parameters<NotificationHierarchyService['pedirDecision']>[1]) {
    const personas = await this.quienesDeciden(companyId, ['ceo'], sinId).catch(() => []);
    await this.pedirDecision(personas.map((p) => p.id), { ...aviso, companyId });
  }

  /**
   * Quien aprueba herramienta es por correo (`tools-access.ts`). Antes se avisaba a los administradores del
   * departamento de quien pedía, que no pueden aprobarla, y a quien sí puede no le llegaba.
   */
  private async quienesApruebanHerramienta(userId: number): Promise<Array<{ id: number }>> {
    const rows = await this.prisma.user.findMany({
      where: { email: { in: [...TOOLS_MANAGE_EMAILS] }, isActive: true, NOT: { id: userId }, ...this.companyScope() },
      select: { id: true, email: true },
    });
    return rows.filter((u) => canManageTools(u.email));
  }

  /**
   * Notificar solicitud de herramienta
   */
  async notifyToolRequested(
    userId: number,
    toolRequestId: number,
    requesterName: string,
    toolName: string,
  ) {
    try {
      const supervisors = await this.quienesApruebanHerramienta(userId);

      for (const supervisor of supervisors) {
        await this.notificationsService.createNotification({
          userId: supervisor.id,
          type: 'TOOL_REQUESTED',
          category: 'tools',
          title: 'Solicitud de herramienta',
          message: `${requesterName} solicitó: "${toolName}"`,
          relatedEntityId: toolRequestId,
          entityType: 'ToolRequest',
          relatedUrl: appUrls.erpHerramientas(toolRequestId, 'requests'),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying tool requested:`, error);
    }
  }

  /**
   * Notificar aprobación/rechazo de herramienta
   */
  async notifyToolReview(
    userId: number,
    toolRequestId: number,
    status: 'approved' | 'rejected',
    toolName: string,
  ) {
    try {
      const type = status === 'approved' ? 'TOOL_APPROVED' : 'TOOL_REJECTED';
      const title = status === 'approved' ? 'Herramienta aprobada' : 'Herramienta rechazada';
      const message = `Tu solicitud para "${toolName}" ha sido ${status === 'approved' ? 'aprobada' : 'rechazada'}`;

      await this.notificationsService.createNotification({
        userId,
        type,
        category: 'tools',
        title,
        message,
        relatedEntityId: toolRequestId,
        entityType: 'ToolRequest',
        relatedUrl: appUrls.erpHerramientas(toolRequestId, 'requests'),
        priority: status === 'rejected' ? 'high' : 'normal',
      });
    } catch (error) {
      this.logger.error(`Error notifying tool review:`, error);
    }
  }

  /**
   * Herramienta aprobada: el código para recogerla en almacén.
   *
   * Va al solicitante (es su llave) y a quien aprobó (para que sepa que la credencial
   * salió y hasta cuándo vale). El código viaja en el mensaje a propósito: si no se ve
   * en la notificación, el técnico tiene que abrir la web estando ya en el mostrador.
   */
  async notifyToolPickupReady(params: {
    requesterId: number;
    approverId: number;
    toolRequestId: number;
    toolName: string;
    pickupCode: string;
    pickupExpiresAt: Date;
  }) {
    try {
      const vence = params.pickupExpiresAt.toLocaleString('es-MX', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
      await this.notificationsService.createNotification({
        userId: params.requesterId,
        type: 'TOOL_APPROVED',
        category: 'tools',
        title: 'Pasa por tu herramienta',
        message: `Código de recolección ${params.pickupCode} para "${params.toolName}". Vence el ${vence}.`,
        relatedEntityId: params.toolRequestId,
        entityType: 'ToolRequest',
        relatedUrl: appUrls.erpHerramientas(params.toolRequestId, 'requests'),
        priority: 'high',
      });

      if (params.approverId && params.approverId !== params.requesterId) {
        await this.notificationsService.createNotification({
          userId: params.approverId,
          type: 'USER_ACTION_CONFIRMED',
          category: 'confirmations',
          title: 'Herramienta aprobada',
          message: `"${params.toolName}": código ${params.pickupCode}, vence el ${vence}.`,
          relatedEntityId: params.toolRequestId,
          entityType: 'ToolRequest',
          relatedUrl: appUrls.erpHerramientas(params.toolRequestId, 'requests'),
        });
      }
    } catch (error) {
      this.logger.error('notifyToolPickupReady', error);
    }
  }

  /** Le asignaron herramienta sin pedirla: qué es, quién la asignó y el código para recogerla. */
  async notifyToolAssigned(p: {
    userId: number;
    toolRequestId: number;
    herramientas: string;
    cuantas: number;
    quien: string | null;
    pickupCode: string;
    pickupExpiresAt: Date;
  }) {
    try {
      const vence = p.pickupExpiresAt.toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' });
      await this.notificationsService.createNotification({
        userId: p.userId,
        type: 'TOOL_APPROVED',
        category: 'tools',
        title: p.cuantas === 1 ? 'Te asignaron una herramienta' : `Te asignaron ${p.cuantas} herramientas`,
        message: `${p.quien ? `${p.quien} te apartó` : 'Tienes apartado'}: ${p.herramientas}. Recoge con el código ${p.pickupCode}, vence el ${vence}.`,
        relatedEntityId: p.toolRequestId,
        entityType: 'ToolRequest',
        relatedUrl: appUrls.erpHerramientas(p.toolRequestId, 'requests'),
        priority: 'high',
      });
    } catch (error) {
      this.logger.error('notifyToolAssigned', error);
    }
  }

  /** Material de almacén: quien opera el almacén (Iván) y dirección se enteran de lo que se pide. */
  async notifyMaterialRequested(p: { userId: number; solicitudId: number; persona: string; que: string }) {
    try {
      const personas = await this.prisma.user.findMany({
        where: { email: { in: [ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL, PLATFORM_OWNER_EMAIL] }, isActive: true, NOT: { id: p.userId }, ...this.companyScope() },
        select: { id: true },
      });
      for (const { id } of personas) {
        await this.notificationsService.createNotification({
          userId: id,
          type: 'MATERIAL_REQUESTED',
          category: 'tools',
          title: 'Solicitud de material',
          message: `${p.persona} pidió ${p.que}.`,
          relatedEntityId: p.solicitudId,
          entityType: 'MaterialSolicitud',
          relatedUrl: appUrls.erpHerramientas(p.solicitudId, 'material'),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error('notifyMaterialRequested', error);
    }
  }

  /** Lo que pasa con el material de una persona, dicho a quien le toca saberlo. */
  async notifyMaterial(p: { userId: number; solicitudId: number; type: 'MATERIAL_APPROVED' | 'MATERIAL_REJECTED' | 'USER_ACTION_CONFIRMED'; title: string; message: string }) {
    try {
      await this.notificationsService.createNotification({
        userId: p.userId,
        type: p.type,
        category: p.type === 'USER_ACTION_CONFIRMED' ? 'confirmations' : 'tools',
        title: p.title,
        message: p.message,
        relatedEntityId: p.solicitudId,
        entityType: 'MaterialSolicitud',
        relatedUrl: appUrls.erpHerramientas(p.solicitudId, 'material'),
        priority: p.type === 'USER_ACTION_CONFIRMED' ? 'normal' : 'high',
      });
    } catch (error) {
      this.logger.error('notifyMaterial', error);
    }
  }

  /** A quien la asignó o la aprobó: la persona ya comprobó que la usa. */
  async notifyToolProved(p: { userId: number; toolRequestId: number; toolName: string; persona: string }) {
    try {
      await this.notificationsService.createNotification({
        userId: p.userId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Uso comprobado',
        message: `${p.persona} subió la comprobación de "${p.toolName}".`,
        relatedEntityId: p.toolRequestId,
        entityType: 'ToolRequest',
        relatedUrl: appUrls.erpHerramientas(p.toolRequestId, 'requests'),
      });
    } catch (error) {
      this.logger.error('notifyToolProved', error);
    }
  }

  /**
   * Revisión de kit vencida. Al dueño del kit y a sus superiores: el kit es suyo, pero
   * quien tiene que ir a revisarlo es el supervisor.
   */
  async notifyKitInspectionDue(params: {
    userId: number;
    assignmentId: number;
    toolName: string;
    diasDeAtraso: number;
  }) {
    try {
      const supervisores = await this.getSupervisors(params.userId);
      const destinatarios = new Set<number>([params.userId, ...supervisores.map((s) => s.id)]);
      const atraso =
        params.diasDeAtraso === 0
          ? 'hoy'
          : `con ${params.diasDeAtraso} ${params.diasDeAtraso === 1 ? 'día' : 'días'} de atraso`;

      for (const userId of destinatarios) {
        await this.notificationsService.createNotification({
          userId,
          type: 'TOOL_EXPIRATION_WARNING',
          category: 'tools',
          title: 'Revisión de kit pendiente',
          message: `Toca revisar "${params.toolName}" ${atraso}.`,
          relatedEntityId: params.assignmentId,
          entityType: 'ToolKitAssignment',
          relatedUrl: appUrls.erpHerramientas(params.assignmentId, 'kits'),
          priority: params.diasDeAtraso > 7 ? 'high' : 'normal',
          // El cron corre a diario; un aviso al día por kit es suficiente.
          dedupeSeconds: 20 * 3600,
        });
      }
    } catch (error) {
      this.logger.error('notifyKitInspectionDue', error);
    }
  }

  /**
   * Aviso a quien trae una herramienta prestada: vence, ya venció o le contestaron su renovación.
   * Estos avisos solo se guardaban en `tool_request_notifications`, que ninguna pantalla ni app lee.
   */
  async notifyToolHolder(params: {
    userId: number;
    toolRequestId: number;
    type: 'TOOL_EXPIRATION_WARNING' | 'TOOL_EXPIRATION_DUE' | 'TOOL_RENEWAL_APPROVED' | 'TOOL_RENEWAL_REJECTED';
    title: string;
    message: string;
    dedupeSeconds?: number;
  }) {
    try {
      await this.notificationsService.createNotification({
        userId: params.userId,
        type: params.type,
        category: 'tools',
        title: params.title,
        message: params.message,
        relatedEntityId: params.toolRequestId,
        entityType: 'ToolRequest',
        relatedUrl: appUrls.erpHerramientas(params.toolRequestId, 'requests'),
        priority: params.type === 'TOOL_EXPIRATION_WARNING' ? 'normal' : 'high',
        ...(params.dedupeSeconds ? { dedupeSeconds: params.dedupeSeconds } : {}),
      });
    } catch (error) {
      this.logger.error('notifyToolHolder', error);
    }
  }

  /** Kit revisado y marcado mal: quien lo trae tiene que saber qué se le anotó. */
  async notifyKitInspectionFlagged(params: {
    userId: number;
    assignmentId: number;
    toolName: string;
    estado: string;
    notas: string;
  }) {
    try {
      const titulo = params.estado === 'DANADO' ? 'Kit dañado' : 'Kit con observaciones';
      await this.notificationsService.createNotification({
        userId: params.userId,
        type: 'TOOL_EXPIRATION_WARNING',
        category: 'tools',
        title: titulo,
        message: `"${params.toolName}": ${params.notas.slice(0, 200)}`,
        relatedEntityId: params.assignmentId,
        entityType: 'ToolKitAssignment',
        relatedUrl: appUrls.erpHerramientas(params.assignmentId, 'kits'),
        priority: 'high',
      });
    } catch (error) {
      this.logger.error('notifyKitInspectionFlagged', error);
    }
  }

  /**
   * Notificar multa
   */
  async notifyFineCreated(
    userId: number,
    fineId: number,
    reason: string,
    amount: number,
    tipoMulta?: string,
  ) {
    try {
      // Determinar URL y mensaje según el tipo de multa
      const fineTypeMap: { [key: string]: { url: string; entityType: string; titulo: string } } = {
        asistencia: {
          url: appUrls.erpAttendance(undefined, userId),
          entityType: 'Attendance',
          titulo: 'Multa por asistencia',
        },
        vehiculo: {
          url: appUrls.erpFines(fineId),
          entityType: 'Fine',
          titulo: 'Multa por vehículos',
        },
        herramienta: {
          url: appUrls.erpFines(fineId),
          entityType: 'Fine',
          titulo: 'Multa por herramientas',
        },
        actividad: {
          url: appUrls.erpFines(fineId),
          entityType: 'Fine',
          titulo: 'Multa por actividades',
        },
      };

      const fineConfig = tipoMulta && fineTypeMap[tipoMulta]
        ? fineTypeMap[tipoMulta]
        : {
            url: appUrls.erpFines(fineId),
            entityType: 'Fine',
            titulo: 'Nueva multa',
          };

      await this.notificationsService.createNotification({
        userId,
        type: 'FINE_CREATED',
        category: 'fines',
        title: fineConfig.titulo,
        message: `Se registró una multa de $${amount.toFixed(2)} por: ${reason}`,
        relatedEntityId: fineId,
        entityType: fineConfig.entityType,
        relatedUrl: fineConfig.url,
        priority: 'high',
      });
    } catch (error) {
      this.logger.error(`Error notifying fine created:`, error);
    }
  }

  /**
   * Notificar documento subido en perfil
   */
  async notifyProfileDocumentUploaded(
    userId: number,
    documentType: string,
    uploaderName: string,
  ) {
    try {
      const supervisors = await this.getSupervisors(userId);

      for (const supervisor of supervisors) {
        await this.notificationsService.createNotification({
          userId: supervisor.id,
          type: 'PROFILE_DOCUMENT_UPLOADED',
          category: 'profile',
          title: `${documentType} subido`,
          message: `${uploaderName} subió su ${documentType} para revisión`,
          relatedUrl: `/erp/users?highlight=${userId}`,
          priority: 'normal',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying profile document uploaded:`, error);
    }
  }

  /**
   * Notificar solicitud de renovación de herramienta
   */
  async notifyToolRenewalRequested(
    userId: number,
    renewalId: number,
    requesterName: string,
    toolName: string,
  ) {
    try {
      const supervisors = await this.quienesApruebanHerramienta(userId);

      for (const supervisor of supervisors) {
        await this.notificationsService.createNotification({
          userId: supervisor.id,
          type: 'TOOL_RENEWAL_REQUESTED',
          category: 'tools',
          title: 'Solicitud de renovación de herramienta',
          message: `${requesterName} solicitó renovar: "${toolName}"`,
          relatedEntityId: renewalId,
          entityType: 'ToolRenewal',
          relatedUrl: appUrls.erpHerramientas(renewalId, 'renewals'),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying tool renewal requested:`, error);
    }
  }

  /**
   * Aviso de vencimiento de uso de vehículo (ingeniero + aprobadores).
   */
  async notifyVehicleExpiring(
    userId: number,
    vehicleRequestId: number,
    requesterName: string,
    vehicleName: string,
    fechaFin?: Date | null,
  ) {
    try {
      const finLabel = fechaFin
        ? fechaFin.toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
        : 'pronto';
      const message = `${requesterName}: el uso de "${vehicleName}" vence ${finLabel}. Solicita renovación si lo necesitas.`;

      await this.notificationsService.createNotification({
        userId,
        type: 'VEHICLE_USAGE_EXPIRING',
        category: 'vehicles',
        title: 'Vehículo por vencer',
        message,
        relatedEntityId: vehicleRequestId,
        entityType: 'VehicleControl',
        relatedUrl: appUrls.erpMisVehiculos(vehicleRequestId),
        priority: 'high',
      });

      const supervisors = await this.getSupervisors(userId);
      for (const supervisor of supervisors) {
        await this.notificationsService.createNotification({
          userId: supervisor.id,
          type: 'VEHICLE_USAGE_EXPIRING',
          category: 'vehicles',
          title: 'Vehículo por vencer',
          message,
          relatedEntityId: vehicleRequestId,
          entityType: 'VehicleControl',
          relatedUrl: appUrls.erpVehiculos(vehicleRequestId, 'requests'),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying vehicle expiring:`, error);
    }
  }

  /**
   * Notificar solicitud de vehículo
   */
  async notifyVehicleRequested(
    userId: number,
    vehicleRequestId: number,
    requesterName: string,
    vehicleName: string,
    /** Rol del primer paso de la cadena (`reglas_aprobacion`); de fábrica, la gestora. */
    roleKey: string = 'coord_admin',
  ) {
    try {
      const solicitud = await this.prisma.vehicleControl.findFirst({ where: { id: vehicleRequestId }, select: { companyId: true } });
      // Dirección también puede autorizarla desde ese momento (`VehiclesService.approveOrReject`) y le sale en su Inicio.
      const supervisors = await this.quienesDeciden(solicitud?.companyId, [roleKey, 'ceo'], userId);

      for (const supervisor of supervisors) {
        await this.notificationsService.createNotification({
          userId: supervisor.id,
          type: 'VEHICLE_DELIVERY_REQUESTED',
          category: 'vehicles',
          title: 'Solicitud de vehículo',
          companyId: solicitud?.companyId ?? undefined,
          message: `${requesterName} solicitó: "${vehicleName}"`,
          relatedEntityId: vehicleRequestId,
          entityType: 'VehicleControl',
          relatedUrl: appUrls.erpVehiculos(vehicleRequestId, 'requests'),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying vehicle requested:`, error);
    }
  }

  /**
   * La solicitud de auto avanzó a un paso que no es el final (Liz → CEO): avisa al siguiente aprobador.
   * Antes solo cambiaba `approvalStep` y la solicitud se quedaba esperando sin que nadie supiera.
   */
  async notifyVehicleNextStep(
    vehicleRequestId: number,
    siguienteRol: string,
    aprobadoPor: string,
    vehicleName: string,
    nota?: string,
  ) {
    try {
      const solicitud = await this.prisma.vehicleControl.findFirst({
        where: { id: vehicleRequestId },
        select: { companyId: true, solicitanteId: true, solicitante: { select: { nombre: true } } },
      });
      const aprobadores = await this.quienesDeciden(solicitud?.companyId, [siguienteRol], solicitud?.solicitanteId);
      const quien = solicitud?.solicitante?.nombre ? ` de ${solicitud.solicitante.nombre}` : '';
      const textoNota = nota?.trim() ? ` · ${nota.trim()}` : '';
      for (const aprobador of aprobadores) {
        await this.notificationsService.createNotification({
          userId: aprobador.id,
          type: 'VEHICLE_REQUEST_NEXT_STEP',
          category: 'vehicles',
          title: 'Vehículo por autorizar',
          companyId: solicitud?.companyId ?? undefined,
          message: `${aprobadoPor} aprobó${textoNota}. Falta tu autorización: "${vehicleName}"${quien}`,
          relatedEntityId: vehicleRequestId,
          entityType: 'VehicleControl',
          relatedUrl: appUrls.erpVehiculos(vehicleRequestId, 'requests'),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error(`Error notifying vehicle next step:`, error);
    }
  }

  /**
   * Notificar aprobación de vehículo
   */
  async notifyVehicleApproved(
    userId: number,
    vehicleRequestId: number,
    vehicleName: string,
  ) {
    try {
      const solicitud = await this.prisma.vehicleControl.findFirst({ where: { id: vehicleRequestId }, select: { companyId: true } });
      if (!(await this.destinatariosFinanzas(solicitud?.companyId, { id: userId })).length) return;
      await this.notificationsService.createNotification({
        userId,
        type: 'VEHICLE_DELIVERY_APPROVED',
        category: 'vehicles',
        title: 'Vehículo aprobado',
        companyId: solicitud?.companyId ?? undefined,
        message: `Tu solicitud para "${vehicleName}" ha sido aprobada`,
        relatedEntityId: vehicleRequestId,
        entityType: 'VehicleControl',
        relatedUrl: appUrls.erpMisVehiculos(vehicleRequestId),
        priority: 'high',
      });
    } catch (error) {
      this.logger.error(`Error notifying vehicle approved:`, error);
    }
  }

  /**
   * Notificar rechazo de vehículo
   */
  async notifyVehicleRejected(
    userId: number,
    vehicleRequestId: number,
    vehicleName: string,
    motivo?: string | null,
  ) {
    try {
      const solicitud = await this.prisma.vehicleControl.findFirst({ where: { id: vehicleRequestId }, select: { companyId: true } });
      if (!(await this.destinatariosFinanzas(solicitud?.companyId, { id: userId })).length) return;
      await this.notificationsService.createNotification({
        userId,
        type: 'VEHICLE_DELIVERY_REJECTED',
        category: 'vehicles',
        title: 'Vehículo rechazado',
        companyId: solicitud?.companyId ?? undefined,
        message: `Tu solicitud para "${vehicleName}" ha sido rechazada${motivo?.trim() ? `: ${motivo.trim()}` : ''}`,
        relatedEntityId: vehicleRequestId,
        entityType: 'VehicleControl',
        relatedUrl: appUrls.erpMisVehiculos(vehicleRequestId),
        priority: 'high',
      });
    } catch (error) {
      this.logger.error(`Error notifying vehicle rejected:`, error);
    }
  }

  /**
   * Quién debe recibir el “feed operativo” cuando alguien hace un movimiento:
   * - Todos los usuarios con rol consola admin (excepto el actor).
   * - Cuentas de plataforma (gerencia/developer) por si no están en ese rol.
   * - Si el actor no es admin de consola: supervisores de su departamento.
   */
  async getOperationalOversightRecipientIds(actorId: number): Promise<number[]> {
    const actor = await this.prisma.user.findUnique({
      where: { id: actorId },
      include: { role: true },
    });
    if (!actor) return [];
    const isConsoleAdmin = Boolean((actor.role as { accesoConsoleAdmin?: boolean })?.accesoConsoleAdmin);

    const ids = new Set<number>();

    const admins = await this.prisma.user.findMany({
      where: { role: { accesoConsoleAdmin: true }, NOT: { id: actorId }, ...this.companyScope() },
      select: { id: true },
    });
    admins.forEach((u) => ids.add(u.id));

    const platformRows = await this.prisma.user.findMany({
      where: {
        email: { in: this.platformSuperEmails.map((e) => e.toLowerCase()) },
        NOT: { id: actorId },
      },
      select: { id: true },
    });
    platformRows.forEach((u) => ids.add(u.id));

    if (!isConsoleAdmin) {
      const supervisors = await this.getSupervisors(actorId);
      supervisors.forEach((s) => {
        if (s.id !== actorId) ids.add(s.id);
      });
    }

    return [...ids];
  }

  async notifySalesClientCreated(actorId: number, clientId: number, clientName: string, actorName: string) {
    try {
      // El token no trae el nombre: sin él los avisos decían «Usuario registró…».
      const nombreReal =
        actorName && actorName !== 'Usuario' ? actorName : await this.resolveActorName(actorId);
      const ceoIds = new Set(await this.getCeoUserIds());
      // Christian recibe el aviso con su propio formato: «Ana López agregó el cliente Plaza Dorada».
      for (const uid of ceoIds) {
        if (uid === actorId) continue;
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'SALES_CLIENT_CREATED',
          category: 'sales',
          title: `${persona(nombreReal)} agregó el cliente ${String(clientName || '').trim() || 'sin nombre'}`,
          message: 'Nuevo cliente en el padrón',
          icon: 'cliente',
          triggerUserId: actorId,
          relatedEntityId: clientId,
          entityType: 'SalesClient',
          relatedUrl: `/erp/clientes/${clientId}`,
          priority: 'normal',
          dedupeSeconds: 0,
        });
      }
      const recipients = (await this.getOperationalOversightRecipientIds(actorId)).filter((id) => !ceoIds.has(id));
      const msg = `${nombreReal} registró el cliente comercial «${clientName}».`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'SALES_CLIENT_CREATED',
          category: 'sales',
          title: 'Nuevo cliente (ventas)',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: clientId,
          entityType: 'SalesClient',
          relatedUrl: appUrls.erpClientes(clientId),
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Cliente registrado',
        message: `«${clientName}» se guardó correctamente en tu cartera.`,
        relatedEntityId: clientId,
        entityType: 'SalesClient',
        relatedUrl: appUrls.erpClientes(clientId),
      });
    } catch (error) {
      this.logger.error('notifySalesClientCreated', error);
    }
  }

  async notifySalesLeadCreated(actorId: number, leadId: number, label: string, actorName: string) {
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} creó el lead «${label}».`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'SALES_LEAD_CREATED',
          category: 'sales',
          title: 'Nuevo lead (ventas)',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: leadId,
          entityType: 'SalesLead',
          relatedUrl: appUrls.crmLead(leadId),
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Lead creado',
        message: `«${label}» quedó registrado.`,
        relatedEntityId: leadId,
        entityType: 'SalesLead',
        relatedUrl: appUrls.crmLead(leadId),
      });
    } catch (error) {
      this.logger.error('notifySalesLeadCreated', error);
    }
  }

  async notifySalesOpportunityCreated(actorId: number, opportunityId: number, title: string, actorName: string) {
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} abrió la oportunidad «${title}».`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'SALES_OPPORTUNITY_CREATED',
          category: 'sales',
          title: 'Nueva oportunidad',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: opportunityId,
          entityType: 'SalesOpportunity',
          relatedUrl: appUrls.crmOpportunity(opportunityId),
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Oportunidad creada',
        message: `«${title}» quedó en tu embudo.`,
        relatedEntityId: opportunityId,
        entityType: 'SalesOpportunity',
        relatedUrl: appUrls.crmOpportunity(opportunityId),
      });
    } catch (error) {
      this.logger.error('notifySalesOpportunityCreated', error);
    }
  }

  async notifySalesOpportunityStageChanged(
    actorId: number,
    opportunityId: number,
    title: string,
    prevStage: string,
    newStage: string,
    actorName: string,
  ) {
    if (prevStage === newStage) return;
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} movió «${title}» de ${prevStage} → ${newStage}.`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'SALES_OPPORTUNITY_STAGE_CHANGED',
          category: 'sales',
          title: 'Pipeline actualizado',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: opportunityId,
          entityType: 'SalesOpportunity',
          relatedUrl: appUrls.crmOpportunity(opportunityId),
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Etapa actualizada',
        message: `«${title}» ahora está en ${newStage}.`,
        relatedEntityId: opportunityId,
        entityType: 'SalesOpportunity',
        relatedUrl: appUrls.crmOpportunity(opportunityId),
      });
    } catch (error) {
      this.logger.error('notifySalesOpportunityStageChanged', error);
    }
  }

  /**
   * Actividad pasó a estatus finalizada: dirección recibe aviso; el responsable (o el mismo actor) recibe cierre amable.
   */
  async notifyActivityMarkedFinished(
    actorId: number,
    activityId: number,
    activityLabel: string,
    actorName: string,
    responsableId: number,
  ) {
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const actividad = nombreActividad(activityLabel);
      const quien = persona(actorName, 'Usuario');
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'ACTIVITY_COMPLETED',
          category: 'activities',
          title: `${actividad} finalizada`,
          message: `${quien} la marcó como finalizada`,
          icon: 'finalizada',
          triggerUserId: actorId,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: appUrls.erpActividad(activityId),
        });
      }

      if (responsableId === actorId) {
        await this.notificationsService.createNotification({
          userId: actorId,
          type: 'USER_ACTION_CONFIRMED',
          category: 'confirmations',
          title: `${actividad} finalizada`,
          message: 'La marcaste como finalizada',
          icon: 'finalizada',
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: appUrls.erpActividadEvidencias(activityId),
        });
      } else {
        await this.notificationsService.createNotification({
          userId: responsableId,
          type: 'ACTIVITY_COMPLETED',
          category: 'activities',
          title: `${actividad} finalizada`,
          message: `${quien} la marcó como finalizada`,
          icon: 'finalizada',
          triggerUserId: actorId,
          relatedEntityId: activityId,
          entityType: 'Activity',
          relatedUrl: appUrls.erpActividadEvidencias(activityId),
        });
      }
    } catch (error) {
      this.logger.error('notifyActivityMarkedFinished', error);
    }
  }

  private async resolveActorName(actorId: number): Promise<string> {
    const u = await this.prisma.user.findUnique({ where: { id: actorId }, select: { nombre: true } });
    const n = u?.nombre?.trim();
    return n && n.length > 0 ? n : 'Usuario';
  }

  async notifyPurchaseRequisitionCreated(actorId: number, requisitionId: number, reqNumber: string, title: string) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const requisicion = await this.prisma.purchaseRequisition.findFirst({ where: { id: requisitionId }, select: { companyId: true } });
      // Quienes la aprueban (`PROCUREMENT_APPROVE`). El aviso era «informativo» y nunca se generaba.
      const recipients = (await this.quienesDeciden(requisicion?.companyId, ['ceo', 'dir_admin'], actorId)).map((u) => u.id);
      const msg = `${actorName} pidió la requisición ${reqNumber}: «${title}».`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'PURCHASE_REQUISITION_CREATED',
          category: 'erp',
          title: 'Requisición de compra por aprobar',
          message: msg,
          priority: 'high',
          entrega: 'siempre',
          companyId: requisicion?.companyId ?? undefined,
          triggerUserId: actorId,
          relatedEntityId: requisitionId,
          entityType: 'PurchaseRequisition',
          relatedUrl: `/erp/procurement?tab=requisitions&id=${requisitionId}`,
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Requisición registrada',
        message: `${reqNumber} quedó creada.`,
        relatedEntityId: requisitionId,
        entityType: 'PurchaseRequisition',
        relatedUrl: MIS_PEDIDOS_URL,
      });
    } catch (error) {
      this.logger.error('notifyPurchaseRequisitionCreated', error);
    }
  }

  async notifyPurchaseRequisitionApproved(
    approverId: number,
    requesterId: number,
    requisitionId: number,
    reqNumber: string,
    title: string,
  ) {
    const approverName = await this.resolveActorName(approverId);
    try {
      const oversight = await this.getOperationalOversightRecipientIds(approverId);
      const msg = `${approverName} aprobó la requisición ${reqNumber}: «${title}».`;
      for (const uid of oversight) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'PURCHASE_REQUISITION_APPROVED',
          category: 'erp',
          title: 'Requisición aprobada',
          message: msg,
          triggerUserId: approverId,
          relatedEntityId: requisitionId,
          entityType: 'PurchaseRequisition',
          relatedUrl: `/erp/procurement?tab=requisitions&id=${requisitionId}`,
        });
      }
      if (requesterId && requesterId !== approverId) {
        await this.notificationsService.createNotification({
          userId: requesterId,
          type: 'PURCHASE_REQUISITION_APPROVED',
          category: 'confirmations',
          title: 'Tu requisición fue aprobada',
          message: `${approverName} aprobó ${reqNumber} («${title}»).`,
          triggerUserId: approverId,
          relatedEntityId: requisitionId,
          entityType: 'PurchaseRequisition',
          relatedUrl: MIS_PEDIDOS_URL,
        });
      }
    } catch (error) {
      this.logger.error('notifyPurchaseRequisitionApproved', error);
    }
  }

  async notifyPurchaseRequisitionRejected(
    approverId: number,
    requesterId: number,
    requisitionId: number,
    reqNumber: string,
    title: string,
    reason: string,
  ) {
    const approverName = await this.resolveActorName(approverId);
    try {
      const oversight = await this.getOperationalOversightRecipientIds(approverId);
      const msg = `${approverName} rechazó la requisición ${reqNumber}: «${title}». ${reason}`;
      for (const uid of oversight) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'PURCHASE_REQUISITION_REJECTED',
          category: 'erp',
          title: 'Requisición rechazada',
          message: msg,
          triggerUserId: approverId,
          relatedEntityId: requisitionId,
          entityType: 'PurchaseRequisition',
          relatedUrl: `/erp/procurement?tab=requisitions&id=${requisitionId}`,
          priority: 'high',
        });
      }
      if (requesterId && requesterId !== approverId) {
        await this.notificationsService.createNotification({
          userId: requesterId,
          type: 'PURCHASE_REQUISITION_REJECTED',
          category: 'confirmations',
          title: 'Requisición rechazada',
          message: `${approverName} rechazó ${reqNumber}. ${reason}`,
          triggerUserId: approverId,
          relatedEntityId: requisitionId,
          entityType: 'PurchaseRequisition',
          relatedUrl: MIS_PEDIDOS_URL,
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error('notifyPurchaseRequisitionRejected', error);
    }
  }

  async notifyPurchaseOrderCreated(actorId: number, purchaseOrderId: number, poNumber: string, supplierName: string) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const orden = await this.prisma.purchaseOrder.findFirst({ where: { id: purchaseOrderId }, select: { companyId: true } });
      // Nace «Por aprobar»: va a quienes la aprueban, y ellos sí se enteran.
      const recipients = (await this.quienesDeciden(orden?.companyId, ['ceo', 'dir_admin'], actorId)).map((u) => u.id);
      const msg = `${actorName} generó la orden ${poNumber} (proveedor: ${supplierName}).`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'PURCHASE_ORDER_CREATED',
          category: 'erp',
          title: 'Orden de compra por aprobar',
          message: msg,
          priority: 'high',
          entrega: 'siempre',
          companyId: orden?.companyId ?? undefined,
          triggerUserId: actorId,
          relatedEntityId: purchaseOrderId,
          entityType: 'PurchaseOrder',
          relatedUrl: `/erp/procurement?tab=orders&id=${purchaseOrderId}`,
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Orden de compra creada',
        message: `${poNumber} quedó registrada.`,
        relatedEntityId: purchaseOrderId,
        entityType: 'PurchaseOrder',
        relatedUrl: `/erp/procurement?tab=orders&id=${purchaseOrderId}`,
      });
    } catch (error) {
      this.logger.error('notifyPurchaseOrderCreated', error);
    }
  }

  /** A quien la hizo: que no se aprobó y por qué. */
  async notifyPurchaseOrderRejected(approverId: number, notifyUserId: number | null, purchaseOrderId: number, poNumber: string, motivo: string) {
    if (!notifyUserId || notifyUserId === approverId) return;
    try {
      const quien = await this.resolveActorName(approverId);
      await this.notificationsService.createNotification({
        userId: notifyUserId,
        type: 'PURCHASE_ORDER_REJECTED',
        category: 'erp',
        title: 'Orden de compra rechazada',
        message: `${quien} rechazó ${poNumber}: ${motivo}`,
        priority: 'high',
        entrega: 'siempre',
        triggerUserId: approverId,
        relatedEntityId: purchaseOrderId,
        entityType: 'PurchaseOrder',
        relatedUrl: `/erp/procurement?tab=orders&id=${purchaseOrderId}`,
      });
    } catch (error) {
      this.logger.error('notifyPurchaseOrderRejected', error);
    }
  }

  async notifyPurchaseOrderApproved(approverId: number, notifyUserId: number | null, purchaseOrderId: number, poNumber: string) {
    const approverName = await this.resolveActorName(approverId);
    try {
      const oversight = await this.getOperationalOversightRecipientIds(approverId);
      const msg = `${approverName} confirmó la orden de compra ${poNumber}.`;
      for (const uid of oversight) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'PURCHASE_ORDER_APPROVED',
          category: 'erp',
          title: 'Orden de compra confirmada',
          message: msg,
          triggerUserId: approverId,
          relatedEntityId: purchaseOrderId,
          entityType: 'PurchaseOrder',
          relatedUrl: `/erp/procurement?tab=orders&id=${purchaseOrderId}`,
        });
      }
      if (notifyUserId && notifyUserId !== approverId) {
        await this.notificationsService.createNotification({
          userId: notifyUserId,
          type: 'PURCHASE_ORDER_APPROVED',
          category: 'confirmations',
          title: 'OC confirmada',
          message: `${approverName} confirmó ${poNumber}.`,
          triggerUserId: approverId,
          relatedEntityId: purchaseOrderId,
          entityType: 'PurchaseOrder',
          relatedUrl: `/erp/procurement?tab=orders&id=${purchaseOrderId}`,
        });
      }
    } catch (error) {
      this.logger.error('notifyPurchaseOrderApproved', error);
    }
  }

  async notifyGoodsReceiptPosted(
    actorId: number,
    receiptId: number,
    receiptNumber: string,
    poNumber: string,
    purchaseOrderId: number,
    notifyCreatorId: number | null,
  ) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const oversight = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} registró recepción ${receiptNumber} para la OC ${poNumber}.`;
      for (const uid of oversight) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'GOODS_RECEIPT_POSTED',
          category: 'erp',
          title: 'Recepción de mercancía',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: receiptId,
          entityType: 'GoodsReceipt',
          relatedUrl: `/erp/procurement?tab=receipts&poId=${purchaseOrderId}`,
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Recepción guardada',
        message: `${receiptNumber} registrada para ${poNumber}.`,
        relatedEntityId: receiptId,
        entityType: 'GoodsReceipt',
        relatedUrl: `/erp/procurement?tab=receipts&poId=${purchaseOrderId}`,
      });
      if (notifyCreatorId && notifyCreatorId !== actorId) {
        await this.notificationsService.createNotification({
          userId: notifyCreatorId,
          type: 'GOODS_RECEIPT_POSTED',
          category: 'erp',
          title: 'Recepción en tu OC',
          message: `${actorName} registró ${receiptNumber} en ${poNumber}.`,
          triggerUserId: actorId,
          relatedEntityId: receiptId,
          entityType: 'GoodsReceipt',
          relatedUrl: `/erp/procurement?tab=receipts&poId=${purchaseOrderId}`,
        });
      }
    } catch (error) {
      this.logger.error('notifyGoodsReceiptPosted', error);
    }
  }

  async notifyStockMovementPosted(actorId: number, movementId: number, movementNumber: string, productLabel: string, type: string) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} registró movimiento ${movementNumber} (${type}) — ${productLabel}.`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'STOCK_MOVEMENT_POSTED',
          category: 'erp',
          title: 'Movimiento de inventario',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: movementId,
          entityType: 'StockMovement',
          relatedUrl: appUrls.erpAlmacen({ movementId }),
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Movimiento registrado',
        message: `${movementNumber} guardado.`,
        relatedEntityId: movementId,
        entityType: 'StockMovement',
        relatedUrl: appUrls.erpAlmacen({ movementId }),
      });
    } catch (error) {
      this.logger.error('notifyStockMovementPosted', error);
    }
  }

  async notifyJournalEntryPosted(actorId: number, entryId: number, entryNumber: string, description: string) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} contabilizó el asiento ${entryNumber}: ${description.slice(0, 120)}${description.length > 120 ? '…' : ''}`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'JOURNAL_ENTRY_POSTED',
          category: 'erp',
          title: 'Asiento contabilizado',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: entryId,
          entityType: 'JournalEntry',
          relatedUrl: `/erp/accounting?highlight=${entryId}`,
          priority: 'high',
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Asiento publicado',
        message: `${entryNumber} quedó en libros.`,
        relatedEntityId: entryId,
        entityType: 'JournalEntry',
        relatedUrl: `/erp/accounting?highlight=${entryId}`,
      });
    } catch (error) {
      this.logger.error('notifyJournalEntryPosted', error);
    }
  }

  async notifyInvoiceCreated(actorId: number, invoiceId: number, invoiceNumber: string, totalHint: string) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} creó la factura ${invoiceNumber} (${totalHint}).`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'INVOICE_CREATED',
          category: 'erp',
          title: 'Nueva factura',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: invoiceId,
          entityType: 'Invoice',
          relatedUrl: `/erp/invoicing?highlight=${invoiceId}`,
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Factura creada',
        message: `${invoiceNumber} registrada.`,
        relatedEntityId: invoiceId,
        entityType: 'Invoice',
        relatedUrl: `/erp/invoicing?highlight=${invoiceId}`,
      });
    } catch (error) {
      this.logger.error('notifyInvoiceCreated', error);
    }
  }

  async notifyPaymentRegistered(actorId: number, paymentId: number, invoiceNumber: string, amountLabel: string) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} registró pago ${amountLabel} sobre factura ${invoiceNumber}.`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'PAYMENT_REGISTERED',
          category: 'erp',
          title: 'Pago registrado',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: paymentId,
          entityType: 'Payment',
          relatedUrl: `/erp/invoicing?invoiceRef=${encodeURIComponent(invoiceNumber)}`,
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'Pago guardado',
        message: `${amountLabel} aplicado a ${invoiceNumber}.`,
        relatedEntityId: paymentId,
        entityType: 'Payment',
        relatedUrl: `/erp/invoicing?invoiceRef=${encodeURIComponent(invoiceNumber)}`,
      });
    } catch (error) {
      this.logger.error('notifyPaymentRegistered', error);
    }
  }

  /** Se deshizo un cobro o pago: lo saben los mismos que supieron del registro y quien lo había registrado. */
  async notifyPaymentUndone(
    actorId: number,
    p: { paymentId: number; invoiceId: number; invoiceNumber: string; amountLabel: string; esCobro: boolean; registradoPorId: number | null; motivo: string | null },
  ) {
    try {
      const actorName = await this.resolveActorName(actorId);
      const recipients = new Set(await this.getOperationalOversightRecipientIds(actorId));
      if (p.registradoPorId) recipients.add(p.registradoPorId);
      recipients.delete(actorId);
      const cosa = p.esCobro ? 'cobro' : 'pago';
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'PAYMENT_REGISTERED',
          category: 'erp',
          title: `Se deshizo un ${cosa}`,
          message: `${actorName} deshizo el ${cosa} de ${p.amountLabel} de la factura ${p.invoiceNumber}.${p.motivo ? ` Motivo: ${p.motivo}` : ''}`,
          triggerUserId: actorId,
          relatedEntityId: p.invoiceId,
          entityType: 'Invoice',
          relatedUrl: `/erp/invoicing/${p.invoiceId}`,
        });
      }
    } catch (error) {
      this.logger.error('notifyPaymentUndone', error);
    }
  }

  /**
   * Recipientes ejecutivos: superadmins + plataforma + directores comerciales.
   * Para alertas críticas de margen/presupuesto.
   */
  async getExecutiveRecipientIds(): Promise<number[]> {
    const ids = new Set<number>();

    const platform = await this.prisma.user.findMany({
      where: { email: { in: this.platformSuperEmails.map((e) => e.toLowerCase()) } },
      select: { id: true },
    });
    platform.forEach((u) => ids.add(u.id));

    const directors = await this.prisma.user.findMany({
      where: {
        role: {
          OR: [
            { accesoConsoleAdmin: true },
            { orgRoleKey: { in: ['ceo', 'director_admin', 'director_commercial', 'sales_manager'] } },
          ],
        },
        ...this.companyScope(),
      },
      select: { id: true },
    });
    directors.forEach((u) => ids.add(u.id));

    return [...ids];
  }

  /**
   * Alerta jerárquica de margen — al exceder presupuesto o caer bajo umbral.
   * Notifica al dueño comercial + directores comerciales + superadmins.
   */
  async notifyProjectMarginAlert(opts: {
    projectId: number;
    projectName: string;
    ownerId?: number | null;
    marginPercent: number;
    severity: 'overspend' | 'low_margin';
    actualMargin: number;
    budget: number;
  }) {
    try {
      const recipients = new Set(await this.getExecutiveRecipientIds());
      if (opts.ownerId) recipients.add(opts.ownerId);

      const severityText = opts.severity === 'overspend' ? 'Sobrepresupuesto' : 'Margen bajo';
      const title = `${severityText} · ${opts.projectName}`;
      const message =
        opts.severity === 'overspend'
          ? `El proyecto «${opts.projectName}» excedió el presupuesto. Margen real: ${opts.marginPercent.toFixed(1)}% (${opts.actualMargin.toFixed(2)} / ${opts.budget.toFixed(2)}).`
          : `El proyecto «${opts.projectName}» tiene margen real ${opts.marginPercent.toFixed(1)}% (debajo del 10%). Revisa costos reales.`;

      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'SALES_PROJECT_MARGIN_ALERT',
          category: 'sales',
          title,
          message,
          relatedEntityId: opts.projectId,
          entityType: 'SalesProject',
          relatedUrl: appUrls.erpProyectos(opts.projectId),
          priority: 'high',
          // El cron corre diario: mandaba lo mismo todos los días a cada directivo. Una vez por semana basta.
          dedupeSeconds: 7 * 24 * 60 * 60,
        });
      }
    } catch (error) {
      this.logger.error('notifyProjectMarginAlert', error);
    }
  }

  async notifyMaintenanceWorkOrderCreated(
    actorId: number,
    workOrderId: number,
    orderNumber: string,
    title: string,
    assignedToId: number | null,
  ) {
    const actorName = await this.resolveActorName(actorId);
    try {
      const recipients = await this.getOperationalOversightRecipientIds(actorId);
      const msg = `${actorName} abrió OT ${orderNumber}: «${title}».`;
      for (const uid of recipients) {
        await this.notificationsService.createNotification({
          userId: uid,
          type: 'MAINTENANCE_WORK_ORDER_CREATED',
          category: 'erp',
          title: 'Nueva orden de mantenimiento',
          message: msg,
          triggerUserId: actorId,
          relatedEntityId: workOrderId,
          entityType: 'MaintenanceOrder',
          relatedUrl: appUrls.opsMaintenance(workOrderId),
        });
      }
      await this.notificationsService.createNotification({
        userId: actorId,
        type: 'USER_ACTION_CONFIRMED',
        category: 'confirmations',
        title: 'OT creada',
        message: `${orderNumber} registrada.`,
        relatedEntityId: workOrderId,
        entityType: 'MaintenanceOrder',
        relatedUrl: appUrls.opsMaintenance(workOrderId),
      });
      if (assignedToId && assignedToId !== actorId) {
        await this.notificationsService.createNotification({
          userId: assignedToId,
          type: 'MAINTENANCE_WORK_ORDER_CREATED',
          category: 'erp',
          title: 'OT asignada a ti',
          message: `${actorName} te asignó ${orderNumber}: «${title}».`,
          triggerUserId: actorId,
          relatedEntityId: workOrderId,
          entityType: 'MaintenanceOrder',
          relatedUrl: appUrls.opsMaintenance(workOrderId),
          priority: 'high',
        });
      }
    } catch (error) {
      this.logger.error('notifyMaintenanceWorkOrderCreated', error);
    }
  }
}
