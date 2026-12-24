import { ChatService } from '../chat/chat.service.js';
import { avisoNoCumplida } from '../chat/avisos-chat.js';
import { BadRequestException, ForbiddenException, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { DOMAIN_EVENTS, type EntradaDeJornada, type SalidaDeJornada } from '../domain-events/domain-event.types.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { WORKDAY_TIMEZONE, workDateKey, workDayEnd, workDayStart } from '../common/time/workday.js';
import { limiteDeEntrega } from './semaforo-actividad.js';
import { ACTIVITY_STATUS, isFinishedStatus, normalizeActivityStatus, statusVariants } from './activity-status.js';
import {
  canCancelActivity,
  chainExecutorIds,
  cleanMotivo,
  isCancelledStatus,
  loadActivityChain,
  MOTIVO_MINIMO,
  type ChainActor,
  type ChainMember,
} from './activity-superiors.js';
import {
  admiteRegistroManual,
  CAUSA_CIERRE_JORNADA,
  CAUSAS_INCUMPLIMIENTO,
  cierreDeJornada,
  NO_CUMPLIDA_VIGENTE_DESDE,
  decidirCierrePorSalida,
  esCandidataAlCierre,
  esCausaValida,
  esNoCumplida,
  estatusAlReprogramar,
  etiquetaCausa,
  horaDeCierre,
  salidaCuentaDesde,
  type EjecutorEntrega,
  type OrigenIncumplimiento,
} from './incumplimiento.js';
import { ActivityTeamService } from './activity-team.service.js';
import { leerIncumplimientos, type IncumplimientoDto } from './incumplimiento-lectura.js';
import { diasDeBusqueda, fechaNueva, idsDelLote, MAX_LOTE } from './reprogramar-lote.js';
import { diasSinLaborar } from '../festivos/festivos-datos.js';

const LOTE = 500;

const REGISTRO_FORBIDDEN =
  'Solo los superiores de quien ejecuta la actividad (su jefe, el responsable o quien la asignó, el encargado que la repartió o Christian) pueden registrarla como no cumplida o reprogramarla';

const REACTIVAR_FORBIDDEN =
  'Solo los superiores de quien ejecuta la actividad (su jefe, el responsable o quien la asignó, el encargado que la repartió o Christian) pueden reactivarla';

/** Lo que el cierre de jornada lee de cada actividad. */
const SELECT_CIERRE = {
  id: true,
  companyId: true,
  titulo: true,
  estatus: true,
  responsableId: true,
  assignmentCharge: true,
  fechaAsignacion: true,
  fechaInicio: true,
  fechaMaxima: true,
  fechaEntregaEsperada: true,
  periodoInicio: true,
  periodoFin: true,
  cierreAvisadoAt: true,
  assignees: {
    where: { retiradoAt: null },
    select: { userId: true, rol: true, asignadoAt: true, inicioRealAt: true, finRealAt: true },
  },
  activityEvidences: { select: { userId: true, status: true, completedAt: true, entryPhotoUploadedAt: true } },
} as const;

type FilaCierre = {
  id: number;
  companyId: number;
  titulo: string;
  estatus: string;
  responsableId: number;
  assignmentCharge: string | null;
  fechaAsignacion: Date | null;
  fechaInicio: Date | null;
  fechaMaxima: Date | null;
  fechaEntregaEsperada: Date | null;
  periodoInicio: Date | null;
  periodoFin: Date | null;
  cierreAvisadoAt: Date | null;
  assignees: Array<{ userId: number; rol: string; asignadoAt: Date; inicioRealAt: Date | null; finRealAt: Date | null }>;
  activityEvidences: Array<{
    userId: number;
    status: string | null;
    completedAt: Date | null;
    entryPhotoUploadedAt: Date | null;
  }>;
};

/**
 * Actividades no cumplidas: cierre al checar la salida de jornada, registro de un superior y
 * reprogramación. Las reglas viven en `incumplimiento.ts`; aquí solo se lee la base, se escribe y
 * se avisa.
 *
 * La salida llega por el bus de eventos, sin request: cada escritura filtra por `companyId` y por
 * el estatus que se leyó, así una actividad que alguien entregó o canceló entre la lectura y la
 * escritura no se toca.
 */
@Injectable()
export class ActivityNonComplianceService implements OnModuleInit {
  private readonly logger = new Logger(ActivityNonComplianceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    private readonly team: ActivityTeamService,
    @Optional() private readonly domainEvents?: DomainEventBusService,
    @Optional() private readonly chat?: ChatService,
  ) {}

  /** El cierre de jornada sale de la checada de salida, no de un reloj: ver `incumplimiento.ts`. */
  onModuleInit() {
    this.domainEvents?.subscribe<SalidaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKOUT, async (salida) => {
      await this.alChecarSalida(salida);
    });
    this.domainEvents?.subscribe<EntradaDeJornada>(DOMAIN_EVENTS.ATTENDANCE_CHECKIN, async (entrada) => {
      const r = await this.alChecarEntrada(entrada);
      if (r.cerradas) this.logger.log(`Entrada de ${entrada.userId}: ${r.cerradas} actividad(es) no cumplida(s)`);
    });
  }

  /**
   * Quien checó su salida deja como no cumplido lo que vencía ese día (o antes) y no entregó. En
   * equipo se cierra cuando ya salieron todos los que no la entregaron. Expuesto para las pruebas.
   */
  async alChecarSalida(salida: SalidaDeJornada): Promise<{ cerradas: number }> {
    const at = new Date(salida.at);
    const dia = workDateKey(at);
    const finDelDia = workDayEnd(at);
    const filas = (await this.prisma.activity.findMany({
      where: {
        companyId: salida.companyId,
        deletedAt: null,
        estatus: {
          in: [
            ACTIVITY_STATUS.PENDIENTE,
            ACTIVITY_STATUS.ASIGNADA,
            ACTIVITY_STATUS.EN_PROCESO,
            ACTIVITY_STATUS.RECHAZADA,
          ].flatMap((s) => statusVariants(s)),
        },
        AND: [
          { OR: [{ responsableId: salida.userId }, { assignees: { some: { userId: salida.userId, retiradoAt: null } } }] },
          {
            OR: [
              { periodoFin: { lte: finDelDia } },
              { periodoFin: null, fechaMaxima: { lte: finDelDia } },
              { periodoFin: null, fechaEntregaEsperada: { lte: finDelDia } },
            ],
          },
        ],
      },
      select: SELECT_CIERRE,
      orderBy: { id: 'asc' },
      take: LOTE,
    })) as FilaCierre[];
    if (!filas.length) return { cerradas: 0 };

    const salidas = await this.salidasPropias(
      filas.flatMap((f) => this.ejecutoresDe(f)).filter((id) => id !== salida.userId),
      at,
    );
    salidas.set(salida.userId, at);
    let cerradas = 0;
    for (const fila of filas) {
      const ejecutores = this.ejecutoresDe(fila);
      if (!ejecutores.includes(salida.userId)) continue;
      const limite = limiteDeEntrega(fila);
      const decision = decidirCierrePorSalida({
        estatus: fila.estatus,
        limite,
        dia,
        ejecutores: this.entregas(fila, ejecutores).map((e) => {
          const asig = fila.assignees.find((a) => a.userId === e.userId);
          return {
            ...e,
            salidaAt: salidas.get(e.userId) ?? null,
            desde: salidaCuentaDesde({ fechaInicio: fila.fechaInicio, asignadaAt: asig?.asignadoAt ?? fila.fechaAsignacion }),
          };
        }),
      });
      if (!decision.cerrar) continue;
      try {
        const ok = await this.cerrar(fila, {
          origen: 'CIERRE_JORNADA',
          causa: CAUSA_CIERRE_JORNADA,
          observaciones: null,
          // El cierre fue la salida (la de quien salió al último).
          limite: at,
          pendientesIds: decision.pendientes,
          actorId: null,
          ahora: at,
        });
        if (ok) cerradas += 1;
      } catch (error) {
        this.logger.warn(`Cierre al checar salida ${fila.id}: ${error instanceof Error ? error.message : error}`);
      }
    }
    if (cerradas) this.logger.log(`Salida de ${salida.userId}: ${cerradas} actividad(es) no cumplida(s)`);
    return { cerradas };
  }

  /**
   * Barrido de las 00:10 (ya terminó el día y pasó el cierre automático): actividades sin entregar cuyo
   * `cierreDeJornada` ya pasó y cuyos ejecutores pendientes no tienen jornada abierta.
   * Cubre a quien no checó y lo que quedó de días anteriores. Idempotente.
   */
  @Cron('10 0 * * *', { name: 'actividades-barrido-no-cumplida', timeZone: WORKDAY_TIMEZONE })
  async barridoNocturnoCron() {
    if (process.env.NEXARA_RELEVO === '1') return;
    await runScheduledJob('actividades-barrido-no-cumplida', this.logger, async () => {
      const r = await this.barridoNocturno();
      if (r.cerradas) this.logger.log(`Barrido nocturno: ${r.cerradas} actividad(es) no cumplida(s)`);
    });
  }

  /**
   * Al checar entrada (Adam, 21-11-2026): «al inicio de jornada se tienen que cerrar todas las actividades
   * de la persona». Lo que venció antes de esta entrada y no entregó pasa a «No cumplida» en ese momento,
   * sin esperar a su salida ni al barrido: nada queda colgado de un turno anterior, sea de día o de noche.
   * Su propia jornada recién abierta no la protege; la de un compañero de equipo que sigue trabajando, sí.
   */
  async alChecarEntrada(entrada: EntradaDeJornada): Promise<{ cerradas: number }> {
    return this.barridoNocturno(new Date(entrada.at), { userId: entrada.userId, companyId: entrada.companyId });
  }

  async barridoNocturno(
    ahora: Date = new Date(),
    solo?: { userId: number; companyId: number },
  ): Promise<{ cerradas: number }> {
    const filas = (await this.prisma.activity.findMany({
      where: {
        deletedAt: null,
        ...(solo
          ? {
              companyId: solo.companyId,
              AND: [
                {
                  OR: [
                    { responsableId: solo.userId },
                    { assignees: { some: { userId: solo.userId, retiradoAt: null } } },
                  ],
                },
              ],
            }
          : {}),
        estatus: {
          in: [
            ACTIVITY_STATUS.PENDIENTE,
            ACTIVITY_STATUS.ASIGNADA,
            ACTIVITY_STATUS.EN_PROCESO,
            ACTIVITY_STATUS.RECHAZADA,
          ].flatMap((st) => statusVariants(st)),
        },
        OR: [
          { periodoFin: { lte: ahora } },
          { periodoFin: null, fechaMaxima: { lte: ahora } },
          { periodoFin: null, fechaEntregaEsperada: { lte: ahora } },
        ],
      },
      select: SELECT_CIERRE,
      orderBy: { id: 'asc' },
      take: LOTE,
    })) as FilaCierre[];
    if (!filas.length) return { cerradas: 0 };

    const abiertas = await this.prisma.attendanceDay.findMany({
      where: { isOpen: true },
      select: { userId: true },
    });
    const conJornadaAbierta = new Set(abiertas.map((d) => d.userId));
    // Quien acaba de checar entrada ya abrió jornada: la suya no protege lo que dejó vencer.
    if (solo) conJornadaAbierta.delete(solo.userId);

    let cerradas = 0;
    for (const fila of filas) {
      if (!esCandidataAlCierre(fila.estatus)) continue;
      const horas = await this.horasDeSalida(this.ejecutoresDe(fila));
      const cierre = cierreDeJornada({
        ...fila,
        horasSalida: this.ejecutoresDe(fila).map((id) => horas.get(id) ?? null),
      });
      if (!cierre || cierre.getTime() > ahora.getTime()) continue;
      if (cierre.getTime() < NO_CUMPLIDA_VIGENTE_DESDE.getTime()) continue;

      const ejecutores = this.ejecutoresDe(fila);
      if (solo && !ejecutores.includes(solo.userId)) continue;
      const entregas = this.entregas(fila, ejecutores);
      const sinEntregar = entregas.filter((e) => !e.entregadaAt);
      if (!sinEntregar.length) continue;
      // Quien no tiene jornada abierta cuenta como que ya salió (Adam 20-11).
      if (sinEntregar.some((e) => conJornadaAbierta.has(e.userId))) continue;

      try {
        const ok = await this.cerrar(fila, {
          origen: 'CIERRE_JORNADA',
          causa: CAUSA_CIERRE_JORNADA,
          observaciones: null,
          limite: cierre,
          pendientesIds: sinEntregar.map((e) => e.userId),
          actorId: null,
          ahora,
        });
        if (ok) cerradas += 1;
      } catch (error) {
        this.logger.warn(`Barrido ${fila.id}: ${error instanceof Error ? error.message : error}`);
      }
    }
    return { cerradas };
  }

  /**
   * Salida del día (propia, automática 23:30 o de un jefe). Adam 20-11: todas cierran
   * actividades vencidas; en equipo, quien ya no tiene jornada abierta cuenta como salido.
   */
  private async salidasPropias(userIds: number[], at: Date): Promise<Map<number, Date>> {
    const ids = [...new Set(userIds)].filter((id) => id > 0);
    if (!ids.length) return new Map();
    const filas = await this.prisma.attendance.findMany({
      where: {
        userId: { in: ids },
        type: 'salida',
        // Por hora y no por `workDate`: la salida de un turno de noche pertenece a la jornada de ayer.
        timestamp: { gte: workDayStart(at), lte: at },
      },
      select: { userId: true, timestamp: true },
      orderBy: { timestamp: 'desc' },
    });
    const map = new Map<number, Date>();
    for (const f of filas) {
      if (!map.has(f.userId)) map.set(f.userId, f.timestamp);
    }
    return map;
  }

  /**
   * Un superior la registra como no cumplida, con causa y observaciones. Misma regla de permiso
   * que cancelar: superior de todos los que la ejecutan.
   */
  async registrar(
    activityId: number,
    body: { causa?: unknown; observaciones?: unknown },
    actor: ChainActor | undefined,
    companyId: number | null | undefined,
  ) {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const chain = await loadActivityChain(this.prisma, activityId, tenantId);
    if (!canCancelActivity(actor, chain)) throw new ForbiddenException(REGISTRO_FORBIDDEN);
    if (esNoCumplida(chain.estatus)) throw new BadRequestException('La actividad ya está registrada como no cumplida');
    if (isCancelledStatus(chain.estatus)) throw new BadRequestException('La actividad está cancelada');
    if (isFinishedStatus(chain.estatus)) throw new BadRequestException('La actividad ya está finalizada');
    if (!admiteRegistroManual(chain.estatus)) {
      throw new BadRequestException(`No se puede registrar como no cumplida una actividad en estatus «${chain.estatus}»`);
    }
    if (!esCausaValida(body?.causa)) throw new BadRequestException('Elige la causa del incumplimiento');
    const observaciones = cleanMotivo(body?.observaciones);
    if (!observaciones) {
      throw new BadRequestException(`Escribe las observaciones (mínimo ${MOTIVO_MINIMO} caracteres)`);
    }

    const fila = await this.leerFila(activityId, tenantId);
    const ejecutores = this.ejecutoresDe(fila);
    const salidas = await this.horasDeSalida(ejecutores);
    const entregas = this.entregas(fila, ejecutores);
    const sinEntregar = entregas.filter((e) => !e.entregadaAt).map((e) => e.userId);
    const ok = await this.cerrar(fila, {
      origen: 'MANUAL',
      causa: body.causa as string,
      observaciones,
      limite: cierreDeJornada({ ...fila, horasSalida: ejecutores.map((id) => salidas.get(id) ?? null) }),
      // Si todos entregaron (p. ej. «no cumple lo solicitado»), la falla es de todo el equipo.
      pendientesIds: sinEntregar.length ? sinEntregar : ejecutores,
      actorId: actor.id,
      ahora: new Date(),
    });
    if (!ok) throw new BadRequestException('La actividad cambió mientras la registrabas; vuelve a intentarlo');
    return this.prisma.activity.findFirst({
      where: { id: activityId, ...companyWhere(tenantId) },
      include: { responsable: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
  }

  /**
   * Reabre una actividad no cumplida con fecha nueva. El incumplimiento queda registrado (los KPI
   * lo siguen contando); la agenda cambia con el mismo registro y aviso que «Cambiar fecha».
   */
  async reprogramar(
    activityId: number,
    body: { fecha?: unknown; motivo?: unknown },
    actor: ChainActor | undefined,
    companyId: number | null | undefined,
  ) {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const chain = await loadActivityChain(this.prisma, activityId, tenantId);
    if (!canCancelActivity(actor, chain)) throw new ForbiddenException(REGISTRO_FORBIDDEN);
    if (!esNoCumplida(chain.estatus)) {
      throw new BadRequestException('Solo se reprograma aquí una actividad no cumplida; para mover una abierta usa «Cambiar fecha»');
    }
    const nueva = typeof body?.fecha === 'string' || body?.fecha instanceof Date ? new Date(body.fecha as string) : null;
    if (!nueva || Number.isNaN(nueva.getTime())) throw new BadRequestException('Indica la nueva fecha y hora');
    const motivo = cleanMotivo(body?.motivo);
    if (!motivo) throw new BadRequestException(`Escribe el motivo de la reprogramación (mínimo ${MOTIVO_MINIMO} caracteres)`);

    const ahora = new Date();
    if (workDateKey(nueva) < workDateKey(ahora)) throw new BadRequestException('La nueva fecha no puede ser de un día que ya pasó');
    const fila = await this.leerFila(activityId, tenantId);
    const ejecutores = this.ejecutoresDe(fila);
    const salidas = await this.horasDeSalida(ejecutores);
    const nuevoCierre = cierreDeJornada({
      fechaInicio: nueva,
      fechaMaxima: nueva,
      fechaEntregaEsperada: nueva,
      horasSalida: ejecutores.map((id) => salidas.get(id) ?? null),
    });
    if (!fila.periodoFin && nuevoCierre && nuevoCierre.getTime() <= ahora.getTime()) {
      throw new BadRequestException(
        `Esa fecha ya pasó el cierre de su jornada (${horaDeCierre(nuevoCierre)}): elige una fecha u hora posterior`,
      );
    }

    await this.team.reschedule(activityId, nueva, motivo, tenantId, actor.id);
    const arrancada =
      fila.assignees.some((a) => a.inicioRealAt) || fila.activityEvidences.some((e) => e.entryPhotoUploadedAt);
    const ultimo = await this.prisma.activityNonCompliance.findFirst({
      where: { activityId, companyId: tenantId },
      orderBy: { registradoAt: 'desc' },
      select: { id: true, estatusPrevio: true },
    });
    const estatus = estatusAlReprogramar(ultimo?.estatusPrevio, arrancada);
    await this.prisma.$transaction([
      this.prisma.activity.updateMany({
        where: { id: activityId, companyId: tenantId, estatus: { in: statusVariants(ACTIVITY_STATUS.NO_CUMPLIDA) } },
        data: { estatus, cierreAvisadoAt: null },
      }),
      ...(ultimo
        ? [
            this.prisma.activityNonCompliance.updateMany({
              where: { id: ultimo.id, companyId: tenantId },
              data: {
                reprogramadaAt: ahora,
                reprogramadaPorId: actor.id,
                reprogramadaPara: nueva,
                motivoReprogramacion: motivo,
              },
            }),
          ]
        : []),
    ]);
    this.publicar(activityId, tenantId, actor.id, { estatus, prevEstatus: chain.estatus, reprogramadaPara: nueva.toISOString() });
    return this.prisma.activity.findFirst({
      where: { id: activityId, ...companyWhere(tenantId) },
      include: { responsable: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
  }

  /** ¿Esa fecha todavía da tiempo? Si no, el cierre de la jornada la volvería a cerrar la misma noche. */
  private async revisarFecha(fila: FilaCierre, crudo: unknown, ahora: Date): Promise<Date> {
    const nueva = typeof crudo === 'string' || crudo instanceof Date ? new Date(crudo as string) : null;
    if (!nueva || Number.isNaN(nueva.getTime())) throw new BadRequestException('Indica la nueva fecha y hora');
    if (workDateKey(nueva) < workDateKey(ahora)) throw new BadRequestException('La nueva fecha no puede ser de un día que ya pasó');
    const ejecutores = this.ejecutoresDe(fila);
    const salidas = await this.horasDeSalida(ejecutores);
    const cierre = cierreDeJornada({
      fechaInicio: nueva,
      fechaMaxima: nueva,
      fechaEntregaEsperada: nueva,
      horasSalida: ejecutores.map((id) => salidas.get(id) ?? null),
    });
    if (!fila.periodoFin && cierre && cierre.getTime() <= ahora.getTime()) {
      throw new BadRequestException(`Hoy ya cerró su jornada (${horaDeCierre(cierre)}): elige otro día`);
    }
    return nueva;
  }

  /**
   * Quitar un «No cumplida» que se puso por error (24-12-2026). A diferencia de reprogramar, el incumplimiento deja de
   * existir y no cuenta en los KPI: la fila completa queda en `audit_logs`. Lo hace quien puede registrarlo. Si ya estaba
   * entregada vuelve a «Por Validar»; si no, se reabre con una fecha que todavía dé tiempo.
   */
  async quitarPorError(
    activityId: number,
    body: { fecha?: unknown; motivo?: unknown },
    actor: ChainActor | undefined,
    companyId: number | null | undefined,
  ): Promise<{ estatus: string }> {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const chain = await loadActivityChain(this.prisma, activityId, tenantId);
    if (!canCancelActivity(actor, chain)) throw new ForbiddenException(REGISTRO_FORBIDDEN);
    if (!esNoCumplida(chain.estatus)) throw new BadRequestException('La actividad ya no está como no cumplida');
    const motivo = cleanMotivo(body?.motivo);
    if (!motivo) throw new BadRequestException(`Escribe el motivo (mínimo ${MOTIVO_MINIMO} caracteres)`);
    const ahora = new Date();
    const fila = await this.leerFila(activityId, tenantId);
    const registro = await this.prisma.activityNonCompliance.findFirst({
      where: { activityId, companyId: tenantId, reprogramadaAt: null },
      orderBy: { registradoAt: 'desc' },
    });
    const entregada = normalizeActivityStatus(registro?.estatusPrevio) === ACTIVITY_STATUS.POR_VALIDAR;
    const nueva = entregada ? null : await this.revisarFecha(fila, body?.fecha, ahora);
    const arrancada = fila.assignees.some((a) => a.inicioRealAt) || fila.activityEvidences.some((e) => e.entryPhotoUploadedAt);
    const estatus = entregada ? ACTIVITY_STATUS.POR_VALIDAR : estatusAlReprogramar(registro?.estatusPrevio, arrancada);

    await this.prisma.$transaction(async (tx) => {
      const r = await tx.activity.updateMany({
        where: { id: activityId, companyId: tenantId, estatus: { in: statusVariants(ACTIVITY_STATUS.NO_CUMPLIDA) } },
        data: { estatus, cierreAvisadoAt: null },
      });
      if (!r.count) throw new BadRequestException('La actividad cambió mientras la corregías; vuelve a intentarlo');
      await tx.auditLog.create({
        data: {
          entityType: 'activity',
          entityId: activityId,
          action: 'no_cumplida_quitada',
          previousData: JSON.parse(JSON.stringify({ estatus: chain.estatus, incumplimiento: registro })),
          changes: { motivo, estatus, fecha: nueva?.toISOString() ?? null },
          userId: actor.id,
          companyId: tenantId,
          source: 'correccion',
        },
      });
      if (registro) await tx.activityNonCompliance.delete({ where: { id: registro.id } });
    });
    if (nueva && nueva.getTime() !== fila.fechaInicio?.getTime()) await this.team.reschedule(activityId, nueva, motivo, tenantId, actor.id);
    this.publicar(activityId, tenantId, actor.id, { estatus, prevEstatus: chain.estatus });
    return { estatus };
  }

  /** Reactivar una actividad cancelada por error (24-12-2026): quien puede cancelarla, con una fecha que todavía dé tiempo. */
  async reactivarCancelada(
    activityId: number,
    body: { fecha?: unknown; motivo?: unknown },
    actor: ChainActor | undefined,
    companyId: number | null | undefined,
  ): Promise<{ estatus: string }> {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const chain = await loadActivityChain(this.prisma, activityId, tenantId);
    if (!canCancelActivity(actor, chain)) throw new ForbiddenException(REACTIVAR_FORBIDDEN);
    if (!isCancelledStatus(chain.estatus)) throw new BadRequestException('La actividad ya no está cancelada');
    const motivo = cleanMotivo(body?.motivo);
    if (!motivo) throw new BadRequestException(`Escribe el motivo (mínimo ${MOTIVO_MINIMO} caracteres)`);
    const ahora = new Date();
    const fila = await this.leerFila(activityId, tenantId);
    const nueva = await this.revisarFecha(fila, body?.fecha, ahora);
    const cancelacion = await this.prisma.activity.findFirst({
      where: { id: activityId, companyId: tenantId },
      select: { cancelReason: true, cancelledAt: true, cancelledById: true },
    });
    const arrancada = fila.assignees.some((a) => a.inicioRealAt) || fila.activityEvidences.some((e) => e.entryPhotoUploadedAt);
    const estatus = estatusAlReprogramar(null, arrancada);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.activity.updateMany({
        where: { id: activityId, companyId: tenantId, estatus: { in: statusVariants(ACTIVITY_STATUS.CANCELADA) } },
        data: { estatus, cancelReason: null, cancelledAt: null, cancelledById: null, cierreAvisadoAt: null },
      });
      if (!r.count) throw new BadRequestException('La actividad cambió mientras la corregías; vuelve a intentarlo');
      await tx.auditLog.create({
        data: {
          entityType: 'activity',
          entityId: activityId,
          action: 'cancelacion_deshecha',
          previousData: JSON.parse(JSON.stringify({ estatus: chain.estatus, ...cancelacion })),
          changes: { motivo, estatus, fecha: nueva.toISOString() },
          userId: actor.id,
          companyId: tenantId,
          source: 'correccion',
        },
      });
    });
    if (nueva.getTime() !== fila.fechaInicio?.getTime()) await this.team.reschedule(activityId, nueva, motivo, tenantId, actor.id);
    this.publicar(activityId, tenantId, actor.id, { estatus, prevEstatus: chain.estatus });
    return { estatus };
  }

  /**
   * No cumplidas que quien pregunta puede reprogramar (plan a 10, ola 2): las registradas en los últimos `dias` que
   * siguen «No cumplida», con la fecha que se propone (el siguiente día laborable a la misma hora). Misma regla de
   * mando que reprogramar una: superior de quienes la ejecutan, o Christian.
   */
  async porReprogramar(actor: ChainActor | undefined, companyId: number | null | undefined, diasRaw?: unknown) {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const dias = diasDeBusqueda(diasRaw);
    const ahora = new Date();
    const desde = new Date(ahora.getTime() - dias * 86_400_000);
    const filas = await this.prisma.activity.findMany({
      where: {
        companyId: tenantId,
        deletedAt: null,
        estatus: { in: statusVariants(ACTIVITY_STATUS.NO_CUMPLIDA) },
        nonCompliances: { some: { registradoAt: { gte: desde } } },
      },
      select: {
        id: true,
        titulo: true,
        fechaInicio: true,
        fechaMaxima: true,
        responsable: { select: { id: true, nombre: true, avatarUrl: true } },
        nonCompliances: {
          orderBy: { registradoAt: 'desc' },
          take: 1,
          select: { causa: true, registradoAt: true, limite: true },
        },
      },
      orderBy: { fechaMaxima: 'desc' },
      take: 200,
    });
    // Una sola lectura del organigrama para toda la lista (la cadena de cada actividad la pedía otra vez).
    const usuarios = await this.prisma.user.findMany({ select: { id: true, managerId: true, nombre: true, roleKey: true } });
    const lector = { activity: this.prisma.activity, user: { findMany: async () => usuarios } };
    const libres = await diasSinLaborar(this.prisma, tenantId, workDateKey(ahora));
    const items = [];
    for (const f of filas) {
      const chain = await loadActivityChain(lector as any, f.id, tenantId).catch(() => null);
      if (!chain || !canCancelActivity(actor, chain)) continue;
      const original = f.fechaInicio ?? f.fechaMaxima;
      const ultimo = f.nonCompliances[0];
      items.push({
        id: f.id,
        titulo: f.titulo,
        fecha: original ? original.toISOString() : null,
        responsable: f.responsable ?? null,
        causa: ultimo?.causa ?? null,
        causaEtiqueta: ultimo ? etiquetaCausa(ultimo.causa) : null,
        registradoAt: ultimo?.registradoAt?.toISOString() ?? null,
        fechaSugerida: fechaNueva(null, original, ahora, undefined, libres)?.toISOString() ?? null,
      });
    }
    return { dias, total: items.length, items };
  }

  /**
   * Reprograma varias no cumplidas de una vez con el mismo motivo. Cada una pasa por `reprogramar` (mando, fecha
   * válida, cierre de jornada, aviso y bitácora): si una falla, las demás siguen y la respuesta dice cuál y por qué.
   * `fecha` vacía = el siguiente día laborable a la hora que tenía cada una; `AAAA-MM-DD` = ese día a su hora.
   */
  async reprogramarLote(
    body: { ids?: unknown; fecha?: unknown; motivo?: unknown },
    actor: ChainActor | undefined,
    companyId: number | null | undefined,
  ) {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const tenantId = requireCompanyId(companyId);
    const ids = idsDelLote(body?.ids);
    if (!ids.length) throw new BadRequestException('Elige al menos una actividad');
    if (ids.length > MAX_LOTE) throw new BadRequestException(`Se reprograman hasta ${MAX_LOTE} actividades a la vez`);
    const motivo = cleanMotivo(body?.motivo);
    if (!motivo) throw new BadRequestException(`Escribe el motivo de la reprogramación (mínimo ${MOTIVO_MINIMO} caracteres)`);
    const ahora = new Date();
    const libres = await diasSinLaborar(this.prisma, tenantId, workDateKey(ahora));
    const resultados: Array<{ id: number; ok: boolean; fecha?: string; error?: string }> = [];
    for (const id of ids) {
      try {
        const fila = await this.prisma.activity.findFirst({
          where: { id, deletedAt: null, ...companyWhere(tenantId) },
          select: { fechaInicio: true, fechaMaxima: true },
        });
        if (!fila) throw new BadRequestException('Actividad no encontrada');
        const nueva = fechaNueva(body?.fecha, fila.fechaInicio ?? fila.fechaMaxima, ahora, undefined, libres);
        if (!nueva) throw new BadRequestException('Indica la nueva fecha y hora');
        await this.reprogramar(id, { fecha: nueva.toISOString(), motivo }, actor, tenantId);
        resultados.push({ id, ok: true, fecha: nueva.toISOString() });
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : String(error);
        resultados.push({ id, ok: false, error: mensaje });
      }
    }
    const reprogramadas = resultados.filter((r) => r.ok).length;
    return { reprogramadas, fallidas: resultados.length - reprogramadas, resultados };
  }

  /** El último incumplimiento de la actividad (el vigente si está «No cumplida»), o null. */
  async ultimo(activityId: number, companyId: number | null | undefined): Promise<IncumplimientoDto | null> {
    const filas = await this.historial(activityId, companyId, 1);
    return filas[0] ?? null;
  }

  /** Incumplimientos de la actividad, el más reciente primero. */
  historial(activityId: number, companyId: number | null | undefined, take = 20): Promise<IncumplimientoDto[]> {
    return leerIncumplimientos(this.prisma, activityId, companyId, take);
  }

  /** Catálogo de causas para los formularios, en orden. */
  causas() {
    return CAUSAS_INCUMPLIMIENTO.map((c) => ({ clave: c.clave, etiqueta: c.etiqueta }));
  }

  // ---------------------------------------------------------------------------

  /**
   * Pasa la actividad a «No cumplida» (solo si sigue en el estatus que se leyó), deja el registro,
   * cierra los relojes que sigan corriendo y avisa. Devuelve false si alguien la movió antes.
   */
  private async cerrar(
    fila: FilaCierre,
    p: {
      origen: OrigenIncumplimiento;
      causa: string;
      observaciones: string | null;
      limite: Date | null;
      pendientesIds: number[];
      actorId: number | null;
      ahora: Date;
    },
  ): Promise<boolean> {
    const movida = await this.prisma.$transaction(async (tx) => {
      const r = await tx.activity.updateMany({
        where: { id: fila.id, companyId: fila.companyId, estatus: fila.estatus, deletedAt: null },
        data: { estatus: ACTIVITY_STATUS.NO_CUMPLIDA },
      });
      if (!r.count) return false;
      await tx.activityNonCompliance.create({
        data: {
          activityId: fila.id,
          companyId: fila.companyId,
          origen: p.origen,
          causa: p.causa,
          observaciones: p.observaciones,
          limite: p.limite,
          estatusPrevio: fila.estatus,
          pendientesIds: [...new Set(p.pendientesIds)],
          registradoPorId: p.actorId,
          registradoAt: p.ahora,
        },
      });
      return true;
    });
    if (!movida) return false;
    // Nadie sigue «trabajando» en una actividad cerrada: su reloj se corta ahora.
    await this.prisma.activityWorkSession
      .updateMany({
        where: { activityId: fila.id, companyId: fila.companyId, endedAt: null },
        data: { endedAt: p.ahora, endReason: 'CORTE_DIA' },
      })
      .catch((error: unknown) => this.logger.warn(`Sesiones de ${fila.id}: ${String(error)}`));

    void this.notificationHierarchy
      .notifyActivityNonCompliance({
        activityId: fila.id,
        actorId: p.actorId,
        pendientesIds: p.pendientesIds,
        causa: etiquetaCausa(p.causa),
        observaciones: p.observaciones,
        cierre: p.limite,
      })
      .catch(() => undefined);
    void this.avisarPorChat(fila, p);
    this.publicar(fila.id, fila.companyId, p.actorId, {
      estatus: ACTIVITY_STATUS.NO_CUMPLIDA,
      prevEstatus: fila.estatus,
      origen: p.origen,
      causa: p.causa,
    });
    return true;
  }

  /** A cada pendiente le llega por el chat, de quien la cerró o de quien la asignó (15-11). */
  private async avisarPorChat(fila: FilaCierre, p: { causa: string; limite: Date | null; pendientesIds: number[]; actorId: number | null }) {
    if (!this.chat) return;
    const a = await this.prisma.activity
      .findFirst({ where: { id: fila.id, companyId: fila.companyId }, select: { id: true, anNumber: true, titulo: true, creadoPorId: true } })
      .catch(() => null);
    const de = p.actorId ?? a?.creadoPorId ?? null;
    if (!a || !de) return;
    const texto = avisoNoCumplida(a, etiquetaCausa(p.causa).toLowerCase(), p.limite);
    const para = p.pendientesIds.length ? p.pendientesIds : [fila.responsableId];
    for (const id of new Set(para)) await this.chat.avisoDirecto(de, id, texto, fila.companyId);
  }

  private publicar(activityId: number, companyId: number, userId: number | null, payload: Record<string, unknown>) {
    try {
      this.domainEvents?.publishEntityLifecycle('updated', {
        entityType: 'ACTIVITY',
        entityId: activityId,
        companyId,
        userId: userId ?? undefined,
        payload,
      } as any);
    } catch {
      /* el evento es informativo */
    }
  }

  private async leerFila(activityId: number, companyId: number): Promise<FilaCierre> {
    const fila = (await this.prisma.activity.findFirst({
      where: { id: activityId, deletedAt: null, ...companyWhere(companyId) },
      select: SELECT_CIERRE,
    })) as FilaCierre | null;
    if (!fila) throw new BadRequestException('Actividad no encontrada');
    return fila;
  }

  /** Quienes la ejecutan (misma regla que las evidencias); si nadie, el responsable. */
  private ejecutoresDe(fila: FilaCierre): number[] {
    const members: ChainMember[] = fila.assignees.map((a) => ({
      userId: a.userId,
      rol: String(a.rol),
      asignadoAt: new Date(a.asignadoAt),
    }));
    const ids = chainExecutorIds({
      responsableId: fila.responsableId,
      assignmentCharge: fila.assignmentCharge,
      members,
    });
    return ids.length ? ids : [fila.responsableId];
  }

  /** Cuándo entregó cada ejecutor: su fin real o su evidencia completa. */
  private entregas(fila: FilaCierre, ejecutores: number[]): EjecutorEntrega[] {
    return ejecutores.map((userId) => {
      const asig = fila.assignees.find((a) => a.userId === userId);
      const ev = fila.activityEvidences.find((e) => e.userId === userId);
      const entregadaAt = asig?.finRealAt ?? (ev?.status === 'COMPLETED' ? ev.completedAt : null) ?? null;
      return { userId, entregadaAt };
    });
  }

  /** `HH:MM` de salida de cada persona con horario propio. */
  private async horasDeSalida(userIds: number[]): Promise<Map<number, string | null>> {
    const ids = [...new Set(userIds)].filter((id) => id > 0);
    if (!ids.length) return new Map();
    try {
      const filas = await this.prisma.workSchedule.findMany({
        where: { userId: { in: ids } },
        select: { userId: true, horaSalida: true },
      });
      return new Map(filas.map((f) => [f.userId, f.horaSalida]));
    } catch {
      return new Map();
    }
  }
}
