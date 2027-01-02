import { normalizarCampos } from './evidence/evidence-fields.helpers.js';
import { esPorEquipo } from './equipos/mantenimiento-por-equipo.js';
import { camposDeRespaldo } from '../ai/evidencia/evidencia-sugerida.js';
import { Injectable, BadRequestException, ForbiddenException, Optional, UnprocessableEntityException } from '@nestjs/common';
import { completarClientesDeServicios, EN_SERVICIOS } from '../servicios/clientes-de-servicios.js';
import { esDeEscritorio, tipoParaGuardar, tipoPorClave, tipoTrasMover } from './tipos-actividad.js';
import { leerSistema } from './sistemas-actividad.js';
import { clienteEsDeServicio } from './cliente-de-servicio.js';
import { lugarDelCliente, porQueNoVa, seccionIndicada, seccionesDelCliente, porQueNoCuadra } from './seccion-del-cliente.js';
import { porQueNoEsSuministro } from './suministro.js';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExpedienteService } from '../common/expediente/expediente.service.js';
import { ReglasNuevasService } from '../common/reglas-nuevas/reglas-nuevas.service.js';
import { FoliosService } from '../common/folios/folios.service.js';
import {
  errorDeChoque,
  errorTrasEscrituraPerdida,
  escribirConGuardia,
  evaluarEdicion,
  separarVersionEsperada,
  type ContextoChoque,
} from '../common/edicion-simultanea/edicion-simultanea.js';

/** Columnas JSON del tiempo estándar: Prisma no acepta `null` en ellas, pide `DbNull` para vaciarlas. */
const CAMPOS_JSON_ESTANDAR = ['unidades', 'destino', 'estandarDesglose'] as const;
type JsonEstandar = Prisma.InputJsonValue | Prisma.NullTypes.DbNull;
type ConJsonNulo<T> = Omit<T, (typeof CAMPOS_JSON_ESTANDAR)[number]> & {
  unidades?: JsonEstandar;
  destino?: JsonEstandar;
  estandarDesglose?: JsonEstandar;
};
function conJsonNulo<T extends object>(datos: T): ConJsonNulo<T> {
  const salida = { ...datos } as Record<string, unknown>;
  for (const k of CAMPOS_JSON_ESTANDAR) if (k in salida && salida[k] === null) salida[k] = Prisma.DbNull;
  return salida as ConJsonNulo<T>;
}
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { puedeBorrarDefinitivo } from '../common/borrado-definitivo.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { CreateActivityDto } from './dto/create-activity.dto.js';
import { UpdateActivityDto } from './dto/update-activity.dto.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { generateTicketReportPdf } from './ticket-report-pdf.js';
import { generateActivitiesReportPdf } from './activities-report-pdf.js';
import { pdfFecha, pdfFechaHora, pdfPeriodo } from '../common/pdf/nexara-pdf-theme.js';
import { assertCompanyAccess, companyWhere, resolveRequiredCompanyId } from '../common/tenant/tenant-scope.js';
import { ACTIVITY_STATUS, isClosedStatus, isFinishedStatus, normalizeActivityStatus, OPEN_ACTIVITY_WHERE } from './activity-status.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { esNoCumplida } from './incumplimiento.js';
import { leerIncumplimientos } from './incumplimiento-lectura.js';
import { esCerrada, normalizarPrioridad, tiemposDto } from './actividad-tiempos.js';
import { leerSesiones, sesionesDe } from './sessions/activity-sessions.service.js';
import { debePreguntarTiempo, finDeSesiones, MINUTOS_MAX_DICHOS, motivoParaNoDecir } from './tiempo-dicho.js';
import { evaluarSemaforo } from './semaforo-actividad.js';
import {
  camposDePeriodo,
  periodoDeActividad,
  periodoDto,
  validarPeriodo,
  type PeriodoValidado,
} from './actividad-periodo.js';
import { MINUTOS_JORNADA_NETOS, minutosNetosDe, validarUnSoloDia } from './actividad-un-solo-dia.js';
import {
  assertCanCancel,
  chainPeopleIds,
  cleanMotivo,
  esRecursosHumanos,
  isCancelledStatus,
  isSuperiorInChain,
  loadActivityChain,
  MOTIVO_MINIMO,
} from './activity-superiors.js';
import { PERMISSIONS } from '../common/permissions.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';
import { isSuperAdminEmail } from '../common/platform-accounts.js';
import { SOLO_TUS_TAREAS } from './asignacion-departamento.js';
import { esAutoasignacion, parametrosCambiados } from './tiempo-entrega.js';
import { TiemposActividadService } from './tiempos-actividad.service.js';
import { normalizarMomento, normalizarMomentos, progresoDeCampos, type Momento } from './evidence/evidence-fields.helpers.js';
import { ChatService } from '../chat/chat.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { avisarSiNoSeDeshizo } from '../deshacer/aviso-diferido.js';
import { esActividadNoProgramada } from './aviso-luis.js';
import { avisoActividadNoProgramada as textoAvisoLuis } from '../chat/avisos-chat.js';
import fs from 'fs/promises';
import path from 'path';
import { workDateRange, workDayStart } from '../common/time/workday.js';
import { PERSONA_ACTIVIDAD } from './persona-actividad.js';
import { cargarCandidatosDeTraslado, esTraslado, proponerDestinoDeTraslado } from './traslado-destino.js';
import { ParametrosService } from '../parametros/parametros.service.js';

/** Cap list endpoints when the client omits limit (mobile dashboard was unbounded). */
const DEFAULT_LIST_TAKE = 200;
/** Tope de los exportes a Excel: la lista de pantalla corta en 200, el Excel no debe cortar sin decirlo. */
export const EXPORT_LIST_TAKE = 5000;

/**
 * Lo que `update` lee de la actividad ANTES de guardar. Sirve para las reglas de edición y para el antes del
 * expediente: el expediente solo compara los campos que vienen en el antes Y en el después, así que todo campo
 * seguido de Activity (`tipos-registro.ts`) tiene que estar aquí o su cambio nunca se registra.
 */
export const SELECT_ACTIVIDAD_ANTES = {
  estatus: true,
  responsableId: true,
  creadoPorId: true,
  anNumber: true,
  titulo: true,
  prioridad: true,
  projectId: true,
  clientId: true,
  companyId: true,
  fechaInicio: true,
  fechaMaxima: true,
  fechaEntregaEsperada: true,
  periodoInicio: true,
  periodoFin: true,
  tiempoEstimadoMin: true,
  tiempoEstandarMin: true,
  estandarDesglose: true,
  estandarCambiadoMotivo: true,
  complejidad: true,
  unidades: true,
  destino: true,
  trasladoMin: true,
  trasladoModo: true,
} as const satisfies Prisma.ActivitySelect;
/** Las llaves de ese select, para comprobar que cubre los campos seguidos. */
export const CAMPOS_LEIDOS_ANTES: readonly string[] = Object.keys(SELECT_ACTIVIDAD_ANTES);

