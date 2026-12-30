import { rechazoEntradaYaRegistrada, rechazoSalidaYaRegistrada, type RechazoChecada } from './mensajes-checada';
import { ParametrosService } from '../parametros/parametros.service.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  ForbiddenException,
  Logger,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAttendanceDto } from './dto/create-attendance.dto';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service';
import { NotificationsService, type INotificationPayload } from '../notifications/notifications.service';
import { PERMISSIONS } from '../common/permissions.js';
import { soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { detectDeviceFromUserAgent } from '../common/device-detector.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { NotificationType, Prisma } from '@prisma/client';
import { saveBase64Photo } from '../common/file-upload.util';
import { getUploadSubdir } from '../common/upload-paths';
import { unlink } from 'fs/promises';
import { basename, join } from 'path';
import { horaAviso } from '../notifications/notification-push-meta.js';
import { ReglasNuevasService } from '../common/reglas-nuevas/reglas-nuevas.service.js';
import {
  criteriosDeChecadaRepetida,
  esChecadaRepetida,
  esDeLaJornada,
  mensajeChecadaRepetida,
  type TipoChecada,
} from './checada-ya-guardada.js';
import { isCeoEquivalentEmail, sinChecador, PLATFORM_SUPER_ADMIN_EMAILS, PLATFORM_DEVELOPER_EMAIL } from '../common/platform-accounts.js';
import { alcanzaA, esDeTodaLaEmpresa } from '../me/equipo-alcance.js';
import { cerrarSesionesDeUsuario } from '../activities/sessions/activity-sessions.service.js';
import { mensajeFrenoSalida, salidaConfirmada, VENTANA_CONFIRMAR_SALIDA_MS } from './freno-salida.js';
import {
  dentroDeVentanaPropia,
  mensajeSalidaDeshecha,
  type ActividadEnRiesgo,
  type NoCumplidaRegresada,
} from './deshacer-salida.js';
import { ACTIVITY_STATUS, statusVariants } from '../activities/activity-status.js';
import { ejecutoresDeActividad, yaEntrego } from '../activities/recordatorios-jornada.js';
import { limiteDeEntrega } from '../activities/semaforo-actividad.js';
import { buscarPorCerrar } from '../activities/por-cerrar.js';
import { NO_CUMPLIDA_VIGENTE_DESDE } from '../activities/incumplimiento.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { HorarioService } from './horario/horario.service.js';
import { retardosDelDia } from './retardo-del-dia.js';
import { TURNO_DE_NOCHE_MS, parseWorkDate, workDateColumn, workDateKey, workDayBounds, workDayEnd, workDayStart } from '../common/time/workday.js';
import { DOMAIN_EVENTS, type EntradaDeJornada, type SalidaDeJornada } from '../domain-events/domain-event.types.js';
import { diaDeGuardia } from '../guardias/guardias-reglas.js';
import { festivoSinLaborar } from '../festivos/festivos-datos.js';
import { mensajeFestivoSinLaborar } from '../festivos/festivos-reglas.js';
import {
  AttendanceJustificationsService,
  type AttendanceJustificationDto,
} from './attendance-justifications.service';
import {
  ETIQUETA_MOTIVO_RECHAZO,
  MENSAJE_SOLO_APP,
  WEB_CHECKIN_SETTING_KEY,
  ventanaWebCheckin,
  claveWebCheckinPersona,
  type VentanaWebCheckin,
  MENSAJE_UBICACION_SIMULADA,
  MENSAJE_SIN_CONEXION_FUERA_DE_VENTANA,
  MENSAJE_UBICACION_VIEJA,
  MENSAJE_VIAJE_IMPOSIBLE,
  MOTIVO_RECHAZO,
  MOTIVO_VALIDACION,
  RADIO_SITIO_M,
  REPETIDAS_PARA_SOSPECHAR,
  combinarValidacion,
  coordenadaRepetida,
  edadDelPunto,
  evaluarUbicacion,
  clienteNativoSinIdentidad,
  deviceInfoNativo,
  horaCierreAutomatico,
  motivoCorreccionValido,
  origenChecada,
  resolverHoraChecada,
  sitioOficina,
  viajeImposible,
  type MotivoRechazo,
  type OrigenChecada,
  type PuntoChecada,
  type SitioPermitido,
  type ValidacionChecada,
  esEntradaDeNoche,
  diaDeJornadaParaEntrada,
  JORNADA_NOCHE_TOPE_H,
} from './asistencia-confiable.js';
import { estadoPorFalla, registrarEstadoUbicacion, tramosSinUbicacionDe } from './estado-ubicacion.js';
import {
  minutosDespues,
  motivoUbicacionPosterior,
  puntoSirveParaEntrada,
  validacionTrasUbicacionPosterior,
} from './ubicacion-posterior.js';
import { rechazoPorUbicacion } from './ubicacion-obligatoria.js';

/**
 * El choque del índice único de una entrada o una salida (dos peticiones al mismo tiempo). Es el mismo 400 con el mismo
 * texto de siempre: al ser un `BadRequestException`, quien lo atrape no lo ve distinto. Existe para que `register`
 * distinga este choque de cualquier otro 400 y pueda releer la checada que ganó la carrera.
 */
export class ChecadaDuplicadaError extends BadRequestException {
  constructor(
    readonly tipo: TipoChecada,
    /** La foto que esta petición alcanzó a guardar en disco antes del choque (queda huérfana si se responde «ya estaba»). */
    readonly photoUrl: string | null,
    rechazo: RechazoChecada,
  ) {
    super(rechazo);
  }
}

type ChecadaConUsuario = Prisma.AttendanceGetPayload<{ include: { user: true } }>;
/** Lo que `register` contesta cuando el toque repite a una checada ya guardada (regla `idempotencia_checada` activa). */
type RespuestaChecadaRepetida = {
  message: string;
  data: ChecadaConUsuario;
  day: Prisma.AttendanceDayGetPayload<object> | null;
  repetida: true;
};

/** Hasta cuántos días atrás dirección y RH quitan una entrada (Adam, 20-12-2026). */
export const DIAS_ATRAS_CORRECCION = 62;

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeGateway: RealtimeGateway,
    private readonly notificationHierarchy: NotificationHierarchyService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly domainEvents?: DomainEventBusService,
    @Optional() private readonly horarioSvc?: HorarioService,
    /** Regla en aprendizaje `idempotencia_checada`. Opcional: sin ella (o si falla) todo se porta como siempre. */
    @Optional() private readonly reglas?: ReglasNuevasService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  /**
   * Horario programado para ese día. Sin uno propio del día devuelve null y rige la regla histórica
   * (entrada + jornada, tope 23:30): el 10:00–18:00 por omisión no debe cerrar un turno de noche.
   */
  private async horarioCitadoDe(
    userId: number,
    fechaIsoOrDate: string | Date,
    companyId: number,
  ) {
    if (!this.horarioSvc) return null;
    const fecha =
      typeof fechaIsoOrDate === 'string'
        ? fechaIsoOrDate.slice(0, 10)
        : workDateKey(fechaIsoOrDate);
    try {
      const horario = await this.horarioSvc.horarioDeTolerante(userId, fecha, companyId);
      return horario.fuente === 'horario_dia' ? horario : null;
    } catch {
      return null;
    }
  }

  /** Aviso con push (NotificationsService); sin él (pruebas) queda solo en la campana como antes. */
  private async avisar(payload: INotificationPayload) {
    if (this.notifications) {
      await this.notifications.createNotification(payload);
      return;
    }
    const { channel: _c, collapseKey: _k, excludeActor: _e, dedupeSeconds: _d, icon: _i, ...data } = payload;
    await this.prisma.notification.create({ data: { ...data, type: data.type as NotificationType } });
  }

  /**
   * Quien aún no tiene foto de perfil toma la de su checada (cámara en vivo): así su cara aparece
   * en la pizarra, el chat y los avisos del teléfono. Los terminales de acceso no entregan la foto
   * enrolada por ISAPI (404), así que esta es la fuente real disponible. Nunca reemplaza una foto
   * que la persona ya subió.
   */
  private async usarFotoComoAvatarSiFalta(userId: number, photoUrl?: string | null, avatarActual?: string | null) {
    if (!photoUrl || (avatarActual || '').trim()) return;
    try {
      await this.prisma.user.updateMany({ where: { id: userId, avatarUrl: null }, data: { avatarUrl: photoUrl } });
    } catch (err) {
      this.logger.warn(`No se pudo usar la foto de checada como avatar (userId=${userId}): ${(err as Error).message}`);
    }
  }

  private persistAttendancePhoto(photoBase64?: string | null): string | null {
    if (!photoBase64 || !photoBase64.trim()) return null;
    try {
      const saved = saveBase64Photo(photoBase64, __dirname, 'attendance');
      // Nunca guardar data-URI en DB (rompe listados y el disco queda vacío).
      if (!saved || saved.startsWith('data:')) {
        this.logger.warn('Foto de asistencia no persistió a archivo; se omite photoUrl');
        return null;
      }
      return saved.startsWith('/uploads/')
        ? saved
        : `/uploads/${saved.replace(/^\//, '')}`;
    } catch (err) {
      this.logger.warn(`No se pudo persistir foto de asistencia: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Coordenadas reales, o `null` si el teléfono no tenía ubicación.
   *
   * La app publicada manda `0.0, 0.0` cuando el usuario niega el permiso de
   * ubicación, y `Number.isFinite(0)` es `true`: el cero pasaba el filtro y se
   * guardaba como si fuera un punto medido. Son coordenadas en el golfo de
   * Guinea, a 9.000 km de Puebla, y quedan en la misma columna que las buenas.
   *
   * Aquí NO se rechaza la petición: la versión de la app que la gente ya tiene
   * instalada seguiría mandando el cero y dejaría a medio equipo sin poder
   * fichar. Se acepta el registro y se guarda la ubicación como ausente, que es
   * lo que de verdad hubo. El rechazo duro se puede activar cuando la v2 esté
   * desplegada (ver `.ai/auditoria-2026-09/14-integridad-datos-remediacion.md`).
   */
  private realCoords(
    latitude?: number | null,
    longitude?: number | null,
  ): { latitude: number; longitude: number } | null {
    if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    // El (0,0) exacto no es una lectura de GPS, es el valor por defecto.
    if (latitude === 0 && longitude === 0) return null;
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
    return { latitude, longitude };
  }

  private isSuperAdminEmail(email?: string | null) {
    if (!email) return false;
    const normalized = email.toLowerCase();
    return (PLATFORM_SUPER_ADMIN_EMAILS as readonly string[]).includes(normalized) || isCeoEquivalentEmail(normalized);
  }

  /**
   * Dia laboral de un instante, listo para una columna `@db.Date`.
   *
   * Antes era `setHours(0,0,0,0)` sobre hora local, que en el contenedor es
   * UTC: una salida a las 19:18 de Mexico caia en el dia siguiente.
   */
  private getDateOnly(date: Date) {
    return workDateColumn(date);
  }

  /**
   * Minutos que lleva corriendo una jornada todavía abierta.
   *
   * El corte es el menor entre el fin del rango consultado y **el fin de esa
   * misma jornada**. Sin el segundo tope, una entrada de la que nadie registró
   * salida seguía acumulando tiempo indefinidamente: en los datos reales había
   * una del 16 de julio sumando 710 horas porque la siguiente salida era del 15
   * de agosto. Una jornada no puede durar más que su propio día.
   */
  private computeOpenMinutes(lastEntryAt: Date | null, rangeEnd: Date) {
    if (!lastEntryAt) return 0;
    const start = lastEntryAt.getTime();
    if (Number.isNaN(start)) return 0;
    const finDeSuJornada = workDayEnd(lastEntryAt).getTime();
    const end = Math.min(rangeEnd.getTime(), finDeSuJornada);
    if (end <= start) return 0;
    return Math.max(0, Math.floor((end - start) / 60000));
  }

  /**
   * Faltas justificadas por persona en el rango: «Falta justificada · motivo» en vez de «Sin checada».
   * No son checadas ni jornada; van aparte para que nadie las sume como horas.
   */
  private async justificacionesPorPersona(
    userIds: number[],
    from: string,
    to: string,
    tenantId: number,
  ): Promise<Map<number, AttendanceJustificationDto[]>> {
    // Pruebas con Prisma simulado sin la tabla: sin faltas justificadas.
    if (!userIds.length || !(this.prisma as { attendanceJustification?: unknown }).attendanceJustification) {
      return new Map();
    }
    try {
      return await new AttendanceJustificationsService(this.prisma).listForUsers(userIds, from, to, tenantId);
    } catch (err) {
      this.logger.warn(`No se pudieron leer las faltas justificadas: ${(err as Error).message}`);
      return new Map();
    }
  }

  /** `AAAA-MM-DD` se interpreta como dia de la zona de la empresa. */
  private parseDateInput(value: string) {
    return parseWorkDate(value);
  }

  async getCurrentDay(userId: number, companyId?: number | null) {
    if (!userId) throw new BadRequestException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const openDay = await this.prisma.attendanceDay.findFirst({
      where: { userId, isOpen: true, ...companyWhere(tenantId) },
      orderBy: { date: 'desc' },
    });
    return openDay ?? null;
  }

  /** Reabre jornada si hay entrada sin salida pero attendanceDay quedó inconsistente. */
  private async reconcileOpenDay(userId: number, referenceDate: Date, companyId: number) {
    const { start: dayStart, end: dayEnd } = workDayBounds(referenceDate);
    const tenant = companyWhere(companyId);
    // Una salida con hora FUTURA (una corrección con el año mal puesto) no es una salida que ya pasó: no cierra nada y
    // no puede dejar a la persona sin poder checar. La de un turno de noche siempre es anterior a este momento.
    const ahora = new Date();

    const [entry, exit] = await Promise.all([
      this.prisma.attendance.findFirst({
        where: {
          userId,
          type: 'entrada',
          timestamp: { gte: dayStart, lte: dayEnd },
          ...tenant,
        },
        orderBy: { timestamp: 'desc' },
      }),
      // La salida de una jornada NO está acotada por el día de calendario de su entrada: la de un turno de noche (entró
      // el lunes 22:00, salió el martes 08:00) cae al día siguiente. Con tope `lte: dayEnd` esta consulta no la veía y
      // `reconcileOpenDay(ayer)` REABRÍA una jornada ya cerrada; el cierre atómico de `cerrarJornadaUnaVez` la volvía a
      // cerrar sumando otra vez los minutos (1,200 en vez de 600) cuando una segunda salida llegaba después de la primera.
      // Basta con que haya una salida desde el inicio de ese día en adelante (y que ya haya ocurrido): toda salida
      // posterior a la entrada cierra su jornada. Lo que ya era «cerrada» (salida dentro del día) sigue igual: solo deja
      // de reabrirse lo que no debía.
      this.prisma.attendance.findFirst({
        where: {
          userId,
          type: 'salida',
          timestamp: { gte: dayStart, lte: ahora },
          ...tenant,
        },
        orderBy: { timestamp: 'desc' },
      }),
    ]);

    if (!entry) return null;
    const dia = workDateColumn(referenceDate);
    if (exit) {
      // Una salida DESPUÉS de la entrada la cierra. Una salida ANTERIOR (la de la mañana de un turno de noche, 06:00,
      // y hoy entró a las 09:00) es de otra jornada: no cuenta, pero solo se ignora cuando la entrada es de esta
      // jornada (su workDate es el de la fila que se reabre); en cualquier otro caso se deja como siempre.
      const despues = exit.timestamp.getTime() >= entry.timestamp.getTime();
      const esDeEstaJornada = entry.workDate instanceof Date && entry.workDate.getTime() === dia.getTime();
      if (despues || !esDeEstaJornada) return null;
    }

    // Si esa jornada YA tiene su salida (con otra hora que la consulta de arriba no ve: una que aún no llega o una de
    // antes de ese día), reabrirla es una trampa: la salida de la persona choca con el índice único (una salida por
    // persona y día de jornada), falla y la jornada se queda abierta con 0 min. Se deja como está.
    const salidaDeEsaJornada = await this.prisma.attendance.findFirst({
      where: { userId, type: 'salida', workDate: dia, ...tenant },
      select: { id: true },
    });
    if (salidaDeEsaJornada) return null;

    return this.prisma.attendanceDay.upsert({
      where: { companyId_userId_date: { companyId, userId, date: dia } },
      create: {
        userId,
        date: dia,
        totalMinutes: 0,
        lastEntryAt: entry.timestamp,
        isOpen: true,
        companyId,
      },
      update: {
        // Se llega aquí solo cuando esta jornada NO tiene ninguna salida (ni posterior a la entrada ni con su workDate):
        // no hay un tramo cerrado que respalde minutos ya guardados (el índice único deja una entrada y una salida por
        // persona y día de jornada, y un segundo turno es OTRA jornada, otra fila). Si la fila los traía, son de una
        // salida que se borró (deshacer la de un turno de noche) o de un cierre a medias: el cierre de abajo suma
        // `ahora − entrada` encima y los contaba dos veces (1,110 en vez de 630). Una jornada con entrada y sin salida
        // vale 0, como la deja `recalcularJornada`.
        totalMinutes: 0,
        lastEntryAt: entry.timestamp,
        isOpen: true,
      },
    });
  }

  async getHistory(userId: number, date?: string, companyId?: number | null) {
    if (!userId) throw new BadRequestException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const base = date ? this.parseDateInput(date) : new Date();
    if (Number.isNaN(base.getTime())) {
      throw new BadRequestException('Fecha no válida');
    }
    const { start, end } = workDayBounds(base);

    return this.prisma.attendance.findMany({
      where: {
        userId,
        timestamp: {
          gte: start,
          lte: end,
        },
        ...companyWhere(tenantId),
      },
      orderBy: { timestamp: 'asc' },
    });
  }

  /** Checadas recientes de un colaborador (RH / gestión de asistencia). */
  async getPunchesForUser(
    targetUserId: number,
    limit = 20,
    companyId?: number | null,
  ) {
    if (!targetUserId || !Number.isFinite(targetUserId)) {
      throw new BadRequestException('userId inválido');
    }
    const tenantId = requireCompanyId(companyId);
    const take = Math.min(Math.max(limit || 20, 1), 100);
    const filas = await this.prisma.attendance.findMany({
      where: { userId: targetUserId, ...companyWhere(tenantId) },
      orderBy: { timestamp: 'desc' },
      take,
      select: {
        id: true,
        type: true,
        timestamp: true,
        photoUrl: true,
        deviceInfo: true,
        entryLatitude: true,
        entryLongitude: true,
        exitLatitude: true,
        exitLongitude: true,
        validacion: true,
        motivoValidacion: true,
        fueraDeSitio: true,
        distanciaSitioM: true,
        sitioNombre: true,
        offline: true,
        cierreAutomatico: true,
        accuracyM: true,
        ubicacionPosteriorAt: true,
      },
    });
    const correcciones = await this.correccionesDe(filas.map((f) => f.id));
    return filas.map((fila) => ({ ...fila, correcciones: correcciones.get(fila.id) ?? [] }));
  }

  /** Campos de validación que viajan en cada checada de las lecturas (contrato sección A). */
  private datosValidacion(
    att: {
      id?: number;
      validacion?: string | null;
      motivoValidacion?: string | null;
      fueraDeSitio?: boolean | null;
      distanciaSitioM?: number | null;
      sitioNombre?: string | null;
      offline?: boolean | null;
      cierreAutomatico?: boolean | null;
      accuracyM?: number | null;
      uniformeOk?: boolean | null;
      uniformeRevisadoPorId?: number | null;
      uniformeRevisadoAt?: Date | null;
      ubicacionPosteriorAt?: Date | null;
    },
    correcciones?: Map<number, Array<Record<string, unknown>>>,
  ) {
    return {
      validacion: (att.validacion as ValidacionChecada) || 'OK',
      motivoValidacion: att.motivoValidacion ?? null,
      fueraDeSitio: Boolean(att.fueraDeSitio),
      distanciaSitioM: att.distanciaSitioM ?? null,
      sitioNombre: att.sitioNombre ?? null,
      offline: Boolean(att.offline),
      cierreAutomatico: Boolean(att.cierreAutomatico),
      accuracyM: att.accuracyM ?? null,
      correcciones: (att.id != null && correcciones?.get(att.id)) || [],
      // Uniforme (solo entradas): ✓ / ✗ del jefe; null = sin revisar.
      uniformeOk: att.uniformeOk ?? null,
      uniformeRevisadoPorId: att.uniformeRevisadoPorId ?? null,
      uniformeRevisadoAt: att.uniformeRevisadoAt ? att.uniformeRevisadoAt.toISOString() : null,
      // Entrada sin ubicación completada con el primer punto del GPS de jornada: hora de ese punto.
      ubicacionPosteriorAt: att.ubicacionPosteriorAt ? att.ubicacionPosteriorAt.toISOString() : null,
    };
  }

  async getDaySummary(userId: number, date?: string, companyId?: number | null) {
    if (!userId) throw new BadRequestException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const base = date ? this.parseDateInput(date) : new Date();
    if (Number.isNaN(base.getTime())) {
      throw new BadRequestException('Fecha no válida');
    }
    const day = this.getDateOnly(base);
    return this.prisma.attendanceDay.findFirst({
      where: { userId, date: day, ...companyWhere(tenantId) },
    });
  }

  async getRangeSummary(userId: number, from?: string, to?: string, companyId?: number | null) {
    if (!userId) throw new BadRequestException('Usuario no autenticado');
    if (!from || !to) throw new BadRequestException('Rango incompleto');
    const tenantId = requireCompanyId(companyId);
    const tenant = companyWhere(tenantId);
    const fromDate = this.parseDateInput(from);
    const toDate = this.parseDateInput(to);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new BadRequestException('Rango de fechas no válido');
    }
    const start = workDayStart(fromDate);
    const end = workDayEnd(toDate);
    const diaDesde = workDateColumn(fromDate);
    const diaHasta = workDateColumn(toDate);
    const now = new Date();
    const effectiveEnd = now < end ? now : end;

    const days = await this.prisma.attendanceDay.findMany({
      where: {
        userId,
        // `date` es una columna DATE —medianoche UTC del día laboral—, no un
        // instante. Compararla contra el inicio del rango, que son las 06:00
        // UTC, dejaba fuera el primer día.
        date: {
          gte: diaDesde,
          lte: diaHasta,
        },
        ...tenant,
      },
      orderBy: { date: 'asc' },
    });

    const attendances = await this.prisma.attendance.findMany({
      where: {
        userId,
        timestamp: {
          gte: start,
          lte: end,
        },
        ...tenant,
      },
      orderBy: { timestamp: 'asc' },
    });
    const totalMinutes = days.reduce((sum, day) => {
      const openExtra = day.isOpen ? this.computeOpenMinutes(day.lastEntryAt, effectiveEnd) : 0;
      return sum + (day.totalMinutes || 0) + openExtra;
    }, 0);

    const buildFallbackTotals = () => {
      let total = 0;
      let openEntryTime: Date | null = null;
      let openEntryDate: string | null = null;
      const dailyMap = new Map<string, number>();

      attendances
        .map((item) => ({ type: item.type, timestamp: new Date(item.timestamp) }))
        .filter((item) => !Number.isNaN(item.timestamp.getTime()))
        .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
        .forEach((event) => {
          if (event.type === 'entrada') {
            openEntryTime = event.timestamp;
            openEntryDate = workDateKey(event.timestamp);
            return;
          }
          if (event.type === 'salida' && openEntryTime) {
            const diffMs = event.timestamp.getTime() - openEntryTime.getTime();
            const minutes = diffMs > 0 ? Math.ceil(diffMs / 60000) : 0;
            total += minutes;
            const dayKey = openEntryDate || workDateKey(event.timestamp);
            dailyMap.set(dayKey, (dailyMap.get(dayKey) || 0) + minutes);
            openEntryTime = null;
            openEntryDate = null;
          }
        });

      if (openEntryTime !== null) {
        const entryTime = openEntryTime as Date;
        const diffMs = effectiveEnd.getTime() - entryTime.getTime();
        const minutes = diffMs > 0 ? Math.ceil(diffMs / 60000) : 0;
        total += minutes;
        const dayKey = openEntryDate || workDateKey(effectiveEnd);
        dailyMap.set(dayKey, (dailyMap.get(dayKey) || 0) + minutes);
      }

      return {
        totalMinutes: total,
        days: Array.from(dailyMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([date, minutes]) => ({ date, totalMinutes: minutes })),
      };
    };

    const fallback = totalMinutes === 0 && attendances.length ? buildFallbackTotals() : null;
    const justificaciones = (await this.justificacionesPorPersona([userId], from, to, tenantId)).get(userId) ?? [];
    const correcciones = await this.correccionesDe(attendances.map((a) => a.id));
    return {
      /** Días marcados por Christian como «Falta justificada» (con motivo, quién y cuándo). */
      justificaciones,
      totalMinutes: fallback?.totalMinutes ?? totalMinutes,
      days: fallback?.days
        ?? days.map((day) => {
          const openExtra = day.isOpen ? this.computeOpenMinutes(day.lastEntryAt, effectiveEnd) : 0;
          return {
            date: day.date.toISOString().split('T')[0],
            totalMinutes: (day.totalMinutes || 0) + openExtra,
            isOpen: day.isOpen,
          };
        }),
      attendances: attendances.map((att) => ({
        id: att.id,
        type: att.type,
        timestamp: att.timestamp.toISOString(),
        deviceInfo: att.deviceInfo || null,
        ...this.datosValidacion(att, correcciones),
      })),
    };
  }

  /**
   * Rango del dia laboral con fin EXCLUSIVO: quien llama filtra con `lt`.
   * `workDayEnd` devuelve el ultimo milisegundo, asi que se suma uno.
   */
  private getDayBounds(date: Date) {
    const { start, end } = workDayBounds(date);
    return { start, end: new Date(end.getTime() + 1) };
  }

  /**
   * Crea el registro dejando que la base impida el duplicado.
   *
   * `register` comprueba primero y crea después, y entre las dos cosas caben
   * dos peticiones: un doble toque en el móvil o un reintento por red mala
   * creaban las dos. No es hipotético —en producción hay un usuario con dos
   * salidas el mismo día— y de estos registros sale la nómina.
   *
   * La comprobación previa se conserva porque da el mensaje claro en el caso
   * normal; esto cubre sólo la carrera, y traduce el choque del índice al mismo
   * mensaje para que quien lo lea no tenga que distinguir un caso del otro.
   */
  private async createAttendanceRecord<T extends Prisma.AttendanceCreateArgs>(
    args: Prisma.SelectSubset<T, Prisma.AttendanceCreateArgs>,
  ) {
    try {
      // Genérico para que el `include` de quien llama siga tipando el retorno.
      return await this.prisma.attendance.create<T>(args);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const datos = (args as { data?: { type?: string; photoUrl?: string | null } })?.data;
        const tipo = datos?.type;
        const rechazo = tipo === 'entrada' ? rechazoEntradaYaRegistrada() : rechazoSalidaYaRegistrada();
        // El mismo 400 y el mismo texto de siempre. Solo el choque de una entrada o una salida lleva lo que `register`
        // necesita para responder «ya estaba»; cualquier otro sale idéntico a como salía.
        if (tipo === 'entrada' || tipo === 'salida') throw new ChecadaDuplicadaError(tipo, datos?.photoUrl ?? null, rechazo);
        throw new BadRequestException(rechazo);
      }
      throw error;
    }
  }

  /** ¿La regla `idempotencia_checada` actúa aquí? Sin el servicio, o si falla, no (comportamiento de siempre). */
  private async repetidaAplica(tenantId: number, chocaria: boolean): Promise<boolean> {
    if (!this.reglas) return false;
    try {
      return (await this.reglas.decidir('idempotencia_checada', { companyId: tenantId, chocaria })).aplicar;
    } catch {
      return false;
    }
  }

  /**
   * La checada ya guardada que este toque repite: de la misma persona y empresa, del mismo tipo, hecha hace 10 minutos
   * o menos o con la misma hora capturada (±2 s). Solo lee. `null` si no hay, si es de otra jornada (`dias`) o si
   * después de ella ya pasó otra cosa (la salida que cerró la jornada, o la entrada que abrió otra): eso es otro toque.
   */
  private async checadaQueSeRepite(p: {
    userId: number;
    tenantId: number;
    tipo: TipoChecada;
    ahora: Date;
    capturedAt: Date | null;
    /** Días de jornada en que la guardada es aceptable; `null` = cualquiera. */
    dias: Date[] | null;
  }): Promise<ChecadaConUsuario | null> {
    const guardada = await this.prisma.attendance.findFirst({
      where: {
        userId: p.userId,
        type: p.tipo,
        ...companyWhere(p.tenantId),
        // La que inventó la tarea de cierre no es un toque de la persona.
        cierreAutomatico: false,
        OR: criteriosDeChecadaRepetida(p.ahora, p.capturedAt),
      },
      orderBy: { timestamp: 'desc' },
      include: { user: true },
    });
    if (!guardada) return null;
    // Lo que pidió la consulta se vuelve a comprobar con la regla pura: la base no es la única que decide.
    if (!esChecadaRepetida(guardada, { ahora: p.ahora, capturedAt: p.capturedAt })) return null;
    if (p.dias && !esDeLaJornada(guardada.workDate, p.dias)) return null;
    const despues = await this.prisma.attendance.findFirst({
      where: {
        userId: p.userId,
        type: p.tipo === 'entrada' ? 'salida' : 'entrada',
        ...companyWhere(p.tenantId),
        timestamp: { gt: guardada.timestamp },
      },
      select: { id: true },
    });
    return despues ? null : guardada;
  }

  /** La jornada de una checada guardada, tal cual está (solo lee). */
  private diaDeLaChecada(guardada: ChecadaConUsuario, tenantId: number) {
    return this.prisma.attendanceDay.findFirst({
      where: {
        userId: guardada.userId,
        date: guardada.workDate ?? this.getDateOnly(guardada.timestamp),
        ...companyWhere(tenantId),
      },
    });
  }

  /**
   * Regla `idempotencia_checada`: si este toque repite a una checada ya guardada, la respuesta es ESA checada, sin
   * escribir nada ni tocar los minutos de la jornada. `respuesta` solo viene con la regla en modo activa; en
   * aprendizaje se cuenta lo que habría hecho y el rechazo (o el flujo) sigue como siempre. Sin el servicio, o si algo
   * falla, también: es `null` y todo se porta como hoy.
   *
   * `contarSiNoCoincide`: donde de todos modos se iba a rechazar, también se cuenta el intento que NO coincide (para
   * saber qué parte de los rechazos habría atendido la regla). `contada` dice si este toque ya quedó contado.
   */
  private async responderSiEsRepetida(p: {
    tipo: TipoChecada;
    userId: number;
    tenantId: number;
    ahora: Date;
    capturedAt: Date | null;
    dias: Date[] | null;
    /** Una salida repetida solo se contesta si su jornada ya está cerrada; abierta es un cierre a medias y se repara. */
    exigirJornadaCerrada?: boolean;
    contarSiNoCoincide: boolean;
  }): Promise<{ respuesta: RespuestaChecadaRepetida | null; contada: boolean }> {
    if (!this.reglas) return { respuesta: null, contada: false };
    let contada = false;
    try {
      const guardada = await this.checadaQueSeRepite(p);
      let day: RespuestaChecadaRepetida['day'] | undefined;
      let coincide = guardada != null;
      if (guardada && p.exigirJornadaCerrada) {
        day = await this.diaDeLaChecada(guardada, p.tenantId);
        coincide = day != null && day.isOpen === false;
      }
      if (!coincide && !p.contarSiNoCoincide) return { respuesta: null, contada };
      contada = true;
      const aplica = await this.repetidaAplica(p.tenantId, coincide);
      if (!guardada || !coincide || !aplica) return { respuesta: null, contada };
      if (day === undefined) day = await this.diaDeLaChecada(guardada, p.tenantId);
      return {
        respuesta: { message: mensajeChecadaRepetida(p.tipo, guardada.timestamp), data: guardada, day, repetida: true },
        contada,
      };
    } catch (error) {
      this.logger.warn(`idempotencia_checada: no se pudo mirar si el toque era repetido (userId=${p.userId}): ${(error as Error).message}`);
      return { respuesta: null, contada };
    }
  }

  /**
   * Dos peticiones al mismo tiempo chocaron en el índice único (`ChecadaDuplicadaError`). Si la que ganó es este mismo
   * toque, se contesta con ella y se borra la foto que esta petición alcanzó a guardar (si no, quedaría huérfana).
   * `null` = es el 400 de siempre: quien llama lo vuelve a lanzar.
   */
  private async respuestaSiGanoOtraPeticion(
    error: unknown,
    p: { userId: number; tenantId: number; ahora: Date; capturedAt: Date | null; dias: Date[] },
  ): Promise<RespuestaChecadaRepetida | null> {
    if (!(error instanceof ChecadaDuplicadaError)) return null;
    const { respuesta } = await this.responderSiEsRepetida({ ...p, tipo: error.tipo, contarSiNoCoincide: true });
    if (respuesta) await this.borrarFotoSobrante(error.photoUrl, respuesta.data.photoUrl);
    return respuesta;
  }

  /** Borra del disco la foto que una petición guardó y ya no se usa. Nunca lanza y nunca toca la que sí está en uso. */
  private async borrarFotoSobrante(url: string | null, enUso?: string | null) {
    if (!url || url === enUso || !url.startsWith('/uploads/attendance/')) return;
    try {
      await unlink(join(getUploadSubdir(__dirname, 'attendance'), basename(url)));
    } catch (err) {
      this.logger.warn(`No se pudo borrar la foto sobrante de una checada repetida (${url}): ${(err as Error).message}`);
    }
  }

  private async findAttendanceOnDate(userId: number, type: string, date: Date, companyId: number) {
    const { start, end } = this.getDayBounds(date);
    return this.prisma.attendance.findFirst({
      where: {
        userId,
        type,
        timestamp: { gte: start, lt: end },
        ...companyWhere(companyId),
      },
      orderBy: { timestamp: 'desc' },
    });
  }

  private async resolveOpenDay(userId: number, referenceDate: Date, companyId: number) {
    let day = await this.prisma.attendanceDay.findFirst({
      where: { userId, isOpen: true, ...companyWhere(companyId) },
      orderBy: { date: 'desc' },
    });
    if (!day?.isOpen || !day.lastEntryAt) {
      day = await this.reconcileOpenDay(userId, referenceDate, companyId);
    }
    if (!day?.isOpen || !day.lastEntryAt) {
      const yesterday = new Date(referenceDate);
      yesterday.setDate(yesterday.getDate() - 1);
      day = await this.reconcileOpenDay(userId, yesterday, companyId);
    }
    return day;
  }

  /**
   * Entrada ERP sugerida desde el primer acceso ACS del día.
   * Solo RH/admin: no inventa nómina sola — el híbrido pide confirmación.
   */
  async registerSuggestedAcsEntry(opts: {
    targetUserId: number;
    timestamp: Date;
    photoUrl?: string | null;
    door?: string | null;
    actorUserId: number;
    companyId?: number | null;
  }) {
    const tenantId = requireCompanyId(opts.companyId);
    const now = opts.timestamp;
    if (Number.isNaN(now.getTime())) {
      throw new BadRequestException('Timestamp ACS inválido');
    }
    const today = this.getDateOnly(now);
    const doorBit = opts.door ? ` · ${opts.door}` : '';
    const deviceInfo = `ACS Integra (sugerido RH #${opts.actorUserId})${doorBit}`;

    const existingEntry = await this.findAttendanceOnDate(
      opts.targetUserId,
      'entrada',
      now,
      tenantId,
    );
    if (existingEntry) {
      throw new BadRequestException('Ya existe una entrada registrada para ese día');
    }

    const openDay = await this.prisma.attendanceDay.findFirst({
      where: { userId: opts.targetUserId, isOpen: true, ...companyWhere(tenantId) },
    });
    if (openDay) {
      throw new BadRequestException(
        'El empleado tiene una jornada abierta. Cierra salida antes de aplicar la sugerencia.',
      );
    }

    const attendance = await this.createAttendanceRecord({
      data: {
        userId: opts.targetUserId,
        type: 'entrada',
        timestamp: now,
        workDate: today,
        deviceInfo,
        photoUrl: opts.photoUrl || null,
        companyId: tenantId,
      },
      include: { user: true },
    });

    const day = await this.prisma.attendanceDay.upsert({
      where: {
        companyId_userId_date: {
          companyId: tenantId,
          userId: opts.targetUserId,
          date: today,
        },
      },
      create: {
        userId: opts.targetUserId,
        date: today,
        totalMinutes: 0,
        lastEntryAt: now,
        isOpen: true,
        companyId: tenantId,
      },
      update: {
        lastEntryAt: now,
        isOpen: true,
      },
    });

    this.emitAttendanceUpdate(tenantId, opts.targetUserId, 'entrada', now, attendance.user);

    try {
      await this.avisar({
        userId: opts.targetUserId,
        type: 'ATTENDANCE_CHECKIN',
        category: 'attendance',
        title: 'Recursos Humanos registró tu entrada',
        message: `${horaAviso(now)} · Control de acceso${doorBit}`,
        icon: 'entrada',
        relatedEntityId: attendance.id,
        entityType: 'Attendance',
        relatedUrl: '/erp/asistencias',
        priority: 'normal',
      });
    } catch {
      /* notificación best-effort */
    }

    await this.notificationHierarchy.notifyAttendanceChange(
      opts.targetUserId,
      'ATTENDANCE_CHECKIN',
      attendance.user.nombre || 'Usuario',
      // En el aviso basta el origen; el detalle interno (quién la sugirió) queda en el registro.
      `Control de acceso${doorBit}`,
      now,
    );

    return {
      message: 'Entrada ERP aplicada desde ACS',
      data: attendance,
      day,
      source: 'acs_suggestion',
    };
  }

  /**
   * Salida de emergencia: un jefe registra la checada de alguien de su equipo.
   *
   * Desde que la web no puede checar, el teléfono es el único camino — y los teléfonos se
   * rompen, se quedan sin batería y se olvidan en casa. Sin esta puerta, el día siguiente
   * a un teléfono roto es una falta, y la persona la paga en su nómina.
   *
   * Lo que la distingue de una checada real: `registradaPorId` y `motivoRegistro` nunca
   * van vacíos, y queda en `AuditLog`. No lleva foto —quien la registra no estaba ahí— y
   * por eso nace en REVISAR: es una afirmación de su jefe, no una medición.
   */
  async registrarPorJefe(
    actor: { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    body: { userId?: number; type?: string; timestamp?: string; motivo?: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const targetId = Number(body?.userId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      throw new BadRequestException('Falta la persona');
    }
    if (targetId === actor.id) {
      throw new BadRequestException('Tu propia checada se registra desde la app, no desde aquí');
    }
    const type = body?.type === 'salida' ? 'salida' : body?.type === 'entrada' ? 'entrada' : null;
    if (!type) throw new BadRequestException('type debe ser "entrada" o "salida"');
    if (!motivoCorreccionValido(body?.motivo)) {
      throw new BadRequestException('El motivo es obligatorio (al menos 10 caracteres)');
    }
    if (!(await this.alcanzaAPersona(actor, targetId, tenantId))) {
      throw new ForbiddenException('Esa persona no está en tu equipo');
    }

    const at = body?.timestamp ? new Date(body.timestamp) : new Date();
    if (Number.isNaN(at.getTime())) {
      throw new BadRequestException('timestamp debe ser una fecha ISO8601 válida');
    }
    if (at.getTime() > Date.now() + 60_000) {
      throw new BadRequestException('No se puede registrar una checada en el futuro');
    }
    const motivo = String(body.motivo).trim();
    const dia = this.getDateOnly(at);

    const festivo = type === 'entrada' ? await festivoSinLaborar(this.prisma, { userId: targetId, companyId: tenantId, at }) : null;
    if (festivo) {
      throw new BadRequestException(
        `Ese día es ${festivo.nombre} y no se labora. Si esa persona trabajó, agrégala primero en Días festivos.`,
      );
    }

    const yaExiste = await this.findAttendanceOnDate(targetId, type, at, tenantId);
    if (yaExiste) {
      throw new BadRequestException(
        type === 'entrada'
          ? 'Ya existe una entrada registrada ese día'
          : 'Ya existe una salida registrada ese día',
      );
    }

    const checada = await this.createAttendanceRecord({
      data: {
        userId: targetId,
        type,
        timestamp: at,
        workDate: dia,
        deviceInfo: `Registrada por ${actor.email ?? `usuario #${actor.id}`}`,
        origen: null,
        registradaPorId: actor.id,
        motivoRegistro: motivo,
        // Sin foto y sin GPS: nadie midió nada. Que se vea así en la bandeja.
        validacion: 'REVISAR',
        motivoValidacion: 'Registrada por su jefe',
        companyId: tenantId,
      },
      include: { user: true },
    });

    // La jornada se recalcula con las checadas que quedaron, igual que tras una corrección.
    await this.recalcularJornada(targetId, at, tenantId).catch((err) =>
      this.logger.warn(`No se pudo recalcular la jornada: ${(err as Error).message}`),
    );

    this.emitAttendanceUpdate(tenantId, targetId, type, at, checada.user);

    if (type === 'entrada') {
      this.domainEvents?.publish<EntradaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKIN, { userId: targetId, companyId: tenantId, at });
    }
    if (type === 'salida') {
      await cerrarSesionesDeUsuario(this.prisma, { userId: targetId, at, motivo: 'SALIDA', companyId: tenantId });
      this.domainEvents?.publish<SalidaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKOUT, {
        userId: targetId,
        companyId: tenantId,
        at,
        porJefe: true,
      });
    }

    await this.avisarChecadaMarcada({
      userId: targetId,
      titulo: `Tu jefe registró tu ${type}`,
      mensaje: `${horaAviso(at)} · ${motivo.slice(0, 160)}`,
      attendanceId: checada.id,
      avisarPersona: true,
    });

    return { message: `${type === 'entrada' ? 'Entrada' : 'Salida'} registrada`, data: checada };
  }

  /**
   * Intentos de checada que el servidor rechazó, del más reciente al más viejo.
   *
   * Es la vista que faltaba: quién intentó checar con GPS falso, desde dónde y con qué
   * teléfono. Cada quien ve lo que alcanza (dirección y RH, todo; un jefe, su equipo).
   */
  async listarRechazos(
    actor: { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    filtros: { from?: string; to?: string; userId?: string; motivo?: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const prisma = this.prisma as any;
    if (typeof prisma?.attendanceRejection?.findMany !== 'function') return { items: [] };

    const desde = filtros.from ? workDayStart(parseWorkDate(filtros.from)) : null;
    const hasta = filtros.to ? workDayEnd(parseWorkDate(filtros.to)) : null;
    const pedido = Number(filtros.userId);
    const soloUno = Number.isInteger(pedido) && pedido > 0 ? pedido : null;

    const todos = this.puedeCorregirChecadas(actor) || esDeTodaLaEmpresa(actor);
    let visibles: number[] | null = soloSuAsistencia(actor) ? [actor.id] : null;
    if (!todos && !visibles) {
      const users = await this.prisma.user.findMany({
        where: { isActive: true, companyMemberships: { some: { companyId: tenantId } } },
        select: { id: true, email: true, managerId: true },
      });
      visibles = users.filter((u) => alcanzaA(actor, users, u.id)).map((u) => u.id);
      if (!visibles.includes(actor.id)) visibles.push(actor.id);
    }
    if (soloUno && visibles && !visibles.includes(soloUno)) {
      throw new ForbiddenException('Esa persona no está en tu equipo');
    }

    const filas = await prisma.attendanceRejection.findMany({
      where: {
        ...companyWhere(tenantId),
        ...(soloUno ? { userId: soloUno } : visibles ? { userId: { in: visibles } } : {}),
        // El freno de salida se cuenta aparte: no es una checada rechazada para RH.
        ...(filtros.motivo ? { motivo: filtros.motivo } : { motivo: { not: MOTIVO_RECHAZO.salidaSinConfirmar } }),
        ...(desde || hasta ? { at: { ...(desde ? { gte: desde } : {}), ...(hasta ? { lte: hasta } : {}) } } : {}),
      },
      orderBy: { at: 'desc' },
      take: 300,
      select: {
        id: true,
        type: true,
        lat: true,
        lng: true,
        accuracyM: true,
        motivo: true,
        detalle: true,
        origen: true,
        deviceInfo: true,
        clientCapturedAt: true,
        at: true,
        user: { select: { id: true, nombre: true, email: true, avatarUrl: true, puesto: true } },
      },
    });

    return {
      items: (filas ?? []).map((f: any) => ({
        id: f.id,
        type: f.type,
        motivo: f.motivo,
        motivoEtiqueta: ETIQUETA_MOTIVO_RECHAZO[f.motivo] ?? f.motivo,
        detalle: f.detalle ?? null,
        origen: f.origen ?? null,
        deviceInfo: f.deviceInfo ?? null,
        lat: f.lat ?? null,
        lng: f.lng ?? null,
        accuracyM: f.accuracyM ?? null,
        clientCapturedAt: f.clientCapturedAt ? f.clientCapturedAt.toISOString() : null,
        at: f.at.toISOString(),
        persona: f.user
          ? {
              id: f.user.id,
              nombre: f.user.nombre,
              email: f.user.email,
              avatarUrl: f.user.avatarUrl,
              puesto: f.user.puesto,
            }
          : null,
      })),
    };
  }

  /**
   * Dónde es legítimo checar hoy: la oficina y las sucursales con coordenadas de
   * las actividades que esa persona tiene ese día.
   *
   * Si la base no puede responder (pruebas con Prisma simulado, cliente sin el
   * modelo) queda sólo la oficina: es preferible no acusar a nadie de estar
   * fuera de sitio por un fallo de lectura.
   */
  /**
   * Entrada que llegó sin coordenadas: se le asigna el primer punto del GPS de jornada que llegue
   * en los 30 min siguientes, marcado como tomado después (`ubicacionPosteriorAt`), y se miden
   * con él el sitio y la distancia. Ver `ubicacion-posterior.ts`.
   *
   * La llama `GpsService.create` con cada punto real y reciente; casi siempre no hay nada que
   * hacer (la entrada ya tiene ubicación o ya pasó la ventana) y sale con una consulta.
   * Nunca lanza: un fallo aquí no puede tumbar el envío del punto.
   */
  async asignarUbicacionPosterior(params: {
    userId: number;
    companyId: number;
    latitude: number;
    longitude: number;
    at: Date;
  }): Promise<boolean> {
    try {
      const coords = this.realCoords(params.latitude, params.longitude);
      if (!coords) return false;
      const entrada = await this.prisma.attendance.findFirst({
        where: {
          userId: params.userId,
          type: 'entrada',
          workDate: workDateColumn(params.at),
          entryLatitude: null,
          ubicacionPosteriorAt: null,
          ...companyWhere(params.companyId),
        },
        orderBy: { timestamp: 'desc' },
        select: { id: true, timestamp: true, motivoValidacion: true, validacion: true, accuracyM: true },
      });
      if (!entrada || !puntoSirveParaEntrada(entrada.timestamp, params.at)) return false;

      const ubicacion = evaluarUbicacion({
        coords,
        accuracyM: null,
        sitios: await this.sitiosPermitidos(params.userId, entrada.timestamp, params.companyId),
      });
      const minutos = minutosDespues(entrada.timestamp, params.at);
      const motivo = motivoUbicacionPosterior(minutos, entrada.motivoValidacion);
      // updateMany con las mismas condiciones: si dos puntos llegan juntos, solo uno la llena.
      const { count } = await this.prisma.attendance.updateMany({
        where: { id: entrada.id, entryLatitude: null, ubicacionPosteriorAt: null },
        data: {
          entryLatitude: coords.latitude,
          entryLongitude: coords.longitude,
          ubicacionPosteriorAt: params.at,
          // A revisión solo si el punto llegó pasado el margen (`MARGEN_UBICACION_MIN`).
          validacion: validacionTrasUbicacionPosterior({
            minutos,
            validacion: entrada.validacion,
            motivoValidacion: entrada.motivoValidacion,
          }),
          motivoValidacion: motivo,
          fueraDeSitio: ubicacion.fueraDeSitio,
          distanciaSitioM: ubicacion.distanciaSitioM,
          sitioNombre: ubicacion.sitioNombre,
        },
      });
      if (count > 0) {
        this.logger.log(
          `Entrada ${entrada.id} (userId=${params.userId}) sin ubicación: se le asignó el punto de ${params.at.toISOString()}`,
        );
      }
      return count > 0;
    } catch (err) {
      this.logger.warn(`No se pudo asignar la ubicación posterior de la entrada: ${(err as Error).message}`);
      return false;
    }
  }

  private async sitiosPermitidos(userId: number, at: Date, tenantId: number): Promise<SitioPermitido[]> {
    // Radio de la empresa (`asistencia.radio_sitio_m`, de fábrica 300 m). La oficina conserva el de
    // su variable de entorno si alguien lo fijó ahí.
    const radio = this.parametros
      ? await this.parametros.numero('asistencia.radio_sitio_m', tenantId).catch(() => RADIO_SITIO_M)
      : RADIO_SITIO_M;
    const oficina = sitioOficina();
    const sitios: SitioPermitido[] = [
      process.env.ATTENDANCE_OFFICE_RADIO_M?.trim() ? oficina : { ...oficina, radioM: radio },
    ];
    const prisma = this.prisma as any;
    if (!prisma?.activity?.findMany || !prisma?.serviceClientBranch?.findMany) return sitios;

    try {
      const { start, end } = workDayBounds(at);
      const enElDia = { gte: start, lte: end };
      // Columna `@db.Date` del día: una actividad de varios días vale todos los días de su
      // periodo (si no, el día 3 de una obra la sucursal ya no contaba como sitio válido).
      const dia = workDateColumn(at);
      const actividades = await prisma.activity.findMany({
        where: {
          ...companyWhere(tenantId),
          AND: [
            {
              OR: [
                { responsableId: userId },
                { assignees: { some: { userId, retiradoAt: null } } },
              ],
            },
            {
              OR: [
                { fechaAsignacion: enElDia },
                { fechaInicio: enElDia },
                { fechaMaxima: enElDia },
                { fechaEntregaEsperada: enElDia },
                { periodoInicio: { lte: dia }, periodoFin: { gte: dia } },
              ],
            },
          ],
        },
        select: { clientId: true, branchNumber: true, branchName: true },
        take: 50,
      });

      const clientIds = [
        ...new Set(
          actividades
            .map((a: { clientId: number | null }) => a.clientId)
            .filter((id: number | null): id is number => typeof id === 'number'),
        ),
      ];
      if (!clientIds.length) return sitios;

      const sucursales = await prisma.serviceClientBranch.findMany({
        where: {
          clientId: { in: clientIds },
          latitud: { not: null },
          longitud: { not: null },
          ...companyWhere(tenantId),
        },
        select: { clientId: true, name: true, branchNumber: true, latitud: true, longitud: true },
        take: 200,
      });

      const normal = (v?: string | null) => (v || '').trim().toLowerCase();
      for (const actividad of actividades) {
        if (typeof actividad.clientId !== 'number') continue;
        const delCliente = sucursales.filter(
          (s: { clientId: number }) => s.clientId === actividad.clientId,
        );
        // Si la actividad dice qué sucursal es, sólo esa; si no, cualquiera de ese cliente.
        const pedida = actividad.branchNumber || actividad.branchName;
        const elegidas = pedida
          ? delCliente.filter(
              (s: { name: string; branchNumber: string | null }) =>
                normal(s.branchNumber) === normal(actividad.branchNumber) ||
                normal(s.name) === normal(actividad.branchName),
            )
          : delCliente;
        for (const sucursal of elegidas.length ? elegidas : delCliente) {
          const latitude = Number(sucursal.latitud);
          const longitude = Number(sucursal.longitud);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
          if (sitios.some((s) => s.latitude === latitude && s.longitude === longitude)) continue;
          sitios.push({
            nombre: sucursal.name || 'Sucursal del cliente',
            latitude,
            longitude,
            radioM: radio,
          });
        }
      }
    } catch (err) {
      this.logger.warn(`No se pudieron resolver los sitios permitidos: ${(err as Error).message}`);
    }
    return sitios;
  }

  /**
   * Aviso «esta checada hay que mirarla» a sus jefes por organigrama y a dirección.
   * Nunca tumba el registro: si el aviso falla, la checada sigue siendo válida.
   */
  private async avisarChecadaMarcada(params: {
    userId: number;
    titulo: string;
    mensaje: string;
    attendanceId?: number | null;
    avisarPersona?: boolean;
  }) {
    try {
      const hierarchy = this.notificationHierarchy as {
        notifyAttendanceFlagged?: (p: typeof params) => Promise<void>;
      };
      if (typeof hierarchy?.notifyAttendanceFlagged === 'function') {
        await hierarchy.notifyAttendanceFlagged(params);
      }
    } catch (err) {
      this.logger.warn(`No se pudo avisar de la checada marcada: ${(err as Error).message}`);
    }
  }

  /**
   * Los últimos puntos con coordenadas de esta persona, del más reciente al más viejo.
   *
   * Alimenta las dos comprobaciones que no necesitan hardware nuevo —viaje imposible y
   * coordenada calcada—, así que se leen los pocos que hacen falta y nada más. Si la base
   * no puede contestar (Prisma simulado en pruebas) se devuelve vacío: no saber no es
   * motivo para acusar a nadie.
   */
  private async puntosAnteriores(
    userId: number,
    antesDe: Date,
    tenantId: number,
  ): Promise<PuntoChecada[]> {
    const prisma = this.prisma as any;
    if (typeof prisma?.attendance?.findMany !== 'function') return [];
    try {
      const filas = await prisma.attendance.findMany({
        where: { userId, timestamp: { lt: antesDe }, ...companyWhere(tenantId) },
        orderBy: { timestamp: 'desc' },
        take: REPETIDAS_PARA_SOSPECHAR,
        select: {
          timestamp: true,
          type: true,
          entryLatitude: true,
          entryLongitude: true,
          exitLatitude: true,
          exitLongitude: true,
        },
      });
      const out: PuntoChecada[] = [];
      for (const f of filas ?? []) {
        // Una entrada guarda su punto en `entry*` y una salida en `exit*`.
        const lat = f.type === 'salida' ? f.exitLatitude : f.entryLatitude;
        const lng = f.type === 'salida' ? f.exitLongitude : f.entryLongitude;
        const punto = this.realCoords(lat, lng);
        if (punto) out.push({ ...punto, at: f.timestamp });
      }
      return out;
    } catch (err) {
      this.logger.warn(`No se pudieron leer las checadas anteriores: ${(err as Error).message}`);
      return [];
    }
  }

  /**
   * Deja constancia del intento y corta con 422.
   *
   * El registro **no** entra a `Attendance` —de ahí sale la nómina— pero el intento sí
   * queda: RH necesita poder ver quién quiso checar, desde dónde, con qué teléfono y por
   * qué no pasó. Antes el rechazo por ubicación simulada no guardaba absolutamente nada,
   * así que al día siguiente no había forma de demostrar que había ocurrido.
   *
   * Nunca lanza por no haber podido escribir la fila: perder el aviso es malo, pero dejar
   * pasar una checada falsa porque la tabla de auditoría falló sería peor.
   */
  private async rechazar(
    ctx: {
      userId: number;
      tipo: string;
      coords: { latitude: number; longitude: number } | null;
      accuracyM?: number | null;
      origen: OrigenChecada;
      deviceInfo?: string | null;
      capturedAt?: string | Date | null;
      tenantId: number;
    },
    motivo: MotivoRechazo,
    mensaje: string,
    detalle?: string,
  ): Promise<never> {
    const at = new Date();
    const prisma = this.prisma as any;
    if (typeof prisma?.attendanceRejection?.create === 'function') {
      try {
        const capturada = ctx.capturedAt ? new Date(ctx.capturedAt) : null;
        await prisma.attendanceRejection.create({
          data: {
            userId: ctx.userId,
            type: ctx.tipo,
            lat: ctx.coords?.latitude ?? null,
            lng: ctx.coords?.longitude ?? null,
            accuracyM:
              typeof ctx.accuracyM === 'number' && Number.isFinite(ctx.accuracyM)
                ? ctx.accuracyM
                : null,
            motivo,
            detalle: detalle ?? mensaje,
            origen: ctx.origen,
            deviceInfo: ctx.deviceInfo ?? null,
            clientCapturedAt:
              capturada && !Number.isNaN(capturada.getTime()) ? capturada : null,
            at,
            companyId: ctx.tenantId,
          },
        });
      } catch (err) {
        this.logger.warn(`No se pudo registrar el intento rechazado: ${(err as Error).message}`);
      }
    }

    // El intento desde el navegador no es un fraude: es alguien que abrió la web
    // en vez de la app. Tampoco quien quiso checar en fin de semana sin guardia.
    // No se despierta a sus jefes por eso.
    // Ni quien la intentó con la ubicación apagada: la enciende y checa al momento.
    const sinAviso: string[] = [
      MOTIVO_RECHAZO.desdeNavegador,
      MOTIVO_RECHAZO.finDeSemanaSinGuardia,
      MOTIVO_RECHAZO.ubicacionApagada,
      MOTIVO_RECHAZO.sinPermisoUbicacion,
      // Tampoco el freno de salida: es un aviso a la propia persona.
      MOTIVO_RECHAZO.salidaSinConfirmar,
    ];
    if (!sinAviso.includes(motivo)) {
      await this.avisarChecadaMarcada({
        userId: ctx.userId,
        titulo:
          motivo === MOTIVO_RECHAZO.ubicacionSimulada
            ? 'Intento de checada con ubicación simulada'
            : 'Checada rechazada por el servidor',
        mensaje: [
          `${ctx.tipo === 'entrada' ? 'Entrada' : 'Salida'} rechazada`,
          horaAviso(at),
          detalle,
        ]
          .filter(Boolean)
          .join(' · '),
      });
    }

    throw new UnprocessableEntityException(mensaje);
  }

  /**
   * Si la salida detendría un reloj o dejaría algo «No cumplida», la primera vez avisa y no registra.
   * El aviso queda en `attendance_rejections`, y de ahí sale tanto la confirmación como la medición
   * de cuántas salidas se evitaron (`freno-salida.ts`).
   */
  private async frenoDeSalida(
    ctx: Parameters<AttendanceService['rechazar']>[0],
    ahora: Date,
    tenantId: number,
  ): Promise<void> {
    const prisma = this.prisma as any;
    if (typeof prisma?.attendanceRejection?.findFirst !== 'function') return;
    const riesgo = await this.riesgoDeSalida(ctx.userId, ahora, tenantId);
    const mensaje = mensajeFrenoSalida({
      corriendo: riesgo.corriendo.map((a) => a.folio),
      porCerrar: riesgo.porCerrar.map((a) => a.folio),
    });
    if (!mensaje) return;

    const aviso = await prisma.attendanceRejection.findFirst({
      where: {
        userId: ctx.userId,
        motivo: MOTIVO_RECHAZO.salidaSinConfirmar,
        at: { gte: new Date(ahora.getTime() - VENTANA_CONFIRMAR_SALIDA_MS) },
        ...companyWhere(tenantId),
      },
      orderBy: { at: 'desc' },
      select: { at: true },
    });
    if (salidaConfirmada(aviso?.at, ahora)) return;
    await this.rechazar(ctx, MOTIVO_RECHAZO.salidaSinConfirmar, mensaje);
  }

  /** Qué pasaría si checara salida ahora, para enseñarlo antes en las apps. No registra nada. */
  async riesgoSalida(userId: number, companyId?: number | null) {
    return this.riesgoDeSalida(userId, new Date(), requireCompanyId(companyId));
  }

  private async riesgoDeSalida(
    userId: number,
    ahora: Date,
    tenantId: number,
  ): Promise<{ corriendo: ActividadEnRiesgo[]; porCerrar: ActividadEnRiesgo[] }> {
    const prisma = this.prisma as any;
    if (typeof prisma?.activityWorkSession?.findMany !== 'function') return { corriendo: [], porCerrar: [] };
    // La consulta de «lo que quedaría No cumplida» vive en `activities/por-cerrar.ts`: la comparte el aviso antes del cierre.
    const [relojes, porPersona] = await Promise.all([
      prisma.activityWorkSession.findMany({
        where: { userId, endedAt: null, ...companyWhere(tenantId) },
        select: { activity: { select: { id: true, anNumber: true, titulo: true } } },
      }),
      buscarPorCerrar(prisma, { userIds: [userId], companyId: tenantId, ahora }),
    ]);
    const enRiesgo = (a: any): ActividadEnRiesgo => ({
      id: Number(a?.id ?? 0),
      folio: String(a?.anNumber ?? ''),
      titulo: String(a?.titulo ?? ''),
    });
    const corriendo = new Map<string, ActividadEnRiesgo>();
    for (const r of relojes as Array<{ activity?: unknown }>) {
      const a = enRiesgo(r.activity);
      if (a.folio) corriendo.set(a.folio, a);
    }
    const porCerrar: ActividadEnRiesgo[] = porPersona.get(userId) ?? [];
    return { corriendo: [...corriendo.values()], porCerrar };
  }

  /** La propia persona, dentro de 10 minutos. Sigue como si nunca hubiera checado: sus relojes corren. */
  async deshacerMiSalida(userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const ahora = new Date();
    const checada = await this.prisma.attendance.findFirst({
      where: { userId, type: 'salida', workDate: workDateColumn(ahora), ...companyWhere(tenantId) },
      orderBy: { timestamp: 'desc' },
      include: { correcciones: true },
    });
    if (!checada) throw new BadRequestException('No hay una salida de hoy que deshacer');
    if (!dentroDeVentanaPropia(checada.timestamp, ahora)) {
      throw new BadRequestException('Ya pasaron los 10 minutos: pídele a tu jefe que la deshaga');
    }
    return this.ejecutarDeshacer(checada, { porId: userId, motivo: null, reabrirRelojes: true, tenantId, ahora });
  }

  /**
   * Su jefe, dirección o RH, el mismo día y con motivo. Los relojes no se reabren: el tiempo sin
   * reloj no se inventa, la persona reanuda su actividad. Otro día queda la corrección de hora.
   */
  async deshacerSalidaDe(
    actor: { id: number; email?: string | null; permissions?: string[]; roleKey?: string | null; isSuperAdmin?: boolean },
    attendanceId: number,
    body: { motivo?: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (!motivoCorreccionValido(body?.motivo)) {
      throw new BadRequestException('El motivo es obligatorio (al menos 10 caracteres)');
    }
    const checada = await this.prisma.attendance.findFirst({
      where: { id: attendanceId, ...companyWhere(tenantId) },
      include: { correcciones: true },
    });
    if (!checada || checada.type !== 'salida') throw new NotFoundException('Salida no encontrada');
    // La propia salida solo se deshace en los 10 minutos (`deshacerMiSalida`); pasado eso, la deshace otro (19-12).
    if (Number(checada.userId) === Number(actor.id) && !actor.isSuperAdmin && !isCeoEquivalentEmail(actor.email)) {
      throw new ForbiddenException('Tu propia salida solo la deshaces en los primeros 10 minutos; después, pídeselo a tu jefe.');
    }
    if (!(await this.alcanzaAPersona(actor, checada.userId, tenantId))) {
      throw new ForbiddenException('Solo su jefe, dirección o Recursos Humanos pueden deshacerla');
    }
    const ahora = new Date();
    if (workDateKey(checada.timestamp) !== workDateKey(ahora)) {
      throw new BadRequestException('Solo se deshace el mismo día; para otros días corrige la hora');
    }
    return this.ejecutarDeshacer(checada, {
      porId: actor.id,
      motivo: String(body.motivo).trim(),
      reabrirRelojes: false,
      tenantId,
      ahora,
    });
  }

  /**
   * Qué correcciones de asistencia puede hacer quien pregunta (Adam, 20-12-2026: que los altos mandos lo arreglen
   * desde web y teléfono sin pedirlo por código). Una sola lista en el servidor: web y apps solo la leen.
   */
  permisosCorreccion(actor: { id: number; email?: string | null; permissions?: string[]; roleKey?: string | null; isSuperAdmin?: boolean }) {
    const perms = Array.isArray(actor?.permissions) ? actor.permissions : [];
    const direccion = this.puedeCorregirChecadas(actor);
    const registrar =
      direccion ||
      Boolean(actor?.isSuperAdmin) ||
      !soloSuAsistencia(actor) && [PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_MANAGE].some((p) => perms.includes(p));
    return {
      /** Poner una entrada o salida que faltó (a su equipo). */
      registrar,
      /** Deshacer una salida de hoy y dejar la jornada abierta (su jefe, dirección o RH). */
      deshacerSalida: true,
      /** Cambiar la hora de una checada de cualquier día. */
      corregirHora: direccion,
      /** Quitar una entrada mal puesta (con su salida si la tiene). */
      quitarEntrada: direccion,
      diasAtras: DIAS_ATRAS_CORRECCION,
    };
  }

  /**
   * Quitar una entrada que no debió existir (checó en su día de descanso, la registró otra persona por error…).
   * Solo dirección y RH, con motivo. Si esa jornada ya tiene salida, se quita junto con ella solo si lo piden
   * (`conSalida`), para que nadie borre una salida sin verla. La fila completa queda en la bitácora (`audit_logs`).
   */
  async quitarEntrada(
    actor: { id: number; email?: string | null; permissions?: string[]; roleKey?: string | null; isSuperAdmin?: boolean },
    attendanceId: number,
    body: { motivo?: string; conSalida?: boolean },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (!this.puedeCorregirChecadas(actor)) {
      throw new ForbiddenException('Solo dirección y Recursos Humanos pueden quitar una entrada');
    }
    if (!motivoCorreccionValido(body?.motivo)) {
      throw new BadRequestException('El motivo es obligatorio (al menos 10 caracteres)');
    }
    const entrada = await this.prisma.attendance.findFirst({
      where: { id: attendanceId, ...companyWhere(tenantId) },
      include: { correcciones: true },
    });
    if (!entrada || entrada.type !== 'entrada') throw new NotFoundException('Entrada no encontrada');
    if (Number(entrada.userId) === Number(actor.id) && !actor.isSuperAdmin && !isCeoEquivalentEmail(actor.email)) {
      throw new ForbiddenException('No puedes quitar tu propia entrada: pídeselo a dirección.');
    }
    if (Date.now() - entrada.timestamp.getTime() > DIAS_ATRAS_CORRECCION * 24 * 3_600_000) {
      throw new BadRequestException(`Solo se quitan entradas de los últimos ${DIAS_ATRAS_CORRECCION} días`);
    }
    const salida = await this.salidaDeLaJornada(entrada.userId, entrada, tenantId);
    if (salida && !body?.conSalida) {
      throw new ConflictException(
        `Esa jornada ya tiene salida a las ${horaAviso(salida.timestamp)}. Confirma que también se quite la salida.`,
      );
    }
    const fecha = entrada.workDate instanceof Date ? entrada.workDate : workDateColumn(entrada.timestamp);
    const motivo = String(body.motivo).trim();
    await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          entityType: 'attendance',
          entityId: entrada.id,
          action: 'entrada_quitada',
          previousData: JSON.parse(JSON.stringify({ entrada, salida: salida ?? null })),
          changes: { motivo, conSalida: Boolean(salida), personaId: entrada.userId, fecha: workDateKey(entrada.timestamp) },
          userId: actor.id,
          companyId: tenantId,
          source: 'correccion',
        },
      });
      if (salida) await tx.attendance.delete({ where: { id: salida.id } });
      await tx.attendance.delete({ where: { id: entrada.id } });
      // Sin entrada no hay jornada: de aquí sale la nómina.
      await tx.attendanceDay.deleteMany({ where: { companyId: tenantId, userId: entrada.userId, date: fecha } });
    });

    const persona = await this.prisma.user.findUnique({ where: { id: entrada.userId } });
    this.emitAttendanceUpdate(tenantId, entrada.userId, 'salida', new Date(), persona);
    await this.avisarChecadaMarcada({
      userId: entrada.userId,
      titulo: salida ? 'Jornada quitada' : 'Entrada quitada',
      mensaje: `${salida ? 'Entrada y salida' : 'Entrada'} de ${horaAviso(entrada.timestamp)} · ${motivo.slice(0, 160)}`,
      attendanceId: null,
      avisarPersona: true,
    });
    return { message: salida ? 'Entrada y salida quitadas' : 'Entrada quitada', salidaQuitada: Boolean(salida) };
  }

  /**
   * Todo lo que se corrigió en el día de una persona, en un solo lugar: horas cambiadas, salidas deshechas,
   * entradas quitadas y checadas que puso otra persona. Para web y apps.
   */
  async bitacoraDia(
    actor: { id: number; email?: string | null; permissions?: string[]; roleKey?: string | null; isSuperAdmin?: boolean },
    params: { userId: number; fecha: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (params.userId !== actor.id && !(await this.alcanzaAPersona(actor, params.userId, tenantId))) {
      throw new ForbiddenException('Solo su jefe, dirección o Recursos Humanos pueden verlo');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(params.fecha ?? '')) throw new BadRequestException('La fecha no es válida');
    const fecha = new Date(`${params.fecha}T00:00:00.000Z`);
    const prisma = this.prisma as any;
    const [checadas, deshechas, quitadas] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { userId: params.userId, workDate: fecha, ...companyWhere(tenantId) },
        select: {
          id: true,
          type: true,
          timestamp: true,
          registradaPorId: true,
          motivoRegistro: true,
          correcciones: { select: { antes: true, despues: true, motivo: true, porId: true, createdAt: true } },
        },
      }),
      this.prisma.salidaDeshecha.findMany({
        where: { userId: params.userId, workDate: fecha, ...companyWhere(tenantId) },
        select: { salidaAt: true, motivo: true, porId: true, createdAt: true, noCumplidas: true },
      }),
      prisma.auditLog?.findMany
        ? prisma.auditLog.findMany({
            where: {
              companyId: tenantId,
              entityType: 'attendance',
              action: 'entrada_quitada',
              changes: { path: ['personaId'], equals: params.userId },
            },
            select: { changes: true, previousData: true, userId: true, createdAt: true },
          })
        : [],
    ]);
    type Evento = { tipo: string; at: Date; porId: number | null; texto: string; motivo: string | null };
    const eventos: Evento[] = [];
    for (const c of checadas) {
      const nombre = c.type === 'entrada' ? 'Entrada' : 'Salida';
      if (c.registradaPorId) {
        eventos.push({ tipo: 'registrada', at: c.timestamp, porId: c.registradaPorId, texto: `${nombre} puesta a las ${horaAviso(c.timestamp)}`, motivo: c.motivoRegistro ?? null });
      }
      for (const k of c.correcciones ?? []) {
        eventos.push({ tipo: 'hora', at: k.createdAt, porId: k.porId ?? null, texto: `${nombre} de ${horaAviso(k.antes)} a ${horaAviso(k.despues)}`, motivo: k.motivo });
      }
    }
    for (const d of deshechas) {
      const folios = (Array.isArray(d.noCumplidas) ? (d.noCumplidas as Array<{ folio?: string | null }>) : [])
        .map((a) => a?.folio)
        .filter((f): f is string => Boolean(f));
      eventos.push({
        tipo: 'salida_deshecha',
        at: d.createdAt,
        porId: d.porId,
        texto: `Salida de ${horaAviso(d.salidaAt)} deshecha${folios.length ? ` · regresó de «No cumplida»: ${folios.join(', ')}` : ''}`,
        motivo: d.motivo ?? null,
      });
    }
    for (const q of quitadas as Array<{ changes: any; previousData: any; userId: number | null; createdAt: Date }>) {
      if (q.changes?.fecha !== params.fecha) continue;
      const hora = q.previousData?.entrada?.timestamp ? horaAviso(new Date(q.previousData.entrada.timestamp)) : '';
      eventos.push({
        tipo: 'entrada_quitada',
        at: q.createdAt,
        porId: q.userId,
        texto: q.changes?.conSalida ? `Entrada de ${hora} y su salida quitadas` : `Entrada de ${hora} quitada`,
        motivo: q.changes?.motivo ?? null,
      });
    }
    eventos.sort((a, b) => a.at.getTime() - b.at.getTime());
    const ids = [...new Set(eventos.map((e) => e.porId).filter((x): x is number => Boolean(x)))];
    const nombres = ids.length
      ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })
      : [];
    return eventos.map((e) => ({ ...e, at: e.at.toISOString(), por: nombres.find((n) => n.id === e.porId)?.nombre ?? null }));
  }

  /** La bitácora de un día: lo que se deshizo, por quién y por qué. */
  async salidasDeshechas(
    actor: { id: number; email?: string | null; permissions?: string[]; roleKey?: string | null; isSuperAdmin?: boolean },
    params: { userId: number; fecha: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (params.userId !== actor.id && !(await this.alcanzaAPersona(actor, params.userId, tenantId))) {
      throw new ForbiddenException('Solo su jefe, dirección o Recursos Humanos pueden verlo');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(params.fecha ?? '')) throw new BadRequestException('La fecha no es válida');
    const filas = await this.prisma.salidaDeshecha.findMany({
      where: { userId: params.userId, workDate: new Date(`${params.fecha}T00:00:00.000Z`), ...companyWhere(tenantId) },
      orderBy: { createdAt: 'asc' },
      select: { id: true, salidaAt: true, motivo: true, porId: true, noCumplidas: true, createdAt: true },
    });
    const ids = [...new Set(filas.map((f) => f.porId))];
    const nombres = ids.length
      ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })
      : [];
    return filas.map((f) => ({
      ...f,
      por: nombres.find((n) => n.id === f.porId)?.nombre ?? null,
      propia: f.porId === params.userId,
    }));
  }

  private async ejecutarDeshacer(
    checada: { id: number; userId: number; timestamp: Date; correcciones?: Array<{ antes: Date; despues: Date }> } & Record<string, unknown>,
    p: { porId: number; motivo: string | null; reabrirRelojes: boolean; tenantId: number; ahora: Date },
  ) {
    const { userId } = checada;
    // Si le corrigieron la hora, lo que dejó su salida quedó con la hora original.
    const instantes = [checada.timestamp, ...(checada.correcciones ?? []).map((c) => c.antes)];

    const cierres = await this.prisma.activityNonCompliance.findMany({
      where: {
        companyId: p.tenantId,
        origen: 'CIERRE_JORNADA',
        registradoAt: { in: instantes },
        pendientesIds: { has: userId },
        reprogramadaAt: null,
      },
      include: { activity: { select: { id: true, anNumber: true, estatus: true } } },
    });

    const { regresadas, relojes } = await this.prisma.$transaction(async (tx) => {
      const regresadas: NoCumplidaRegresada[] = [];
      for (const c of cierres) {
        // Si alguien ya la movió de «No cumplida», se queda donde la dejó.
        const r = await tx.activity.updateMany({
          where: { id: c.activityId, companyId: p.tenantId, estatus: { in: statusVariants(ACTIVITY_STATUS.NO_CUMPLIDA) } },
          data: { estatus: c.estatusPrevio },
        });
        if (!r.count) continue;
        await tx.activityNonCompliance.delete({ where: { id: c.id } });
        regresadas.push({
          actividadId: c.activityId,
          folio: c.activity?.anNumber ?? null,
          estatusPrevio: c.estatusPrevio,
          causa: c.causa,
          limite: c.limite ? c.limite.toISOString() : null,
          registradaAt: c.registradoAt.toISOString(),
        });
      }

      const relojes: number[] = [];
      if (p.reabrirRelojes) {
        const regresadasIds = regresadas.map((a) => a.actividadId);
        const sesiones = await tx.activityWorkSession.findMany({
          where: {
            userId,
            companyId: p.tenantId,
            endedAt: { in: instantes },
            OR: [{ endReason: 'SALIDA' }, { endReason: 'CORTE_DIA', activityId: { in: regresadasIds } }],
          },
          select: { id: true, activityId: true },
        });
        for (const s of sesiones) {
          const corriendo = await tx.activityWorkSession.count({
            where: { userId, activityId: s.activityId, endedAt: null, companyId: p.tenantId },
          });
          if (corriendo) continue;
          await tx.activityWorkSession.update({ where: { id: s.id }, data: { endedAt: null, endReason: null } });
          relojes.push(s.id);
        }
      }

      await tx.salidaDeshecha.create({
        data: {
          companyId: p.tenantId,
          userId,
          attendanceId: checada.id,
          salidaAt: checada.timestamp,
          workDate: workDateColumn(checada.timestamp),
          // Sin la foto en base64 ni nada raro: `datos` es la fila, ya en JSON.
          datos: JSON.parse(JSON.stringify(checada)),
          noCumplidas: JSON.parse(JSON.stringify(regresadas)),
          relojesReabiertos: relojes,
          motivo: p.motivo,
          porId: p.porId,
        },
      });
      // De aquí sale la nómina: la salida deshecha ya no existe para ella. La copia queda arriba.
      await tx.attendance.delete({ where: { id: checada.id } });
      return { regresadas, relojes };
    });

    await this.recalcularJornada(userId, checada.timestamp, p.tenantId);

    const persona = await this.prisma.user.findUnique({ where: { id: userId } });
    this.emitAttendanceUpdate(p.tenantId, userId, 'entrada', p.ahora, persona);
    await this.avisarChecadaMarcada({
      userId,
      titulo: 'Salida deshecha',
      mensaje: mensajeSalidaDeshecha({
        hora: horaAviso(checada.timestamp),
        folios: regresadas.map((a) => a.folio).filter((f): f is string => Boolean(f)),
        motivo: p.motivo,
      }),
      attendanceId: null,
      avisarPersona: p.porId !== userId,
    });

    return {
      message: p.reabrirRelojes ? 'Tu jornada sigue abierta' : 'Salida deshecha',
      noCumplidasRegresadas: regresadas.map((a) => a.folio),
      relojesReabiertos: relojes.length,
    };
  }

  /** Lo que se escribe en las columnas de validación de una checada. */
  private marcaValidacion(parts: Array<{ validacion: ValidacionChecada; motivo: string | null }>) {
    const validacion = parts.reduce<ValidacionChecada>(
      (acc, p) => combinarValidacion(acc, p.validacion),
      'OK',
    );
    const motivos = [
      ...new Set(
        parts.filter((p) => p.validacion === validacion && p.motivo).map((p) => p.motivo as string),
      ),
    ];
    return { validacion, motivoValidacion: motivos.length ? motivos.join(' · ') : null };
  }

  /**
   * Cierra una jornada y le suma sus minutos UNA sola vez, aunque dos peticiones lleguen al mismo tiempo.
   *
   * Antes era `update` con `increment`: dos salidas simultáneas de la misma persona (un doble toque en el móvil, o su
   * salida y el cierre automático de las 23:30 en el mismo instante) leían la jornada abierta y las dos sumaban, así
   * que los minutos del día —de donde sale la nómina— quedaban duplicados. Ahora la condición `isOpen: true` va en la
   * MISMA sentencia que la suma: Postgres deja pasar a una sola y la otra encuentra la jornada ya cerrada (0 filas).
   *
   * Devuelve `true` si fue ESTA petición la que la cerró. Con una sola salida nada cambia: mismos minutos, mismas
   * columnas, misma respuesta.
   * Va por `id` y sin empresa a propósito: el filtro de empresa lo pone el middleware de tenant cuando hay contexto
   * HTTP y, en las tareas programadas (sin contexto), el `id` ya es de una jornada de la empresa que se está cerrando.
   */
  private async cerrarJornadaUnaVez(jornadaId: number, minutos: number): Promise<boolean> {
    const { count } = await this.prisma.attendanceDay.updateMany({
      where: { id: jornadaId, isOpen: true },
      data: { totalMinutes: { increment: minutos }, lastEntryAt: null, isOpen: false },
    });
    return count > 0;
  }

  /**
   * Cierra una jornada que nadie cerró: salida a `min(entrada + 9 h, 23:30)`,
   * marcada como cierre automático y a revisión.
   *
   * La usa la tarea de las 23:30 y también la entrada del día siguiente: una
   * jornada abierta de ayer ya no puede dejar a nadie sin poder checar hoy.
   */
  private async cerrarJornadaAutomatica(
    day: { id: number; userId: number; lastEntryAt: Date | null; date?: Date | null },
    tenantId: number,
  ): Promise<Date | null> {
    if (!day.lastEntryAt) {
      await this.prisma.attendanceDay.update({
        where: { id: day.id },
        data: { isOpen: false, lastEntryAt: null },
      });
      return null;
    }
    const horario = await this.horarioCitadoDe(
      day.userId,
      day.date instanceof Date ? day.date : day.lastEntryAt,
      tenantId,
    );
    const salidaAt = horaCierreAutomatico(day.lastEntryAt, undefined, horario);
    const minutos = Math.max(0, Math.ceil((salidaAt.getTime() - day.lastEntryAt.getTime()) / 60000));

    let attendanceId: number | null = null;
    try {
      const creada = await this.prisma.attendance.create({
        data: {
          userId: day.userId,
          type: 'salida',
          timestamp: salidaAt,
          workDate: day.date instanceof Date ? day.date : workDateColumn(day.lastEntryAt),
          deviceInfo: 'Cierre automático del sistema',
          cierreAutomatico: true,
          validacion: 'REVISAR',
          motivoValidacion: MOTIVO_VALIDACION.cierreAutomatico,
          companyId: tenantId,
        },
      });
      attendanceId = creada.id;
    } catch (error) {
      // Ya había una salida ese día: basta con cerrar la jornada.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        throw error;
      }
    }

    if (!(await this.cerrarJornadaUnaVez(day.id, minutos))) {
      // Otra petición (la salida de la persona, o el otro cierre automático) cerró esta jornada mientras tanto: ya
      // sumó sus minutos. Sumar los de esta salida inventada duplicaría la nómina y avisar «cerrada automáticamente»
      // sería falso. Lo que sí quedó escrito arriba (la fila de salida) no se toca.
      this.logger.warn(
        `Cierre automático: la jornada ${day.id} (userId=${day.userId}) ya estaba cerrada; no se suman otra vez los ${minutos} min`,
      );
      return null;
    }

    await this.avisarChecadaMarcada({
      userId: day.userId,
      titulo: 'Jornada cerrada automáticamente',
      mensaje: `${MOTIVO_VALIDACION.cierreAutomatico} · Salida puesta a las ${horaAviso(salidaAt)}`,
      attendanceId,
      avisarPersona: true,
    });

    await cerrarSesionesDeUsuario(this.prisma, {
      userId: day.userId,
      at: salidaAt,
      motivo: 'SALIDA',
      companyId: tenantId,
    });

    // Misma regla que la checada propia: lo vencido sin entregar pasa a «No cumplida».
    this.domainEvents?.publish<SalidaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKOUT, {
      userId: day.userId,
      companyId: tenantId,
      at: salidaAt,
      automatica: true,
    });

    return salidaAt;
  }

  /**
   * Tarea de las 23:30 (hora de México): toda jornada abierta del día recibe su
   * salida automática. Devuelve cuántas cerró.
   */
  async cerrarJornadasOlvidadas(ahora: Date = new Date()): Promise<{ cerradas: number }> {
    const dias = await this.prisma.attendanceDay.findMany({
      where: { isOpen: true, date: workDateColumn(ahora) },
      select: { id: true, userId: true, lastEntryAt: true, companyId: true, date: true },
    });
    let cerradas = 0;
    for (const dia of dias) {
      // Turno de noche: su jornada cruza la medianoche; la cierra su salida o `cerrarJornadasDeNocheOlvidadas`.
      const horarioOlvidada = dia.lastEntryAt
        ? await this.horarioCitadoDe(dia.userId, dia.date instanceof Date ? dia.date : dia.lastEntryAt, dia.companyId)
        : null;
      if (dia.lastEntryAt && esEntradaDeNoche(dia.lastEntryAt, undefined, horarioOlvidada)) continue;
      try {
        await this.cerrarJornadaAutomatica(dia, dia.companyId);
        cerradas += 1;
      } catch (err) {
        this.logger.error(
          `No se pudo cerrar la jornada ${dia.id} (userId=${dia.userId}): ${(err as Error).message}`,
        );
      }
    }
    if (cerradas) this.logger.log(`Cierre automático de jornadas: ${cerradas}`);
    return { cerradas };
  }

  /**
   * Jornadas de noche que nadie cerró: pasadas `JORNADA_NOCHE_TOPE_H` desde la entrada reciben su salida
   * automática (entrada + jornada máxima, a revisión). Corre cada hora.
   *
   * Las de día de hoy no se tocan: quien entró a las 6:00 y sigue en carretera a las 20:00 cierra con su salida
   * o con la tarea de las 23:30 (21-12-2026: se le cerraba a las 20:05 con salida inventada a las 15:00). Una de
   * día que quedó abierta de un día anterior sí se cierra aquí.
   */
  async cerrarJornadasDeNocheOlvidadas(ahora: Date = new Date()): Promise<{ cerradas: number }> {
    const limite = new Date(ahora.getTime() - JORNADA_NOCHE_TOPE_H * 60 * 60 * 1000);
    const dias = await this.prisma.attendanceDay.findMany({
      where: { isOpen: true, lastEntryAt: { lte: limite } },
      select: { id: true, userId: true, lastEntryAt: true, companyId: true, date: true },
    });
    const hoy = workDateColumn(ahora).getTime();
    let cerradas = 0;
    for (const dia of dias) {
      try {
        if (dia.lastEntryAt && dia.date instanceof Date && dia.date.getTime() === hoy) {
          const horario = await this.horarioCitadoDe(dia.userId, dia.date, dia.companyId);
          if (!esEntradaDeNoche(dia.lastEntryAt, undefined, horario)) continue;
        }
        await this.cerrarJornadaAutomatica(dia, dia.companyId);
        cerradas += 1;
      } catch (err) {
        this.logger.error(`No se pudo cerrar la jornada de noche ${dia.id}: ${(err as Error).message}`);
      }
    }
    return { cerradas };
  }

  /**
   * Corregir la hora de una checada — sólo dirección (CEO-equivalentes) y RH, y
   * siempre con motivo. No se pisa el dato en silencio: queda el antes, el
   * después, el motivo y quién lo hizo.
   */
  async corregirChecada(
    actor: { id: number; email?: string | null; permissions?: string[]; roleKey?: string | null; isSuperAdmin?: boolean },
    attendanceId: number,
    body: { timestamp?: string; motivo?: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (!this.puedeCorregirChecadas(actor)) {
      throw new ForbiddenException('Solo dirección y Recursos Humanos pueden corregir checadas');
    }
    if (!motivoCorreccionValido(body?.motivo)) {
      throw new BadRequestException('El motivo es obligatorio (al menos 10 caracteres)');
    }
    const nueva = new Date(body?.timestamp ?? '');
    if (Number.isNaN(nueva.getTime())) {
      throw new BadRequestException('timestamp debe ser una fecha ISO8601 válida');
    }
    // Igual que `registrarPorJefe`: una hora que todavía no llega es casi siempre un día o un año mal tecleado, y una
    // salida a futuro dejaba a la persona sin poder checar (de ahí sale la nómina).
    if (nueva.getTime() > Date.now() + 60_000) {
      throw new BadRequestException(
        'La hora corregida no puede estar en el futuro. Revisa el día y el año antes de guardar.',
      );
    }

    const checada = await this.prisma.attendance.findFirst({
      where: { id: attendanceId, ...companyWhere(tenantId) },
    });
    if (!checada) throw new NotFoundException('Checada no encontrada');
    // RH no corrige su propia checada, como ya no se registra ni marca la suya (auditoría 19-12).
    if (Number(checada.userId) === Number(actor.id) && !actor.isSuperAdmin && !isCeoEquivalentEmail(actor.email)) {
      throw new ForbiddenException('No puedes corregir tu propia checada: pídeselo a dirección.');
    }

    const antes = checada.timestamp;
    const motivo = String(body.motivo).trim();

    const actualizada = await this.prisma.attendance.update({
      where: { id: checada.id },
      data: {
        timestamp: nueva,
        workDate: workDateColumn(nueva),
        validacion: 'OK',
        motivoValidacion: null,
      },
    });

    await this.prisma.attendanceCorrection.create({
      data: { attendanceId: checada.id, antes, despues: nueva, motivo, porId: actor.id },
    });

    // La jornada del día se recalcula con las checadas que quedaron.
    await this.recalcularJornada(checada.userId, nueva, tenantId).catch((err) =>
      this.logger.warn(`No se pudo recalcular la jornada tras la corrección: ${(err as Error).message}`),
    );

    await this.avisarChecadaMarcada({
      userId: checada.userId,
      titulo: 'Corrigieron tu checada',
      mensaje: `${checada.type === 'entrada' ? 'Entrada' : 'Salida'} de ${horaAviso(antes)} a ${horaAviso(nueva)} · ${motivo.slice(0, 160)}`,
      attendanceId: checada.id,
      avisarPersona: true,
    });

    return {
      message: 'Checada corregida',
      data: {
        ...actualizada,
        correcciones: await this.correccionesDe([checada.id]).then((m) => m.get(checada.id) ?? []),
      },
    };
  }

  /**
   * Uniforme en la entrada: quien revisa la foto marca ✓ (`ok: true`) o ✗ (`ok: false`);
   * `ok: null` la deja otra vez sin revisar. De aquí sale el KPI «cumplimiento con uniforme».
   *
   * Pueden sus jefes (organigrama hacia arriba y el flujo de despacho, la misma regla de la
   * pizarra), dirección y RH. Nadie califica su propio uniforme.
   */
  async marcarUniforme(
    actor: { id: number; email?: string | null; permissions?: string[]; roleKey?: string | null; isSuperAdmin?: boolean },
    attendanceId: number,
    body: { ok?: boolean | null },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const ok = body?.ok;
    if (ok !== true && ok !== false && ok !== null) {
      throw new BadRequestException('ok debe ser true (con uniforme), false (sin uniforme) o null (sin revisar)');
    }
    const checada = await this.prisma.attendance.findFirst({
      where: { id: attendanceId, ...companyWhere(tenantId) },
      select: { id: true, userId: true, type: true },
    });
    if (!checada) throw new NotFoundException('Checada no encontrada');
    if (checada.type !== 'entrada') {
      throw new BadRequestException('El uniforme se revisa en la foto de entrada');
    }
    if (checada.userId === actor.id) {
      throw new ForbiddenException('No puedes revisar tu propio uniforme');
    }
    if (!(await this.puedeRevisarUniforme(actor, checada.userId, tenantId))) {
      throw new ForbiddenException('Solo sus jefes, dirección o RH revisan el uniforme');
    }

    const revisado = ok !== null;
    const actualizada = await this.prisma.attendance.update({
      where: { id: checada.id },
      data: {
        uniformeOk: ok,
        uniformeRevisadoPorId: revisado ? actor.id : null,
        uniformeRevisadoAt: revisado ? new Date() : null,
      },
      select: { id: true, userId: true, uniformeOk: true, uniformeRevisadoPorId: true, uniformeRevisadoAt: true },
    });
    return {
      message: ok === null ? 'Uniforme sin revisar' : ok ? 'Con uniforme' : 'Sin uniforme',
      data: {
        ...actualizada,
        uniformeRevisadoAt: actualizada.uniformeRevisadoAt?.toISOString() ?? null,
      },
    };
  }

  private async puedeRevisarUniforme(
    actor: { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    targetId: number,
    tenantId: number,
  ): Promise<boolean> {
    return this.alcanzaAPersona(actor, targetId, tenantId);
  }

  /**
   * ¿Esta persona está en el alcance del actor? Dirección y RH llegan a todos; un jefe,
   * a su organigrama hacia abajo. Es el mismo alcance de la pizarra y de los KPI.
   */
  private async alcanzaAPersona(
    actor: { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    targetId: number,
    tenantId: number,
  ): Promise<boolean> {
    if (soloSuAsistencia(actor)) return targetId === actor.id;
    if (this.puedeCorregirChecadas(actor) || esDeTodaLaEmpresa(actor)) return true;
    const users = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId: tenantId } } },
      select: { id: true, email: true, managerId: true },
    });
    return alcanzaA(actor, users, targetId);
  }

  /** Dirección (CEO-equivalentes) y RH: los únicos que pueden mover una hora. */
  private puedeCorregirChecadas(actor: {
    email?: string | null;
    roleKey?: string | null;
    permissions?: string[];
    isSuperAdmin?: boolean;
  }): boolean {
    if (isCeoEquivalentEmail(actor?.email)) return true;
    if (actor?.email && actor.email.toLowerCase() === PLATFORM_DEVELOPER_EMAIL) return true;
    const roleKey = (actor?.roleKey || '').toLowerCase();
    return roleKey === 'rh' || roleKey === 'rrhh' || roleKey === 'recursos_humanos';
  }

  /**
   * La salida que cierra la jornada de una entrada aunque caiga en OTRO día de calendario (turno de noche: entró el
   * lunes 22:00, salió el martes 06:00). Es la primera salida posterior a la entrada, siempre que no haya una entrada
   * nueva en medio (esa salida sería de la jornada siguiente) y no pasen de 24 h.
   */
  private async salidaDeLaJornada(userId: number, entrada: { timestamp: Date }, tenantId: number) {
    const tenant = companyWhere(tenantId);
    const [salida, siguiente] = await Promise.all([
      this.prisma.attendance.findFirst({
        where: { userId, type: 'salida', timestamp: { gt: entrada.timestamp }, ...tenant },
        orderBy: { timestamp: 'asc' },
      }),
      this.prisma.attendance.findFirst({
        where: { userId, type: 'entrada', timestamp: { gt: entrada.timestamp }, ...tenant },
        orderBy: { timestamp: 'asc' },
      }),
    ]);
    if (!salida) return undefined;
    if (siguiente && siguiente.timestamp.getTime() <= salida.timestamp.getTime()) return undefined;
    if (salida.timestamp.getTime() - entrada.timestamp.getTime() > 24 * 60 * 60_000) return undefined;
    return salida;
  }

  /**
   * Suma de la jornada de un día a partir de sus checadas (tras corregir una hora, registrar por jefe o deshacer una
   * salida).
   *
   * Con las checadas de un solo día de calendario (turno de día) el cálculo es el de siempre: la primera entrada y la
   * última salida del día. Dos cosas lo acompañan para el turno de noche, donde la salida cae al día siguiente:
   *  - Entrada sin salida en su día: se busca su salida más allá de la medianoche (`salidaDeLaJornada`); antes la
   *    jornada se REABRÍA con 0 min aunque la salida existiera.
   *  - Día SIN entrada: lo tocado es la salida de la noche anterior; se recalcula la jornada de esa entrada. Antes no se
   *    escribía nada y la nómina conservaba los minutos viejos (o una salida deshecha dejaba la jornada cerrada). Si ese
   *    día SÍ tiene una salida pero a más de 24 h de la entrada (no es «su» salida), no se escribe nada: la jornada
   *    conserva lo que tenía, como antes (límite conocido: sus minutos no se recalculan).
   * Y una salida de la mañana (fin del turno de ayer, otro día de jornada) que cae ANTES de la entrada de hoy no es la
   * salida de hoy: antes cerraba la jornada de hoy con 0 min.
   */
  private async recalcularJornada(userId: number, at: Date, tenantId: number) {
    const { start, end } = this.getDayBounds(at);
    const checadas = await this.prisma.attendance.findMany({
      where: { userId, timestamp: { gte: start, lt: end }, ...companyWhere(tenantId) },
      orderBy: { timestamp: 'asc' },
    });
    type Checada = (typeof checadas)[number];
    let entrada: Checada | undefined = checadas.find((c) => c.type === 'entrada');
    let fecha = workDateColumn(at);
    let salida: Checada | undefined;
    if (entrada) {
      const propia = entrada;
      const esDeOtraJornada = (c: Checada) =>
        c.timestamp.getTime() < propia.timestamp.getTime() &&
        c.workDate instanceof Date &&
        propia.workDate instanceof Date &&
        c.workDate.getTime() !== propia.workDate.getTime();
      salida = [...checadas].reverse().find((c) => c.type === 'salida' && !esDeOtraJornada(c));
      salida ??= await this.salidaDeLaJornada(userId, propia, tenantId);
    } else {
      const previa = await this.prisma.attendance.findFirst({
        where: {
          userId,
          type: 'entrada',
          timestamp: { gte: new Date(start.getTime() - 24 * 60 * 60_000), lt: start },
          ...companyWhere(tenantId),
        },
        orderBy: { timestamp: 'desc' },
      });
      if (!previa) return;
      entrada = previa;
      fecha = previa.workDate instanceof Date ? previa.workDate : workDateColumn(previa.timestamp);
      salida = await this.salidaDeLaJornada(userId, previa, tenantId);
      // El día tocado SÍ tiene una salida, pero no es la de esa entrada (a más de 24 h: una corrección que la manda al
      // día siguiente de un turno de 24 h, o de un olvido cerrado al otro día). Esa jornada tiene su salida: reabrirla con
      // 0 min sacaba sus minutos de la nómina y el siguiente toque de salida pisaba la que corrigió RH. No se escribe nada,
      // como antes de esta pieza. Solo se reabre cuando el día tocado ya no tiene NINGUNA salida (deshacer la de la noche).
      if (!salida && checadas.some((c) => c.type === 'salida')) return;
    }
    const abierta = !salida;
    const minutos = salida
      ? Math.max(0, Math.ceil((salida.timestamp.getTime() - entrada.timestamp.getTime()) / 60000))
      : 0;
    await this.prisma.attendanceDay.upsert({
      where: {
        companyId_userId_date: { companyId: tenantId, userId, date: fecha },
      },
      create: {
        userId,
        date: fecha,
        totalMinutes: minutos,
        lastEntryAt: abierta ? entrada.timestamp : null,
        isOpen: abierta,
        companyId: tenantId,
      },
      update: {
        totalMinutes: minutos,
        lastEntryAt: abierta ? entrada.timestamp : null,
        isOpen: abierta,
      },
    });
  }

  /** Correcciones de un conjunto de checadas, listas para las lecturas. */
  private async correccionesDe(attendanceIds: number[]) {
    const vacio = new Map<number, Array<Record<string, unknown>>>();
    const prisma = this.prisma as any;
    if (!attendanceIds.length || !prisma?.attendanceCorrection?.findMany) return vacio;
    try {
      const filas = await prisma.attendanceCorrection.findMany({
        where: { attendanceId: { in: attendanceIds } },
        orderBy: { createdAt: 'asc' },
        select: {
          attendanceId: true,
          antes: true,
          despues: true,
          motivo: true,
          createdAt: true,
          por: { select: { id: true, nombre: true, avatarUrl: true } },
        },
      });
      const out = new Map<number, Array<Record<string, unknown>>>();
      for (const fila of filas) {
        const lista = out.get(fila.attendanceId) ?? [];
        lista.push({
          antes: fila.antes.toISOString(),
          despues: fila.despues.toISOString(),
          motivo: fila.motivo,
          por: fila.por ? { id: fila.por.id, nombre: fila.por.nombre } : null,
          at: fila.createdAt.toISOString(),
        });
        out.set(fila.attendanceId, lista);
      }
      return out;
    } catch (err) {
      this.logger.warn(`No se pudieron leer las correcciones: ${(err as Error).message}`);
      return vacio;
    }
  }

  /** ¿Está abierta la ventana temporal para checar desde la web en esta empresa? Ante cualquier duda, cerrada. */
  /**
   * Ventana para checar desde el navegador: la de la empresa o, si se pasa `userId`, también la que
   * dirección le abrió a esa persona (`attendance.web_checkin_until.user.<id>`). Vale la que siga abierta.
   */
  async ventanaWeb(companyId: number, ahora: Date = new Date(), userId?: number | null): Promise<VentanaWebCheckin> {
    try {
      const clavePersona = userId ? claveWebCheckinPersona(userId) : null;
      const filas = await this.prisma.systemSetting.findMany({
        where: {
          key: clavePersona ? { in: [WEB_CHECKIN_SETTING_KEY, clavePersona] } : WEB_CHECKIN_SETTING_KEY,
          OR: [{ companyId: null }, { companyId }],
        },
        select: { companyId: true, value: true, key: true },
      });
      const deEmpresa = filas.filter((f) => f.key == null || f.key === WEB_CHECKIN_SETTING_KEY);
      const propia = deEmpresa.find((f) => f.companyId === companyId) ?? deEmpresa.find((f) => f.companyId == null);
      const general = ventanaWebCheckin(propia?.value, ahora);
      if (general.abierta || !clavePersona) return general;
      const dePersona = filas.find((f) => f.key === clavePersona && f.companyId === companyId);
      const personal = ventanaWebCheckin(dePersona?.value, ahora);
      return personal.abierta ? personal : general;
    } catch {
      return { abierta: false, hasta: null };
    }
  }

  async register(dto: CreateAttendanceDto, userId: number, req?: any, companyId?: number | null) {
    if (!userId) throw new BadRequestException('Usuario no autenticado');
    // Quien no checa (dirección y RH) no registra asistencia. El perfil ya viene en la petición.
    const quien = req?.user?.email ? { email: req.user.email, roleKey: req.user.roleKey } : null;
    if (sinChecador(quien)) {
      throw new ForbiddenException('Tu perfil no registra checada de asistencia');
    }
    if (!dto.photoBase64 || !String(dto.photoBase64).trim()) {
      throw new BadRequestException('La foto es obligatoria para registrar asistencia');
    }
    const tenantId = requireCompanyId(companyId);

    const userAgent = req?.headers?.['user-agent'] || req?.headers?.['User-Agent'];
    const origen = origenChecada(userAgent, req?.headers);
    // La cola sin conexión de las apps viejas manda `okhttp/…` sin identidad: no es una PC.
    const nativo = clienteNativoSinIdentidad(userAgent);
    const deviceInfo = nativo ? deviceInfoNativo(nativo) : detectDeviceFromUserAgent(userAgent, req?.headers);
    const coordsIntento = this.realCoords(dto.latitude, dto.longitude);
    /** Todo lo que necesita un rechazo para quedar registrado. */
    const contexto = {
      userId,
      tipo: dto.type,
      coords: coordsIntento,
      accuracyM: dto.accuracyM,
      origen,
      deviceInfo,
      capturedAt: dto.capturedAt ?? dto.timestamp ?? null,
      tenantId,
    };

    // Ubicación simulada: no se guarda la checada y sus jefes se enteran. Es el
    // truco barato para checar desde la cama, y de aquí sale la nómina.
    if (dto.mockLocation === true) {
      await this.rechazar(contexto, MOTIVO_RECHAZO.ubicacionSimulada, MENSAJE_UBICACION_SIMULADA);
    }

    // Nadie checa desde el navegador (decisión del dueño). La geolocalización de
    // una pestaña se falsea desde la consola en dos líneas, así que aquí no se
    // puede afirmar dónde estuvo nadie. Quien no pueda usar su teléfono, que su
    // jefe le registre la checada con motivo (`registrarPorJefe`).
    // Excepción: la ventana temporal que dirección abre para una empresa
    // (`attendance.web_checkin_until`); mientras dura, la web puede checar y la checada
    // queda marcada como hecha desde el navegador.
    let checadaWeb = false;
    if (origen === 'WEB') {
      const ventana = await this.ventanaWeb(tenantId, new Date(), userId);
      if (!ventana.abierta) {
        await this.rechazar(contexto, MOTIVO_RECHAZO.desdeNavegador, MENSAJE_SOLO_APP);
      }
      checadaWeb = true;
    }

    // Una posición guardada hace media hora no dice dónde está su dueño.
    const edad = edadDelPunto(dto.fixAgeMs);
    if (edad.veredicto === 'rechazar') {
      await this.rechazar(
        contexto,
        MOTIVO_RECHAZO.ubicacionVieja,
        MENSAJE_UBICACION_VIEJA,
        `Medición de hace ${Math.round((edad.edadMs ?? 0) / 60000)} min`,
      );
    }

    // Ubicación apagada o sin permiso: no se checa hasta encenderla (Adam, 28-10).
    const sinUbicacion = rechazoPorUbicacion({ coords: coordsIntento, falla: dto.ubicacionFalla, offline: dto.offline });
    if (sinUbicacion) {
      await this.rechazar(contexto, sinUbicacion.motivo, sinUbicacion.mensaje);
    }

    // La hora la pone el servidor. `timestamp` (campo viejo de la app 1.0.2) se
    // lee como hora del teléfono, no como la del registro.
    const hora = resolverHoraChecada({
      ahora: new Date(),
      capturedAt: dto.capturedAt ?? dto.timestamp ?? null,
      offline: dto.offline,
    });
    // Captura sin conexión de hace más de 12 h (o con el reloj del teléfono muy adelantado): no dice
    // cuándo pasó, así que no puede abrir ni cerrar la jornada de hoy. Se rechaza y avisa a sus jefes;
    // el registro queda en AttendanceRejection con la hora que dijo el teléfono.
    if (hora.fueraDeVentana) {
      await this.rechazar(
        contexto,
        MOTIVO_RECHAZO.sinConexionFueraDeVentana,
        MENSAJE_SIN_CONEXION_FUERA_DE_VENTANA,
        hora.clientCapturedAt ? `Capturada sin conexión ${horaAviso(hora.clientCapturedAt)}` : undefined,
      );
    }

    const now = hora.at;
    const today = this.getDateOnly(now);

    // Sábado y domingo checa cualquiera (Adam, 19-12-2026): la guardia no da permiso, solo
    // dice quién debía trabajar. A quien la tiene no se le aplica la geocerca de oficina.
    const guardia = await diaDeGuardia(this.prisma, { userId, companyId: tenantId, at: now });
    // Entre semana, un festivo que dirección no marcó como laborable para esta persona.
    if (dto.type === 'entrada') {
      const festivo = await festivoSinLaborar(this.prisma, { userId, companyId: tenantId, at: now });
      if (festivo) {
        await this.rechazar(contexto, MOTIVO_RECHAZO.festivoSinLaborar, mensajeFestivoSinLaborar(festivo.nombre));
      }
    }

    // Una sola lectura de las coordenadas para todo el registro: lo que se
    // guarda, lo que decide si hay GPS y lo que alimenta el rastreo salen de
    // aquí. Antes cada uno filtraba a su manera y `entryLatitude` acababa con
    // el (0,0) que los otros dos ya habían descartado.
    const coords = this.realCoords(dto.latitude, dto.longitude);
    if (!coords && (dto.latitude !== undefined || dto.longitude !== undefined)) {
      this.logger.warn(
        `Asistencia sin ubicación real (userId=${userId}, recibido lat=${dto.latitude} lng=${dto.longitude}); se guarda sin coordenadas`,
      );
    }

    const ubicacion = evaluarUbicacion({
      coords,
      accuracyM: dto.accuracyM,
      falla: dto.ubicacionFalla,
      origen,
      // Con guardia trabaja donde lo manden: sin sitios no hay «fuera de sitio».
      sitios: guardia === 'CON_GUARDIA' ? [] : await this.sitiosPermitidos(userId, now, tenantId),
    });

    // Lo que solo se ve mirando las checadas anteriores de esta misma persona.
    // Las dos comprobaciones son gratis —una consulta, sin hardware nuevo— y
    // atrapan lo que el teléfono no delató.
    const anteriores = await this.puntosAnteriores(userId, now, tenantId);
    if (coords) {
      const viaje = viajeImposible(anteriores[0] ?? null, { ...coords, at: now });
      if (viaje.imposible) {
        await this.rechazar(
          { ...contexto, coords },
          MOTIVO_RECHAZO.viajeImposible,
          MENSAJE_VIAJE_IMPOSIBLE,
          `${viaje.distanciaM} m desde su checada anterior en ese tiempo (${viaje.velocidadKmh} km/h)`,
        );
      }
    }
    const repetida = coordenadaRepetida(coords, anteriores);
    const sospechas: Array<{ validacion: ValidacionChecada; motivo: string | null }> = [];
    if (edad.veredicto === 'revisar') {
      sospechas.push({ validacion: 'REVISAR', motivo: MOTIVO_VALIDACION.ubicacionVieja });
    }
    if (repetida) {
      sospechas.push({ validacion: 'REVISAR', motivo: MOTIVO_VALIDACION.coordenadaRepetida });
    }
    // Pendiente y no «revisar»: quedan a la vista de RH sin despertar a los jefes por cada checada mientras
    // dura la excepción.
    if (checadaWeb) {
      sospechas.push({ validacion: 'PENDIENTE', motivo: MOTIVO_VALIDACION.checadaWeb });
    }

    const marca = this.marcaValidacion([hora, ubicacion, ...sospechas]);
    const columnasValidacion = {
      clientCapturedAt: hora.clientCapturedAt,
      accuracyM:
        typeof dto.accuracyM === 'number' && Number.isFinite(dto.accuracyM) ? dto.accuracyM : null,
      fixAgeMs: edad.edadMs,
      origen,
      offline: hora.offline,
      mockDetected: false,
      validacion: marca.validacion,
      motivoValidacion: marca.motivoValidacion,
      fueraDeSitio: ubicacion.fueraDeSitio,
      distanciaSitioM: ubicacion.distanciaSitioM,
      sitioNombre: ubicacion.sitioNombre,
      cierreAutomatico: false,
    };

    const isEntry = dto.type === 'entrada';

    if (isEntry) {
      const openDay = await this.prisma.attendanceDay.findFirst({
        where: { userId, isOpen: true, ...companyWhere(tenantId) },
      });
      const manana = new Date(today.getTime() + 24 * 60 * 60 * 1000);
      if (openDay) {
        // Una jornada abierta de un día anterior ya no bloquea la entrada de
        // hoy: se cierra sola (a revisión) y la persona puede checar.
        const fechaAbierta = openDay.date instanceof Date ? openDay.date.getTime() : null;
        const esVigente = fechaAbierta != null && fechaAbierta >= today.getTime();
        if (esVigente) {
          // Doble toque o reenvío de la cola: la entrada que abrió esta jornada es la que se acaba de mandar.
          const { respuesta } = await this.responderSiEsRepetida({
            tipo: 'entrada',
            userId,
            tenantId,
            ahora: now,
            capturedAt: hora.clientCapturedAt,
            dias: [openDay.date],
            contarSiNoCoincide: true,
          });
          if (respuesta) return respuesta;
          throw new BadRequestException(
            'Tienes una jornada abierta sin salida. Registra salida antes de una nueva entrada.',
          );
        }
        await this.cerrarJornadaAutomatica(openDay, tenantId);
      }

      // ¿A qué día laboral pertenece esta entrada? Hoy, o mañana si es un segundo turno de noche.
      const [entradaConHoraDeHoy, entradaDelDiaDeHoy, entradaDelDiaSiguiente] = await Promise.all([
        this.findAttendanceOnDate(userId, 'entrada', now, tenantId),
        this.prisma.attendance.findFirst({
          where: { userId, type: 'entrada', workDate: today, ...companyWhere(tenantId) },
          select: { id: true },
        }),
        this.prisma.attendance.findFirst({
          where: { userId, type: 'entrada', workDate: manana, ...companyWhere(tenantId) },
          select: { id: true },
        }),
      ]);
      const horarioEntrada = await this.horarioCitadoDe(userId, today, tenantId);
      const jornada = diaDeJornadaParaEntrada({
        ahora: now,
        hoy: today,
        manana,
        hoyOcupado: Boolean(entradaConHoraDeHoy || entradaDelDiaDeHoy),
        mananaOcupado: Boolean(entradaDelDiaSiguiente),
        horario: horarioEntrada,
      });
      if (!jornada) {
        const { respuesta } = await this.responderSiEsRepetida({
          tipo: 'entrada',
          userId,
          tenantId,
          ahora: now,
          capturedAt: hora.clientCapturedAt,
          dias: [today, manana],
          contarSiNoCoincide: true,
        });
        if (respuesta) return respuesta;
        throw new BadRequestException(rechazoEntradaYaRegistrada());
      }
      const diaJornada = jornada.dia;

      const photoUrl = this.persistAttendancePhoto(dto.photoBase64);
      let attendance: ChecadaConUsuario;
      try {
        attendance = await this.createAttendanceRecord({
          data: {
            userId,
            type: dto.type,
            timestamp: now,
            workDate: diaJornada,
            deviceInfo,
            photoUrl,
            entryLatitude: coords?.latitude ?? null,
            entryLongitude: coords?.longitude ?? null,
            ...columnasValidacion,
            companyId: tenantId,
          },
          include: { user: true },
        });
      } catch (error) {
        // Dos peticiones al mismo tiempo: si la que ganó es este mismo toque, se contesta con ella.
        const ganada = await this.respuestaSiGanoOtraPeticion(error, {
          userId,
          tenantId,
          ahora: now,
          capturedAt: hora.clientCapturedAt,
          dias: [diaJornada],
        });
        if (ganada) return ganada;
        throw error;
      }
      await this.usarFotoComoAvatarSiFalta(userId, attendance.photoUrl, attendance.user?.avatarUrl);

      const day = await this.prisma.attendanceDay.upsert({
        where: { companyId_userId_date: { companyId: tenantId, userId, date: diaJornada } },
        create: {
          userId,
          date: diaJornada,
          totalMinutes: 0,
          lastEntryAt: now,
          isOpen: true,
          companyId: tenantId,
        },
        update: {
          lastEntryAt: now,
          isOpen: true,
        },
      });

      // Fichar NO es consentir el rastreo.
      //
      // Aquí se escribía `locationConsent: true` por el mero hecho de que la
      // petición trajera coordenadas. Nadie otorgaba nada: la base afirmaba un
      // consentimiento que el usuario nunca dio, y con él su posición pasaba a
      // ser visible en el mapa del equipo el resto de la jornada. El
      // consentimiento sólo se escribe desde `PATCH /gps/consent`, que cuelga
      // del interruptor de la pantalla de GPS.
      //
      // El punto de esta entrada sí se guarda: es el sitio desde el que fichó,
      // y para eso pidió el permiso. Lo que no se guarda es una autorización
      // permanente que no dio.
      if (coords) {
        await this.prisma['locationTracking'].create({
          data: {
            usuarioId: userId,
            latitud: coords.latitude,
            longitud: coords.longitude,
            velocidadKmh: null,
            estaActivo: true,
            ultimaActualizacion: now,
            // Una checada con ubicación simulada no llega hasta aquí: se rechazó arriba.
            mockLocation: false,
            companyId: tenantId,
          },
        });
      }

      // Ubicación apagada o sin permiso al checar: queda en el registro de estados (y una checada
      // con coordenadas cierra un tramo apagado que siguiera abierto).
      await this.anotarEstadoUbicacion({ userId, tenantId, coords, falla: dto.ubicacionFalla, origen, deviceInfo, now });
      this.emitAttendanceUpdate(tenantId, userId, dto.type, now, attendance.user);

      await this.notificationHierarchy.notifyAttendanceChange(
        userId,
        'ATTENDANCE_CHECKIN',
        attendance.user.nombre || 'Usuario',
        deviceInfo,
        now,
      );

      await this.avisarSiHayQueRevisar(userId, 'entrada', attendance.id, columnasValidacion);

      // Al abrir jornada se cierra lo que dejó vencer de turnos anteriores (`alChecarEntrada`).
      this.domainEvents?.publish<EntradaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKIN, {
        userId,
        companyId: tenantId,
        at: now,
      });

      return {
        message: 'Entrada registrada exitosamente',
        data: attendance,
        day,
      };
    }

    // Doble toque o reenvío de la cola de una salida que ya quedó guardada y cerró su jornada: se contesta con ella
    // ANTES de mirar la jornada abierta. `resolveOpenDay` puede reabrir (escribir) la jornada de ayer de un turno de
    // noche y la salida «huérfana» de abajo sumaría los minutos otra vez; aquí no se escribe ni se recalcula nada.
    const salidaRepetida = await this.responderSiEsRepetida({
      tipo: 'salida',
      userId,
      tenantId,
      ahora: now,
      capturedAt: hora.clientCapturedAt,
      dias: null,
      exigirJornadaCerrada: true,
      contarSiNoCoincide: false,
    });
    if (salidaRepetida.respuesta) return salidaRepetida.respuesta;

    // Salida: resolver jornada abierta ANTES de crear el registro (evita salidas huérfanas).
    const openDay = await this.resolveOpenDay(userId, now, tenantId);

    if (!openDay?.isOpen || !openDay.lastEntryAt) {
      const existingExit = await this.findAttendanceOnDate(userId, 'salida', now, tenantId);
      if (existingExit) {
        // Se iba a rechazar. Si arriba este toque no se miró (la otra petición guardó su salida entre una cosa y la
        // otra), se vuelve a mirar ahora: la jornada ya está cerrada y la salida guardada puede ser este mismo toque.
        // Si no coincide solo se cuenta, para saber qué parte de los rechazos habría atendido la regla.
        if (!salidaRepetida.contada) {
          const { respuesta } = await this.responderSiEsRepetida({
            tipo: 'salida',
            userId,
            tenantId,
            ahora: now,
            capturedAt: hora.clientCapturedAt,
            dias: null,
            exigirJornadaCerrada: true,
            contarSiNoCoincide: true,
          });
          if (respuesta) return respuesta;
        }
        throw new BadRequestException(rechazoSalidaYaRegistrada());
      }
      throw new BadRequestException('No hay una entrada abierta para cerrar');
    }

    // Lo capturado sin conexión ya pasó: no hay a quién preguntarle.
    // Las apps nuevas ya enseñaron lo que se detiene en su hoja, antes de abrir la cámara.
    if (!dto.offline && !dto.confirmada) await this.frenoDeSalida(contexto, now, tenantId);

    // Salida huérfana de un intento anterior (jornada sigue abierta): se
    // actualiza, no se borra. Un cierre automático de las 23:30 también cae
    // aquí, y borrar la única prueba de que existió esa salida —en una tabla de
    // la que sale la nómina— no es limpiar, es perder el dato.
    const salidaDeHoy = await this.findAttendanceOnDate(userId, 'salida', now, tenantId);
    // Solo es huérfana si es posterior a la entrada de esta jornada. La salida de la mañana de un turno
    // de noche (entró ayer 22:00, salió hoy 8:00) es de otra jornada y no se pisa.
    const orphanExit =
      salidaDeHoy && salidaDeHoy.timestamp.getTime() >= openDay.lastEntryAt.getTime() ? salidaDeHoy : null;
    // Una salida «huérfana» cuya jornada YA se cerró (la otra petición del mismo toque la guardó y la cerró mientras
    // esta leía) no es huérfana: es este mismo toque. Actualizarla sumaría los minutos otra vez. Con la jornada todavía
    // abierta sí es huérfana de verdad (un cierre a medias) y se repara como siempre.
    if (orphanExit && !salidaRepetida.contada) {
      const { respuesta } = await this.responderSiEsRepetida({
        tipo: 'salida',
        userId,
        tenantId,
        ahora: now,
        capturedAt: hora.clientCapturedAt,
        dias: null,
        exigirJornadaCerrada: true,
        contarSiNoCoincide: false,
      });
      if (respuesta) return respuesta;
    }
    const datosSalida = {
      timestamp: now,
      // La salida es del día de su jornada (turno de noche: la de ayer; segundo turno: la de mañana).
      workDate: openDay.date instanceof Date ? openDay.date : today,
      deviceInfo,
      photoUrl: this.persistAttendancePhoto(dto.photoBase64),
      exitLatitude: coords?.latitude ?? null,
      exitLongitude: coords?.longitude ?? null,
      ...columnasValidacion,
    };

    let attendance: ChecadaConUsuario;
    if (orphanExit) {
      this.logger.warn(
        `Salida previa reutilizada (id=${orphanExit.id}) para userId=${userId} al cerrar jornada abierta`,
      );
      attendance = await this.prisma.attendance.update({
        where: { id: orphanExit.id },
        data: datosSalida,
        include: { user: true },
      });
    } else {
      try {
        attendance = await this.createAttendanceRecord({
          data: {
            userId,
            type: dto.type,
            ...datosSalida,
            companyId: tenantId,
          },
          include: { user: true },
        });
      } catch (error) {
        // Dos peticiones al mismo tiempo: si la que ganó es este mismo toque, se contesta con ella.
        const ganada = await this.respuestaSiGanoOtraPeticion(error, {
          userId,
          tenantId,
          ahora: now,
          capturedAt: hora.clientCapturedAt,
          dias: [datosSalida.workDate],
        });
        if (ganada) return ganada;
        throw error;
      }
    }

    const diffMs = now.getTime() - openDay.lastEntryAt.getTime();
    const durationMinutes = diffMs > 0 ? Math.ceil(diffMs / 60000) : 0;
    // Los minutos se suman solo si esta petición es la que cierra la jornada (ver `cerrarJornadaUnaVez`).
    const cerrada = await this.cerrarJornadaUnaVez(openDay.id, durationMinutes);
    // La fila tal como quedó (la haya cerrado esta petición u otra): es lo que siempre se contestó en `day`.
    const updatedDay = await this.prisma.attendanceDay.findFirst({ where: { id: openDay.id } });
    if (!cerrada) {
      // Limitación aceptada (revisor, 29-11): si la que cerró primero fue el cierre automático de las 23:30 (ventana de
      // milisegundos, entre que crea su fila de salida y cierra la jornada), los minutos que quedan son los de ese cierre
      // y no los reales de la persona, aunque su fila de salida sí quede con su hora real. Antes se sumaban los dos (1,410
      // en vez de 870). No se «corrige» sumando la diferencia: sin una marca en `AttendanceDay` (no hay columna y esta
      // pieza no migra) no se puede saber de forma atómica quién cerró, y un ajuste a ciegas podría duplicar minutos de
      // nómina con tres peticiones a la vez. La regla R12 del vigilante lo detecta pasados 10 min (minutos distintos del
      // techo de entrada → salida; es «importante» y sin arreglo automático, lo resuelve una persona); por eso el aviso
      // lleva las dos cifras.
      this.logger.warn(
        `Salida simultánea: la jornada ${openDay.id} (userId=${userId}) ya la había cerrado otra petición; ` +
          `no se suman otra vez los ${durationMinutes} min (la jornada quedó en ${updatedDay?.totalMinutes ?? '?'} min)`,
      );
    }

    // Su salida detiene el reloj de las actividades que tenga en curso. No las termina:
    // siguen «En Proceso» y mañana las reanuda (si no, los KPI cuentan la noche como trabajo).
    await cerrarSesionesDeUsuario(this.prisma, { userId, at: now, companyId: tenantId });

    // Su salida es el cierre de su jornada: lo que vencía hoy y no entregó pasa a «No cumplida»
    // (`ActivityNonComplianceService.alChecarSalida`). También el cierre automático y la salida del jefe.
    this.domainEvents?.publish<SalidaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKOUT, {
      userId,
      companyId: tenantId,
      at: now,
    });

    // El `false` de la salida sí se queda. Revocar no es fabricar: apagar el
    // rastreo al cerrar la jornada es el comportamiento conservador, y deja al
    // usuario donde estaría si nunca hubiera consentido. Lo que se quitó, en la
    // entrada, era el `true` que nadie había otorgado.
    await this.prisma.user.update({
      where: { id: userId },
      data: { locationConsent: false },
    });

    // Solo se apagan: la hora de cada punto es cuándo se midió. Antes también se les ponía
    // `ultimaActualizacion: now` y todo el recorrido del día quedaba a la hora de la salida
    // (el 08-10 los 28 puntos de Iván salían a las 18:37).
    await this.prisma['locationTracking'].updateMany({
      where: { usuarioId: userId, estaActivo: true },
      data: { estaActivo: false },
    });

    // Ubicación apagada o sin permiso al checar: queda en el registro de estados (y una checada
    // con coordenadas cierra un tramo apagado que siguiera abierto).
    await this.anotarEstadoUbicacion({ userId, tenantId, coords, falla: dto.ubicacionFalla, origen, deviceInfo, now });
    this.emitAttendanceUpdate(tenantId, userId, dto.type, now, attendance.user);

    await this.notificationHierarchy.notifyAttendanceChange(
      userId,
      'ATTENDANCE_CHECKOUT',
      attendance.user.nombre || 'Usuario',
      deviceInfo,
      now,
    );

    await this.avisarSiHayQueRevisar(userId, 'salida', attendance.id, columnasValidacion);

    return {
      message: 'Salida registrada exitosamente',
      data: attendance,
      day: updatedDay,
    };
  }

  /**
   * Una checada fuera de sitio o marcada para revisar no se queda callada: sus
   * jefes por organigrama y dirección se enteran en el momento.
   */
  private async avisarSiHayQueRevisar(
    userId: number,
    tipo: 'entrada' | 'salida',
    attendanceId: number,
    marca: {
      validacion: ValidacionChecada;
      motivoValidacion: string | null;
      fueraDeSitio: boolean;
      distanciaSitioM: number | null;
      sitioNombre: string | null;
    },
  ) {
    if (!marca.fueraDeSitio && marca.validacion !== 'REVISAR') return;
    const partes = [
      tipo === 'entrada' ? 'Entrada' : 'Salida',
      marca.fueraDeSitio && marca.distanciaSitioM != null
        ? `Fuera de sitio · a ${marca.distanciaSitioM} m de ${marca.sitioNombre || 'el sitio más cercano'}`
        : null,
      marca.motivoValidacion,
    ].filter(Boolean);
    await this.avisarChecadaMarcada({
      userId,
      titulo: marca.fueraDeSitio ? 'Checada fuera de sitio' : 'Checada por revisar',
      mensaje: partes.join(' · '),
      attendanceId,
    });
  }

  /** Anota en `location_status_events` lo que la checada dice de la ubicación del teléfono. */
  private async anotarEstadoUbicacion(p: {
    userId: number;
    tenantId: number;
    coords: { latitude: number; longitude: number } | null;
    falla?: string | null;
    origen: string;
    deviceInfo?: string | null;
    now: Date;
  }) {
    const estado = p.coords ? 'ENCENDIDA' : estadoPorFalla(p.falla);
    if (!estado) return;
    await registrarEstadoUbicacion(this.prisma, {
      userId: p.userId,
      companyId: p.tenantId,
      estado,
      fuente: 'CHECADA',
      origen: p.origen,
      deviceInfo: p.deviceInfo ?? null,
      // La hora del registro, no la de captura: es cuando el servidor supo del teléfono.
      ahora: new Date(),
    });
  }

  private async emitAttendanceUpdate(tenantId: number, userId: number, type: string, timestamp: Date, user: any) {
    // Solo a la empresa de la checada: `tenantId` es la de la fila, una persona puede estar en dos.
    this.realtimeGateway.emitToCompany(tenantId, 'attendance:updated', {
      userId,
      type,
      timestamp: timestamp.toISOString(),
      date: workDateKey(timestamp),
    });

    // Obtener admins relevantes y crear notificaciones
    try {
      const allAdmins = await this.prisma.user.findMany({
        where: {
          // `User` no se filtra solo por empresa: sin esto salen los administradores de todas.
          companyMemberships: { some: { companyId: tenantId } },
          OR: [
            // Superadmins
            { email: { in: [...PLATFORM_SUPER_ADMIN_EMAILS] } },
            // Admins de consola
            { role: { accesoConsoleAdmin: true } },
            // Admins del mismo departamento
            { 
              AND: [
                { departmentId: user.departmentId },
                { role: { accesoConsoleAdmin: true } },
              ]
            },
          ],
        },
        select: { id: true, nombre: true, email: true, roleKey: true },
      });

      // Crear notificaciones para cada admin
      const isSuperAdmin = this.isSuperAdminEmail(user.email);
      for (const admin of allAdmins) {
        // No notificar al propio usuario
        if (admin.id === userId || soloSuAsistencia(admin)) continue;
        
        // No notificar a admins si el usuario es un admin (except superadmins notifican a todos)
        const isAdminUser = !isSuperAdmin && allAdmins.some(a => a.id === userId);
        if (!this.isSuperAdminEmail(admin.email) && isAdminUser) continue;

        try {
          // El aviso con push lo manda NotificationHierarchyService.notifyAttendanceChange a sus
          // jefes y a Christian; aquí solo queda el evento en vivo para la consola web.
          // Trae nombre y correo: solo a este admin, no a toda su empresa.
          this.realtimeGateway.emitToUser(admin.id, 'attendance:notification', {
            adminId: admin.id,
            userId,
            type,
            userName: user.nombre,
            userEmail: user.email,
            timestamp: timestamp.toISOString(),
          });
        } catch (notificationError) {
          console.error(
            `Error creating attendance notification for admin ${admin.id}:`,
            notificationError,
          );
          continue;
        }
      }
    } catch (error) {
      console.error('Error emitting attendance notifications:', error);
    }
  }

  private normalizeProductivity(value?: string | null) {
    const normalized = (value || '').trim().toLowerCase();
    if (!normalized) return null;
    if (normalized.startsWith('alta') || normalized.startsWith('high')) return 'Alta';
    if (normalized.startsWith('media') || normalized.startsWith('medium')) return 'Media';
    if (normalized.startsWith('baja') || normalized.startsWith('low')) return 'Baja';
    return null;
  }

  private productivityScore(label: 'Alta' | 'Media' | 'Baja') {
    if (label === 'Alta') return 3;
    if (label === 'Media') return 2;
    return 1;
  }

  private productivityLevel(avgScore: number, count: number) {
    if (!count) return 'Sin datos';
    if (avgScore >= 2.5) return 'Alta';
    if (avgScore >= 1.75) return 'Media';
    return 'Baja';
  }

  private isCompanyWideAttendanceViewer(viewer: {
    isSuperAdmin?: boolean;
    roleKey?: string | null;
    email?: string | null;
    permissions?: string[];
  }): boolean {
    if (soloSuAsistencia(viewer)) return false;
    if (viewer.isSuperAdmin) return true;
    if (viewer.roleKey === 'ceo') return true;
    // RH (Tere) supervisa al personal de toda la empresa, no solo su rama.
    if (viewer.roleKey === 'rh') return true;
    if (viewer.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN)) return true;
    const email = (viewer.email || '').toLowerCase();
    return isCeoEquivalentEmail(email) || email === PLATFORM_DEVELOPER_EMAIL;
  }

  /** Viewer + descendientes por managerId dentro del tenant. */
  private async getManagerSubtreeIds(
    rootId: number,
    companyId?: number | null,
  ): Promise<Set<number>> {
    const tenantId = requireCompanyId(companyId);
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: { id: true, managerId: true },
    });
    const children = new Map<number, number[]>();
    for (const u of users) {
      if (u.managerId == null) continue;
      const list = children.get(u.managerId) ?? [];
      list.push(u.id);
      children.set(u.managerId, list);
    }
    const out = new Set<number>([rootId]);
    const queue = [rootId];
    while (queue.length) {
      const id = queue.shift()!;
      for (const child of children.get(id) ?? []) {
        if (out.has(child)) continue;
        out.add(child);
        queue.push(child);
      }
    }
    return out;
  }

  /**
   * Usuarios visibles en jerarquía de asistencia.
   * - Superadmin / CONSOLE_ADMIN: todos los activos del tenant
   * - ATTENDANCE_MANAGE (encargados): todos los activos del tenant;
   *   el recorte real es scope=subtree por managerId (no por departamento:
   *   los de campo suelen estar en otro depto. que su coordinador).
   */
  private async getAccessibleUsers(
    currentUser: { id: number; departmentId: number; permissions?: string[]; isSuperAdmin?: boolean; roleKey?: string | null; email?: string | null },
    companyId?: number | null,
  ) {
    if (!currentUser?.id) {
      throw new BadRequestException('Usuario no autenticado');
    }
    const tenantId = requireCompanyId(companyId);
    const membership = {
      isActive: true,
      companyMemberships: { some: { companyId: tenantId } },
    };
    // La app que ya tiene instalada pide el tablero: se le contesta con él mismo, no con un error.
    if (soloSuAsistencia(currentUser)) {
      return this.prisma.user.findMany({
        where: { id: currentUser.id, ...membership },
        include: { role: true, department: true, perfil: { select: { telefono: true } } },
      });
    }
    const isSuperAdmin = Boolean(currentUser.isSuperAdmin);
    const isConsoleAdmin = Boolean(currentUser.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN));
    // RH lee asistencias del personal (HR_VIEW) aunque no las gestione.
    const canManageAttendance = Boolean(
      currentUser.permissions?.includes(PERMISSIONS.ATTENDANCE_MANAGE) ||
        currentUser.permissions?.includes(PERMISSIONS.HR_VIEW),
    );

    if (!isSuperAdmin && !isConsoleAdmin && !canManageAttendance) {
      throw new ForbiddenException(
        'Tu nivel no te permite ver estadísticas de otros usuarios',
      );
    }

    if (isSuperAdmin || isConsoleAdmin || canManageAttendance) {
      return this.prisma.user.findMany({
        where: membership,
        include: { role: true, department: true, perfil: { select: { telefono: true } } },
        orderBy: { nombre: 'asc' },
      });
    }

    // Fallback: solo su propia información.
    return this.prisma.user.findMany({
      where: { id: currentUser.id, ...membership },
      include: { role: true, department: true, perfil: { select: { telefono: true } } },
      orderBy: { nombre: 'asc' },
    });
  }

  /** La entrada de anoche de quien sigue con la jornada abierta hoy (turno de noche); `null` si ya salió o si `inicio` no es hoy. */
  private async entradaDeAnoche(userId: number, tenant: ReturnType<typeof companyWhere>, inicio: Date, ahora: Date) {
    if (ahora < inicio || ahora.getTime() - inicio.getTime() >= 24 * 3_600_000) return null;
    const jornada = await this.prisma.attendanceDay.findFirst({
      where: {
        userId,
        isOpen: true,
        lastEntryAt: { gte: new Date(ahora.getTime() - TURNO_DE_NOCHE_MS), lt: inicio },
        ...tenant,
      },
      select: { lastEntryAt: true },
    });
    if (!jornada?.lastEntryAt) return null;
    return this.prisma.attendance.findFirst({
      where: { userId, type: 'entrada', timestamp: { gte: jornada.lastEntryAt, lt: inicio }, ...tenant },
      orderBy: { timestamp: 'desc' },
    });
  }

  /**
   * Obtiene estadísticas de asistencia para múltiples usuarios en un rango
   * Respeta la jerarquía de acceso
   */
  async getHierarchyAttendanceRange(
    currentUser: {
      id: number;
      departmentId: number;
      permissions?: string[];
      isSuperAdmin?: boolean;
      roleKey?: string | null;
      email?: string | null;
    },
    from?: string,
    to?: string,
    targetDepartmentId?: number,
    companyId?: number | null,
    scope?: 'subtree',
  ) {
    if (!from || !to) {
      throw new BadRequestException('Rango incompleto');
    }
    const tenantId = requireCompanyId(companyId);
    const tenant = companyWhere(tenantId);

    const fromDate = this.parseDateInput(from);
    const toDate = this.parseDateInput(to);

    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new BadRequestException('Rango de fechas no válido');
    }

    // Obtener usuarios accesibles (solo miembros del tenant)
    let accessibleUsers = await this.getAccessibleUsers(currentUser, companyId);
    // Dirección y RH (Tere) no checan: no salen en el listado ni como «Sin checada».
    accessibleUsers = accessibleUsers.filter(
      (u) => !sinChecador({ email: u.email, roleKey: u.roleKey }),
    );

    // Filtrar según el tipo de usuario:
    // - Superadmin: Ve todos EXCEPTO otros superadmins (y a sí mismo vía email plataforma)
    // - Admin consola / managers: él mismo + usuarios normales (sin permisos de admin de consola)
    // - scope=subtree (abajo) recorta encargados a su árbol managerId
    if (currentUser.isSuperAdmin) {
      // Superadmin: excluir otros superadmins
      accessibleUsers = accessibleUsers.filter(
        (user) => !this.isSuperAdminEmail(user.email),
      );
    } else if (
      currentUser.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN) ||
      currentUser.permissions?.includes(PERMISSIONS.ATTENDANCE_MANAGE) ||
      currentUser.permissions?.includes(PERMISSIONS.HR_VIEW)
    ) {
      // Admin consola o manager: sin otros admins de consola / plataforma
      accessibleUsers = accessibleUsers.filter(
        (user) =>
          user.id === currentUser.id ||
          (!user.role?.accesoConsoleAdmin && !this.isSuperAdminEmail(user.email)),
      );
    }

    // Company-wide (CEO/developer): no listar la propia tarjeta — es tablero del equipo.
    if (this.isCompanyWideAttendanceViewer(currentUser)) {
      accessibleUsers = accessibleUsers.filter((u) => u.id !== currentUser.id);
    }

    // Filtrar por departamento si se proporciona
    if (targetDepartmentId) {
      accessibleUsers = accessibleUsers.filter(
        (u) => u.departmentId === targetDepartmentId,
      );
    }

    // scope=subtree: manager + descendientes por managerId (CEO/plataforma conserva company-wide)
    if (scope === 'subtree' && !this.isCompanyWideAttendanceViewer(currentUser)) {
      const treeIds = await this.getManagerSubtreeIds(currentUser.id, companyId);
      accessibleUsers = accessibleUsers.filter((u) => treeIds.has(u.id));
    }

    // Instantes para filtrar por `timestamp`; valores de columna para `date`.
    const start = workDayStart(fromDate);
    const end = workDayEnd(toDate);
    const diaDesde = workDateColumn(fromDate);
    const diaHasta = workDateColumn(toDate);
    const now = new Date();
    const effectiveEnd = now < end ? now : end;

    const accessibleUserIds = accessibleUsers.map((user) => user.id);
    const justificadas = await this.justificacionesPorPersona(accessibleUserIds, from, to, tenantId);
    const evidenceRows = await this.prisma.evidence.findMany({
      where: {
        userId: { in: accessibleUserIds },
        calificacionEficiencia: { not: null },
        ...tenant,
        OR: [
          { revisadoEn: { gte: start, lte: end } },
          { revisadoEn: null, subidoEn: { gte: start, lte: end } },
        ],
      },
      select: {
        userId: true,
        calificacionEficiencia: true,
        observacionesRevision: true,
        revisadoEn: true,
        subidoEn: true,
      },
    });

    const productivityMap = new Map<
      number,
      {
        scoreSum: number;
        count: number;
        alta: number;
        media: number;
        baja: number;
        reviews: { rating: string; note: string | null; reviewedAt: string }[];
      }
    >();

    for (const row of evidenceRows) {
      const label = this.normalizeProductivity(row.calificacionEficiencia);
      if (!label) continue;
      const reviewedAt = (row.revisadoEn || row.subidoEn)?.toISOString?.();
      if (!reviewedAt) continue;
      const userId = typeof row.userId === 'number' ? row.userId : 0;
      const entry = productivityMap.get(userId) || {
        scoreSum: 0,
        count: 0,
        alta: 0,
        media: 0,
        baja: 0,
        reviews: [],
      };
      entry.scoreSum += this.productivityScore(label);
      entry.count += 1;
      if (label === 'Alta') entry.alta += 1;
      if (label === 'Media') entry.media += 1;
      if (label === 'Baja') entry.baja += 1;
      if (entry.reviews.length < 4) {
        entry.reviews.push({
          rating: label,
          note: row.observacionesRevision || null,
          reviewedAt,
        });
      }
      productivityMap.set(userId, entry);
    }

    // Obtener datos de asistencia para todos los usuarios accesibles
    const userStats = await Promise.all(
      accessibleUsers.map(async (user) => {
        const days = await this.prisma.attendanceDay.findMany({
          where: {
            userId: user.id,
            // Columna DATE, no instante: ver la nota de `getRangeSummary`.
            date: {
              gte: diaDesde,
              lte: diaHasta,
            },
            ...tenant,
          },
          orderBy: { date: 'asc' },
        });

        const totalMinutes = days.reduce(
          (sum, day) => {
            const openExtra = day.isOpen ? this.computeOpenMinutes(day.lastEntryAt, effectiveEnd) : 0;
            return sum + (day.totalMinutes || 0) + openExtra;
          },
          0,
        );
        const workDays = days.length;

        // Obtener registros de entrada/salida para detalles
        const attendances = await this.prisma.attendance.findMany({
          where: {
            userId: user.id,
            timestamp: {
              gte: start,
              lte: end,
            },
            ...tenant,
          },
          orderBy: { timestamp: 'asc' },
        });

        // El tablero de hoy pasada la medianoche: quien entró anoche y sigue dentro sale con esa entrada, no «sin entrada».
        if (from === to && !attendances.length) {
          const deAnoche = await this.entradaDeAnoche(user.id, tenant, start, new Date());
          if (deAnoche) attendances.push(deAnoche);
        }

        const correccionesPorChecada = await this.correccionesDe(attendances.map((a) => a.id));

        const activities = await this.prisma.activity.findMany({
          where: {
            responsableId: user.id,
            ...tenant,
            OR: [
              { fechaAsignacion: { gte: start, lte: end } },
              { fechaInicio: { gte: start, lte: end } },
              { fechaFinalizacion: { gte: start, lte: end } },
            ],
          },
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            fechaAsignacion: true,
            fechaInicio: true,
            fechaFinalizacion: true,
          },
          orderBy: { fechaAsignacion: 'asc' },
        });

        return {
          userId: user.id,
          userName: user.nombre,
          email: user.email,
          avatarUrl: user.avatarUrl,
          employeeNumber: user.employeeNumber || null,
          /** Teléfono del perfil (`UserProfile.telefono`) para llamar o escribir desde la tarjeta; `null` si no lo capturó. */
          telefono: user.perfil?.telefono?.trim() || null,
          department: user.department?.nombre,
          /** Su puesto, como en «¿Quién va?» y el organigrama; sin puesto capturado, el nombre de su rol. */
          roleName: user.puesto?.trim() || user.role.nombre,
          roleFlags: {
            accesoConsole: Boolean(user.role?.accesoConsole),
            accesoConsoleAdmin: Boolean(user.role?.accesoConsoleAdmin),
            accesoGestionUsuarios: Boolean(user.role?.accesoGestionUsuarios),
            accesoGestionTienda: Boolean(user.role?.accesoGestionTienda),
            accesoGestionWeb: Boolean(user.role?.accesoGestionWeb),
            accesoContabilidad: Boolean(user.role?.accesoContabilidad),
          },
          isSuperAdmin: this.isSuperAdminEmail(user.email),
          /** Días sin checada que Christian justificó: se muestran como «Falta justificada · motivo». */
          justificaciones: justificadas.get(user.id) ?? [],
          totalMinutes,
          workDays,
          avgMinutesPerDay:
            workDays > 0 ? Math.round(totalMinutes / workDays) : 0,
          days: days.map((day) => {
            const openExtra = day.isOpen ? this.computeOpenMinutes(day.lastEntryAt, effectiveEnd) : 0;
            return {
              date: day.date.toISOString().split('T')[0],
              totalMinutes: (day.totalMinutes || 0) + openExtra,
              isOpen: day.isOpen,
            };
          }),
          attendances: attendances.map((att) => ({
            id: att.id,
            type: att.type,
            timestamp: att.timestamp.toISOString(),
            deviceInfo: att.deviceInfo || null,
            photoUrl: att.photoUrl || undefined,
            entryLatitude: att.entryLatitude ?? undefined,
            entryLongitude: att.entryLongitude ?? undefined,
            exitLatitude: att.exitLatitude ?? undefined,
            exitLongitude: att.exitLongitude ?? undefined,
            ...this.datosValidacion(att, correccionesPorChecada),
          })),
          activities: activities.map((activity) => ({
            id: activity.id,
            anNumber: activity.anNumber,
            titulo: activity.titulo,
            estatus: activity.estatus,
            fechaAsignacion: activity.fechaAsignacion?.toISOString() || null,
            fechaInicio: activity.fechaInicio?.toISOString() || null,
            fechaFinalizacion: activity.fechaFinalizacion?.toISOString() || null,
          })),
          productivity: (() => {
            const entry = productivityMap.get(user.id);
            const count = entry?.count || 0;
            const avgScore = count ? entry!.scoreSum / count : 0;
            return {
              avgScore: Number(avgScore.toFixed(2)),
              level: this.productivityLevel(avgScore, count),
              counts: {
                alta: entry?.alta || 0,
                media: entry?.media || 0,
                baja: entry?.baja || 0,
              },
              reviewed: count,
              notes: entry?.reviews || [],
            };
          })(),
        };
      }),
    );

    const totalMinutesAll = userStats.reduce(
      (sum, stat) => sum + stat.totalMinutes,
      0,
    );
    const avgTime =
      userStats.length > 0
        ? Math.round(totalMinutesAll / userStats.length)
        : 0;

    // Tramos con la ubicación apagada o sin permiso (Adam, 08-10): «Ubicación apagada desde 10:15».
    const sinUbicacion = await tramosSinUbicacionDe(this.prisma, {
      companyId: tenantId,
      userIds: accessibleUserIds,
      desde: start,
      hasta: end,
    });

    // Si no se pudo medir, la lista sale igual que antes: nadie aparece tarde por una lectura que falló.
    const tarde =
      from === to
        ? await (async () => {
            const jornada = (await this.parametros?.jornada(tenantId).catch(() => null)) ?? null;
            const entradaDe = new Map(userStats.map((u) => [u.userId, u.attendances.find((a) => a.type === 'entrada')?.timestamp]));
            const personas = accessibleUsers.map((u) => ({
              id: u.id,
              roleKey: u.roleKey,
              tipoContrato: u.tipoContrato,
              role: u.role,
              entrada: entradaDe.get(u.id) ? new Date(entradaDe.get(u.id)!) : null,
            }));
            return retardosDelDia(this.prisma, tenantId, workDateKey(start), personas, jornada);
          })().catch(() => new Map<number, number>())
        : new Map<number, number>();

    return {
      rangeStart: start.toISOString().split('T')[0],
      rangeEnd: end.toISOString().split('T')[0],
      totalUsers: userStats.length,
      totalMinutesAll,
      avgMinutesPerUser: avgTime,
      users: userStats.map((u) => ({
        ...u,
        sinUbicacion: sinUbicacion.get(u.userId) ?? [],
        /** Solo en la vista de un día: minutos tarde de su entrada; `null` si llegó a tiempo o no se le mide. */
        minutosTarde: tarde.get(u.userId) ?? null,
      })),
    };
  }

  }

