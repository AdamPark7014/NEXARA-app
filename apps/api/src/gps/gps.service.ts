import { BadRequestException, ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere, requireCompanyId, resolveRequiredCompanyId } from '../common/tenant/tenant-scope.js';
import { CreateGpsDto } from './dto/create-gps.dto.js';
import { parseWorkDate, workDateColumn, workDayBounds } from '../common/time/workday.js';
import { ActivityGeofenceService } from '../activities/geofence/activity-geofence.service.js';
import { puedeVerUbicacionDeSuGente, puedeVerUbicacionDeTodos } from '../attendance/asistencia-confiable.js';
import { alcanzaA } from '../me/equipo-alcance.js';
import { registrarEstadoUbicacion } from '../attendance/estado-ubicacion.js';
import { AttendanceService } from '../attendance/attendance.service.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { DOMAIN_EVENTS, type PuntoDeGps } from '../domain-events/domain-event.types.js';
import { ESPACIADO_MINIMO_MS, esPuntoReciente, hayPuntoCercano, horaDelPunto } from './cadencia-jornada.js';

@Injectable()
export class GpsService {
  private readonly logger = new Logger(GpsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly geofence?: ActivityGeofenceService,
    @Optional() private readonly attendance?: AttendanceService,
    /** Bus de dominio (global): el trayecto abierto mide cada punto de ahora contra su ruta. */
    @Optional() private readonly domainEvents?: DomainEventBusService,
  ) {}

  /**
   * "Hoy" para comparar contra `AttendanceDay.date`, que es `@db.Date`.
   *
   * Antes devolvía `workDayStart`, o sea las 06:00 UTC. Una columna `date` de
   * Postgres se compara contra medianoche, así que `date = <06:00>` no casaba
   * nunca: el mapa del equipo salía vacío y `GET /gps/me` decía que no había
   * consentimiento aunque lo hubiera. El día se construye igual que lo escribe
   * `AttendanceService`.
   */
  private getTodayDateOnly() {
    return workDateColumn(new Date());
  }