@Injectable()
export class ActivitiesService {
  /**
   * Folio de la actividad con contador (pieza «folios» de Piloto). Lo decide la regla `folios_contador_actividad`:
   * sin ella en el catálogo, apagada o sin `ReglasNuevasService`, el folio sale como siempre (`máximo + 1`).
   */
  private readonly folios: FoliosService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    private readonly domainEvents: DomainEventBusService,
    @Optional() private readonly realtime?: RealtimeGateway,
    @Optional() private readonly tiempos?: TiemposActividadService,
    @Optional() private readonly chat?: ChatService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly expediente?: ExpedienteService,
    /** Regla `edicion_simultanea`. Sin ella, `versionEsperada` no se comprueba. */
    @Optional() private readonly reglasNuevas?: ReglasNuevasService,
    /** `traslados.exigir_destino`. Sin él, un traslado sin dueño se exige (valor de fábrica). */
    @Optional() private readonly parametros?: ParametrosService,
  ) {
    this.folios = new FoliosService(prisma, reglasNuevas);
  }

  // Dummy implementation to avoid controller errors
  toCSV(_data: any[]): string {
    return '';
  }

  importMany(_json: any[]): void {
    throw new Error('importMany no implementado en ActivitiesService');
  }


  private async generateNextAnNumber(companyId: number): Promise<string> {
    const [latestNumericAn] = await this.prisma.$queryRaw<Array<{ anNumber: string }>>`
      SELECT "anNumber"
      FROM "Activity"
      WHERE "companyId" = ${companyId}
        AND "anNumber" ~ '\\d+$'
        -- Incluye filas con deletedAt: el folio es único aunque la actividad
        -- ya no se vea. Si se filtraran, el siguiente alta reutilizaría AN-0001.
      ORDER BY CAST(substring("anNumber" FROM '(\\d+)$') AS INTEGER) DESC
      LIMIT 1
    `;

    if (!latestNumericAn?.anNumber) {
      return 'AN-0001';
    }

    const match = latestNumericAn.anNumber.match(/^(.*?)(\d+)$/);
    if (!match) {
      return 'AN-0001';
    }

    const prefix = match[1] || 'AN-';
    const currentNumber = Number(match[2]);
    const padLength = match[2].length || 4;

    if (Number.isNaN(currentNumber)) {
      return 'AN-0001';
    }

    const next = currentNumber + 1;
    return `${prefix}${String(next).padStart(padLength, '0')}`;
  }

  async getNextAnNumber(companyId?: number | null): Promise<string> {
    const resolvedCompanyId = await resolveRequiredCompanyId(this.prisma, companyId);

    // «AN sugerido» es solo una vista previa: con la regla activa sale del contador SIN reservarlo (no gasta números).
    const vistaPrevia = await this.folios.vistaPreviaSiActiva('ACTIVITY', resolvedCompanyId);
    return vistaPrevia ?? this.generateNextAnNumber(resolvedCompanyId);
  }

  /**
   * Autoasignada o del mismo día: push + chat al supervisor (Luis / dir_operaciones
   * o el managerId del creador). No truena el alta si el aviso falla.
   */
  private async avisarLuisSiNoProgramada(
    activity: {
      id: number;
      anNumber?: string | null;
      titulo?: string | null;
      creadoPorId?: number | null;
      responsableId?: number | null;
      fechaInicio?: Date | string | null;
      periodoInicio?: Date | string | null;
      createdAt?: Date | string | null;
      creador?: { nombre?: string | null } | null;
    },
    companyId: number,
  ) {
    try {
      const { avisar, motivo } = esActividadNoProgramada({
        creadoPorId: activity.creadoPorId,
        responsableId: activity.responsableId,
        fechaInicio: activity.fechaInicio,
        periodoInicio: activity.periodoInicio,
        createdAt: activity.createdAt,
      });
      if (!avisar || !motivo) return;

      const creadorId = Number(activity.creadoPorId);
      const creador = Number.isInteger(creadorId) && creadorId > 0
        ? await this.prisma.user.findUnique({
            where: { id: creadorId },
            select: { id: true, nombre: true, managerId: true },
          })
        : null;

      // Adam (16-11): toda actividad que surge en el momento se le avisa al Supervisor General (Luis);
      // solo si la empresa no tiene uno, va al jefe directo de quien la creó.
      const luis = await this.prisma.user.findFirst({
        where: {
          isActive: true,
          roleKey: 'dir_operaciones',
          companyMemberships: { some: { companyId } },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      const supervisorId = luis?.id ?? creador?.managerId ?? null;
      if (!supervisorId || supervisorId === creadorId) return;

      const nombre = creador?.nombre || activity.creador?.nombre || 'Alguien';
      const aviso = {
        id: activity.id,
        anNumber: activity.anNumber,
        titulo: activity.titulo || 'Actividad',
      };
      const texto = textoAvisoLuis(aviso, nombre, motivo);

      if (this.chat) {
        await this.chat.avisoDirecto(creadorId || null, supervisorId, texto, companyId);
      }
      if (this.notifications) {
        await this.notifications.createNotification({
          userId: supervisorId,
          type: 'ACTIVITY_ASSIGNED',
          category: 'activities',
          title: motivo === 'autoasignada' ? 'Actividad autoasignada' : 'Actividad del día',
          message: `${nombre}: ${activity.titulo || 'Nueva actividad'}`,
          triggerUserId: creadorId || undefined,
          relatedEntityId: activity.id,
          entityType: 'Activity',
          relatedUrl: `/erp/actividades/${activity.id}`,
          priority: 'high',
          companyId,
        });
      }
    } catch {
      /* el alta no depende del aviso */
    }
  }

  /** A quien se le desactivó el perfil no se le asigna nada (su historial se queda). */
  /** La cotización que se liga a una actividad tiene que ser de la misma empresa y estar viva. */
  private async assertCotizacionDeEmpresa(cotizacionId: number | null | undefined, companyId: number | null | undefined) {
    if (cotizacionId == null) return;
    const cot = await this.prisma.cotizacion.findFirst({
      where: { id: cotizacionId, deletedAt: null, ...(companyId != null ? { companyId } : {}) },
      select: { id: true },
    });
    if (!cot) throw new BadRequestException('Esa cotización no existe o es de otra empresa.');
  }

  /**
   * Lizeth, ventas y finanzas «no tienen por qué agregar para otras personas» (Adam, 28-12-2026). Va aquí porque por aquí
   * pasan todas las altas: proyectos, reuniones, Supervisión, atajos y la IA, no solo `POST /activities`.
   */
  private async assertAgregaSoloLoSuyo(creadoPorId: unknown, responsableId: unknown) {
    const quien = Number(creadoPorId);
    if (!Number.isInteger(quien) || quien <= 0 || quien === Number(responsableId)) return;
    const persona = await this.prisma.user.findUnique({ where: { id: quien }, select: { roleKey: true, email: true } });
    if (persona && soloSusTareas({ ...persona, isSuperAdmin: isSuperAdminEmail(persona.email) })) {
      throw new ForbiddenException(SOLO_TUS_TAREAS);
    }
  }

  private async assertResponsableActivo(userId: number | null | undefined) {
    const id = Number(userId);
    if (!Number.isInteger(id) || id <= 0) return;
    const persona = await this.prisma.user.findUnique({
      where: { id },
      select: { isActive: true, nombre: true },
    });
    if (persona && persona.isActive === false) {
      throw new BadRequestException(
        `${persona.nombre || 'Esta persona'} está desactivado; no se le puede asignar trabajo`,
      );
    }
  }

  /**
   * Un traslado sin dueño (Adam, 16-12-2026): el título propone el proyecto («Traslado Tlaxcala») y queda ligado, la
   * persona lo cambia si está mal. Sin un ganador claro se pide, salvo que `traslados.exigir_destino` esté en 0.
   */
  /** Lo que el formulario enseña mientras se escribe el título: a qué proyecto se ligaría el traslado. */
  async propuestaDeTraslado(titulo: string, companyId: number | null, indicaciones?: string | null) {
    const cid = await resolveRequiredCompanyId(this.prisma, companyId);
    const exigir = (this.parametros ? await this.parametros.numero('traslados.exigir_destino', cid) : 1) === 1;
    if (!esTraslado(titulo)) return { esTraslado: false, exigir, propuesta: null };
    return { esTraslado: true, exigir, propuesta: proponerDestinoDeTraslado(titulo, await cargarCandidatosDeTraslado(this.prisma, cid), indicaciones) };
  }

  /** El cliente final existe y es de la empresa. */
  private async assertClienteFinal(clienteFinalId: number, companyId: number) {
    const ok = await this.prisma.clienteFinal.findFirst({ where: { id: clienteFinalId, companyId, archivadoAt: null }, select: { id: true } });
    if (!ok) throw new BadRequestException('Ese cliente no es de tu empresa.');
  }

  /**
   * Actividad del área Comercial: va con cliente final, sin proyecto ni cliente de operación. Si llega el cliente de
   * operación del padrón (así lo manda el selector de la web), se cambia por su cliente final, que se crea la primera vez.
   */
  private async aClienteFinal(
    dto: CreateActivityDto & { clienteFinalId?: number | null },
    companyId: number,
    creadoPorId: number | null,
  ): Promise<CreateActivityDto> {
    if (dto.projectId) throw new BadRequestException('Una actividad comercial no va ligada a un proyecto.');
    if (dto.clienteFinalId) {
      await this.assertClienteFinal(dto.clienteFinalId, companyId);
      return { ...dto, clientId: undefined };
    }
    if (!dto.clientId) return dto;
    const ficha = await this.prisma.salesClient.findFirst({
      where: { companyId, serviceClientId: dto.clientId },
      select: { id: true, name: true },
      orderBy: { id: 'asc' },
    });
    if (!ficha) return dto;
    const ya = await this.prisma.clienteFinal.findFirst({
      where: { companyId, origenSalesClientId: ficha.id, archivadoAt: null },
      select: { id: true },
    });
    const final =
      ya ??
      (await this.prisma.clienteFinal.create({
        data: { companyId, nombre: String(ficha.name ?? '').trim().slice(0, 200) || 'Cliente', origenSalesClientId: ficha.id, createdById: creadoPorId },
        select: { id: true },
      }));
    return { ...dto, clientId: undefined, clienteFinalId: final.id } as CreateActivityDto;
  }

  /**
   * Al editar: si cambia el cliente, la sección o el proyecto, lo nuevo tiene que cuadrar. Lo que ya estaba mal de antes
   * no estorba para corregir otra cosa (título, fecha…).
   */
  private async assertClienteDeLaSeccion(
    actual: { projectId: number | null; clientId: number | null; clienteFinalId?: number | null; tipoClave: string | null; coreKind: string | null; ticketType: string | null; titulo?: string | null; companyId: number },
    despues: Record<string, unknown>,
    dto: Record<string, unknown>,
  ): Promise<void> {
    const clientId = Number(despues.clientId) || null;
    const projectId = Number(despues.projectId) || null;
    const clienteFinalId = Number(despues.clienteFinalId) || null;
    // Antes se podía cambiar el cliente comercial por uno archivado o de otra empresa: nadie lo revisaba al editar.
    if (clienteFinalId && clienteFinalId !== actual.clienteFinalId) await this.assertClienteFinal(clienteFinalId, actual.companyId);
    const cambioLiga =
      projectId !== actual.projectId || clientId !== actual.clientId || clienteFinalId !== (actual.clienteFinalId ?? null) ||
      (dto.tipoClave !== undefined && dto.tipoClave !== actual.tipoClave) || (dto.coreKind !== undefined && dto.coreKind !== actual.coreKind);
    if (cambioLiga) {
      // Si solo la mueven de lugar, su tipo se acomoda al área nueva (`tipoTrasMover`): se revisa el que pidan.
      const noCuadra = porQueNoCuadra({ tipoClave: (dto.tipoClave as string | null | undefined) ?? null, coreKind: dto.coreKind as string | null | undefined, projectId, clientId, clienteFinalId });
      if (noCuadra) throw new BadRequestException(noCuadra);
    }
    // Comercial es solo suministro (Adam, 24-12-2026): ni al ligarla ni cambiándole el título después.
    if (clienteFinalId && !projectId && (cambioLiga || (dto.titulo !== undefined && dto.titulo !== actual.titulo))) {
      const noEsSuministro = porQueNoEsSuministro({
        titulo: despues.titulo as string | null | undefined,
        tipoClave: (dto.tipoClave as string | null | undefined) ?? actual.tipoClave,
        ticketType: despues.ticketType as string | null | undefined,
        ticketTypeCustom: despues.ticketTypeCustom as string | null | undefined,
      });
      if (noEsSuministro) throw new BadRequestException(noEsSuministro);
    }
    if (projectId && (projectId !== actual.projectId || clientId !== actual.clientId)) {
      const proyecto = await this.prisma.operationalProject.findFirst({
        where: { id: projectId, companyId: actual.companyId, deletedAt: null },
        select: { clientId: true },
      });
      if (!proyecto || (dto.clientId && proyecto.clientId !== clientId)) {
        throw new BadRequestException('El proyecto debe ser de este cliente y de tu empresa.');
      }
      // Cambió el proyecto y no dijeron el cliente: es el del proyecto nuevo, no el que tenía.
      despues.clientId = proyecto.clientId;
      return;
    }
    if (!clientId || projectId) return;
    const clase = { coreKind: despues.coreKind as string | null, ticketType: despues.ticketType as string | null };
    const seccion = seccionIndicada({ ...clase, tipoClave: (dto.tipoClave as string | null | undefined) ?? null });
    const antes = seccionIndicada({ coreKind: actual.coreKind, ticketType: actual.ticketType, tipoClave: dto.tipoClave !== undefined ? actual.tipoClave : null });
    if (clientId === actual.clientId && !actual.projectId && seccion === antes) return;
    const secciones = await seccionesDelCliente(this.prisma, clientId, actual.companyId);
    if (!secciones) throw new BadRequestException('Ese cliente no es de tu empresa.');
    const motivo = seccion ? porQueNoVa(seccion, secciones) : null;
    if (motivo) throw new BadRequestException(motivo);
  }

  /** «Servicio» ligado a un proyecto (lo mandan las apps de antes): solo si el cliente del proyecto también está en Servicios. */
  private async assertProyectoConServicio(projectId: number, companyId: number): Promise<void> {
    const proyecto = await this.prisma.operationalProject.findFirst({ where: { id: projectId, companyId, deletedAt: null }, select: { clientId: true } });
    if (!proyecto) throw new BadRequestException('El proyecto debe ser de este cliente y de tu empresa.');
    const secciones = proyecto.clientId ? await seccionesDelCliente(this.prisma, proyecto.clientId, companyId) : null;
    const motivo = secciones ? porQueNoVa('servicios', secciones) : null;
    if (motivo) throw new BadRequestException(motivo);
  }

  /** Dónde queda la actividad por el cliente que trae; rechaza al que no es de su sección. */
  private async lugarDelClienteElegido(
    db: unknown,
    a: { clientId?: number | null; projectId?: number | null; tipoClave?: string | null; coreKind?: string | null; ticketType?: string | null },
    companyId: number,
  ) {
    const secciones = await seccionesDelCliente(db, Number(a.clientId), companyId);
    if (!secciones) throw new BadRequestException('Ese cliente no es de tu empresa.');
    // `projectId: null` escrito tal cual es «no es de un proyecto»; las apps de antes simplemente no lo mandan.
    return lugarDelCliente({ ...a, sinProyecto: a.projectId === null }, secciones);
  }

  private async ligarTraslado(dto: CreateActivityDto, companyId: number): Promise<CreateActivityDto> {
    const propuesta = proponerDestinoDeTraslado(dto.titulo, await cargarCandidatosDeTraslado(this.prisma, companyId), dto.indicaciones);
    if (propuesta?.proyectoId) return { ...dto, projectId: propuesta.proyectoId, clientId: propuesta.clienteId };
    const exigir = this.parametros ? await this.parametros.numero('traslados.exigir_destino', companyId) : 1;
    if (exigir === 1) {
      throw new BadRequestException(
        propuesta
          ? `Este traslado parece de ${propuesta.cliente}: elige cuál de sus proyectos.`
          : '¿De qué proyecto o servicio es este traslado? Elige el proyecto, el cliente de servicio o «De oficina» si es de la oficina, o pon el cliente o el lugar en el título, por ejemplo «Traslado Tlaxcala». Si el cliente todavía no está dado de alta, elige «De oficina» y luego se liga.',
      );
    }
    return propuesta ? { ...dto, clientId: propuesta.clienteId } : dto;
  }

  /**
   * Lo que «Asignar con IA» propuso y una app anterior no sabe mandar: el proyecto de un trabajo que va como tarea (la
   * app quita `projectId`) y el tipo del catálogo si en la tarjeta lo cambiaron a otro que no es de esa área.
   */
  private async conPropuestaDeIa(dto: CreateActivityDto, companyId: number): Promise<CreateActivityDto> {
    // Lo que se da de alta junto con la actividad ya lo resolvió `PropuestaAlCrearService`; aquí no se guarda.
    const { proyectoPropuestoId, proyectoNuevo: _p, proyectoNuevoClienteFinalId: _f, clienteNuevo: _c, ...resto } = dto;
    const tipo = tipoPorClave(resto.tipoClave);
    const otraArea = (tipo?.area === 'proyectos' && resto.coreKind === 'servicio') || (tipo?.area === 'servicios' && (resto.coreKind === 'obra' || resto.coreKind === 'proyecto'));
    if (otraArea) return { ...resto, tipoClave: undefined } as CreateActivityDto;
    if (!proyectoPropuestoId || resto.projectId || !resto.clientId || tipo?.area !== 'proyectos') return resto as CreateActivityDto;
    const proyecto = await this.prisma.operationalProject.findFirst({
      where: { id: proyectoPropuestoId, companyId, clientId: resto.clientId, deletedAt: null, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      select: { id: true },
    });
    return (proyecto ? { ...resto, projectId: proyecto.id } : resto) as CreateActivityDto;
  }

  /** Clientes de Servicios vigentes, listos para `clientId`. `id` es su ficha del padrón, como en `ventas/clientes`. */
  async clientesDeServicio(companyId: number | null): Promise<Array<{ id: number; name: string; serviceClientId: number }>> {
    if (!companyId) return [];
    await completarClientesDeServicios(this.prisma, companyId);
    const filas = await this.prisma.serviceClient.findMany({
      where: { companyId, isActive: true, ...EN_SERVICIOS },
      select: { id: true, name: true, salesClients: { select: { id: true }, orderBy: { id: 'asc' }, take: 1 } },
      orderBy: { name: 'asc' },
      take: 500,
    });
    return filas.map((c) => ({ id: c.salesClients[0]?.id ?? c.id, name: c.name, serviceClientId: c.id }));
  }

  /** Clientes finales vigentes para una actividad comercial; se mandan al crear como `clienteFinalId`. */
  async clientesComerciales(companyId: number | null): Promise<Array<{ clienteFinalId: number; name: string }>> {
    if (!companyId) return [];
    const filas = await this.prisma.clienteFinal.findMany({
      where: { companyId, archivadoAt: null },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
      take: 500,
    });
    return filas.map((c) => ({ clienteFinalId: c.id, name: c.nombre }));
  }

  /**
   * `sinAviso`: quien crea varias de un jalón (formatos) manda un solo aviso al terminar. `aceptada`: la aceptó quien la va
   * a hacer (una solicitud), así que no cuenta como agregarle trabajo a otro.
   */
  async create(dtoRecibido: CreateActivityDto, companyId?: number | null, opciones: { sinAviso?: boolean; tiempoFijoMin?: number; tx?: Prisma.TransactionClient; aceptada?: boolean } = {}) {
    const db = opciones.tx ?? this.prisma;
    if (!opciones.aceptada) await this.assertAgregaSoloLoSuyo(dtoRecibido.creadoPorId, dtoRecibido.responsableId);
    await this.assertResponsableActivo(dtoRecibido.responsableId);
    const resolvedCompanyId = await resolveRequiredCompanyId(this.prisma, companyId);
    await this.assertCotizacionDeEmpresa(dtoRecibido.cotizacionId, resolvedCompanyId);
    dtoRecibido = await this.conPropuestaDeIa(dtoRecibido, resolvedCompanyId);
    // Misma puerta para web, apps y Asignar con IA: una instalación del cliente
    // con proyecto vigente se liga al proyecto, sin adivinar cuál si hay varios.
    if (dtoRecibido.clientId && dtoRecibido.ticketType === 'INSTALACION' && !dtoRecibido.projectId) {
      const vigente = await this.prisma.operationalProject.findFirst({
        where: { companyId: resolvedCompanyId, clientId: dtoRecibido.clientId, deletedAt: null, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
        select: { id: true },
      });
      if (vigente) throw new BadRequestException('¿De qué proyecto es? Liga la instalación a un proyecto vigente del cliente.');
    }
    const { trasladoDe: marcaTraslado, ...sinMarca } = dtoRecibido as CreateActivityDto & { clienteFinalId?: number | null };
    dtoRecibido = sinMarca;
    // «Sistema» (20-12): uno del catálogo u «Otro: texto» de 3 a 60 caracteres; se guarda ya normalizado.
    if (sinMarca.sistema !== undefined) {
      const sistema = leerSistema(sinMarca.sistema);
      if (!sistema.ok) throw new BadRequestException(sistema.error);
      dtoRecibido = { ...sinMarca, sistema: sistema.valor ?? undefined };
    }
    // Auditoría 19-12: lo del área Operativo es interno; un traslado de Operativo no se liga solo a un proyecto o cliente.
    const trasladoDe =
      marcaTraslado ??
      (sinMarca.tipoClave?.startsWith('operativo.') && !sinMarca.projectId && !sinMarca.clientId && !sinMarca.clienteFinalId
        ? 'INTERNO'
        : undefined);
    // Cada sección usa sus clientes (`seccion-del-cliente.ts`): el de otra se rechaza y se dice qué hacer. El de un
    // proyecto queda en su proyecto si solo tiene uno abierto, y el comercial queda con su cliente final.
    // El tipo y aquello a lo que se liga tienen que cuadrar. El traslado genérico del formulario se acomoda solo abajo.
    const trasladoGenerico = esTraslado(sinMarca.titulo) && (!sinMarca.tipoClave || sinMarca.tipoClave === 'proyectos.traslado' || trasladoDe === 'INTERNO');
    if (!trasladoGenerico) {
      const noCuadra = porQueNoCuadra(sinMarca);
      if (noCuadra) throw new BadRequestException(noCuadra);
    }
    if (sinMarca.projectId && sinMarca.coreKind === 'servicio') await this.assertProyectoConServicio(sinMarca.projectId, resolvedCompanyId);
    const lugar =
      sinMarca.clientId && !sinMarca.projectId && trasladoDe !== 'INTERNO'
        ? await this.lugarDelClienteElegido(db, sinMarca, resolvedCompanyId)
        : null;
    // Lo comercial es solo suministro: una instalación o un levantamiento va en Proyectos (Adam, 24-12-2026).
    const quedaComercial =
      lugar?.queda === 'comercial' ||
      sinMarca.tipoClave?.startsWith('comercial.') ||
      (!sinMarca.projectId && (sinMarca.clienteFinalId || (!sinMarca.clientId && !sinMarca.tipoClave && sinMarca.coreKind === 'comercial')));
    const noEsSuministro = quedaComercial ? porQueNoEsSuministro(sinMarca) : null;
    if (noEsSuministro) throw new BadRequestException(noEsSuministro);
    if (lugar?.queda === 'proyecto') {
      dtoRecibido = { ...dtoRecibido, projectId: lugar.projectId };
    } else if (lugar?.queda === 'comercial' || sinMarca.tipoClave?.startsWith('comercial.')) {
      dtoRecibido = await this.aClienteFinal(dtoRecibido, resolvedCompanyId, sinMarca.creadoPorId ?? null);
    } else if (sinMarca.clienteFinalId) {
      await this.assertClienteFinal(sinMarca.clienteFinalId, resolvedCompanyId);
    }
    if (trasladoDe === 'INTERNO') {
      if (sinMarca.projectId || sinMarca.clientId || sinMarca.clienteFinalId) {
        throw new BadRequestException('Un traslado de oficina no lleva proyecto ni cliente.');
      }
    } else if (esTraslado(dtoRecibido.titulo) && !dtoRecibido.projectId && !dtoRecibido.clientId && !(dtoRecibido as { clienteFinalId?: number | null }).clienteFinalId) {
      dtoRecibido = await this.ligarTraslado(dtoRecibido, resolvedCompanyId);
    }
    if (dtoRecibido.projectId) {
      const proyecto = await this.prisma.operationalProject.findFirst({
        where: { id: dtoRecibido.projectId, companyId: resolvedCompanyId, deletedAt: null }, select: { id: true, clientId: true },
      });
      if (!proyecto || (dtoRecibido.clientId && proyecto.clientId !== dtoRecibido.clientId)) {
        throw new BadRequestException('El proyecto debe ser de este cliente y de tu empresa.');
      }
      dtoRecibido = { ...dtoRecibido, clientId: proyecto.clientId };
    }
    // Ninguna sin tiempo ni entrega; en la autoasignación salen del título y no se editan
    // (`tiempo-entrega.ts`). Todas las altas pasan por aquí: web, apps, asistente y servicios.
    const createActivityDto = this.tiempos
      ? ((await this.tiempos.completar(dtoRecibido, resolvedCompanyId, { tiempoFijoMin: opciones.tiempoFijoMin })) as CreateActivityDto)
      : dtoRecibido;
    // Un folio escrito a mano se respeta tal cual; si no, se asigna justo al guardar (abajo).
    const trimmed = createActivityDto.anNumber?.trim();

    const evidencePhotoRequired = Math.min(
      8,
      Math.max(2, Math.round(Number(createActivityDto.evidencePhotoRequired ?? 4)) || 4),
    );
    const {
      evidencePhotoRequired: _drop,
      assignmentCharge: _charge,
      periodoInicio,
      periodoFin,
      camposEvidencia,
      ...rest
    } = createActivityDto as CreateActivityDto & {
      evidencePhotoRequired?: number;
      assignmentCharge?: string;
    };
    // Periodo: la fecha máxima y la entrega pasan a ser el fin de su último día.
    // Desde 20-11 solo se admite un día laboral; el desglose multi-día crea N altas.
    const leido = validarPeriodo(periodoInicio, periodoFin);
    if (leido.error) throw new BadRequestException(leido.error);
    // La jornada de quien la hace: a la cuadrilla (8 a 17) se le rechazaban las 8 h que sí trabaja.
    const minutosPlan = (createActivityDto as { tiempoEstimadoMin?: number | null }).tiempoEstimadoMin ?? null;
    const jornadaMin =
      minutosPlan && minutosPlan > MINUTOS_JORNADA_NETOS && this.tiempos?.jornada
        ? minutosNetosDe(await this.tiempos.jornada(createActivityDto.responsableId))
        : null;
    const unDia = validarUnSoloDia({
      jornadaMin,
      periodoInicio,
      periodoFin,
      fechaInicio: rest.fechaInicio,
      fechaMaxima: (createActivityDto as { fechaMaxima?: unknown }).fechaMaxima,
      fechaEntregaEsperada: (createActivityDto as { fechaEntregaEsperada?: unknown }).fechaEntregaEsperada,
      tiempoEstimadoMin: (createActivityDto as { tiempoEstimadoMin?: number | null }).tiempoEstimadoMin ?? null,
    });
    if (!unDia.ok) {
      throw new UnprocessableEntityException(unDia.codigo ? { message: unDia.error, code: unDia.codigo } : unDia.error);
    }
    const conPeriodo = leido.periodo ? camposDePeriodo(leido.periodo, rest.fechaInicio ?? null) : {};

    // ¿El cliente de operación es de Servicios? Decide el área (Servicios o Proyectos) del tipo que se guarda.
    const clienteDeServicio =
      createActivityDto.clientId && !createActivityDto.projectId
        ? await clienteEsDeServicio(db, createActivityDto.clientId, resolvedCompanyId)
        : null;
    const crearActividad = (anNumber: string) =>
      db.activity.create({
        data: {
          ...conJsonNulo(rest),
          ...conPeriodo,
          anNumber,
          companyId: resolvedCompanyId,
          evidencePhotoRequired,
          // Prioridad siempre en ALTA | MEDIA | BAJA (los textos viejos se traducen).
          prioridad:
            createActivityDto.prioridad == null || String(createActivityDto.prioridad).trim() === ''
              ? null
              : normalizarPrioridad(createActivityDto.prioridad),
          coreKind: createActivityDto.coreKind?.trim() || null,
          // Solo claves del catálogo; una desconocida (app más nueva o vieja) no rompe el alta.
          // Sin tipo (Asignar con IA, apps viejas, otros altas) se deduce del resto: toda actividad nueva queda en su área.
          tipoClave: tipoParaGuardar({
            tipoClave: createActivityDto.tipoClave,
            coreKind: createActivityDto.coreKind,
            ticketType: createActivityDto.ticketType ?? null,
            ticketTypeCustom: createActivityDto.ticketTypeCustom ?? null,
            titulo: createActivityDto.titulo,
            projectId: createActivityDto.projectId ?? null,
            clientId: createActivityDto.clientId ?? null,
            clienteDeServicio,
            clienteFinalId: (createActivityDto as { clienteFinalId?: number | null }).clienteFinalId ?? null,
          }).clave,
          assignmentCharge: (() => {
            const c = createActivityDto.assignmentCharge?.trim().toLowerCase();
            return c === 'ejecucion' || c === 'despacho' ? c : null;
          })(),
        },
        include: { responsable: { select: { nombre: true, id: true, avatarUrl: true } }, creador: { select: { nombre: true, avatarUrl: true } } },
      });
    // Folio: «máximo + 1» como siempre; con la regla `folios_contador_actividad` en aprendizaje solo se compara contra
    // el contador, y activa se usa el contador (atómico; dentro de la transacción del llamador si la hay).
    const activity = trimmed
      ? await crearActividad(trimmed)
      : await this.folios.conFolio(
          'ACTIVITY',
          resolvedCompanyId,
          { viejo: () => this.generateNextAnNumber(resolvedCompanyId), tx: opciones.tx },
          crearActividad,
        );

    // Responsable = LEAD en equipo (+ su evidencia personal si la ejecuta él)
    await db.activityAssignee.upsert({
      where: { activityId_userId: { activityId: activity.id, userId: activity.responsableId } },
      create: {
        activityId: activity.id,
        userId: activity.responsableId,
        rol: 'LEAD',
        companyId: resolvedCompanyId,
        asignadoPorId: activity.creadoPorId,
      },
      update: { retiradoAt: null, rol: 'LEAD' },
    });
    // En despacho el responsable solo reparte: la evidencia la sube quien la ejecuta.
    if (activity.assignmentCharge !== 'despacho') {
      await db.activityEvidence.upsert({
        where: { activityId_userId: { activityId: activity.id, userId: activity.responsableId } },
        create: {
          activityId: activity.id,
          userId: activity.responsableId,
          companyId: resolvedCompanyId,
          status: 'ENTRY_PHOTO',
        },
        update: {},
      });
    }

    // Evidencia por campos (Adam, 21-12-2026): lo que la IA propuso a partir del título y la descripción, ya revisado
    // por quien crea la actividad («Foto de inicio del curso», «Primeras 2 horas»…). Sin campos, flujo de fotos libres.
    // El alta no dice nada de campos (apps ya instaladas que guardaron antes de recibir la respuesta) y la IA ya leyó
    // ese mismo texto: se usan los que propuso (`camposDeRespaldo`). Una lista vacía es «sin campos» a propósito.
    // Mantenimiento e inventario no: sus fotos salen de la lista de equipos.
    const propios = normalizarCampos(camposEvidencia);
    const campos = camposEvidencia != null || esPorEquipo(activity.tipoClave)
      ? propios
      : normalizarCampos(camposDeRespaldo(resolvedCompanyId, activity));
    if (campos.length) {
      await db.activityEvidenceField.createMany({
        data: campos.map((c) => ({
          activityId: activity.id,
          companyId: resolvedCompanyId,
          nombre: c.nombre,
          momentos: c.momentos,
          notas: c.notas,
          orden: c.orden,
        })),
        skipDuplicates: true,
      });
    }

    // Las notificaciones y eventos se publican después del commit del llamador.
    if (opciones.tx) return activity;
    await this.publicarActividadCreada(activity, resolvedCompanyId, opciones.sinAviso);
    return activity;
  }

  async publicarActividadCreada(activity: { id: number; responsableId: number; creadoPorId: number; titulo: string; estatus: string; anNumber: string; responsable?: { id: number; nombre: string } | null; creador?: { nombre: string } | null }, resolvedCompanyId: number, sinAviso = false) {
    // Los avisos a otras personas salen pasado el plazo de «Deshacer» y solo si no se deshizo
    // (`deshacer/aviso-diferido.ts`): quien recibe no se entera de una asignación que no fue.
    if (!sinAviso) {
      await avisarSiNoSeDeshizo(
        `actividad ${activity.id}`,
        async () =>
          Boolean(
            await this.prisma.activity.findFirst({ where: { id: activity.id, deletedAt: null }, select: { id: true } }),
          ),
        async () => {
          if (activity.responsableId && activity.responsable) {
            await this.notificationHierarchy.notifyActivityAssigned(
              activity.responsableId,
              activity.id,
              // El aviso nombra la actividad por su título, no por el folio.
              activity.titulo || 'Nueva actividad',
              activity.creador?.nombre || 'Sistema',
              activity.creadoPorId,
            );
          }
          void this.avisarLuisSiNoProgramada(activity, resolvedCompanyId);
        },
      );
    }

    this.domainEvents.publishEntityLifecycle('created', {
      entityType: 'ACTIVITY',
      entityId: activity.id,
      companyId: resolvedCompanyId,
      userId: activity.responsableId ?? undefined,
      payload: {
        estatus: activity.estatus,
        anNumber: activity.anNumber,
        titulo: activity.titulo,
        responsableId: activity.responsableId,
      },
    });

  }

  async findAll(query?: PaginationQueryDto, companyId?: number | null, autores?: number[] | null, take = DEFAULT_LIST_TAKE) {
    const where: any = { deletedAt: null, ...companyWhere(companyId ?? null) };
    if (query?.search) {
      where.OR = [
        { titulo: { contains: query.search, mode: 'insensitive' } },
        { anNumber: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const include = {
      creador: PERSONA_ACTIVIDAD,
      responsable: PERSONA_ACTIVIDAD,
      client: true,
      project: { select: { id: true, title: true } },
      serviceSheet: true,
      activityEvidences: {
        ...evidenciasDe(autores),
        include: {
          reviewedBy: {
            select: {
              id: true,
              nombre: true,
              avatarUrl: true,
            },
          },
        },
      },
    };
    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma['activity'].findMany({ where, include, skip: query.skip, take: query.take, orderBy: { fechaAsignacion: 'desc' } }),
        this.prisma['activity'].count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }
    return this.recientesYAbiertas(where, include, take);
  }

  async findAllDetailed() {
    return this.prisma['activity'].findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        estatus: true,
        prioridad: true,
        ticketType: true,
        fechaAsignacion: true,
        fechaInicio: true,
        fechaFinalizacion: true,
        branchName: true,
        branchCity: true,
        branchState: true,
        client: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
          },
        },
        responsable: {
          select: {
            nombre: true,
            avatarUrl: true,
          },
        },
        evidencias: {
          select: {
            id: true,
            archivoUrl: true,
            tipoEvidencia: true,
            calificacionEficiencia: true,
            latitud: true,
            longitud: true,
          },
        },
        serviceSheet: {
          select: {
            pdfUrl: true,
          },
        },
        clientFeedback: {
          select: {
            rating: true,
            wasOnTime: true,
            wasFriendly: true,
            wasSolved: true,
            comments: true,
            createdAt: true,
          },
        },
      },
      orderBy: { fechaAsignacion: 'desc' },
    });
  }

  async findByDepartment(departmentId: number) {
    // Busca actividades donde el responsable es de ese departamento
    return this.prisma['activity'].findMany({
      where: { deletedAt: null, responsable: { departmentId } },
      include: {
        creador: PERSONA_ACTIVIDAD,
        responsable: PERSONA_ACTIVIDAD,
        client: true,
        serviceSheet: true,
        activityEvidences: {
          include: {
            reviewedBy: {
              select: {
                id: true,
                nombre: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });
  }

  /**
   * Las más recientes y, si no cupieron todas, también las que siguen abiertas: con el tope solo, una actividad de hace
   * semanas todavía viva dejaba de salir en la lista y no se podía elegir para un viático.
   */
  private async recientesYAbiertas<I extends Prisma.ActivityInclude>(
    where: Prisma.ActivityWhereInput,
    include: I,
    take: number,
  ): Promise<Array<Prisma.ActivityGetPayload<{ include: I }>>> {
    const recientes = await this.prisma.activity.findMany({ where, include, orderBy: { fechaAsignacion: 'desc' }, take });
    if (recientes.length < take) return recientes as never;
    const abiertas = await this.prisma.activity.findMany({
      where: { AND: [where, { id: { notIn: recientes.map((a) => a.id) } }, OPEN_ACTIVITY_WHERE] },
      include,
      orderBy: { fechaAsignacion: 'desc' },
      take: 500,
    });
    return [...recientes, ...abiertas] as never;
  }

  async findByResponsible(userId: number, companyId?: number | null, autores?: number[] | null, take = DEFAULT_LIST_TAKE) {
    return this.recientesYAbiertas(
      { responsableId: userId, deletedAt: null, ...companyWhere(companyId ?? null) },
      {
        creador: PERSONA_ACTIVIDAD,
        responsable: PERSONA_ACTIVIDAD,
        client: true,
        serviceSheet: true,
        activityEvidences: {
          ...evidenciasDe(autores),
          include: {
            reviewedBy: {
              select: {
                id: true,
                nombre: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
      take,
    );
  }

  async findByAllowedUsers(userIds: number[], companyId?: number | null, autores?: number[] | null, take = DEFAULT_LIST_TAKE) {
    // Actividades cuyo responsable está en la lista (p. ej. alcance de consola para admin)
    if (!userIds || userIds.length === 0) return [];
    return this.recientesYAbiertas(
      { responsableId: { in: userIds }, deletedAt: null, ...companyWhere(companyId ?? null) },
      {
        creador: PERSONA_ACTIVIDAD,
        responsable: PERSONA_ACTIVIDAD,
        client: true,
        project: { select: { id: true, title: true } },
        serviceSheet: true,
        activityEvidences: {
          ...evidenciasDe(autores),
          include: {
            reviewedBy: {
              select: {
                id: true,
                nombre: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
      take,
    );
  }

  /** CEO / plataforma: company-wide. Managers: árbol managerId (subtree). */
  async findAllScoped(
    viewer: { id: number; roleKey?: string | null; email?: string | null; isSuperAdmin?: boolean },
    companyId?: number | null,
    query?: PaginationQueryDto,
    autores?: number[] | null,
  ) {
    if (this.isCompanyWideViewer(viewer)) {
      return this.findAll(query, companyId, autores);
    }
    const ids = await this.getSubtreeUserIds(viewer.id, companyId);
    return this.findByAllowedUsers(ids, companyId, autores);
  }

  private isCompanyWideViewer(viewer: {
    roleKey?: string | null;
    email?: string | null;
    isSuperAdmin?: boolean;
  }): boolean {
    if (viewer.isSuperAdmin) return true;
    if (viewer.roleKey === 'ceo') return true;
    const email = (viewer.email || '').toLowerCase();
    return email === 'gerencia@nexara.com.mx' || email === 'developer@nexara.com.mx';
  }

  private async getSubtreeUserIds(
    rootId: number,
    companyId?: number | null,
  ): Promise<number[]> {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        ...(companyId != null
          ? { companyMemberships: { some: { companyId } } }
          : {}),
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
    return Array.from(out);
  }

  async findOne(id: number, companyId?: number | null, autores?: number[] | null) {
    const activity = await this.prisma['activity'].findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId ?? null) },
      include: {
        creador: PERSONA_ACTIVIDAD,
        responsable: PERSONA_ACTIVIDAD,
        client: {
          include: {
            salesClients: { select: { id: true, name: true }, take: 1, orderBy: { id: 'asc' } },
          },
        },
        project: { select: { id: true, title: true, cotizacion: { select: { id: true, quoteNumber: true } } } },
        projectMilestone: { select: { id: true, name: true } },
        serviceSheet: true,
        // Actividad comercial: su cotización, para abrirla desde el detalle.
        cotizacion: { select: { id: true, quoteNumber: true, status: true, total: true, segmento: true } },
        cancelledBy: { select: { id: true, nombre: true, avatarUrl: true } },
        evidencias: { orderBy: { subidoEn: 'desc' } },
        assignees: {
          where: { retiradoAt: null },
          include: { user: { select: { id: true, nombre: true, email: true, avatarUrl: true } } },
        },
        acsEnteredByUser: { select: { id: true, nombre: true, avatarUrl: true } },
        inventorySnapshot: {
          include: {
            items: { orderBy: [{ groupName: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }] },
          },
        },
        activityEvidences: {
          ...evidenciasDe(autores),
          include: {
            reviewedBy: {
              select: {
                id: true,
                nombre: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });
    assertCompanyAccess(activity, companyId, 'Actividad');
    if (!activity) return activity;

    // Contrato del 18-09: el detalle trae lo mismo que «Mis actividades» por persona
    // (aceptación, semáforo y tiempo planeado vs real), sin quitar nada de lo que ya mandaba.
    const ahora = new Date();
    type FilaEquipo = (typeof activity.assignees)[number];
    // Sesiones de trabajo: de ellas sale el tiempo real y si cada quien está «en pausa».
    const sesiones = await leerSesiones(this.prisma, {
      userIds: (activity.assignees ?? []).map((a: FilaEquipo) => a.userId),
      activityIds: [activity.id],
      companyId: activity.companyId,
    });
    const equipo = (activity.assignees ?? []).map((a: FilaEquipo) => ({
      ...a,
      ...tiemposDto(a, activity, ahora, sesionesDe(sesiones, a.userId, activity.id)),
    }));
    const propia = equipo.find((a) => a.userId === activity.responsableId) ?? equipo[0] ?? null;
    // El último incumplimiento: vigente si está «No cumplida», historial si ya se reprogramó.
    const [incumplimiento] = await leerIncumplimientos(this.prisma, activity.id, activity.companyId, 1);
    const dicho = await this.prisma.actividadTiempoDicho.findFirst({
      where: { activityId: activity.id, companyId: activity.companyId },
      select: { minutos: true },
    });
    const mias = activity.responsableId ? sesionesDe(sesiones, activity.responsableId, activity.id) : [];
    return {
      ...activity,
      prioridad: activity.prioridad == null ? null : normalizarPrioridad(activity.prioridad),
      assignees: equipo,
      incumplimiento: incumplimiento ?? null,
      /** Resumen de la actividad: el del responsable, o el del primero del equipo. */
      semaforo: propia?.semaforo ?? null,
      minutosAtraso: propia?.minutosAtraso ?? null,
      minutosParaVencer: propia?.minutosParaVencer ?? null,
      motivoSemaforo: propia?.motivoSemaforo ?? null,
      minutosPlan: propia?.minutosPlan ?? null,
      minutosReales: propia?.minutosReales ?? null,
      excedida: Boolean(propia?.excedida),
      /** Cuánto dijo quien la ejecutó que tomó de verdad; null si no ha dicho. */
      tiempoDichoMin: dicho?.minutos ?? null,
      /** Se le pregunta a quien la ejecutó (la pantalla compara con su usuario). */
      preguntarTiempo: debePreguntarTiempo({
        estatus: activity.estatus,
        periodoInicio: activity.periodoInicio,
        periodoFin: activity.periodoFin,
        terminadaEn: activity.fechaFinalizacion ?? finDeSesiones(mias),
        ahora,
        dichoMin: dicho?.minutos ?? null,
        relojMin: propia?.minutosReales ?? null,
        planMin: propia?.minutosPlan ?? null,
      }),
      /** «Día 3 de 10 · termina vie 25 sep»; null si es de un solo momento. */
      periodo: periodoDto(activity, ahora, esCerrada(activity.estatus)),
      /** Se hace en escritorio: no lleva llegada al sitio ni fotos de entrada y salida. */
      deEscritorio: esDeEscritorio(activity),
    };
  }

  /** Cuánto tomó de verdad, dicho por quien la ejecutó. Enseña a los tiempos; no toca reloj, KPI ni nómina. */
  async decirTiempo(id: number, minutosRaw: unknown, actor: { id: number } | undefined, companyId?: number | null) {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const minutos = Math.round(Number(minutosRaw));
    if (!Number.isFinite(minutos) || minutos < 1 || minutos > MINUTOS_MAX_DICHOS) {
      throw new BadRequestException('Escribe cuánto tomó, en minutos');
    }
    const a = await this.prisma.activity.findFirst({
      where: { id, ...companyWhere(companyId ?? null), deletedAt: null },
      select: { id: true, companyId: true, responsableId: true, estatus: true, periodoInicio: true, periodoFin: true, fechaFinalizacion: true },
    });
    assertCompanyAccess(a, companyId, 'Actividad');
    if (a.responsableId !== actor.id) throw new ForbiddenException('Solo quien la ejecutó puede decir cuánto tomó');
    const sesiones = await leerSesiones(this.prisma, { userIds: [actor.id], activityIds: [id], companyId: a.companyId });
    const mias = sesionesDe(sesiones, actor.id, id);
    const motivo = motivoParaNoDecir({
      estatus: a.estatus,
      periodoInicio: a.periodoInicio,
      periodoFin: a.periodoFin,
      terminadaEn: a.fechaFinalizacion ?? finDeSesiones(mias),
      ahora: new Date(),
    });
    if (motivo) throw new BadRequestException(motivo);
    const relojMin = Math.round(mias.reduce((suma, s) => (s.endedAt ? suma + (s.endedAt.getTime() - s.startedAt.getTime()) / 60_000 : suma), 0));
    const ya = await this.prisma.actividadTiempoDicho.findFirst({ where: { activityId: id, companyId: a.companyId }, select: { id: true } });
    if (ya) await this.prisma.actividadTiempoDicho.update({ where: { id: ya.id }, data: { minutos, relojMin, userId: actor.id } });
    else await this.prisma.actividadTiempoDicho.create({ data: { companyId: a.companyId, activityId: id, userId: actor.id, minutos, relojMin } });
    return { tiempoDichoMin: minutos, preguntarTiempo: false };
  }

  /** KPIs para la bandeja de actividades (OPS dashboard). */
  async getSummary(companyId?: number | null) {
    const scope = companyWhere(companyId ?? null);
    const now = new Date();
    const rows = await this.prisma.activity.findMany({
      where: { ...scope, deletedAt: null },
      select: {
        estatus: true,
        fechaInicio: true,
        fechaMaxima: true,
        fechaEntregaEsperada: true,
        periodoInicio: true,
        periodoFin: true,
      },
    });

    const closed = new Set(['Finalizada', 'Finalizado', 'COMPLETADA', 'Cancelada', 'CANCELADA', 'Rechazada']);
    const inProgress = new Set(['En Proceso', 'EN_PROCESO', 'Por Validar', 'POR_VALIDAR']);

    let abiertas = 0;
    let noCumplidas = 0;
    let enProceso = 0;
    let completadas = 0;
    let vencidas = 0;

    for (const row of rows) {
      const status = String(row.estatus ?? '');
      const isClosed = closed.has(status);
      const isProgress = inProgress.has(status);

      // Cerrada, pero como falla: ni completada ni abierta.
      if (esNoCumplida(status)) {
        noCumplidas += 1;
      } else if (isClosed) {
        completadas += 1;
      } else if (isProgress) {
        enProceso += 1;
      } else {
        abiertas += 1;
      }

      if (evaluarSemaforo({ ...row, ahora: now }).semaforo === 'rojo') {
        vencidas += 1;
      }
    }

    return {
      abiertas,
      enProceso,
      completadas,
      noCumplidas,
      vencidas,
      total: rows.length,
    };
  }

  /** Tablero de despacho — columnas por estatus + carga por técnico. */
  async getDispatchBoard(companyId?: number | null, allowedUserIds?: number[]) {
    const scope = companyWhere(companyId ?? null);
    const where: Record<string, unknown> = { ...scope, deletedAt: null };
    if (allowedUserIds?.length) {
      where.responsableId = { in: allowedUserIds };
    }

    // El día es el de la empresa: con el reloj del servidor (hora universal) «hoy» empezaba a
    // las 6 de la tarde, y lo terminado en la mañana ya no contaba como de hoy.
    const now = new Date();
    const startOfToday = workDayStart(now);

    const closed = new Set(['Finalizada', 'Finalizado', 'COMPLETADA', 'Cancelada', 'CANCELADA', 'Rechazada', 'No cumplida']);
    const inProgress = new Set(['En Proceso', 'EN_PROCESO', 'EN_CURSO']);
    const porValidar = new Set(['Por Validar', 'POR_VALIDAR']);

    const rows = await this.prisma.activity.findMany({
      where,
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        estatus: true,
        prioridad: true,
        fechaAsignacion: true,
        fechaInicio: true,
        fechaEntregaEsperada: true,
        fechaMaxima: true,
        periodoInicio: true,
        periodoFin: true,
        fechaFinalizacion: true,
        branchName: true,
        branchCity: true,
        responsable: { select: { id: true, nombre: true, avatarUrl: true } },
        client: { select: { id: true, name: true } },
      },
      orderBy: [{ prioridad: 'desc' }, { fechaAsignacion: 'asc' }],
      take: 500,
    });

    type DispatchCard = {
      id: number;
      anNumber: string;
      titulo: string;
      estatus: string;
      prioridad: string | null;
      branchName: string | null;
      branchCity: string | null;
      fechaEntregaEsperada: string | null;
      overdue: boolean;
      responsable: { id: number; nombre: string } | null;
      client: { id: number; name: string } | null;
    };

    const columns: Record<string, DispatchCard[]> = {
      pendiente: [],
      en_curso: [],
      por_validar: [],
      completadas_hoy: [],
    };

    const techMap = new Map<
      number,
      { id: number; nombre: string; activas: number; enCurso: number; completadasHoy: number }
    >();

    for (const row of rows) {
      const status = String(row.estatus ?? '');
      const isClosed = closed.has(status);
      const overdue = evaluarSemaforo({ ...row, estatus: status, ahora: now }).semaforo === 'rojo';

      const card: DispatchCard = {
        id: row.id,
        anNumber: row.anNumber,
        titulo: row.titulo,
        estatus: status,
        prioridad: row.prioridad,
        branchName: row.branchName,
        branchCity: row.branchCity,
        fechaEntregaEsperada: row.fechaEntregaEsperada?.toISOString() ?? null,
        overdue,
        responsable: row.responsable,
        client: row.client,
      };

      if (isClosed) {
        if (row.fechaFinalizacion && row.fechaFinalizacion >= startOfToday) {
          columns.completadas_hoy.push(card);
        }
      } else if (porValidar.has(status)) {
        columns.por_validar.push(card);
      } else if (inProgress.has(status)) {
        columns.en_curso.push(card);
      } else {
        columns.pendiente.push(card);
      }

      const tech = row.responsable;
      if (!tech) continue;
      const cur = techMap.get(tech.id) ?? {
        id: tech.id,
        nombre: tech.nombre,
        activas: 0,
        enCurso: 0,
        completadasHoy: 0,
      };
      if (!isClosed) {
        cur.activas += 1;
        if (inProgress.has(status) || porValidar.has(status)) cur.enCurso += 1;
      } else if (row.fechaFinalizacion && row.fechaFinalizacion >= startOfToday) {
        cur.completadasHoy += 1;
      }
      techMap.set(tech.id, cur);
    }

    const fieldRoleKeys = ['ing_campo', 'ing_soporte', 'coord_operaciones', 'senior_engineer'];
    const tenantId = companyId != null && Number(companyId) > 0 ? Number(companyId) : null;
    const assignableUsers = tenantId
      ? await this.prisma.user.findMany({
          where: {
            isActive: true,
            companyMemberships: { some: { companyId: tenantId } },
            OR: [
              { roleKey: { in: fieldRoleKeys } },
              { role: { nombre: { contains: 'Campo', mode: 'insensitive' } } },
              { role: { nombre: { contains: 'Soporte', mode: 'insensitive' } } },
            ],
          },
          select: { id: true, nombre: true },
          orderBy: { nombre: 'asc' },
          take: 120,
        })
      : [];

    return {
      columns,
      technicians: Array.from(techMap.values()).sort((a, b) => b.activas - a.activas),
      assignableUsers,
      generatedAt: now.toISOString(),
    };
  }

  async generateTicketReport(activityId: number, companyId?: number | null) {
    const activity = await this.prisma['activity'].findFirst({
      where: { id: activityId, ...companyWhere(companyId ?? null) },
      include: {
        client: true,
        responsable: PERSONA_ACTIVIDAD,
        serviceSheet: true,
        evidencias: true,
        activityEvidences: {
          include: {
            reviewedBy: {
              select: {
                id: true,
                nombre: true,
                avatarUrl: true,
              },
            },
          },
        },
        inventorySnapshot: {
          include: {
            items: {
              orderBy: [{ groupName: 'asc' }, { sortOrder: 'asc' }, { id: 'asc' }],
            },
          },
        },
      },
    });
    assertCompanyAccess(activity, companyId, 'Actividad');

    const normalizeReportUploadUrl = (value?: string | null) => {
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

      if (!normalized) return '';
      return `/uploads/${normalized}`.replace(/\/uploads\/+/, '/uploads/');
    };

    const flowEvidence =
      activity.activityEvidences?.find((e: { userId: number }) => e.userId === activity.responsableId) ??
      activity.activityEvidences?.[0];
    const flowItems = [
      flowEvidence?.entryPhotoUrl
        ? {
            archivoUrl: normalizeReportUploadUrl(flowEvidence.entryPhotoUrl),
            tipoEvidencia: 'Foto llegada',
            latitud: flowEvidence.entryLatitude == null ? null : Number(flowEvidence.entryLatitude),
            longitud: flowEvidence.entryLongitude == null ? null : Number(flowEvidence.entryLongitude),
          }
        : null,
      ...((flowEvidence?.evidencePhotos || []).map((url, index) => ({
        archivoUrl: normalizeReportUploadUrl(url),
        tipoEvidencia: `Evidencia ${index + 1}`,
        latitud: null,
        longitud: null,
      }))),
      flowEvidence?.serviceSheetPdfUrl
        ? {
            archivoUrl: normalizeReportUploadUrl(flowEvidence.serviceSheetPdfUrl),
            tipoEvidencia: 'PDF hoja de servicio',
            latitud: null,
            longitud: null,
          }
        : null,
      flowEvidence?.exitPhotoUrl
        ? {
            archivoUrl: normalizeReportUploadUrl(flowEvidence.exitPhotoUrl),
            tipoEvidencia: 'Foto salida',
            latitud: flowEvidence.exitLatitude == null ? null : Number(flowEvidence.exitLatitude),
            longitud: flowEvidence.exitLongitude == null ? null : Number(flowEvidence.exitLongitude),
          }
        : null,
    ].filter((item): item is { archivoUrl: string; tipoEvidencia: string; latitud: number | null; longitud: number | null } => {
      return Boolean(item && item.archivoUrl);
    });

    const legacyItems = (activity.evidencias || []).map((evidence) => ({
      archivoUrl: normalizeReportUploadUrl(evidence.archivoUrl),
      tipoEvidencia: evidence.tipoEvidencia,
      latitud: evidence.latitud === null || evidence.latitud === undefined ? null : Number(evidence.latitud),
      longitud: evidence.longitud === null || evidence.longitud === undefined ? null : Number(evidence.longitud),
    })).filter((item) => Boolean(item.archivoUrl));

    const dedupeEvidences = (
      items: Array<{ archivoUrl: string; tipoEvidencia: string; latitud: number | null; longitud: number | null }>,
    ) => {
      const seen = new Set<string>();
      return items.filter((item) => {
        const key = item.archivoUrl.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };

    const mergedEvidences = dedupeEvidences([...flowItems, ...legacyItems]);

    const serviceSheetData = flowEvidence?.serviceSheetData && typeof flowEvidence.serviceSheetData === 'object'
      ? flowEvidence.serviceSheetData as Record<string, any>
      : null;

    const pdf = await generateTicketReportPdf({
      anNumber: activity.anNumber,
      titulo: activity.titulo,
      estatus: activity.estatus,
      clientName: activity.client?.name,
      clientLogoUrl: activity.client?.logoUrl,
      branchName: activity.branchName,
      branchNumber: activity.branchNumber,
      branchCity: activity.branchCity,
      branchState: activity.branchState,
      branchAddress: activity.branchAddress,
      workType: activity.workType,
      ticketType: activity.ticketType,
      prioridad: activity.prioridad,
      dueAt: activity.fechaEntregaEsperada,
      startedAt: activity.fechaInicio,
      finishedAt: activity.fechaFinalizacion,
      responsableName: activity.responsable?.nombre || null,
      technicianName: serviceSheetData?.technicianName || activity.responsable?.nombre || null,
      serviceDate: serviceSheetData?.serviceDate || null,
      clientCompany: serviceSheetData?.clientCompany || activity.client?.name || null,
      clientPhone: serviceSheetData?.clientPhone || null,
      managerName: serviceSheetData?.managerName || activity.serviceSheet?.managerName || null,
      managerRole: serviceSheetData?.managerRole || activity.serviceSheet?.managerRole || null,
      managerSignature: serviceSheetData?.managerSignature || null,
      materialsUsed: serviceSheetData?.materialsUsed || null,
      hoursWorked: serviceSheetData?.hoursWorked || null,
      workSummary: serviceSheetData?.workSummary || activity.serviceSheet?.workSummary || null,
      observations: serviceSheetData?.observations || activity.serviceSheet?.observations || null,
      inventorySnapshot: activity.inventorySnapshot
        ? {
            status: activity.inventorySnapshot.status,
            previousCount: activity.inventorySnapshot.previousCount,
            currentCount: activity.inventorySnapshot.currentCount,
            deltaCount: activity.inventorySnapshot.deltaCount,
            completedAt: activity.inventorySnapshot.completedAt,
            items: (activity.inventorySnapshot.items || []).map((item) => ({
              groupName: item.groupName,
              sectionName: item.sectionName,
              equipmentName: item.equipmentName,
              serialBefore: item.serialBefore,
              serialAfter: item.serialAfter,
              modelBefore: item.modelBefore,
              modelAfter: item.modelAfter,
              itemStatus: item.itemStatus,
              compareState: item.compareState,
              maintenanceComments: item.maintenanceComments,
            })),
          }
        : null,
      evidences: mergedEvidences,
    });

    const dir = path.resolve(process.cwd(), 'uploads', 'ticket-reports');
    const filename = `reporte-ticket-${activityId}.pdf`;
    const outPath = path.join(dir, filename);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(outPath, pdf);

    const reportUrl = `/uploads/ticket-reports/${filename}`;
    await this.prisma['activity'].update({
      where: { id: activityId },
      data: { ticketReportUrl: reportUrl, ticketReportGeneratedAt: new Date() },
    });

    return { pdf, reportUrl };
  }

  /**
   * PDF agregado de OT (lista operativa). Scope por ids de responsable opcionales
   * (null = todo el tenant). Periodo por fechaAsignacion.
   */
  async reportPdf(
    filters: { from?: string; to?: string } = {},
    preparedBy?: string | null,
    opts?: { companyId?: number | null; responsableIds?: number[] | null },
  ) {
    const where: Record<string, unknown> = {
      ...companyWhere(opts?.companyId ?? null),
    };
    if (opts?.responsableIds && opts.responsableIds.length > 0) {
      where.responsableId = { in: opts.responsableIds };
    }
    if (filters.from || filters.to) {
      // Días de la empresa, no del servidor: lo asignado a las 19:00 es de ese día.
      where.fechaAsignacion = workDateRange(filters.from, filters.to);
    }

    const rows = await this.prisma['activity'].findMany({
      where,
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        estatus: true,
        prioridad: true,
        fechaAsignacion: true,
        client: { select: { name: true } },
        responsable: { select: { nombre: true, avatarUrl: true } },
      },
      orderBy: { fechaAsignacion: 'desc' },
      take: 500,
    });

    // Los totales salen de TODAS las actividades del filtro, no de las 500 que se listan (antes «Total» era lo leído
    // y «No cumplida» o «Cancelada» contaban como por atender).
    const [porEstatus, porPrioridad] = await Promise.all([
      this.prisma['activity'].groupBy({ by: ['estatus'], where, _count: { _all: true } }),
      this.prisma['activity'].groupBy({ by: ['prioridad'], where, _count: { _all: true } }),
    ]);
    const byStatusMap = new Map<string, number>();
    const byPriorityMap = new Map<string, number>();
    let total = 0;
    let abiertas = 0;
    let enProceso = 0;
    let finalizadas = 0;

    for (const g of porEstatus as { estatus: string | null; _count: { _all: number } }[]) {
      const n = g._count._all;
      const st = g.estatus || 'Sin estatus';
      total += n;
      byStatusMap.set(st, (byStatusMap.get(st) || 0) + n);
      const normal = normalizeActivityStatus(g.estatus);
      if (isFinishedStatus(g.estatus) || st === 'Aprobada') finalizadas += n;
      else if (normal === ACTIVITY_STATUS.EN_PROCESO) enProceso += n;
      else if (!isClosedStatus(g.estatus)) abiertas += n;
    }
    for (const g of porPrioridad as { prioridad: string | null; _count: { _all: number } }[]) {
      const pr = g.prioridad || 'Sin prioridad';
      byPriorityMap.set(pr, (byPriorityMap.get(pr) || 0) + g._count._all);
    }
    const nota =
      total > rows.length
        ? `La tabla lista las ${rows.length.toLocaleString('es-MX')} actividades más recientes de ${total.toLocaleString('es-MX')}. Los totales cuentan todas.`
        : null;

    // El día en la hora de la empresa: una actividad asignada a las 7 de la tarde no es del día siguiente.
    const fmt = (d?: Date | null) => (d ? pdfFecha(d) : '—');

    const periodLabel = pdfPeriodo(filters.from, filters.to, 'Sin filtro de fechas');

    return generateActivitiesReportPdf({
      title: 'Reporte de actividades',
      periodLabel,
      generatedAt: pdfFechaHora(new Date()),
      preparedBy: preparedBy || null,
      total,
      nota,
      abiertas,
      enProceso,
      finalizadas,
      byStatus: Array.from(byStatusMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      byPriority: Array.from(byPriorityMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      rows: rows.map((r) => ({
        an: r.anNumber || `#${r.id}`,
        fecha: fmt(r.fechaAsignacion),
        titulo: r.titulo || '—',
        cliente: r.client?.name || 'Interna',
        responsable: r.responsable?.nombre || '—',
        estatus: r.estatus || '—',
        prioridad: r.prioridad || '—',
      })),
    });
  }

  /**
   * Cancelar con motivo documentado. Solo superiores de quien la ejecuta (jefes por organigrama,
   * responsable o creador que no la ejecutan, encargado que la repartió, Christian). Cualquier
   * camino que ponga «Cancelada» pasa por aquí: el PATCH genérico y el de ejecución también.
   */
  async cancel(
    id: number,
    motivoRaw: unknown,
    actor: { id: number; nombre?: string; email?: string | null; roleKey?: string | null } | undefined,
    companyId?: number | null,
  ) {
    if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
    const chain = await loadActivityChain(this.prisma, id, companyId);
    // Primero el permiso: a quien no le toca no se le pide motivo.
    assertCanCancel(actor, chain);
    if (isCancelledStatus(chain.estatus)) {
      throw new BadRequestException('La actividad ya estaba cancelada');
    }
    if (isFinishedStatus(chain.estatus)) {
      throw new BadRequestException('La actividad ya está finalizada; no se puede cancelar');
    }
    const motivo = cleanMotivo(motivoRaw);
    if (!motivo) {
      throw new BadRequestException(`Escribe el motivo de la cancelación (mínimo ${MOTIVO_MINIMO} caracteres)`);
    }

    const now = new Date();
    const updated = await this.prisma.activity.update({
      where: { id },
      data: {
        estatus: ACTIVITY_STATUS.CANCELADA,
        cancelReason: motivo,
        cancelledAt: now,
        cancelledById: actor.id,
      },
      include: {
        responsable: { select: { nombre: true, id: true, avatarUrl: true } },
        cancelledBy: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });
    void this.expediente?.registrar({
      tipo: 'Activity',
      registroId: id,
      companyId: (updated as { companyId?: number | null }).companyId ?? companyId ?? null,
      autorId: actor.id,
      antes: { estatus: chain.estatus },
      despues: { estatus: updated.estatus },
    });

    void Promise.resolve(
      this.notificationHierarchy.notifyActivityCancelled?.({
        activityId: id,
        actorId: actor.id,
        motivo,
      }),
    ).catch(() => undefined);

    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: 'ACTIVITY',
      entityId: id,
      companyId: chain.companyId,
      userId: actor.id,
      payload: {
        estatus: updated.estatus,
        anNumber: updated.anNumber,
        titulo: updated.titulo,
        responsableId: updated.responsableId,
        prevEstatus: chain.estatus,
        cancelReason: motivo,
      },
    });

    return updated;
  }

  /**
   * Corregir una actividad ajena: quien gestiona actividades. Recursos Humanos también, menos la que lleva alguien de
   * dirección (Adam, 24-12-2026).
   */
  async assertPuedeCorregir(
    id: number,
    actor: { id?: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean; permissions?: string[] | null } | undefined,
    companyId?: number | null,
  ) {
    if (soloSusTareas(actor)) {
      const suya = await this.prisma.activity.findFirst({
        where: { id, responsableId: Number(actor?.id) || -1, ...companyWhere(companyId ?? null) },
        select: { id: true },
      });
      if (!suya) throw new ForbiddenException('Solo puedes corregir tus propias tareas');
      return;
    }
    if (actor?.isSuperAdmin || actor?.permissions?.includes(PERMISSIONS.ACTIVITIES_MANAGE)) return;
    if (!esRecursosHumanos(actor)) throw new ForbiddenException('No tienes permiso para corregir actividades');
    const chain = await loadActivityChain(this.prisma, id, companyId);
    if (chainPeopleIds(chain).some((persona) => chain.direccion?.has(persona))) {
      throw new ForbiddenException('El trabajo de dirección solo lo mueve dirección');
    }
  }

  async update(
    id: number,
    updateActivityDto: UpdateActivityDto,
    actor?: { id: number; nombre?: string; email?: string | null; roleKey?: string | null },
    companyId?: number | null,
  ) {
    // `versionEsperada` es del contrato de edición simultánea: se compara y NUNCA se guarda, así que sale del cuerpo
    // antes de que nada lo lea o lo mande a la base.
    const { versionEsperada, resto: sinVersion } = separarVersionEsperada(updateActivityDto);
    const { proyectoPropuestoId: _propuesto, proyectoNuevo: _proyecto, proyectoNuevoClienteFinalId: _final, clienteNuevo: _cliente, ...sinPropuesta } =
      sinVersion as typeof sinVersion & Partial<Pick<CreateActivityDto, 'proyectoPropuestoId' | 'proyectoNuevo' | 'proyectoNuevoClienteFinalId' | 'clienteNuevo'>>;
    updateActivityDto = sinPropuesta as UpdateActivityDto;
    await this.assertCotizacionDeEmpresa(updateActivityDto.cotizacionId, companyId);
    const prev = await this.prisma['activity'].findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId ?? null) },
      select: SELECT_ACTIVIDAD_ANTES,
    });
    assertCompanyAccess(prev, companyId, 'Actividad');
    // Tiempo, complejidad y entrega: en la autoasignación los fija el sistema; en lo asignado solo
    // los ajusta un superior de quien la ejecuta (la cadena de «quién revisa a quién»).
    // Con periodo, la entrega y la máxima las pone el periodo (el formulario viejo las reenvía
    // iguales al inicio): no cuentan como cambio de entrega.
    const conPeriodo = Boolean(updateActivityDto.periodoFin !== undefined ? updateActivityDto.periodoFin : prev?.periodoFin);
    const cambiados = parametrosCambiados(prev as Record<string, unknown>, updateActivityDto as Record<string, unknown>).filter(
      (k) => !(conPeriodo && (k === 'fechaMaxima' || k === 'fechaEntregaEsperada')),
    );
    if (cambiados.length) {
      const cadena = await loadActivityChain(this.prisma, id, companyId);
      if (!isSuperiorInChain(actor, cadena, prev!.responsableId)) {
        throw new ForbiddenException(
          esAutoasignacion(prev!)
            ? 'En una autoasignación el tiempo y la entrega los fija el sistema desde el título; solo un superior los puede ajustar.'
            : 'Solo un superior de quien la ejecuta puede cambiar el tiempo, la complejidad o la entrega.',
        );
      }
      const estandar = updateActivityDto.tiempoEstandarMin ?? prev!.tiempoEstandarMin;
      const estimado = updateActivityDto.tiempoEstimadoMin ?? prev!.tiempoEstimadoMin;
      const motivo = updateActivityDto.estandarCambiadoMotivo !== undefined ? updateActivityDto.estandarCambiadoMotivo : prev!.estandarCambiadoMotivo;
      if (cambiados.includes('tiempoEstimadoMin') && estandar && estimado && estandar !== estimado && !String(motivo ?? '').trim()) {
        throw new BadRequestException('El tiempo no es el estándar: escribe por qué lo cambiaste.');
      }
      if (updateActivityDto.tiempoEstimadoMin === null) {
        throw new BadRequestException('Toda actividad lleva tiempo estimado.');
      }
    }
    if (
      updateActivityDto.responsableId != null &&
      Number(updateActivityDto.responsableId) !== Number(prev.responsableId)
    ) {
      await this.assertResponsableActivo(updateActivityDto.responsableId);
    }

    // «No cumplida» tampoco se pone ni se quita editando el estatus: lleva causa y registro, y
    // reabrirla es reprogramarla con fecha nueva.
    if (updateActivityDto.estatus !== undefined) {
      if (esNoCumplida(updateActivityDto.estatus) && !esNoCumplida(prev.estatus)) {
        throw new BadRequestException(
          'Para registrar que no se cumplió usa «Registrar incumplimiento»: pide causa y observaciones',
        );
      }
      if (esNoCumplida(prev.estatus) && !esNoCumplida(updateActivityDto.estatus)) {
        throw new BadRequestException('Esta actividad no se cumplió: para reabrirla usa «Reprogramar» con fecha nueva');
      }
    }

    // Edición simultánea: después de los permisos y las validaciones, y antes de que algo escriba (cancelar escribe).
    // OJO: la tabla `Activity` NO tiene `updatedAt`, así que hoy `prev` no trae versión y esta guardia no actúa:
    // `versionEsperada` se ignora. Cuando la tabla lo tenga, basta pedir `updatedAt` en `SELECT_ACTIVIDAD_ANTES`.
    const contextoChoque: ContextoChoque = {
      tipo: 'Activity',
      registroId: id,
      companyId: prev.companyId,
      expediente: this.expediente,
    };
    let guardia = await evaluarEdicion(this.reglasNuevas, {
      versionEsperada,
      actualUpdatedAt: (prev as Record<string, unknown>)['updatedAt'],
      companyId: prev.companyId,
    });
    if (guardia.rechazar) throw await errorDeChoque(contextoChoque, guardia.actual ?? new Date());

    // La cancelación documentada no se puede saltar editando el estatus.
    const { cancelReason, ...rest } = updateActivityDto;
    // El «antes» del expediente. Si `cancel()` ya registró el paso a «Cancelada», lo de abajo parte de ahí para no
    // contar dos veces el mismo cambio de estatus. `prev` no se toca: las reglas y el evento usan el estatus viejo.
    let antesExpediente = prev as Record<string, unknown>;
    if (updateActivityDto.estatus !== undefined && isCancelledStatus(updateActivityDto.estatus)) {
      if (!isCancelledStatus(prev.estatus)) {
        const otros = Object.entries(rest).filter(([k, v]) => k !== 'estatus' && v !== undefined);
        const cancelled = await this.cancel(id, cancelReason, actor, companyId);
        if (otros.length === 0) return cancelled;
        antesExpediente = { ...antesExpediente, estatus: cancelled.estatus };
        // Cancelar ya cambió la fila: la escritura de abajo no puede exigir la versión de antes.
        guardia = { ...guardia, proteger: false };
      }
      updateActivityDto = { ...rest };
      delete updateActivityDto.estatus;
    } else {
      updateActivityDto = rest;
      if (updateActivityDto.estatus !== undefined && isCancelledStatus(prev.estatus)) {
        // Reabrir una cancelada es decisión de los mismos superiores.
        assertCanCancel(actor, await loadActivityChain(this.prisma, id, companyId));
      }
    }

    // Periodo: lo que mande el cliente, o el que ya tenía. Mientras tenga periodo, la fecha
    // máxima y la entrega son el fin de su último día, venga lo que venga en esos campos
    // (el formulario viejo manda inicio = entrega = máximo y la daría por tarde a la hora citada).
    const tocaPeriodo = 'periodoInicio' in updateActivityDto || 'periodoFin' in updateActivityDto;
    const { periodoInicio: pIni, periodoFin: pFin, ...sinPeriodo } = updateActivityDto;
    updateActivityDto = sinPeriodo;
    let periodoData: Record<string, Date | null> = {};
    const previo = periodoDeActividad(prev);
    const quitar = tocaPeriodo && (pIni === null || pIni === '') && (pFin === null || pFin === '');
    if (quitar) {
      periodoData = { periodoInicio: null, periodoFin: null };
    } else {
      const leido: PeriodoValidado = tocaPeriodo
        ? validarPeriodo(pIni ?? previo?.inicio ?? null, pFin ?? previo?.fin ?? null)
        : { periodo: previo };
      if (leido.error) throw new BadRequestException(leido.error);
      // Solo se valida un solo día al crear/alargar; un periodo viejo multi-día se conserva hasta partirlo.
      const minutosUp = updateActivityDto.tiempoEstimadoMin !== undefined ? updateActivityDto.tiempoEstimadoMin : prev?.tiempoEstimadoMin;
      const unDiaUp = validarUnSoloDia({
        jornadaMin:
          minutosUp && minutosUp > MINUTOS_JORNADA_NETOS && this.tiempos?.jornada
            ? minutosNetosDe(await this.tiempos.jornada(updateActivityDto.responsableId ?? prev?.responsableId))
            : null,
        periodoInicio: tocaPeriodo ? (leido.periodo?.inicio ?? null) : null,
        periodoFin: tocaPeriodo ? (leido.periodo?.fin ?? null) : null,
        fechaInicio: updateActivityDto.fechaInicio ?? prev?.fechaInicio,
        fechaMaxima: updateActivityDto.fechaMaxima ?? prev?.fechaMaxima,
        fechaEntregaEsperada: updateActivityDto.fechaEntregaEsperada ?? prev?.fechaEntregaEsperada,
        tiempoEstimadoMin:
          updateActivityDto.tiempoEstimadoMin !== undefined
            ? updateActivityDto.tiempoEstimadoMin
            : (prev?.tiempoEstimadoMin ?? null),
      });
      if (!unDiaUp.ok && (tocaPeriodo || updateActivityDto.fechaInicio != null || updateActivityDto.fechaMaxima != null || updateActivityDto.fechaEntregaEsperada != null || updateActivityDto.tiempoEstimadoMin !== undefined)) {
        throw new UnprocessableEntityException(
          unDiaUp.codigo ? { message: unDiaUp.error, code: unDiaUp.codigo } : unDiaUp.error,
        );
      }
      if (leido.periodo) {
        const campos = camposDePeriodo(leido.periodo, updateActivityDto.fechaInicio ?? prev?.fechaInicio ?? null);
        // El inicio se revisa si lo mandaron o si se tocó el periodo: se conserva si cae dentro,
        // si no pasa al primer día a las 9:00.
        const { fechaInicio: inicioDelPeriodo, ...resto } = campos;
        periodoData = { ...resto };
        if (updateActivityDto.fechaInicio != null || tocaPeriodo) {
          updateActivityDto = { ...updateActivityDto, fechaInicio: inicioDelPeriodo.toISOString() };
        }
        delete updateActivityDto.fechaMaxima;
        delete updateActivityDto.fechaEntregaEsperada;
      }
    }

    if (updateActivityDto.fechaInicio != null && updateActivityDto.fechaInicio !== '') {
      const start = new Date(updateActivityDto.fechaInicio);
      if (Number.isNaN(start.getTime())) {
        throw new BadRequestException('fechaInicio inválida');
      }
      const effectiveMax = periodoData.fechaMaxima
        ? periodoData.fechaMaxima
        : updateActivityDto.fechaMaxima
          ? new Date(updateActivityDto.fechaMaxima)
          : prev?.fechaMaxima
            ? new Date(prev.fechaMaxima)
            : null;
      if (effectiveMax && !Number.isNaN(effectiveMax.getTime()) && start.getTime() > effectiveMax.getTime()) {
        throw new BadRequestException('fechaInicio no puede ser posterior a fechaMaxima');
      }
      // La ventana solo aplica a un inicio **nuevo** y sin periodo: al editar otra cosa de una
      // actividad de varios días el formulario reenvía el inicio que ya tenía (días atrás), y con
      // periodo el inicio lo ordena el periodo que eligió quien la asigna.
      const mismoInicio = prev?.fechaInicio != null && new Date(prev.fechaInicio).getTime() === start.getTime();
      // «Ayer» de la empresa, no del servidor (hora universal): después de las 6 de la tarde la
      // ventana se recorría y rechazaba un inicio de ayer por la mañana.
      const startOfYesterday = workDayStart(new Date(workDayStart(new Date()).getTime() - 12 * 3_600_000));
      if (!periodoData.periodoInicio && !mismoInicio && start.getTime() < startOfYesterday.getTime()) {
        throw new BadRequestException('fechaInicio está fuera de la ventana permitida');
      }
    }

    // Armor: gate de evidencias mínimas antes de Finalizada
    if (updateActivityDto.estatus !== undefined) {
      // «Finalizado», «completado» o «COMPLETADA» son Finalizada: se guardan con su nombre de siempre para que la
      // revisión de evidencias y el «Por validar» no se brinquen con otra grafía (auditoría 19-12).
      const canonico = normalizeActivityStatus(updateActivityDto.estatus);
      if (canonico) updateActivityDto = { ...updateActivityDto, estatus: canonico } as UpdateActivityDto;
      const next = String(updateActivityDto.estatus);
      const prevStatus = String(prev?.estatus || '');
      if (/finalizada|completada/i.test(next) && !/finalizada|completada/i.test(prevStatus)) {
        const campos = await this.prisma.activityEvidenceField.findMany({
          where: { activityId: id, ...(companyId != null ? companyWhere(companyId) : {}) },
          select: { nombre: true, momentos: true, fotos: { select: { momento: true } } },
        });
        if (campos.length > 0) {
          // Esta actividad pide «Evidencia por campos»: eso manda — no las categorías fijas
          // de abajo, que nada escribe desde que existe este flujo (quedaban bloqueando para
          // siempre cualquier actividad con campos propios, aunque estuvieran 100% completos).
          const progreso = progresoDeCampos(
            campos.map((c) => {
              const fotos: Partial<Record<Momento, true>> = {};
              for (const f of c.fotos) {
                const m = normalizarMomento(f.momento);
                if (m) fotos[m] = true;
              }
              return { nombre: c.nombre, momentos: normalizarMomentos(c.momentos), fotos };
            }),
          );
          if (!progreso.completo) {
            throw new BadRequestException({
              statusCode: 400,
              message: 'No se puede finalizar: faltan evidencias mínimas',
              missingEvidence: progreso.faltantes,
              error: `Faltan: ${progreso.faltantes.join(', ')}`,
            });
          }
        } else {
          const evidences = await this.prisma['evidence'].findMany({
            where: {
              actividadId: id,
              ...(companyId != null ? companyWhere(companyId) : {}),
            },
            select: { tipoEvidencia: true },
          });
          const types = new Set(evidences.map((e: any) => String(e.tipoEvidencia || '')));
          const hasEntry = [...types].some((t) => /llegada|entrada|entry/i.test(t));
          const hasExit = [...types].some((t) => /salida|exit/i.test(t));
          const hasSheet = [...types].some((t) => /hoja|servicio|sheet/i.test(t));
          const missing: string[] = [];
          if (!hasEntry) missing.push('Foto de llegada/entrada');
          if (!hasExit && !hasSheet) missing.push('Foto de salida o Hoja de servicio');
          if (missing.length) {
            throw new BadRequestException({
              statusCode: 400,
              message: 'No se puede finalizar: faltan evidencias mínimas',
              missingEvidence: missing,
              error: `Faltan: ${missing.join(', ')}`,
            });
          }
        }
        // «Finalizada solo al aprobar» (Adam): quien la ejecuta la entrega y queda Por Validar hasta que un superior
        // revise la evidencia. Antes «Finalizar» desde la app o la edición la cerraba sin revisión (auditoría 19-12).
        if (actor?.id != null && Number(prev?.responsableId) === Number(actor.id) && !isCeoEquivalentEmail(actor.email)) {
          updateActivityDto = { ...updateActivityDto, estatus: ACTIVITY_STATUS.POR_VALIDAR } as UpdateActivityDto;
        }
      }
    }

    // «Sistema» (20-12): normalizado como al crear; vacío o null lo quita.
    if (updateActivityDto.sistema !== undefined) {
      const sistema = leerSistema(updateActivityDto.sistema);
      if (!sistema.ok) throw new BadRequestException(sistema.error);
      updateActivityDto = { ...updateActivityDto, sistema: sistema.valor } as UpdateActivityDto;
    }

    // Prioridad siempre en ALTA | MEDIA | BAJA, venga como venga del cliente.
    if (updateActivityDto.prioridad !== undefined) {
      updateActivityDto = {
        ...updateActivityDto,
        prioridad:
          updateActivityDto.prioridad == null || String(updateActivityDto.prioridad).trim() === ''
            ? null
            : normalizarPrioridad(updateActivityDto.prioridad),
      } as UpdateActivityDto;
    }

    // Tipo del modelo único: solo claves del catálogo que quepan donde vive; si cambia dónde vive o qué es, el mismo
    // trabajo en su área nueva (antes quedaba la clave vieja y la evidencia seguía la regla de otro lugar).
    const camposDelTipo = ['tipoClave', 'projectId', 'clientId', 'clienteFinalId', 'coreKind', 'titulo', 'ticketType', 'ticketTypeCustom'];
    if (camposDelTipo.some((k) => (updateActivityDto as Record<string, unknown>)[k] !== undefined)) {
      const actual = await this.prisma.activity.findFirst({
        where: { id, ...companyWhere(companyId ?? null) },
        select: { tipoClave: true, coreKind: true, ticketType: true, ticketTypeCustom: true, titulo: true, projectId: true, clientId: true, clienteFinalId: true, companyId: true },
      });
      if (actual) {
        const dto = updateActivityDto as Record<string, unknown>;
        const despues = { ...actual } as Record<string, unknown>;
        for (const k of camposDelTipo) if (dto[k] !== undefined) despues[k] = dto[k];
        await this.assertClienteDeLaSeccion(actual, despues, dto);
        const clientId = Number(despues.clientId) || null;
        if (dto.projectId && clientId !== actual.clientId) updateActivityDto = { ...updateActivityDto, clientId } as UpdateActivityDto;
        const clienteDeServicio = clientId && !despues.projectId ? await clienteEsDeServicio(this.prisma, clientId, actual.companyId) : null;
        const datos = { ...(despues as object), clienteDeServicio } as Parameters<typeof tipoParaGuardar>[0];
        const tipo = dto.tipoClave !== undefined ? tipoParaGuardar(datos) : tipoTrasMover({ ...actual, clienteDeServicio }, { ...datos, tipoClave: null });
        if (tipo.clave !== actual.tipoClave || dto.tipoClave !== undefined) {
          updateActivityDto = { ...updateActivityDto, tipoClave: tipo.clave } as UpdateActivityDto;
        }
      }
    }

    const updatedActivity = await escribirConGuardia(
      guardia,
      (donde) =>
        this.prisma['activity'].update({
          where: { id, ...donde },
          data: { ...conJsonNulo(updateActivityDto), ...periodoData },
          include: { responsable: { select: { nombre: true, id: true, avatarUrl: true } } },
        }),
      async () => {
        throw await errorTrasEscrituraPerdida(contextoChoque, async () => {
          // Solo corre con la guardia de protección, que exige que la tabla tenga `updatedAt`.
          const fila = await this.prisma['activity'].findFirst({ where: { id, deletedAt: null, ...companyWhere(companyId ?? null) } });
          return fila ? ((fila as Record<string, unknown>)['updatedAt'] ?? null) : null;
        });
      },
    );

    if (actor?.id && prev && updateActivityDto.estatus !== undefined) {
      const nextStatus = String(updateActivityDto.estatus);
      const prevStatus = String(prev.estatus || '');
      if (/finalizada|completada/i.test(nextStatus) && !/finalizada|completada/i.test(prevStatus)) {
        // Los avisos nombran la actividad por su título; el folio no es identificador para la gente.
        const label = (updatedActivity.titulo && String(updatedActivity.titulo).trim()) || '';
        const actorName = String(actor.nombre || 'Usuario').trim() || 'Usuario';
        void this.notificationHierarchy
          .notifyActivityMarkedFinished(actor.id, id, label, actorName, updatedActivity.responsableId)
          .catch(() => undefined);
      }
      if (
        /en\s*proceso|en_proceso|enproceso|en_progreso/i.test(nextStatus) &&
        !/en\s*proceso|en_proceso|enproceso|en_progreso/i.test(prevStatus)
      ) {
        const label = (updatedActivity.titulo && String(updatedActivity.titulo).trim()) || '';
        const actorName = String(actor.nombre || 'Usuario').trim() || 'Usuario';
        void this.notificationHierarchy
          .notifyActivityStarted(
            actor.id,
            id,
            label,
            actorName,
            updatedActivity.responsableId,
          )
          .catch(() => undefined);
      }
    }

    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: 'ACTIVITY',
      entityId: id,
      companyId: prev?.companyId ?? updatedActivity.companyId,
      userId: actor?.id,
      payload: {
        estatus: updatedActivity.estatus,
        anNumber: updatedActivity.anNumber,
        titulo: updatedActivity.titulo,
        responsableId: updatedActivity.responsableId,
        prevEstatus: prev?.estatus,
      },
    });

    // Expediente: qué campos seguidos cambiaron, con su antes y su después. Es un testigo: no espera ni falla.
    void this.expediente?.registrar({
      tipo: 'Activity',
      registroId: id,
      companyId: prev.companyId,
      autorId: actor?.id ?? null,
      antes: antesExpediente,
      despues: updatedActivity as unknown as Record<string, unknown>,
    });
    return updatedActivity;
  }

  /**
   * Borrado lógico. Solo Christian (usuario 1). No usa `delete()`: el middleware
   * de soft-delete reescribe esa llamada y se queda únicamente con `deletedAt`,
   * así que `deletedById` no se guardaría.
   */
  async remove(id: number, companyId: number | null | undefined, userId: number, email?: string | null) {
    // Nivel alto (Christian, Getzemani, Adam): la lista única de `common/borrado-definitivo.ts`.
    if (!puedeBorrarDefinitivo({ id: userId, email })) {
      throw new ForbiddenException('Solo dirección (Christian, Getzemani o Adam) puede eliminar actividades');
    }
    const existing = await this.prisma['activity'].findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId ?? null) },
      select: { id: true, companyId: true, anNumber: true },
    });
    assertCompanyAccess(existing, companyId, 'Actividad');
    const now = new Date();
    const updated = await this.prisma['activity'].update({
      where: { id: existing.id },
      data: { deletedAt: now, deletedById: userId },
      select: { id: true, companyId: true, anNumber: true },
    });
    const payload = { id: updated.id, anNumber: updated.anNumber, deleted: true as const };
    if (updated.companyId) {
      this.realtime?.emitToCompany(updated.companyId, 'activity:updated', payload);
    }
    return payload;
  }
}

/**
 * Quién ve qué (20-11-2026): dentro de una actividad solo van las evidencias de quien mira y de su gente
 * hacia abajo. `autores` = ids visibles; `null`/`undefined` = sin recorte (superadmin o uso interno).
 */
function evidenciasDe(autores?: number[] | null) {
  return autores ? { where: { userId: { in: autores } } } : {};
}
