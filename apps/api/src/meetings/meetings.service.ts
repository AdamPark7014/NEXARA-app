import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import {
  AGREEMENT_KINDS,
  AGREEMENT_STATUSES,
  MEETING_AGENDA,
  MEETING_DEFAULTS,
  MEETING_STATUSES,
  MEETING_TYPES,
  OPEN_AGREEMENT_STATUSES,
  agreementRequiresOwner,
  daysOverdue,
  isOverdue,
  type AgreementKind,
  type AgreementStatus,
  type MeetingStatus,
  type MeetingType,
} from './meeting-rhythm.js';
import { ActivitiesService } from '../activities/activities.service.js';
import { SOLO_TUS_TAREAS } from '../activities/asignacion-departamento.js';
import { leerQuienDaDeAlta } from '../activities/quien-da-de-alta.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';
import { isSuperAdminEmail } from '../common/platform-accounts.js';
import { PeerRequestsService } from '../me/peer-requests.service.js';
import { PushDispatchService } from '../devices/push-dispatch.service.js';
import { workDateKey } from '../common/time/workday.js';
import { actividadDeAcuerdo } from './acuerdo-actividad.js';
import { conservarClientes, leerInvitados, normalizarInvitados } from './invitados-externos.js';
import { esDireccion } from '../me/equipo-alcance.js';
import { SELECT_VISIBILIDAD, conduceReuniones, filtroVisibles, organigrama, veReunion, visorDe, type ReunionVisible } from './visibilidad.js';
import { cumplidoPorActividad, duracionMin, enCurso, estadoMinuta, medioDe, type EstadoMinuta, type Medio } from './tablero.js';
import { SELECT_LIGAS, camposDeQueEs, deQueEs, filtroDeQueEs, type CamposDeQueEs, type PedidoDeQueEs } from './de-que-es.js';

const USER_BRIEF = { select: { id: true, nombre: true, email: true } };
const USER_CON_FOTO = { select: { id: true, nombre: true, email: true, avatarUrl: true } };
const ACTIVIDAD_BREVE = { select: { id: true, anNumber: true, titulo: true, estatus: true } };
/** Lo que necesita un renglón de la lista: ligas, quién estuvo y en qué va su llamada y su minuta. */
const INCLUDE_FILA = {
  facilitador: USER_BRIEF,
  asistentes: { select: { userId: true, asistio: true, user: { select: { id: true, nombre: true, avatarUrl: true } } }, orderBy: { id: 'asc' as const } },
  proyecto: SELECT_LIGAS.proyecto,
  cliente: SELECT_LIGAS.cliente,
  clienteFinal: SELECT_LIGAS.clienteFinal,
  grabacion: { select: { id: true, estado: true, acuerdosConfirmadosAt: true, repartirAt: true, iniciadaAt: true } },
  llamada: { select: { id: true, origen: true, estado: true, contestadaAt: true, terminadaAt: true } },
  _count: { select: { asistentes: true, acuerdos: true } },
};
/** Fotos que caben en un renglón. */
const CARAS = 6;
const SELECT_LIGAS_INCLUDE = { proyecto: SELECT_LIGAS.proyecto, cliente: SELECT_LIGAS.cliente, clienteFinal: SELECT_LIGAS.clienteFinal };

/**
 * Reuniones operativas, acuerdos y lecciones aprendidas.
 *
 * El pulso de la empresa —la diaria de las 10:00, la planeación del lunes, la
 * revisión del miércoles y la junta de cierre del viernes— vivía fuera del ERP.
 * Al no estar, los acuerdos no quedaban ligados a las actividades de las que se
 * hablaba y las lecciones aprendidas se perdían al terminar la junta.
 */
@Injectable()
export class MeetingsService {
  private readonly logger = new Logger(MeetingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly activities?: ActivitiesService,
    @Optional() private readonly push?: PushDispatchService,
    @Optional() private readonly solicitudes?: PeerRequestsService,
  ) {}

  // ── Reuniones ─────────────────────────────────────────────────────────

