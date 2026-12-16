import { Injectable, Logger, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { appUrls } from '../common/app-urls.js';
import { isNonEmployeeEmail } from '../common/platform-accounts.js';
import { workDateColumn, workDateKey, workDayStart } from '../common/time/workday.js';
import { ACTIVITY_STATUS, statusVariants } from './activity-status.js';
import { limiteDeEntrega } from './semaforo-actividad.js';
import { QUE_SIGUE_EN_AVISOS } from '../me/que-sigue.js';
import { avisoJefeSinActividad, callados } from '../attendance/motivos-aviso.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { primerNombre } from '../celebrations/celebraciones.js';
import {
  avisosDeLaRacha,
  avisoPorVencer,
  avisoSinActividad,
  INSISTENCIA_FABRICA,
  reglasInsistenciaDesde,
  type ReglasInsistencia,
  ejecutoresDeActividad,
  horarioDeRecordatorios,
  minutosAlLimite,
  necesitaActividad,
  tocaAvisoPorVencer,
  tocaAvisoSinActividad,
  yaEntrego,
} from './recordatorios-jornada.js';

/** Lo que todavía corre plazo: sin entregar ni cerrar («Por Validar» ya está cumplida). */
const ABIERTAS = [
  ACTIVITY_STATUS.PENDIENTE,
  ACTIVITY_STATUS.ASIGNADA,
  ACTIVITY_STATUS.EN_PROCESO,
  ACTIVITY_STATUS.RECHAZADA,
].flatMap((s) => statusVariants(s));

/**
 * Cada 5 minutos, solo con la jornada abierta (checó entrada y no ha salido): push escalonado a quien
 * no tiene actividad corriendo y, cada 30 min, a quien se le vence una sin entregar. Reglas en
 * `recordatorios-jornada.ts`. El cron no trae empresa en el request: todo filtra por `companyId`.
 */
@Injectable()
export class RecordatoriosJornadaService {
  private readonly logger = new Logger(RecordatoriosJornadaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /** Parámetros › Avisos de cada empresa en jornada; si no se pueden leer rigen las de fábrica (el aviso no se cae). */
  private async insistenciaPorEmpresa(empresas: Iterable<number>): Promise<(companyId: number) => ReglasInsistencia> {
    const reglas = new Map<number, ReglasInsistencia>();
    if (this.parametros) {
      await Promise.all(
        [...new Set(empresas)].map(async (id) => {
          const crudas = await this.parametros!.insistencia(id).catch(() => null);
          if (crudas) reglas.set(id, reglasInsistenciaDesde(crudas));
        }),
      );
    }
    return (companyId) => reglas.get(companyId) ?? INSISTENCIA_FABRICA;
  }

  /** La sugerencia de «¿Qué sigue?» para este aviso. Si no hay o algo falla, dice lo de siempre. */
  private async textoSinActividad(userId: number, companyId: number, abiertas: number, enviadosHoy: number) {
    const base = { ...avisoSinActividad(abiertas), relatedUrl: '/erp/pizarra?vista=mias' };
    if (!QUE_SIGUE_EN_AVISOS) return base;
    try {
      const queSigue = this.moduleRef?.get<{ paraAviso(u: number, c: number, n: number): Promise<typeof base | null> }>('QUE_SIGUE_AVISOS', { strict: false });
      return (await queSigue?.paraAviso(userId, companyId, enviadosHoy)) ?? base;
    } catch (error) {
      this.logger.warn(`aviso sin sugerencia: ${(error as Error).message}`);
      return base;
    }
  }

  private async leerMotivos(ids: number[], hoy: Date) {
    try {
      return await this.prisma.motivoAviso.findMany({
        where: { userId: { in: ids }, fecha: hoy, aviso: 'sin_actividad' },
        select: { userId: true, aviso: true, estado: true, hasta: true },
      });
    } catch {
      // Sin la tabla (antes de migrar) o con un mock viejo: nadie tiene motivo.
      return [] as Array<{ userId: number; aviso: string; estado: string; hasta: Date | null }>;
    }
  }

  /** Al jefe directo, una vez por racha (el dedupe dura lo que lleva la racha). A la campana. */
  private async avisarAlJefe(userId: number, companyId: number, avisos: number, desde: Date, ahora: Date) {
    try {
      const persona = await this.prisma.user.findUnique({ where: { id: userId }, select: { nombre: true, managerId: true } });
      const jefe = persona?.managerId;
      if (!jefe || jefe === userId) return;
      const { title, message } = avisoJefeSinActividad({ nombre: primerNombre(persona?.nombre) || 'Alguien de tu equipo', avisos });
      await this.notifications.createNotification({
        userId: jefe,
        type: 'SLA_ALERT',
        category: 'activities',
        title,
        message,
        icon: 'atraso',
        relatedEntityId: userId,
        triggerUserId: userId,
        entityType: 'SinActividadJefe',
        relatedUrl: `/erp/pizarra/${userId}`,
        priority: 'high',
        channel: 'ops',
        dedupeSeconds: Math.max(60, Math.ceil((ahora.getTime() - desde.getTime()) / 1000)),
        companyId,
      });
    } catch (error) {
      this.logger.warn(`Aviso al jefe de u${userId}: ${(error as Error).message}`);
    }
  }

  @Cron('*/5 * * * *', { name: 'recordatorios-jornada' })
  async correr() {
    await runScheduledJob('actividades:recordatorios-jornada', this.logger, () => this.revisar());
  }

  /** Expuesto para las pruebas. Devuelve cuántos avisos de cada tipo se mandaron. */
  async revisar(ahora = new Date()): Promise<{ sinActividad: number; porVencer: number }> {
    const vacio = { sinActividad: 0, porVencer: 0 };
    if (!horarioDeRecordatorios(ahora)) return vacio;
    const hoy = workDateColumn(ahora);

    const dias = await this.prisma.attendanceDay.findMany({
      where: { date: hoy, isOpen: true },
      select: { userId: true, companyId: true, lastEntryAt: true, user: { select: { email: true, isActive: true } } },
    });
    const enJornada = new Map<number, number>();
    const entradaDe = new Map<number, Date>();
    for (const d of dias) {
      if (d.user?.isActive === false || isNonEmployeeEmail(d.user?.email)) continue;
      enJornada.set(d.userId, d.companyId);
      if (d.lastEntryAt) entradaDe.set(d.userId, d.lastEntryAt);
    }
    if (!enJornada.size) return vacio;
    const ids = [...enJornada.keys()];
    const inicioDelDia = workDayStart(ahora);

    const [comidasDeHoy, sesiones, avisados, actividades, motivos] = await Promise.all([
      this.prisma.lunchBreak.findMany({
        where: { userId: { in: ids }, date: hoy },
        select: { userId: true, checkoutTime: true },
      }),
      this.prisma.activityWorkSession.findMany({
        where: { userId: { in: ids }, OR: [{ endedAt: null }, { endedAt: { gte: inicioDelDia } }] },
        select: { userId: true, endedAt: true },
      }),
      this.prisma.notification.findMany({
        where: {
          userId: { in: ids },
          type: 'SLA_ALERT',
          entityType: 'User',
          entrega: 'recordatorio',
          createdAt: { gte: inicioDelDia },
        },
        select: { userId: true, createdAt: true },
      }),
      this.prisma.activity.findMany({
        where: {
          deletedAt: null,
          estatus: { in: ABIERTAS },
          OR: [{ responsableId: { in: ids } }, { assignees: { some: { userId: { in: ids }, retiradoAt: null } } }],
        },
        select: {
          id: true,
          companyId: true,
          anNumber: true,
          titulo: true,
          responsableId: true,
          assignmentCharge: true,
          fechaInicio: true,
          fechaMaxima: true,
          fechaEntregaEsperada: true,
          periodoInicio: true,
          periodoFin: true,
          assignees: {
            where: { retiradoAt: null },
            select: { userId: true, rol: true, asignadoAt: true, finRealAt: true },
          },
          activityEvidences: { select: { userId: true, status: true } },
        },
        take: 1000,
      }),
      this.leerMotivos(ids, hoy),
    ]);
    // Quien dejó un motivo válido (en junta, en traslado…) no recibe el aviso mientras dure su pausa.
    const conMotivo = callados(motivos, 'sin_actividad', ahora);
    const enComida = new Set(comidasDeHoy.filter((c) => !c.checkoutTime).map((c) => c.userId));
    const conReloj = new Set(sesiones.filter((s) => !s.endedAt).map((s) => s.userId));
    /** Desde cuándo no tiene reloj: lo último entre su entrada, su último reloj y su regreso de comer. */
    const sinRelojDesde = new Map<number, Date>(entradaDe);
    const masReciente = (userId: number, fecha: Date | null) => {
      const actual = sinRelojDesde.get(userId);
      if (fecha && (!actual || fecha.getTime() > actual.getTime())) sinRelojDesde.set(userId, fecha);
    };
    for (const s of sesiones) masReciente(s.userId, s.endedAt);
    for (const c of comidasDeHoy) masReciente(c.userId, c.checkoutTime);
    const avisadosHoy = new Map<number, Date[]>();
    for (const a of avisados) avisadosHoy.set(a.userId, [...(avisadosHoy.get(a.userId) ?? []), a.createdAt]);

    // Lo abierto de cada quien (para el texto) y los avisos de «se te vence».
    const abiertasDe = new Map<number, number>();
    const porVencer: Array<{ userId: number; companyId: number; a: (typeof actividades)[number]; minutos: number }> = [];
    const diaDeHoy = workDateKey(ahora);
    for (const a of actividades) {
      const limite = limiteDeEntrega(a);
      const minutos = minutosAlLimite(limite, ahora);
      const limiteEsDeHoy = limite != null && workDateKey(limite) === diaDeHoy;
      for (const userId of ejecutoresDeActividad({ ...a, assignees: a.assignees.map((m) => ({ ...m, rol: String(m.rol) })) })) {
        if (!enJornada.has(userId)) continue;
        const entregada = yaEntrego(userId, a);
        if (!entregada) abiertasDe.set(userId, (abiertasDe.get(userId) ?? 0) + 1);
        if (minutos != null && tocaAvisoPorVencer({ minutos, entregada, enJornada: true, limiteEsDeHoy })) {
          porVencer.push({ userId, companyId: a.companyId, a, minutos });
        }
      }
    }

    // Avisos inteligentes (Adam, 11-12-2026: «en cuanto ya tenga actividad, se quita esa notificación»): al jefe se le
    // borra el «X no tiene actividad» de quien ya arrancó algo, salió a comer o cerró su jornada.
    const siguenSinActividad = [...enJornada.keys()].filter(
      (userId) => necesitaActividad({ enJornada: true, enComida: enComida.has(userId), relojCorriendo: conReloj.has(userId) }),
    );
    await this.prisma.notification
      .deleteMany({
        where: {
          type: 'SLA_ALERT',
          entityType: 'SinActividadJefe',
          ...(siguenSinActividad.length ? { relatedEntityId: { notIn: siguenSinActividad } } : {}),
        },
      })
      .catch((error: unknown) => this.logger.warn(`No se quitaron avisos resueltos: ${(error as Error).message}`));

    const insistencia = await this.insistenciaPorEmpresa(enJornada.values());

    let sinActividad = 0;
    for (const [userId, companyId] of enJornada) {
      if (!necesitaActividad({ enJornada: true, enComida: enComida.has(userId), relojCorriendo: conReloj.has(userId) })) {
        continue;
      }
      if (conMotivo.has(userId)) continue;
      const desde = sinRelojDesde.get(userId) ?? inicioDelDia;
      const reglas = insistencia(companyId);
      if (!tocaAvisoSinActividad({ desde, enviadosHoy: avisadosHoy.get(userId) ?? [], ahora }, reglas)) continue;
      const texto = await this.textoSinActividad(userId, companyId, abiertasDe.get(userId) ?? 0, avisadosHoy.get(userId)?.length ?? 0);
      const { title, relatedUrl } = texto;
      const racha = avisosDeLaRacha(desde, avisadosHoy.get(userId) ?? []) + 1;
      // Desde el segundo aviso, la salida honesta: si de verdad no puede, que deje su motivo.
      const message = racha >= 2 ? `${texto.message} Si no puedes, registra tu motivo.` : texto.message;
      const ok = await this.notifications.createNotification({
        userId,
        type: 'SLA_ALERT',
        category: 'activities',
        title,
        message,
        icon: 'atraso',
        relatedEntityId: userId,
        entityType: 'User',
        relatedUrl,
        priority: 'high',
        channel: 'ops',
        // La tarjeta del teléfono se reemplaza, no se apila; uno por corrida del cron (en iOS con `reemplazar`).
        collapseKey: `nx_sin_actividad_u${userId}`,
        reemplazar: true,
        entrega: 'recordatorio',
        dedupeSeconds: 4 * 60,
        companyId,
      });
      if (ok) sinActividad += 1;
      if (ok && racha >= reglas.jefeSinActividadDesde) await this.avisarAlJefe(userId, companyId, racha, desde, ahora);
    }

    let vence = 0;
    for (const v of porVencer) {
      const { title, message } = avisoPorVencer({ anNumber: v.a.anNumber, titulo: v.a.titulo, minutos: v.minutos });
      const ok = await this.notifications.createNotification({
        userId: v.userId,
        type: 'ACTIVITY_OVERDUE',
        category: 'activities',
        title,
        message,
        icon: 'vencida',
        relatedEntityId: v.a.id,
        entityType: 'Activity',
        relatedUrl: appUrls.erpActividad(v.a.id),
        priority: 'high',
        channel: 'ops',
        collapseKey: `nx_vence_${v.a.id}_u${v.userId}`,
        reemplazar: true,
        entrega: 'recordatorio',
        dedupeSeconds: (insistencia(v.companyId).cadaPorVencerMin - 1) * 60,
        companyId: v.companyId,
      });
      if (ok) vence += 1;
    }

    // Cuenta también los que el dedupe dejó pasar sin repetir (createNotification devuelve el previo).
    if (sinActividad || vence) {
      this.logger.log(`Recordatorios de jornada: ${sinActividad} sin actividad, ${vence} por vencer`);
    }
    return { sinActividad, porVencer: vence };
  }
}