  /**
   * Punto real, o `null`. Mismo criterio que en asistencia: el (0,0) exacto es
   * el valor por defecto de un teléfono sin permiso de ubicación, no una
   * lectura. `Number.isFinite(0)` lo dejaba pasar y se guardaba como si fuera
   * un punto medido en el golfo de Guinea.
   */
  private realPoint(lat?: number | null, lng?: number | null) {
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat === 0 && lng === 0) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
  }

  /**
   * La app a veces manda el id de la asignación (u otro id) en `actividadId`.
   * Si no hay actividad en la empresa, se intenta ese id como asignación y se
   * guarda la actividad real. Si tampoco existe, 400: no un 500 de llave foránea.
   */
  private async resolveActividadId(
    raw: number | undefined,
    usuarioId: number,
    companyId: number,
  ): Promise<number | undefined> {
    if (!raw) return undefined;
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('La actividad indicada no existe en esta empresa');
    }
    const activity = await this.prisma.activity.findFirst({
      where: { id, ...companyWhere(companyId) },
      select: { id: true },
    });
    if (activity) return activity.id;

    const deLaPersona = await this.prisma.activityAssignee.findFirst({
      where: { id, userId: usuarioId, ...companyWhere(companyId) },
      select: { activityId: true },
    });
    if (deLaPersona) return deLaPersona.activityId;

    const deLaEmpresa = await this.prisma.activityAssignee.findFirst({
      where: { id, ...companyWhere(companyId) },
      select: { activityId: true },
    });
    if (deLaEmpresa) return deLaEmpresa.activityId;

    throw new BadRequestException('La actividad indicada no existe en esta empresa');
  }

  async create(createGpsDto: CreateGpsDto, companyId?: number | null) {
    if (createGpsDto.usuarioId === undefined) {
      throw new Error('usuarioId requerido');
    }

    // No se lanza excepción: la app instalada en los teléfonos podría mandar
    // un (0,0) y dejaría al técnico con un error rojo en pantalla por un ping
    // que ni siquiera pidió. Se descarta el punto y se dice que se descartó.
    // El 400 duro se puede activar cuando la v2 esté desplegada; ver
    // `.ai/auditoria-2026-09/14-integridad-datos-remediacion.md`.
    const punto = this.realPoint(createGpsDto.latitud, createGpsDto.longitud);
    if (!punto) {
      this.logger.warn(
        `Ping GPS descartado (usuarioId=${createGpsDto.usuarioId}, lat=${createGpsDto.latitud}, lng=${createGpsDto.longitud}): no es una ubicación real`,
      );
      return { skipped: true as const, reason: 'coordenadas no válidas (0,0 o fuera de rango)' };
    }

    const resolvedCompanyId = await resolveRequiredCompanyId(this.prisma, companyId);
    const actividadId = await this.resolveActividadId(
      createGpsDto.actividadId,
      createGpsDto.usuarioId,
      resolvedCompanyId,
    );

    // Hora del punto: la del teléfono al medirlo (un punto que esperó en la cola sin conexión o
    // a que volviera la sesión queda en su lugar del recorrido), sin futuro ni más de un día.
    const ahora = new Date();
    const at = horaDelPunto(createGpsDto.ultimaActualizacion ?? null, ahora);
    if (!at) {
      return { skipped: true as const, reason: 'punto de hace más de un día' };
    }
    const reciente = esPuntoReciente(at, ahora);
    const mock = typeof createGpsDto.mockLocation === 'boolean' ? createGpsDto.mockLocation : null;

    // Lo que hace un punto aunque no se guarde: una entrada sin ubicación lo toma y, si es «de
    // ahora», prueba que la ubicación está encendida y lo mide la geocerca de la actividad.
    const efectos = () => {
      // Ubicación simulada no completa una checada (la checada simulada se rechaza). Vale también
      // un punto que llega tarde (cola sin conexión): la ventana se mide contra la hora de checar.
      if (mock !== true) {
        void Promise.resolve(
          this.attendance?.asignarUbicacionPosterior({
            userId: createGpsDto.usuarioId!,
            companyId: resolvedCompanyId,
            latitude: punto.lat,
            longitude: punto.lng,
            at,
          }),
        ).catch(() => undefined);
      }
      if (!reciente) return;
      // Un punto recibido prueba que la ubicación ya está encendida: cierra un tramo «apagada».
      void registrarEstadoUbicacion(this.prisma, {
        userId: createGpsDto.usuarioId!,
        companyId: resolvedCompanyId,
        estado: 'ENCENDIDA',
        fuente: 'GPS',
      });
      // Desvío del trayecto: una ubicación simulada no cuenta ni a favor ni en contra.
      if (mock !== true) {
        try {
          this.domainEvents?.publish<PuntoDeGps>(DOMAIN_EVENTS.GPS_PUNTO, {
            userId: createGpsDto.usuarioId!,
            companyId: resolvedCompanyId,
            lat: punto.lat,
            lng: punto.lng,
            at,
          });
        } catch {
          /* quien escucha no tumba el punto */
        }
      }
      // Geocerca de actividades: se mide sin hacer esperar al teléfono.
      void Promise.resolve(
        this.geofence?.evaluarPunto({
          userId: createGpsDto.usuarioId!,
          latitude: punto.lat,
          longitude: punto.lng,
          actividadId: actividadId ?? null,
        }),
      ).catch(() => undefined);
    };

    // Un punto cada 30 min (Adam, 23-10): si ya hay uno guardado a menos de 20 min, este no se
    // guarda. Corta las ráfagas de la checada + primer punto y de las apps que mandaban cada 5 min.
    const cercanos = await this.prisma['locationTracking'].findMany({
      where: {
        usuarioId: createGpsDto.usuarioId,
        ultimaActualizacion: {
          gt: new Date(at.getTime() - ESPACIADO_MINIMO_MS),
          lt: new Date(at.getTime() + ESPACIADO_MINIMO_MS),
        },
      },
      select: { ultimaActualizacion: true },
      take: 5,
    });
    if (hayPuntoCercano(at, cercanos.map((c: { ultimaActualizacion: Date }) => c.ultimaActualizacion))) {
      efectos();
      return { skipped: true as const, reason: 'ya hay un punto en los últimos 20 min' };
    }

    const data: Prisma.LocationTrackingUncheckedCreateInput = {
      usuarioId: createGpsDto.usuarioId,
      latitud: punto.lat,
      longitud: punto.lng,
      velocidadKmh: createGpsDto.velocidadKmh ?? null,
      estaActivo: createGpsDto.estaActivo ?? true,
      ultimaActualizacion: at,
      // null cuando la app no lo informa: «no lo sé» y «no era simulada» no son lo mismo.
      mockLocation: mock,
      companyId: resolvedCompanyId,
      ...(actividadId ? { actividadId } : {}),
    };
    if (createGpsDto.mockLocation === true) {
      // No se tira el punto (el recorrido no decide nómina), pero que quede dicho.
      this.logger.warn(
        `Ping GPS con ubicación simulada (usuarioId=${createGpsDto.usuarioId}); se guarda marcado`,
      );
    }
    let creado;
    try {
      creado = await this.prisma['locationTracking'].create({ data });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new BadRequestException('La actividad indicada no existe en esta empresa');
      }
      throw err;
    }
    efectos();
    return creado;
  }

  async findMe(userId: number) {
    const today = this.getTodayDateOnly();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { locationConsent: true },
    });
    const openDay = await this.prisma.attendanceDay.findFirst({
      where: { userId, date: today, isOpen: true },
      select: { isOpen: true },
    });
    const effectiveConsent = Boolean(user?.locationConsent && openDay?.isOpen);

    const location = await this.prisma['locationTracking'].findFirst({
      where: { usuarioId: userId, estaActivo: true },
      orderBy: { ultimaActualizacion: 'desc' },
      include: {
        usuario: { include: { role: true, department: true } },
        actividad: true,
      },
    });
    return {
      consent: effectiveConsent,
      location: effectiveConsent ? location : null,
    };
  }

  async updateConsent(userId: number, enabled: boolean) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { locationConsent: enabled },
      select: { locationConsent: true },
    });
    if (!enabled) {
      await this.prisma['locationTracking'].updateMany({
        where: { usuarioId: userId, estaActivo: true },
        // Sin tocar `ultimaActualizacion`: es la hora del punto y de ella sale el recorrido.
        data: { estaActivo: false },
      });
    }
    return { consent: Boolean(user.locationConsent) };
  }

  private pickLatestByUser(locations: any[]) {
    const byUser = new Map<number, any>();
    for (const location of locations) {
      if (!byUser.has(location.usuarioId)) {
        byUser.set(location.usuarioId, location);
      }
    }
    return Array.from(byUser.values());
  }

  /**
   * A quién le ve la ubicación quien pregunta. `null`: a toda la empresa (dirección y Tere; Adam, 21-12-2026). Luis y
   * David, solo a la gente que les reporta (Adam, 24-12-2026). Los demás jefes ven las checadas de su gente, con su
   * punto y su distancia al sitio, no dónde andan.
   */
  private async personasQueUbica(
    requester: { id: number; email?: string | null; roleKey?: string | null } | null | undefined,
    tenantId: number,
  ): Promise<Set<number> | null> {
    if (puedeVerUbicacionDeTodos(requester)) return null;
    if (!requester || !puedeVerUbicacionDeSuGente(requester)) {
      throw new ForbiddenException('La ubicación del equipo la ven dirección, Recursos Humanos y el jefe de cada quien');
    }
    const personas = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId: tenantId } } },
      select: { id: true, email: true, managerId: true },
    });
    const viewer = { id: requester.id, email: requester.email, roleKey: requester.roleKey };
    return new Set(personas.filter((p) => alcanzaA(viewer, personas, p.id)).map((p) => p.id));
  }

  async findTeamLocations(
    requester: {
      id: number;
      departmentId?: number;
      email?: string | null;
      roleKey?: string | null;
      permissions?: string[];
      isSuperAdmin?: boolean;
    },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const suGente = await this.personasQueUbica(requester, tenantId);
    const today = this.getTodayDateOnly();

    const userFilter: any = {
      locationConsent: true,
      attendanceDays: { some: { date: today, isOpen: true } },
      companyMemberships: { some: { companyId: tenantId } },
      ...(suGente ? { id: { in: [...suGente] } } : {}),
    };

    const allowedUsers = await this.prisma.user.findMany({
      where: userFilter,
      select: { id: true },
    });

    if (!allowedUsers.length) return [];

    const locations = await this.prisma['locationTracking'].findMany({
      where: {
        usuarioId: { in: allowedUsers.map((u) => u.id) },
        estaActivo: true,
        ...companyWhere(tenantId),
      },
      orderBy: { ultimaActualizacion: 'desc' },
      include: {
        usuario: {
          select: {
            id: true, nombre: true, email: true, puesto: true, avatarUrl: true, roleKey: true, managerId: true,
            locationConsent: true, role: true, department: true,
          },
        },
        actividad: true,
      },
    });

    return this.pickLatestByUser(locations);
  }

  /** All GPS points for userId on a given date (YYYY-MM-DD), ordered asc. Used for trajectory view. */
  async getMyTrajectory(userId: number, date?: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const { start, end } = this.parseDateRange(date);
    return this.prisma['locationTracking'].findMany({
      where: {
        usuarioId: userId,
        ultimaActualizacion: { gte: start, lte: end },
        ...companyWhere(tenantId),
      },
      orderBy: { ultimaActualizacion: 'asc' },
    });
  }

  /**
   * Trayectoria de una persona: dirección y Tere, la de quien sea; Luis y David, la de su gente
   * (`personasQueUbica`).
   */
  async getTrajectoryForUser(
    requester: {
      id: number;
      departmentId?: number;
      email?: string | null;
      roleKey?: string | null;
      permissions?: string[];
      isSuperAdmin?: boolean;
    },
    targetUserId: number,
    date?: string,
    companyId?: number | null,
  ) {
    const suGente = await this.personasQueUbica(requester, requireCompanyId(companyId));
    if (suGente && !suGente.has(targetUserId)) {
      throw new ForbiddenException('Solo ves el recorrido de la gente que te reporta');
    }
    return this.getMyTrajectory(targetUserId, date, companyId);
  }

  /**
   * Rango del día pedido, en hora de la empresa.
   *
   * El recorrido de un técnico se mide por su día, no por el del servidor: en
   * UTC, la tarde de hoy en México ya cuenta como mañana, así que el trayecto
   * de la tarde desaparecía del mapa del día.
   */
  private parseDateRange(date?: string) {
    const targetDate =
      date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? parseWorkDate(date) : new Date();
    return workDayBounds(targetDate);
  }

  findOne(id: number) {
    return this.prisma['locationTracking'].findUnique({
      where: { id },
      include: { usuario: true, actividad: true },
    });
  }

  /**
   * Un punto suelto, acotado a la empresa de quien pregunta.
   *
   * Antes buscaba por id a secas: con el id de otra empresa devolvía su punto,
   * con su usuario dentro. Ahora sin `companyId` no hay resultado.
   */
  findOneWithUser(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma['locationTracking'].findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        usuario: { include: { role: true, department: true } },
        actividad: true,
      },
    });
  }
}