  async list(
    companyId?: number | null,
    filters?: { tipo?: string; estado?: string; desde?: string; hasta?: string; proyecto?: string; cliente?: string; clienteFinal?: string },
    viewer?: unknown,
  ) {
    const tenantId = requireCompanyId(companyId);

    const where = {
      ...companyWhere(tenantId),
      ...filtroDeQueEs(filters ?? {}),
      ...(filters?.tipo ? { tipo: parseEnum(filters.tipo, MEETING_TYPES, 'tipo') } : {}),
      ...(filters?.estado ? { estado: parseEnum(filters.estado, MEETING_STATUSES, 'estado') } : {}),
      ...(filters?.desde || filters?.hasta
        ? {
            fecha: {
              ...(filters.desde ? { gte: new Date(filters.desde) } : {}),
              ...(filters.hasta ? { lte: new Date(filters.hasta) } : {}),
            },
          }
        : {}),
      ...(viewer ? filtroVisibles(visorDe(viewer), await organigrama(this.prisma)) : {}),
    };

    const reuniones = await this.prisma.operationalMeeting.findMany({
      where,
      include: INCLUDE_FILA,
      orderBy: [{ fecha: 'desc' }, { horaInicio: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      take: 200,
    });
    return this.comoFilas(await this.soloVisibles(reuniones, viewer));
  }

  /** Los mismos renglones de la lista, para unas reuniones concretas. */
  async listarPorIds(companyId: number, ids: number[], viewer?: unknown): Promise<FilaReunion[]> {
    const reuniones = await this.prisma.operationalMeeting.findMany({
      where: { id: { in: ids }, ...companyWhere(companyId) },
      include: INCLUDE_FILA,
      orderBy: { id: 'desc' },
    });
    return this.comoFilas(await this.soloVisibles(reuniones, viewer));
  }

  /** Renglón de la lista: por dónde fue, cuánto duró, quién estuvo y en qué va su minuta (maqueta del 24-12-2026). */
  private async comoFilas<R extends ReunionConFila>(reuniones: R[]) {
    const ids = reuniones.map((r) => r.grabacion?.id).filter((id): id is number => typeof id === 'number');
    const partes = ids.length
      ? await this.prisma.meetingRecordingPart.groupBy({ by: ['recordingId'], where: { recordingId: { in: ids } }, _sum: { duracionMs: true }, _max: { createdAt: true } })
      : [];
    const deGrabacion = new Map(partes.map((p) => [p.recordingId, p]));
    const ahora = new Date();
    return reuniones.map(({ asistentes, grabacion, llamada, _count, ...r }) => {
      const suyas = grabacion ? deGrabacion.get(grabacion.id) : undefined;
      const minuta: EstadoMinuta | null = estadoMinuta({ notas: r.notas, grabacion: grabacion ?? null }, suyas?._max.createdAt ?? null, ahora);
      const externos = leerInvitados(r.invitadosExternos);
      return {
        ...r,
        deQueEs: deQueEs(r),
        asistentes: _count.asistentes,
        acuerdos: _count.acuerdos,
        minuta,
        medio: medioDe({ videollamada: r.videollamada, llamada: llamada ?? null }) as Medio,
        duracionMin: duracionMin({ llamada: llamada ?? null }, suyas?._sum.duracionMs ?? null),
        enCurso: enCurso({ llamada: llamada ?? null }, minuta),
        llamadaId: llamada?.id ?? null,
        personas: asistentes.slice(0, CARAS).map((a) => a.user),
        deFuera: externos.length,
      };
    });
  }

  /** `viewer`: quien pregunta; con él viene `acceso` (qué botones le tocan en esta reunión). */
  async get(id: number, companyId?: number | null, viewer?: unknown) {
    const tenantId = requireCompanyId(companyId);
    const reunion = await this.prisma.operationalMeeting.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        facilitador: USER_CON_FOTO,
        asistentes: { include: { user: USER_CON_FOTO }, orderBy: { id: 'asc' } },
        proyecto: SELECT_LIGAS.proyecto,
        cliente: SELECT_LIGAS.cliente,
        clienteFinal: SELECT_LIGAS.clienteFinal,
        grabacion: { select: { id: true, estado: true, acuerdosConfirmadosAt: true, repartirAt: true, iniciadaAt: true } },
        llamada: { select: { id: true, origen: true, estado: true, contestadaAt: true, terminadaAt: true } },
        acuerdos: {
          include: {
            responsable: USER_CON_FOTO,
            activity: ACTIVIDAD_BREVE,
          },
          orderBy: [{ tipo: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });
    if (!reunion) throw new NotFoundException('Reunión no encontrada');

    const { grabacion, llamada, ...resto } = reunion;
    const partes = grabacion
      ? await this.prisma.meetingRecordingPart.aggregate({ where: { recordingId: grabacion.id }, _sum: { duracionMs: true }, _max: { createdAt: true } })
      : null;
    const minuta = estadoMinuta({ notas: reunion.notas, grabacion: grabacion ?? null }, partes?._max.createdAt ?? null);
    return {
      ...resto,
      minuta,
      medio: medioDe({ videollamada: reunion.videollamada, llamada: llamada ?? null }) as Medio,
      duracionMin: duracionMin({ llamada: llamada ?? null }, partes?._sum.duracionMs ?? null),
      enCurso: enCurso({ llamada: llamada ?? null }, minuta),
      llamadaId: llamada?.id ?? null,
      origenLlamada: llamada?.origen ?? null,
      ...(viewer ? { acceso: accesoAReunion(viewer, reunion) } : {}),
      deQueEs: deQueEs(reunion),
      invitadosExternos: leerInvitados(reunion.invitadosExternos),
      acuerdos: reunion.acuerdos.map((a) => this.decorateAgreement(a)),
    };
  }

  /** Invitados de fuera (Adam, 11-12-2026): reemplaza la lista completa. */
  async setInvitados(id: number, entrada: unknown, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    await this.loadMeeting(id, tenantId);
    const antes = await this.prisma.operationalMeeting.findUnique({ where: { id }, select: { invitadosExternos: true } });
    const invitados = conservarClientes(normalizarInvitados(entrada), leerInvitados(antes?.invitadosExternos));
    await this.prisma.operationalMeeting.update({ where: { id }, data: { invitadosExternos: invitados } });
    return invitados;
  }

  /**
   * Convoca una reunión.
   *
   * El título, la hora y la agenda salen del tipo si no se envían: la diaria de
   * las 10:00 se convoca en un clic, y la junta del viernes arranca con
   * "lecciones aprendidas" ya escrito en la agenda, que es justo el punto que
   * se olvida.
   */
  async create(
    dto: {
      tipo: MeetingType;
      titulo?: string;
      fecha: string;
      horaInicio?: string;
      agenda?: string;
      facilitadorId?: number | null;
      asistentes?: number[];
      deQueEs?: PedidoDeQueEs;
      /** Avisarles a los convocados en su teléfono. No viene al grabar en el momento: ya están ahí. */
      avisar?: boolean;
    },
    actorId: number | null,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const tipo = parseEnum(dto.tipo, MEETING_TYPES, 'tipo de reunión');
    const ligas = await this.validarDeQueEs(dto.deQueEs, tenantId);

    const fecha = parseDate(dto.fecha, 'fecha');
    const defaults = MEETING_DEFAULTS[tipo];
    const asistentes = await this.validateAttendees(dto.asistentes ?? [], tenantId);

    const creada = await this.prisma.operationalMeeting.create({
      data: {
        tipo,
        titulo: dto.titulo?.trim()?.slice(0, 200) || defaults.titulo,
        fecha,
        horaInicio: normalizeTime(dto.horaInicio) ?? defaults.horaInicio,
        agenda: dto.agenda?.trim() || MEETING_AGENDA[tipo].map((p) => `• ${p}`).join('\n'),
        facilitadorId: dto.facilitadorId ?? actorId ?? null,
        companyId: tenantId,
        ...(ligas ?? {}),
        ...(asistentes.length
          ? { asistentes: { create: asistentes.map((userId) => ({ userId })) } }
          : {}),
      },
      include: { facilitador: USER_BRIEF, asistentes: { include: { user: USER_BRIEF } } },
    });
    if (dto.avisar) this.avisar(creada, asistentes, actorId, 'Te convocaron a una reunión');
    return creada;
  }

  /** Aviso al teléfono de los convocados (menos quien lo hace). Nunca detiene lo que se estaba guardando. */
  private avisar(
    r: { id: number; titulo: string; fecha: Date; horaInicio: string | null },
    userIds: number[],
    actorId: number | null,
    titulo: string,
  ) {
    if (!this.push) return;
    const cuando = `${diaEnPalabras(r.fecha)}${r.horaInicio ? ` a las ${r.horaInicio}` : ''}`;
    for (const uid of new Set(userIds)) {
      if (uid === actorId) continue;
      this.push
        .sendToUser(uid, {
          title: titulo,
          body: `${r.titulo} · ${cuando}`.slice(0, 160),
          priority: 'high',
          kind: 'event',
          event: 'reunion',
          tag: `reunion-${r.id}`,
          collapseKey: `reunion-${r.id}`,
          entityType: 'reunion',
          relatedEntityId: r.id,
          relatedUrl: `/erp/reuniones?id=${r.id}`,
        })
        .catch((e) => this.logger.warn(`Aviso de la reunión ${r.id} a ${uid}: ${(e as Error)?.message}`));
    }
  }

  async update(
    id: number,
    dto: {
      titulo?: string;
      fecha?: string;
      horaInicio?: string;
      agenda?: string;
      notas?: string;
      facilitadorId?: number | null;
      estado?: MeetingStatus;
      deQueEs?: PedidoDeQueEs;
      /** Avisar a los convocados si cambia el día, la hora o se cancela. */
      avisar?: boolean;
    },
    companyId?: number | null,
    actorId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const actual = await this.loadMeeting(id, tenantId);
    if (dto.titulo !== undefined && !String(dto.titulo ?? '').trim()) throw new BadRequestException('La reunión necesita un título');

    const data: Record<string, unknown> = {};
    const ligas = await this.validarDeQueEs(dto.deQueEs, tenantId);
    if (ligas) Object.assign(data, ligas);
    if (dto.titulo !== undefined) data.titulo = dto.titulo.trim().slice(0, 200);
    if (dto.fecha !== undefined) data.fecha = parseDate(dto.fecha, 'fecha');
    if (dto.horaInicio !== undefined) data.horaInicio = normalizeTime(dto.horaInicio);
    if (dto.agenda !== undefined) data.agenda = dto.agenda?.trim() || null;
    if (dto.notas !== undefined) data.notas = dto.notas?.trim() || null;
    if (dto.facilitadorId !== undefined) data.facilitadorId = dto.facilitadorId ?? null;

    if (dto.estado !== undefined) {
      const estado = parseEnum(dto.estado, MEETING_STATUSES, 'estado');
      if (actual.estado === 'REALIZADA' && estado === 'PROGRAMADA') {
        throw new BadRequestException('Una reunión ya realizada no vuelve a estar programada');
      }
      data.estado = estado;
      data.realizadaAt = estado === 'REALIZADA' ? (actual.realizadaAt ?? new Date()) : null;
    }

    const r = await this.prisma.operationalMeeting.update({
      where: { id },
      data,
      include: { facilitador: USER_BRIEF, ...SELECT_LIGAS_INCLUDE },
    });
    if (dto.avisar) {
      const seMovio = +r.fecha !== +actual.fecha || r.horaInicio !== actual.horaInicio;
      const seCancelo = r.estado === 'CANCELADA' && actual.estado !== 'CANCELADA';
      if (seCancelo || (seMovio && r.estado === 'PROGRAMADA')) {
        const convocados = await this.prisma.meetingAttendee.findMany({ where: { meetingId: id }, select: { userId: true } });
        this.avisar(r, convocados.map((c) => c.userId), actorId ?? null, seCancelo ? 'Se canceló la reunión' : 'La reunión cambió de hora');
      }
    }
    return { ...r, deQueEs: deQueEs(r) };
  }

  /**
   * Qué se puede elegir en «¿De qué es?» (10.2): proyectos vigentes, clientes de servicio activos y clientes finales
   * sin archivar. Solo nombres e ids: no lleva dinero.
   */
  async opcionesDeQueEs(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const [proyectos, servicio, finales] = await Promise.all([
      this.prisma.operationalProject.findMany({
        where: { companyId: tenantId, deletedAt: null, status: { in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] } } as never,
        select: { id: true, title: true, client: { select: { name: true } } },
        orderBy: { title: 'asc' },
        take: 400,
      }),
      this.prisma.serviceClient.findMany({
        where: { companyId: tenantId, isActive: true },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: 400,
      }),
      this.prisma.clienteFinal.findMany({
        where: { companyId: tenantId, archivadoAt: null },
        select: { id: true, nombre: true },
        orderBy: { nombre: 'asc' },
        take: 400,
      }),
    ]);
    return {
      proyectos: proyectos.map((p) => ({ id: p.id, nombre: p.title, cliente: (p as { client?: { name?: string } | null }).client?.name ?? null })),
      clientesServicio: servicio.map((c) => ({ id: c.id, nombre: c.name })),
      clientesFinales: finales.map((c) => ({ id: c.id, nombre: c.nombre })),
    };
  }

  /** Valida «¿De qué es?»: el proyecto o cliente debe ser de la empresa. `null` si el pedido no lo trae. */
  private async validarDeQueEs(pedido: PedidoDeQueEs, tenantId: number): Promise<CamposDeQueEs | null> {
    if (pedido === undefined) return null;
    let campos: CamposDeQueEs | null;
    try {
      campos = camposDeQueEs(pedido);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    if (!campos) return null;
    const existe = campos.projectId
      ? await this.prisma.operationalProject.findFirst({ where: { id: campos.projectId, companyId: tenantId, deletedAt: null } as never, select: { id: true } })
      : campos.clientId
        ? await this.prisma.serviceClient.findFirst({ where: { id: campos.clientId, companyId: tenantId }, select: { id: true } })
        : campos.clienteFinalId
          ? await this.prisma.clienteFinal.findFirst({ where: { id: campos.clienteFinalId, companyId: tenantId }, select: { id: true } })
          : { id: 0 };
    if (!existe) throw new BadRequestException('Ese proyecto o cliente no existe');
    return campos;
  }

  /**
   * Cierra la reunión y guarda la minuta.
   *
   * Una reunión cancelada no se puede dar por realizada: sería un acta de algo
   * que no ocurrió.
   */
  async close(id: number, dto: { notas?: string }, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const actual = await this.loadMeeting(id, tenantId);

    if (actual.estado === 'CANCELADA') {
      throw new BadRequestException('La reunión estaba cancelada');
    }

    await this.prisma.operationalMeeting.update({
      where: { id },
      data: {
        estado: 'REALIZADA',
        realizadaAt: actual.realizadaAt ?? new Date(),
        notas: dto.notas?.trim() || actual.notas,
      },
    });
    return this.get(id, tenantId);
  }

  /**
   * Reabrir una junta cerrada por error (24-12-2026): vuelve a «Programada» con su minuta y sus acuerdos intactos. Quién
   * puede lo decide `correcciones/modulos/reunion.ts`; queda en `audit_logs` con el motivo.
   */
  async reabrir(id: number, p: { motivo: string; porId: number }, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const actual = await this.loadMeeting(id, tenantId);
    if (actual.estado !== 'REALIZADA') throw new BadRequestException('La reunión ya no está cerrada');
    await this.prisma.$transaction([
      this.prisma.operationalMeeting.update({ where: { id }, data: { estado: 'PROGRAMADA', realizadaAt: null } }),
      this.prisma.auditLog.create({
        data: {
          entityType: 'operational_meeting',
          entityId: id,
          action: 'cierre_deshecho',
          previousData: { estado: actual.estado, realizadaAt: actual.realizadaAt?.toISOString() ?? null },
          changes: { motivo: p.motivo },
          userId: p.porId,
          companyId: tenantId,
          source: 'correccion',
        },
      }),
    ]);
  }

  /**
   * Pasa lista. Reemplaza la lista completa: es lo que hace quien convoca. Con `avisar`, a quien se suma a una reunión
   * que todavía no pasa le llega que lo convocaron; a los que ya estaban no se les repite.
   */
  async setAttendance(
    id: number,
    entries: Array<{ userId: number; asistio?: boolean }>,
    companyId?: number | null,
    aviso?: { avisar: boolean; actorId: number | null },
  ) {
    const tenantId = requireCompanyId(companyId);
    const reunion = await this.loadMeeting(id, tenantId);

    if (!Array.isArray(entries)) throw new BadRequestException('Lista de asistencia inválida');
    const validos = await this.validateAttendees(
      entries.map((e) => Number(e.userId)),
      tenantId,
    );
    const asistio = new Map(entries.map((e) => [Number(e.userId), Boolean(e.asistio)]));
    const avisar = Boolean(aviso?.avisar) && reunion.estado === 'PROGRAMADA';
    const yaEstaban = avisar ? new Set((await this.prisma.meetingAttendee.findMany({ where: { meetingId: id }, select: { userId: true } })).map((a) => a.userId)) : null;

    await this.prisma.$transaction(async (tx) => {
      await tx.meetingAttendee.deleteMany({
        where: { meetingId: id, userId: { notIn: validos.length ? validos : [0] } },
      });
      for (const userId of validos) {
        await tx.meetingAttendee.upsert({
          where: { meetingId_userId: { meetingId: id, userId } },
          update: { asistio: asistio.get(userId) ?? false },
          create: { meetingId: id, userId, asistio: asistio.get(userId) ?? false },
        });
      }
    });
    if (yaEstaban) this.avisar(reunion, validos.filter((u) => !yaEstaban.has(u)), aviso?.actorId ?? null, 'Te convocaron a una reunión');

    return this.prisma.meetingAttendee.findMany({
      where: { meetingId: id },
      include: { user: USER_BRIEF },
      orderBy: { id: 'asc' },
    });
  }

  // ── Acuerdos, lecciones y riesgos ─────────────────────────────────────

  /**
   * Registra lo que sale de la reunión.
   *
   * Un ACUERDO exige responsable; una LECCION y un RIESGO, no. Un acuerdo sin
   * dueño es un deseo, y es lo que vuelve inútil la junta de los viernes.
   */
  async addAgreement(
    meetingId: number,
    dto: {
      tipo?: AgreementKind;
      descripcion: string;
      responsableId?: number | null;
      fechaCompromiso?: string | null;
      activityId?: number | null;
      /** Crea también una actividad para el responsable y la deja ligada al acuerdo. */
      crearActividad?: boolean;
      /** Prioridad de esa actividad (la propone la minuta con IA); Media si no viene. */
      prioridad?: string;
    },
    companyId?: number | null,
    creadoPorId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const reunion = await this.loadMeeting(meetingId, tenantId);

    const tipo = dto.tipo ? parseEnum(dto.tipo, AGREEMENT_KINDS, 'tipo') : 'ACUERDO';
    const descripcion = requireText(dto.descripcion, 'descripción');

    if (agreementRequiresOwner(tipo) && !dto.responsableId) {
      throw new BadRequestException('Un acuerdo necesita responsable; una lección o un riesgo, no');
    }
    if (dto.responsableId) await this.validateAttendees([dto.responsableId], tenantId);
    if (dto.activityId) await this.validateActivity(dto.activityId, tenantId);

    const creado = await this.prisma.meetingAgreement.create({
      data: {
        meetingId,
        tipo,
        descripcion,
        responsableId: dto.responsableId ?? null,
        fechaCompromiso: dto.fechaCompromiso ? parseDate(dto.fechaCompromiso, 'fecha compromiso') : null,
        activityId: dto.activityId ?? null,
        companyId: tenantId,
      },
      include: {
        responsable: USER_BRIEF,
        activity: { select: { id: true, anNumber: true, titulo: true } },
      },
    });

    if (dto.crearActividad && tipo === 'ACUERDO' && creado.responsableId && !creado.activityId && creadoPorId) {
      const r = await this.crearActividadDeAcuerdo(creado, reunion, creadoPorId, tenantId, dto.prioridad);
      if (r.ligado) return this.decorateAgreement(r.ligado);
      if (r.solicitud) return { ...this.decorateAgreement(creado), ...r.solicitud };
      return { ...this.decorateAgreement(creado), avisoActividad: `El acuerdo se guardó, pero no se pudo crear su actividad: ${r.error}` };
    }
    return this.decorateAgreement(creado);
  }

  /** «Crear actividad» en un acuerdo que ya estaba guardado sin ella. */
  async actividadParaAcuerdo(meetingId: number, agreementId: number, companyId: number | null | undefined, creadoPorId: number | null) {
    const tenantId = requireCompanyId(companyId);
    const reunion = await this.loadMeeting(meetingId, tenantId);
    const acuerdo = await this.prisma.meetingAgreement.findFirst({ where: { id: agreementId, meetingId, ...companyWhere(tenantId) } });
    if (!acuerdo) throw new NotFoundException('Acuerdo no encontrado');
    if (acuerdo.tipo !== 'ACUERDO') throw new BadRequestException('Solo un acuerdo se vuelve actividad; una lección o un riesgo, no');
    if (acuerdo.activityId) throw new ConflictException('Este acuerdo ya tiene su actividad');
    if (acuerdo.estado === 'CUMPLIDO' || acuerdo.estado === 'CANCELADO') throw new BadRequestException('Este acuerdo ya se cerró');
    if (!acuerdo.responsableId) throw new BadRequestException('Dile primero a quién le toca');
    if (!creadoPorId) throw new BadRequestException('Usuario inválido');
    const r = await this.crearActividadDeAcuerdo(acuerdo, reunion, creadoPorId, tenantId);
    if (r.solicitud) {
      const conQuien = await this.prisma.meetingAgreement.findUnique({ where: { id: acuerdo.id }, include: { responsable: USER_BRIEF, activity: ACTIVIDAD_BREVE } });
      return { ...this.decorateAgreement(conQuien ?? acuerdo), ...r.solicitud };
    }
    if (!r.ligado) throw new BadRequestException(r.error);
    return this.decorateAgreement(r.ligado);
  }

  /**
   * El acuerdo cae como actividad interna del responsable por el mismo camino que una alta normal
   * (folio, equipo, aviso push). Si falla, el acuerdo ya quedó guardado: se avisa y no se revierte.
   */
  private async crearActividadDeAcuerdo(
    acuerdo: { id: number; descripcion: string; responsableId: number | null; fechaCompromiso: Date | null },
    reunion: ReunionDeAcuerdo,
    creadoPorId: number,
    tenantId: number,
    prioridad?: string,
  ): Promise<{ ligado: any; error: string | null; solicitud?: Solicitud }> {
    if (!this.activities || !acuerdo.responsableId) return { ligado: null, error: 'falta el responsable' };
    try {
      if (acuerdo.responsableId !== creadoPorId) {
        const quien = await this.prisma.user.findUnique({ where: { id: creadoPorId }, select: { roleKey: true, email: true } });
        if (quien && soloSusTareas({ ...quien, isSuperAdmin: isSuperAdminEmail(quien.email) })) {
          return { ligado: null, error: null, solicitud: await this.solicitarActividad(acuerdo, reunion, creadoPorId, tenantId) };
        }
      }
      const dto = actividadDeAcuerdo(acuerdo, reunion, creadoPorId, prioridad);
      const actividad = await this.activities.create(dto as any, tenantId);
      const ligado = await this.prisma.meetingAgreement.update({
        where: { id: acuerdo.id },
        data: { activityId: actividad.id },
        include: { responsable: USER_BRIEF, activity: ACTIVIDAD_BREVE },
      });
      return { ligado, error: null };
    } catch (e) {
      const error = (e as Error)?.message || 'falló al guardarla';
      this.logger.warn(`Acuerdo ${acuerdo.id}: no se creó la actividad: ${error}`);
      return { ligado: null, error };
    }
  }

  /**
   * Lizeth, ventas y finanzas no le agregan tareas a otros (Adam, 28-12-2026): la actividad del acuerdo se le solicita a
   * su superior, una sola vez. Devuelve lo que se le dice a quien la pidió.
   */
  private async solicitarActividad(
    acuerdo: { descripcion: string; responsableId: number | null },
    reunion: ReunionDeAcuerdo,
    deId: number,
    tenantId: number,
  ): Promise<Solicitud> {
    const a = (await leerQuienDaDeAlta(this.prisma, deId, tenantId)).proyectos;
    if (!a || !this.solicitudes) return { avisoActividad: SOLO_TUS_TAREAS, solicitada: false };
    const para = await this.prisma.user.findUnique({ where: { id: Number(acuerdo.responsableId) }, select: { nombre: true } });
    const title = `Crear actividad: ${acuerdo.descripcion.trim()}`.slice(0, 200);
    const yaPedida = await this.prisma.activityPeerRequest.findFirst({
      where: { companyId: tenantId, fromUserId: deId, toUserId: a.id, title, status: 'PENDING' },
      select: { id: true },
    });
    if (yaPedida) return { avisoActividad: `Ya se la solicitaste a ${a.nombre}. Falta que la cree.`, solicitada: true };
    await this.solicitudes.create({ id: deId }, tenantId, {
      toUserId: a.id,
      title,
      description: `Es para ${para?.nombre ?? 'otra persona'}. Se acordó en la reunión «${reunion.titulo}».`,
    });
    return { avisoActividad: `Se la solicitamos a ${a.nombre}, que la crea y la asigna.`, solicitada: true };
  }

  async updateAgreement(
    meetingId: number,
    agreementId: number,
    dto: {
      estado?: AgreementStatus;
      descripcion?: string;
      responsableId?: number | null;
      fechaCompromiso?: string | null;
      activityId?: number | null;
    },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    await this.loadMeeting(meetingId, tenantId);

    const actual = await this.prisma.meetingAgreement.findFirst({
      where: { id: agreementId, meetingId, ...companyWhere(tenantId) },
    });
    if (!actual) throw new NotFoundException('Acuerdo no encontrado');

    const data = await this.buildAgreementUpdate(actual, dto, tenantId);
    const actualizado = await this.prisma.meetingAgreement.update({
      where: { id: agreementId },
      data,
      include: {
        responsable: USER_BRIEF,
        activity: { select: { id: true, anNumber: true, titulo: true } },
      },
    });
    return this.decorateAgreement(actualizado);
  }

  /** Lo que le toca a quien pregunta. Todo el personal ve y mueve lo suyo. */
  async myAgreements(userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('Usuario inválido');
    }

    const acuerdos = await this.prisma.meetingAgreement.findMany({
      where: {
        responsableId: userId,
        estado: { in: OPEN_AGREEMENT_STATUSES },
        ...companyWhere(tenantId),
      },
      include: {
        meeting: { select: { id: true, titulo: true, tipo: true, fecha: true } },
        activity: { select: { id: true, anNumber: true, titulo: true } },
      },
      orderBy: [{ fechaCompromiso: 'asc' }, { createdAt: 'asc' }],
    });

    const decorados = acuerdos.map((a) => this.decorateAgreement(a));
    return {
      total: decorados.length,
      vencidos: decorados.filter((a) => a.vencido).length,
      acuerdos: decorados,
    };
  }

  /**
   * Avanza un acuerdo propio.
   *
   * Separado de `updateAgreement` a propósito: quien no conduce la reunión no
   * debe poder cerrar el acuerdo de otro, sólo el suyo.
   */
  async updateMyAgreement(
    agreementId: number,
    userId: number,
    dto: { estado?: AgreementStatus },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const actual = await this.prisma.meetingAgreement.findFirst({
      where: { id: agreementId, ...companyWhere(tenantId) },
    });
    if (!actual) throw new NotFoundException('Acuerdo no encontrado');
    if (actual.responsableId !== userId) {
      throw new ForbiddenException('Ese acuerdo es responsabilidad de otra persona');
    }

    const data = await this.buildAgreementUpdate(actual, { estado: dto.estado }, tenantId);
    const actualizado = await this.prisma.meetingAgreement.update({
      where: { id: agreementId },
      data,
      include: {
        responsable: USER_BRIEF,
        activity: { select: { id: true, anNumber: true, titulo: true } },
      },
    });
    return this.decorateAgreement(actualizado);
  }

  /** Acuerdos abiertos cuya fecha ya pasó: el tablero de la junta de cierre. */
  async overdueAgreements(companyId?: number | null, viewer?: unknown) {
    const tenantId = requireCompanyId(companyId);
    const hoy = new Date();

    const acuerdos = await this.prisma.meetingAgreement.findMany({
      where: {
        tipo: 'ACUERDO',
        estado: { in: OPEN_AGREEMENT_STATUSES },
        fechaCompromiso: { not: null, lt: hoy },
        ...companyWhere(tenantId),
      },
      include: {
        responsable: USER_BRIEF,
        meeting: { select: { id: true, titulo: true, fecha: true, tipo: true, ...SELECT_VISIBILIDAD } },
        activity: { select: { id: true, anNumber: true, titulo: true } },
      },
      orderBy: { fechaCompromiso: 'asc' },
      take: 200,
    });

    // Solo los acuerdos de juntas que quien pregunta puede ver, como en `lessons` (auditoría 29-11-2026, reuniones 1):
    // antes salían también los de juntas de solo dirección o de otra área.
    const usuarios = await organigrama(this.prisma);
    const visor = visorDe(viewer);
    const decorados = acuerdos
      .filter((a) => !viewer || veReunion(visor, a.meeting, usuarios))
      .map((a) => ({ ...a, meeting: { id: a.meeting.id, titulo: a.meeting.titulo, fecha: a.meeting.fecha } }))
      .map((a) => this.decorateAgreement(a, hoy))
      .filter((a) => a.vencido);
    return { total: decorados.length, acuerdos: decorados };
  }

  /**
   * Lecciones aprendidas, buscables.
   *
   * Antes se decían el viernes y se olvidaban el lunes. Aquí quedan escritas y
   * ligadas —cuando aplica— al servicio del que salieron.
   */
  async lessons(companyId?: number | null, q?: string, viewer?: unknown) {
    const tenantId = requireCompanyId(companyId);
    const texto = q?.trim();

    const lecciones = await this.prisma.meetingAgreement.findMany({
      where: {
        tipo: 'LECCION',
        ...companyWhere(tenantId),
        ...(texto ? { descripcion: { contains: texto, mode: 'insensitive' as const } } : {}),
      },
      include: {
        meeting: { select: { id: true, titulo: true, tipo: true, fecha: true, ...SELECT_VISIBILIDAD } },
        activity: { select: { id: true, anNumber: true, titulo: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    // Solo las lecciones de reuniones que esa persona puede ver (11-11).
    const usuarios = await organigrama(this.prisma);
    const visor = visorDe(viewer);
    return lecciones
      .filter((l) => !viewer || veReunion(visor, l.meeting, usuarios))
      .map((l) => ({ ...l, meeting: { id: l.meeting.id, titulo: l.meeting.titulo, tipo: l.meeting.tipo, fecha: l.meeting.fecha } }));
  }

  /** Lo que de la lista puede ver quien pregunta; sin quien pregunta (procesos internos) va todo. */
  private async soloVisibles<T extends ReunionVisible>(reuniones: T[], viewer?: unknown): Promise<T[]> {
    if (!viewer) return reuniones;
    const usuarios = await organigrama(this.prisma);
    const visor = visorDe(viewer);
    return reuniones.filter((r) => veReunion(visor, r, usuarios));
  }

  /** Que todos existan, sigan activos y sean de la empresa; si no, dice que alguien no. */
  async exigirPersonas(userIds: number[], companyId: number) {
    await this.validateAttendees(userIds, companyId);
  }

  /** «Tu minuta ya está»: a los que estuvieron, menos a quien la aprobó. */
  async avisarMinuta(meetingId: number, companyId: number, actorId: number | null) {
    const r = await this.prisma.operationalMeeting.findFirst({
      where: { id: meetingId, ...companyWhere(companyId) },
      select: { id: true, titulo: true, fecha: true, horaInicio: true, asistentes: { select: { userId: true } } },
    });
    if (r) this.avisar(r, r.asistentes.map((a) => a.userId), actorId, 'Ya está la minuta de tu reunión');
  }

  // ── Interno ───────────────────────────────────────────────────────────

  private async loadMeeting(id: number, companyId: number) {
    const reunion = await this.prisma.operationalMeeting.findFirst({
      where: { id, ...companyWhere(companyId) },
      select: {
        id: true, estado: true, realizadaAt: true, notas: true, titulo: true, fecha: true, horaInicio: true,
        proyecto: { select: { id: true, clientId: true } },
        clientId: true,
        clienteFinal: { select: { nombre: true } },
      },
    });
    if (!reunion) throw new NotFoundException('Reunión no encontrada');
    return reunion;
  }

  /**
   * Sólo entran al acta usuarios activos de la empresa.
   *
   * Sin esto se podía convocar a alguien de otra compañía por id, y la lista de
   * asistencia dejaría de ser prueba de nada.
   */
  private async validateAttendees(userIds: number[], companyId: number): Promise<number[]> {
    const ids = [...new Set(userIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!ids.length) return [];

    // `User` no lleva `companyId`: la pertenencia vive en `UserCompany`, así que
    // el middleware de tenant no puede acotarla y hay que filtrar aquí.
    const encontrados = await this.prisma.user.findMany({
      where: {
        id: { in: ids },
        isActive: true,
        companyMemberships: { some: { companyId } },
      },
      select: { id: true },
    });
    if (encontrados.length !== ids.length) {
      throw new BadRequestException('Alguna persona no existe, está inactiva o es de otra empresa');
    }
    return encontrados.map((u) => u.id);
  }

  private async validateActivity(activityId: number, companyId: number) {
    const actividad = await this.prisma.activity.findFirst({
      where: { id: activityId, ...companyWhere(companyId) },
      select: { id: true },
    });
    if (!actividad) throw new NotFoundException('La actividad no existe en esta empresa');
    return actividad;
  }

  private async buildAgreementUpdate(
    actual: { estado: string; tipo: string; cumplidoAt: Date | null; responsableId: number | null },
    dto: {
      estado?: AgreementStatus;
      descripcion?: string;
      responsableId?: number | null;
      fechaCompromiso?: string | null;
      activityId?: number | null;
    },
    companyId: number,
  ): Promise<Record<string, unknown>> {
    const data: Record<string, unknown> = {};

    if (dto.descripcion !== undefined) data.descripcion = requireText(dto.descripcion, 'descripción');
    if (dto.fechaCompromiso !== undefined) {
      data.fechaCompromiso = dto.fechaCompromiso
        ? parseDate(dto.fechaCompromiso, 'fecha compromiso')
        : null;
    }
    if (dto.activityId !== undefined) {
      if (dto.activityId) await this.validateActivity(dto.activityId, companyId);
      data.activityId = dto.activityId ?? null;
    }
    if (dto.responsableId !== undefined) {
      if (dto.responsableId) await this.validateAttendees([dto.responsableId], companyId);
      if (!dto.responsableId && agreementRequiresOwner(actual.tipo as AgreementKind)) {
        throw new BadRequestException('Un acuerdo no puede quedarse sin responsable');
      }
      data.responsableId = dto.responsableId ?? null;
    }

    if (dto.estado !== undefined) {
      const estado = parseEnum(dto.estado, AGREEMENT_STATUSES, 'estado');
      data.estado = estado;
      // Reabrir limpia la fecha de cumplimiento; volver a cerrar conserva la
      // original, que es la que vale como evidencia.
      data.cumplidoAt = estado === 'CUMPLIDO' ? (actual.cumplidoAt ?? new Date()) : null;
    }

    return data;
  }

  /** El acuerdo con lo que se calcula al leer: si va tarde y si su actividad ya se terminó. */
  decorar<T extends { estado: string; fechaCompromiso: Date | null }>(a: T) {
    return this.decorateAgreement(a);
  }

  private decorateAgreement<T extends { estado: string; fechaCompromiso: Date | null }>(
    agreement: T,
    at: Date = new Date(),
  ): T & { vencido: boolean; diasVencido: number; cumplidoPorActividad: boolean } {
    const hecho = cumplidoPorActividad(agreement as { estado: string; activity?: { estatus?: string | null } | null });
    return {
      ...agreement,
      vencido: !hecho && isOverdue(agreement, at),
      diasVencido: hecho ? 0 : daysOverdue(agreement, at),
      cumplidoPorActividad: hecho,
    };
  }
}

/** Un renglón de la lista de reuniones, tal como lo lee la web. */
export type FilaReunion = Awaited<ReturnType<MeetingsService['list']>>[number];

/** `avisoActividad` también lo enseñan las apps ya instaladas; `solicitada` dice que no es una falla. */
type Solicitud = { avisoActividad: string; solicitada: boolean };

type ReunionDeAcuerdo = {
  titulo: string;
  fecha: Date;
  proyecto?: { id: number; clientId: number | null } | null;
  clientId?: number | null;
  clienteFinal?: { nombre: string } | null;
};

type ReunionConFila = Omit<ReunionVisible, 'asistentes'> &
  CamposFila & {
    asistentes: Array<{ userId: number; user: { id: number; nombre: string; avatarUrl: string | null } }>;
    grabacion: { id: number; estado: string; acuerdosConfirmadosAt: Date | null; repartirAt: Date | null; iniciadaAt: Date } | null;
    llamada: { id: number; origen: string; estado: string; contestadaAt: Date | null; terminadaAt: Date | null } | null;
    _count: { asistentes: number; acuerdos: number };
  };
type CamposFila = {
  id: number;
  titulo: string;
  fecha: Date;
  horaInicio: string | null;
  estado: MeetingStatus;
  tipo: MeetingType;
  notas: string | null;
  videollamada: boolean;
  invitadosExternos: unknown;
  facilitador: { id: number; nombre: string; email: string | null } | null;
} & Parameters<typeof deQueEs>[0];

/** Qué le toca a quien mira en esta reunión. Las rutas lo vuelven a revisar; esto es para no enseñar botones muertos. */
function accesoAReunion(viewer: unknown, r: { facilitadorId: number | null; asistentes: Array<{ userId: number }> }) {
  const visor = visorDe(viewer);
  const direccion = esDireccion(visor);
  const conduce = conduceReuniones(viewer);
  const convocado = r.facilitadorId === visor.id || r.asistentes.some((a) => a.userId === visor.id);
  return {
    /** Editar, grabar, aprobar la minuta, cerrar, cancelar y registrar acuerdos. */
    conducir: conduce,
    /** Volverla videollamada: solo quien la conduce o dirección. */
    videollamada: r.facilitadorId === visor.id || direccion,
    /** Entrar a su videollamada: los convocados y dirección. */
    entrar: convocado || direccion,
  };
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** «hoy», «mañana» o «jueves 17 de diciembre». La fecha de una reunión es un día (medianoche UTC). */
function diaEnPalabras(fecha: Date, hoy: string = workDateKey(new Date())): string {
  const clave = fecha.toISOString().slice(0, 10);
  if (clave === hoy) return 'hoy';
  if (clave === new Date(Date.parse(`${hoy}T00:00:00Z`) + 24 * 3600_000).toISOString().slice(0, 10)) return 'mañana';
  return `${DIAS[fecha.getUTCDay()]} ${fecha.getUTCDate()} de ${MESES[fecha.getUTCMonth()]}`;
}

function parseEnum<T extends readonly string[]>(value: unknown, allowed: T, label: string): T[number] {
  const v = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!(allowed as readonly string[]).includes(v)) {
    throw new BadRequestException(`${label} inválido. Valores: ${allowed.join(', ')}`);
  }
  return v as T[number];
}

function parseDate(value: string, label: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`${label} inválida`);
  return d;
}

/** Guarda la hora como HH:MM; cualquier otra cosa se descarta en vez de mentir. */
function normalizeTime(value?: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function requireText(value: unknown, label: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new BadRequestException(`La ${label} es obligatoria`);
  return text.slice(0, 4000);
}
