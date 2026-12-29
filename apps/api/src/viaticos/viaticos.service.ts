import { GestionViaticosService } from '../gestion-viaticos/gestion-viaticos.service.js';
import { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import { fueraDePolitica, montosEnNumero, topeDeViatico } from './tope-viatico.js';
import { firmaPosible, loCubreDireccion, montoQueVa, naceAutorizado, pasoSiguiente, pasoVigente, rolQueFirma } from './autorizan-viaticos.js';
import { firmaDe, firmasDeViatico, turnoDe, type MemoriaDeFirmas, type TurnoDeFirma } from './firma-viatico.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExpedienteService } from '../common/expediente/expediente.service.js';
import { registrarSinFallar } from '../common/expediente/registrar-sin-fallar.js';
import { aprobadoPorElFlujoSolo, NOTA_APROBADO_POR_EL_FLUJO } from '../common/expediente/aprobacion-automatica.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { DOMAIN_EVENTS, type PasajeDeTraslado } from '../domain-events/domain-event.types.js';
import {
  appendTrail,
  isTerminalApproved,
  stepRoleAt,
  type TrailEntry,
} from '../common/rbac/hierarchical-approval.js';
import { ROLES, type RoleKey } from '../common/rbac/roles.v2.js';
import { generateViaticsReportPdf } from './viatics-report-pdf.js';
import { pdfFecha, pdfFechaHora, pdfPeriodo } from '../common/pdf/nexara-pdf-theme.js';
import { AccountingService } from '../accounting/accounting.service.js';
import { motivoParaNoRevertir, puedeRegresarViatico, type QuienRevierte } from '../expenses/autorizacion-gasto.js';
import { AuditService } from '../audit/audit.service.js';
import { avisoDeDecisionRepetida, quienDecidio } from '../common/decision-ya-tomada.js';
import { assertCompanyAccess, resolveRequiredCompanyId, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import {
  TICKETS_DE_LIQUIDACION,
  aCentavos,
  comprobacionParaApps,
  normalizarPartes,
  resumenLiquidacion,
  validarReparto,
  type Parte,
  repartirEnPartesIguales,
} from './viatico-reparto.js';
import { workDateKey, workDateRange } from '../common/time/workday.js';
import { avisarSiNoSeDeshizo } from '../deshacer/aviso-diferido.js';
import { esForaneo, limpiarDestino, pagadosSinCubrir, type DestinoLimpio } from './destino-gasto.js';
import { sinViaticosAjenos, viaticosQueVeElArquitecto } from '../common/rbac/solo-lo-suyo.js';
import { destinoDeFila } from './panel-gastos.service.js';
import { faltaDepositar, pagadoPorNomina, porDepositar, sumaPorNomina } from './pagado-por-nomina.js';
import { pesos as enPesos } from '../gestion-viaticos/comprobacion-tickets.js';

/** Columnas del destino (proyecto, servicio u operativo) para el alta. */
function columnasDestino(d: DestinoLimpio | null, dto?: { foraneo?: unknown; categoria?: unknown }) {
  if (!d) return dto && esForaneo(dto) ? { foraneo: true } : {};
  return {
    destino: d.destino,
    proyectoId: d.proyectoId,
    foraneo: d.foraneo,
    ...(d.servicioClienteId ? { servicioClienteId: d.servicioClienteId } : {}),
  };
}

/** Cap list endpoints when the client omits limit (mobile dashboard was unbounded). */
const DEFAULT_LIST_TAKE = 200;

export const VIATIC_CATEGORIES = [
  'COMBUSTIBLE',
  'CASETA',
  'HOSPEDAJE',
  'ALIMENTACION',
  'TRANSPORTE',
  'HERRAMIENTA',
  'OTROS',
] as const;

export type ViaticCategory = (typeof VIATIC_CATEGORIES)[number];

const argumentosDelTurno = (t: TurnoDeFirma): [rol: string, personaId?: number] => (t.personaId ? [t.rol, t.personaId] : [t.rol]);
const turnoParaAviso = (t: TurnoDeFirma): { role: string; personaId?: number } => ({ role: t.rol, ...(t.personaId ? { personaId: t.personaId } : {}) });

const CEO_NO_REQUEST = new Set<RoleKey>([ROLES.CEO, ROLES.SUPER_ADMIN]);

/** Lo que recibe quien pidió el viático y quiere corregirlo o cancelarlo cuando alguien ya lo tocó. */
const VIATICO_YA_REVISADO =
  'Este viático ya avanzó (alguien lo autorizó, lo rechazó o lo pagó): ya no se puede corregir ni cancelar desde aquí.';

/**
 * El comprobante que acepta la corrección de quien pidió el viático: un archivo de la propia carpeta de viáticos que
 * dejó la subida (`/uploads/viatics/<nombre>`), sin rutas relativas ni enlaces a otro sitio.
 */
const COMPROBANTE_PROPIO = /^\/uploads\/viatics\/[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
export const comprobanteDeViaticoValido = (url: unknown): url is string =>
  typeof url === 'string' && COMPROBANTE_PROPIO.test(url) && !url.includes('..');

/** Otra petición ya dejó la solicitud de ese tramo: esta se deshace sin ruido. */
class PasajeYaRegistrado extends Error {}

@Injectable()
export class ViaticosService implements OnModuleInit {
  private readonly bitacora = new Logger(ViaticosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    private readonly domainEvents: DomainEventBusService,
    private readonly accounting: AccountingService,
    private readonly audit: AuditService,
    /** Historial de cambios del viático (global). Sin él, el viático se edita igual y no se anota nada. */
    @Optional() private readonly expediente?: ExpedienteService,
    /** Quién firma (tabla `reglas_aprobacion`). Sin él, o sin filas, rige la cadena de fábrica. */
    @Optional() private readonly reglasAprobacion?: ReglasAprobacionService,
    /** Los tickets del viático: con ellos comprueba quien gastó. */
    @Optional() private readonly tickets?: GestionViaticosService,
  ) {}

  onModuleInit() {
    // El pasaje de un trayecto en transporte nace aquí como solicitud (Parámetros › Traslados lo apaga).
    this.domainEvents.subscribe<PasajeDeTraslado>(DOMAIN_EVENTS.TRASLADO_PASAJE, async (p) => {
      await this.registrarPasajeDeTraslado(p).catch((error) =>
        this.bitacora.warn(`Pasaje del trayecto ${p.trayectoId}: ${error instanceof Error ? error.message : String(error)}`),
      );
    });
  }

  /**
   * El pasaje de un tramo en transporte, como solicitud de viáticos de quien viajó (Adam, 16-12-2026). Sin ticket
   * (el camión no da), ligada a su actividad y con la cadena de aprobación de siempre. Una sola por tramo: el
   * tramo se marca en la misma transacción y, si otra petición ya lo marcó, esta no deja nada.
   */
  async registrarPasajeDeTraslado(p: PasajeDeTraslado) {
    const monto = Math.round(Number(p.monto) * 100) / 100;
    if (!Number.isFinite(monto) || monto <= 0) return null;
    const tramo = await this.prisma.activityTrayecto.findFirst({
      where: { id: p.trayectoId, companyId: p.companyId },
      select: { id: true, userId: true, companyId: true, activityId: true, viaticoId: true, activity: { select: { anNumber: true, titulo: true, destino: true, projectId: true } } },
    });
    if (!tramo || tramo.viaticoId != null || tramo.userId !== p.userId) return null;

    const sitio = String((tramo.activity?.destino as { nombre?: unknown } | null)?.nombre ?? '').trim() || tramo.activity?.titulo || 'el sitio';
    const camiones = `${p.abordajes} ${p.abordajes === 1 ? 'camión' : 'camiones'}`;
    const nota = p.fuente === 'aproximado' ? ' (aproximado)' : p.fuente === 'google' ? ' (tarifa de Google Maps)' : '';
    const folio = tramo.activity?.anNumber ? ` (${tramo.activity.anNumber})` : '';
    const motivo = `Pasaje de ${p.tipo === 'REGRESO' ? 'regreso de' : 'ida a'} ${sitio}${folio}: ${camiones}${nota}`.slice(0, 255);

    const viatico = await this.prisma.$transaction(async (tx) => {
      const creado = await tx.viatico.create({
        data: {
          usuarioId: tramo.userId,
          actividadId: tramo.activityId,
          companyId: tramo.companyId,
          categoria: 'TRANSPORTE',
          origen: 'SOLICITUD',
          // El pasaje alimenta el proyecto del traslado (Adam, 16-12-2026: «que los viáticos alimenten cada proyecto
          // o servicio»); sin proyecto queda en Operativo.
          destino: tramo.activity?.projectId ? 'PROYECTO' : 'OPERATIVO',
          proyectoId: tramo.activity?.projectId ?? null,
          montoSolicitado: monto,
          motivo,
          approvalStep: 0,
          approvalTrail: [],
          estatus: 'Pendiente',
        },
        include: { User: { select: { nombre: true, id: true } } },
      });
      const { count } = await tx.activityTrayecto.updateMany({ where: { id: tramo.id, viaticoId: null }, data: { viaticoId: creado.id } });
      if (!count) throw new PasajeYaRegistrado();
      return creado;
    }).catch((error) => {
      if (error instanceof PasajeYaRegistrado) return null;
      throw error;
    });
    if (!viatico) return null;

    this.domainEvents.publishEntityLifecycle('created', {
      entityType: 'VIATIC',
      entityId: viatico.id,
      companyId: tramo.companyId,
      userId: tramo.userId,
      payload: { estatus: 'Pendiente', categoria: 'TRANSPORTE', montoSolicitado: monto, actividadId: tramo.activityId, trayectoId: tramo.id },
    });
    await this.notificationHierarchy.notifyViaticRequested(
      tramo.userId,
      viatico.id,
      viatico.User?.nombre || 'Usuario',
      monto,
      ...argumentosDelTurno(await this.quienFirmaPrimero({ ...viatico, User: undefined })),
    );
    this.domainEvents.requestAutoApproval({
      entityType: 'VIATIC',
      entityId: viatico.id,
      userId: tramo.userId,
      companyId: tramo.companyId,
      payload: { amount: monto, outOfPolicy: false, origen: 'TRAYECTO' },
    });
    return viatico;
  }

  /** A quién se avisa de un viático nuevo: a quien lo firma primero (sin regla guardada, el project manager; si un arquitecto lleva el proyecto, él). */
  private async quienFirmaPrimero(viatico: Parameters<typeof turnoDe>[2]): Promise<TurnoDeFirma> {
    return (await turnoDe(this.prisma, this.reglasAprobacion, viatico).catch(() => null)) ?? { rol: 'coord_operaciones' };
  }

  /**
   * Historial: estado, paso de aprobación y montos con su antes y su después. No espera ni falla. Se llama con el
   * viático como estaba y como quedó, ya leídos por quien edita; si falta alguno de los dos (el registro desapareció a
   * la mitad) no hay nada que anotar.
   */
  private anotarCambio(
    id: number,
    antes: unknown,
    despues: unknown,
    actorId?: number | null,
    companyId?: number | null,
    /** `porElFlujo`: lo aprobó el flujo de aprobación solo. Va sin autor (quien llega como «actor» es quien lo pidió). */
    opciones?: { porElFlujo?: boolean },
  ) {
    if (!antes || !despues) return;
    registrarSinFallar(this.expediente, {
      tipo: 'Viatico',
      registroId: id,
      companyId: (despues as { companyId?: number | null }).companyId ?? companyId ?? null,
      autorId: opciones?.porElFlujo ? null : (actorId ?? null),
      ...(opciones?.porElFlujo ? { origen: 'sistema' as const, nota: NOTA_APROBADO_POR_EL_FLUJO } : {}),
      antes: antes as Record<string, unknown>,
      despues: despues as Record<string, unknown>,
    });
  }

  private resolveActorRole(actor: any): RoleKey | null {
    if (actor?.isSuperAdmin) return ROLES.SUPER_ADMIN;
    const key = actor?.roleKey ?? actor?.role?.orgRoleKey;
    return key ?? null;
  }

  private amountOf(viatico: { montoSolicitado: unknown }) {
    return typeof viatico.montoSolicitado === 'object' &&
      viatico.montoSolicitado &&
      'toNumber' in (viatico.montoSolicitado as object)
      ? (viatico.montoSolicitado as { toNumber: () => number }).toNumber()
      : Number(viatico.montoSolicitado) || 0;
  }

  /** Scope de listado/detalle/reportes según rol del actor. */
  private buildListWhere(currentUser?: any, companyId?: number | null): Record<string, unknown> {
    const tenant = companyWhere(companyId ?? null);
    if (!currentUser || currentUser.isSuperAdmin) {
      return { deletedAt: null, ...tenant };
    }
    if (
      currentUser.permissions?.includes('CONSOLE_ADMIN') ||
      currentUser.permissions?.includes('viatics.manage')
    ) {
      const role = this.resolveActorRole(currentUser);
      // El arquitecto ve los suyos y los de los proyectos que lleva, que firma primero (24-12-2026). Los demás de su área
      // ya no (Adam, 29-12-2026), y sin departamento tampoco se le abre la empresa.
      if (role === ROLES.ARQUITECTO) {
        return { deletedAt: null, ...tenant, ...viaticosQueVeElArquitecto(Number(currentUser.id)) };
      }
      if (!currentUser.departmentId || role === ROLES.CEO || role === ROLES.DIR_ADMIN || role === ROLES.CONTABILIDAD || role === ROLES.COORD_ADMIN) {
        return { deletedAt: null, ...tenant };
      }
      const suArea = {
        User: {
          AND: [
            { departmentId: currentUser.departmentId },
            { role: { accesoConsoleAdmin: false } },
          ],
        },
      };
      // El project manager firma primero los de cualquier área: si solo veía la suya, los demás se quedaban sin firma.
      return role === ROLES.COORD_OPERACIONES
        ? { deletedAt: null, ...tenant, OR: [suArea, { estatus: 'Pendiente' }, { usuarioId: currentUser.id }] }
        : { deletedAt: null, ...tenant, ...suArea };
    }
    return { deletedAt: null, usuarioId: currentUser.id, ...tenant };
  }

  private assertCanRequest(actor: any) {
    const role = this.resolveActorRole(actor);
    if (actor?.isSuperAdmin || (role && CEO_NO_REQUEST.has(role))) {
      throw new ForbiddenException(
        'El CEO no solicita viáticos — solo autoriza el cierre del flujo.',
      );
    }
  }

  private normalizeCategory(raw?: string | null): ViaticCategory {
    const value = String(raw || 'OTROS')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '_');
    if ((VIATIC_CATEGORIES as readonly string[]).includes(value)) {
      return value as ViaticCategory;
    }
    return 'OTROS';
  }

  /**
   * Comprueba el reparto sin tocar la base: limpia la entrada y exige el cuadre.
   *
   * Se llama antes de dar de alta el viático para que un reparto descuadrado no
   * deje una solicitud huérfana ya creada que nadie pidió.
   */
  private revisarPartes(partesRaw: unknown, total: unknown): Parte[] {
    let partes: Parte[];
    try {
      partes = normalizarPartes(partesRaw);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    const veredicto = validarReparto(partes, total);
    if (!veredicto.ok) throw new BadRequestException(veredicto.mensaje);
    return partes;
  }

  /**
   * Guarda el reparto de un viático entre varias actividades.
   *
   * La suma de las partes tiene que ser exactamente el total: un reparto que no
   * cuadra es costo que se pierde o se duplica en el P&L por proyecto, y nadie
   * se entera hasta el cierre. Por eso se valida aquí, en el servidor, aunque
   * la pantalla ya lo enseñe mientras se captura.
   *
   * Las actividades se comprueban contra la empresa activa: repartir hacia la
   * actividad de otra empresa sería una fuga de datos disfrazada de contabilidad.
   */
  private async persistirReparto(
    viaticoId: number,
    partesRaw: unknown,
    total: unknown,
    companyId: number,
  ): Promise<Parte[]> {
    const partes = this.revisarPartes(partesRaw, total);

    if (partes.length > 0) {
      const ids = [...new Set(partes.map((p) => p.actividadId))];
      const existentes = await this.prisma.activity.findMany({
        where: { id: { in: ids }, ...companyWhere(companyId) },
        select: { id: true },
      });
      const encontradas = new Set(existentes.map((a) => a.id));
      const faltantes = ids.filter((id) => !encontradas.has(id));
      if (faltantes.length > 0) {
        throw new BadRequestException(
          `No encontramos ${faltantes.length === 1 ? 'la actividad' : 'las actividades'} ` +
            `${faltantes.map((id) => `#${id}`).join(', ')} en tu empresa. ` +
            'Elige actividades de tu propia operación para repartir el gasto.',
        );
      }
    }

    // Reemplazo completo en una transacción: un reparto a medias (las viejas
    // borradas, las nuevas sin escribir) dejaría el costo sin dueño.
    await this.prisma.$transaction([
      this.prisma.viaticoReparto.deleteMany({ where: { viaticoId, ...companyWhere(companyId) } }),
      ...partes.map((parte) =>
        this.prisma.viaticoReparto.create({
          data: {
            viaticoId,
            actividadId: parte.actividadId,
            monto: parte.monto,
            nota: parte.nota,
            companyId,
          },
        }),
      ),
    ]);

    return partes;
  }

  /** Resuelve SalesProject desde actividad OPS (vía OperationalProject.salesProjectId). */
  private async resolveSalesProjectId(
    actividadId: number | null | undefined,
    projectId: number | null | undefined,
    companyId: number,
  ): Promise<number | null> {
    if (!actividadId) return projectId ?? null;
    // La actividad tiene que existir y ser de la empresa (Adam, 28-12-2026: «para esto la actividad tiene que estar creada»).
    const activity = await this.prisma.activity.findFirst({
      where: { id: actividadId, companyId, deletedAt: null },
      select: { project: { select: { salesProjectId: true } } },
    });
    if (!activity) throw new BadRequestException('Esa actividad ya no existe: elige otra.');
    return projectId ?? activity.project?.salesProjectId ?? null;
  }

  toCSV(viatics: any[]): string {
    if (!viatics.length) return '';
    const fields = Object.keys(viatics[0]);
    const csvRows = [fields.join(',')];
    for (const row of viatics) {
      csvRows.push(
        fields
          .map((f) => {
            let val = row[f];
            if (typeof val === 'object' && val !== null) val = JSON.stringify(val);
            if (typeof val === 'string' && val.includes(',')) val = '"' + val.replace(/"/g, '""') + '"';
            return val ?? '';
          })
          .join(','),
      );
    }
    return csvRows.join('\n');
  }

  importMany(rows: any[], companyId?: number | null) {
    requireCompanyId(companyId);
    if (!Array.isArray(rows) || !rows.length) {
      throw new BadRequestException('No hay filas para importar');
    }
    throw new BadRequestException(
      'Importación masiva de viáticos deshabilitada — usa el flujo de solicitud con evidencia.',
    );
  }

  async create(dto: any, actor?: any, companyId?: number | null) {
    if (actor) this.assertCanRequest(actor);
    // Sin ticket (24-12-2026): se pide antes de gastar, y se comprueba cuando ya se depositó. Quien ya gastó puede adjuntarlo.
    const actividadId = dto.actividadId ? Number(dto.actividadId) : null;
    let projectId = dto.projectId ? Number(dto.projectId) : null;
    const resolvedCompanyId = await resolveRequiredCompanyId(
      this.prisma,
      companyId ?? (dto.companyId ? Number(dto.companyId) : null),
    );
    projectId = await this.resolveSalesProjectId(actividadId, projectId, resolvedCompanyId);
    const destino = limpiarDestino(dto);
    if (!destino && !actividadId && !projectId) {
      throw new BadRequestException(
        'Di si el gasto es de un proyecto, de un servicio u operativo.',
      );
    }
    const vehicleId = dto.vehicleId ? Number(dto.vehicleId) : null;
    const categoria = this.normalizeCategory(dto.categoria);
    // Antes de crear nada: un reparto que no cuadra dejaría una solicitud
    // huérfana, ya registrada, que nadie pidió así.
    if (dto.partes != null) this.revisarPartes(dto.partes, dto.montoSolicitado);

    const viatico = await this.prisma['viatico'].create({
      data: {
        usuarioId: Number(dto.usuarioId),
        actividadId,
        projectId,
        vehicleId,
        companyId: resolvedCompanyId,
        categoria,
        origen: 'SOLICITUD',
        ...columnasDestino(destino, dto),
        montoSolicitado: dto.montoSolicitado,
        motivo: dto.motivo ?? null,
        ticketEvidenciaUrl: dto.ticketEvidenciaUrl ?? null,
        approvalStep: 0,
        approvalTrail: [],
        estatus: 'Pendiente',
      },
      include: {
        User: { select: { nombre: true, id: true, avatarUrl: true } },
        Activity: { select: { anNumber: true, id: true } },
        project: { select: { id: true, name: true } },
      },
    });

    // El reparto se guarda después del alta porque necesita el id del viático.
    // Si no cuadra, la excepción deja la solicitud sin partes en vez de a medias.
    if (dto.partes != null) {
      await this.persistirReparto(viatico.id, dto.partes, viatico.montoSolicitado, resolvedCompanyId);
    }

    const amount = this.amountOf(viatico);
    this.domainEvents.publishEntityLifecycle('created', {
      entityType: 'VIATIC',
      entityId: viatico.id,
      companyId: viatico.companyId ?? resolvedCompanyId,
      userId: viatico.usuarioId ?? undefined,
      payload: {
        estatus: viatico.estatus,
        categoria: viatico.categoria,
        montoSolicitado: amount,
        actividadId: viatico.actividadId,
        projectId: viatico.projectId,
      },
    });

    if (viatico.usuarioId && viatico.User) {
      // Aviso a quien aprueba y autoaprobación: pasado el plazo de «Deshacer» y solo si sigue en pie.
      await avisarSiNoSeDeshizo(
        `viático ${viatico.id}`,
        async () =>
          Boolean(await this.prisma['viatico'].findFirst({ where: { id: viatico.id, deletedAt: null }, select: { id: true } })),
        async () => {
          await this.notificationHierarchy.notifyViaticRequested(
            viatico.usuarioId,
            viatico.id,
            viatico.User.nombre || 'Usuario',
            amount,
            ...argumentosDelTurno(await this.quienFirmaPrimero({ ...viatico, User: undefined })),
          );
          this.domainEvents.requestAutoApproval({
            entityType: 'VIATIC',
            entityId: viatico.id,
            userId: viatico.usuarioId,
            companyId: viatico.companyId ?? resolvedCompanyId,
            payload: { amount, outOfPolicy: Boolean(dto?.outOfPolicy) || fueraDePolitica(categoria, amount, dto?.dias) },
          });
        },
      );
    }
    return viatico;
  }

  /**
   * Asigna un viático a un usuario para una actividad/proyecto.
   * No requiere evidencia (presupuesto anticipado). Entra al mismo flujo de aprobación, salvo lo que asigna dirección:
   * eso ya nace autorizado y solo falta depositarlo (`naceAutorizado`).
   */
  async assign(dto: any, actor: any, companyId?: number | null) {
    if (!actor?.id) {
      throw new ForbiddenException('Se requiere autenticación para asignar viáticos');
    }
    const usuarioId = Number(dto.usuarioId);
    if (!usuarioId) {
      throw new BadRequestException('Debes indicar el usuario beneficiario');
    }
    const actividadId = dto.actividadId ? Number(dto.actividadId) : null;
    let projectId = dto.projectId ? Number(dto.projectId) : null;
    const resolvedCompanyId = await resolveRequiredCompanyId(
      this.prisma,
      companyId ?? (dto.companyId ? Number(dto.companyId) : null),
    );
    projectId = await this.resolveSalesProjectId(actividadId, projectId, resolvedCompanyId);
    const destino = limpiarDestino(dto);
    if (!destino && !actividadId && !projectId) {
      throw new BadRequestException(
        'Di si el viático es de un proyecto, de un servicio u operativo.',
      );
    }

    const beneficiary = await this.prisma.user.findUnique({
      where: { id: usuarioId },
      select: { id: true, nombre: true, isActive: true },
    });
    if (!beneficiary || beneficiary.isActive === false) {
      throw new BadRequestException('El usuario beneficiario no existe o está inactivo');
    }

    const vehicleId = dto.vehicleId ? Number(dto.vehicleId) : null;
    const categoria = this.normalizeCategory(dto.categoria);
    const motivo =
      dto.motivo ??
      dto.concepto ??
      `Viático asignado${actividadId ? ` · OT #${actividadId}` : ''}`;
    if (dto.partes != null) this.revisarPartes(dto.partes, dto.montoSolicitado);
    const autorizado = naceAutorizado(actor, usuarioId);
    const firma: TrailEntry = {
      role: 'ceo',
      userId: Number(actor.id),
      userName: actor.nombre,
      action: 'approve',
      at: new Date().toISOString(),
      note: 'Autorizado al asignarlo',
    };

    const viatico = await this.prisma['viatico'].create({
      data: {
        usuarioId,
        actividadId,
        projectId,
        vehicleId,
        companyId: resolvedCompanyId,
        categoria,
        origen: 'ASIGNACION',
        ...columnasDestino(destino, dto),
        asignadoPorId: Number(actor.id),
        montoSolicitado: dto.montoSolicitado,
        motivo,
        ticketEvidenciaUrl: null,
        approvalStep: 0,
        approvalTrail: autorizado ? [firma] : [],
        estatus: autorizado ? 'Aprobado' : 'Pendiente',
        ...(autorizado ? { montoAprobado: dto.montoSolicitado } : {}),
      },
      include: {
        User: { select: { nombre: true, id: true, avatarUrl: true } },
        Activity: { select: { anNumber: true, id: true } },
        project: { select: { id: true, name: true } },
        asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });

    if (dto.partes != null) {
      await this.persistirReparto(viatico.id, dto.partes, viatico.montoSolicitado, resolvedCompanyId);
    }

    const amount = this.amountOf(viatico);
    const assignerName = actor?.nombre || 'Administración';
    if (autorizado) {
      // La misma referencia que deja la última firma; lleva el id, así que solo se puede poner ya creado.
      const contabilidadRef = `VIAT-${viatico.id}-${workDateKey(new Date())}`;
      await this.prisma['viatico'].update({ where: { id: viatico.id }, data: { contabilidadRef } });
      viatico.contabilidadRef = contabilidadRef;
      await this.audit
        .log({ entityType: 'Viatico', entityId: viatico.id, action: 'APPROVE', changes: { alAsignar: true, contabilidadRef } }, Number(actor.id))
        .catch(() => undefined);
    }
    // Igual que en la solicitud: los avisos esperan el plazo de «Deshacer».
    await avisarSiNoSeDeshizo(
      `viático ${viatico.id}`,
      async () =>
        Boolean(await this.prisma['viatico'].findFirst({ where: { id: viatico.id, deletedAt: null }, select: { id: true } })),
      async () => {
        await this.notificationHierarchy.notifyViaticAssignedToUser(
          usuarioId,
          viatico.id,
          assignerName,
          amount,
          motivo,
        );
        // Ya está autorizado: no hay a quién pedirle firma, sigue el depósito.
        if (autorizado) {
          await this.notificationHierarchy.notifyViaticPorPagar?.({ viaticId: viatico.id, requesterName: beneficiary.nombre, amount });
          return;
        }
        // A quien le toca primero; nunca a quien lo asignó (18-12-2026).
        const avisar = await this.quienFirmaPrimero({ ...viatico, User: undefined, asignadoPor: { roleKey: rolQueFirma(actor) } });
        await this.notificationHierarchy.notifyViaticRequested(
          usuarioId,
          viatico.id,
          `${beneficiary.nombre} (asignado por ${assignerName})`,
          amount,
          ...argumentosDelTurno(avisar),
        );
        this.domainEvents.requestAutoApproval({
          entityType: 'VIATIC',
          entityId: viatico.id,
          userId: usuarioId,
          companyId: viatico.companyId ?? resolvedCompanyId,
          payload: { amount, outOfPolicy: false, origen: 'ASIGNACION' },
        });
      },
    );

    return viatico;
  }

  /**
   * Asigna el mismo viático a varias personas de una vez.
   *
   * Así se asigna de verdad: la cuadrilla sale el lunes a cubrir las
   * actividades de la semana y se le da gasolina y casetas a los cuatro de
   * golpe. Con el endpoint de uno en uno había que repetir la misma captura
   * una vez por persona, y cada repetición es una ocasión de teclear mal el
   * monto.
   *
   * Dos ejes distintos, que se confunden fácil:
   *   - **beneficiarios** → un viático por cabeza; `montoPorPersona` es lo que
   *     recibe cada uno, no el total del lote.
   *   - **actividades** → un solo viático repartido entre ellas, que es lo que
   *     mantiene honesto el costo por proyecto.
   *
   * Se valida TODO antes de crear nada. Un lote a medias deja a unos con
   * dinero y a otros sin él, y nadie se entera de a quién le faltó hasta que
   * reclama.
   */
  async assignLote(dto: any, actor: any, companyId?: number | null) {
    if (!actor?.id) {
      throw new ForbiddenException('Se requiere autenticación para asignar viáticos');
    }

    const soloIdsValidos = (raw: unknown): number[] => [
      ...new Set((Array.isArray(raw) ? raw : []).map((v) => Number(v))),
    ].filter((id) => Number.isInteger(id) && id > 0);

    const usuarioIds = soloIdsValidos(dto?.usuarioIds);
    if (usuarioIds.length === 0) {
      throw new BadRequestException('Elige al menos un beneficiario.');
    }

    const actividadIds = soloIdsValidos(dto?.actividadIds);
    const projectId = dto?.projectId ? Number(dto.projectId) : null;
    const destino = limpiarDestino(dto ?? {});
    if (actividadIds.length === 0 && !projectId && !destino) {
      throw new BadRequestException(
        'Di si el viático es de un proyecto, de un servicio u operativo.',
      );
    }

    const tenantId = await resolveRequiredCompanyId(
      this.prisma,
      companyId ?? (dto?.companyId ? Number(dto.companyId) : null),
    );

    // Beneficiarios: que existan, que estén activos y que sean de esta empresa.
    const beneficiarios = await this.prisma.user.findMany({
      where: { id: { in: usuarioIds } },
      select: { id: true, nombre: true, isActive: true },
    });
    const porId = new Map(beneficiarios.map((u) => [u.id, u]));
    const inexistentes = usuarioIds.filter((id) => !porId.has(id));
    if (inexistentes.length > 0) {
      throw new BadRequestException(
        `No encontramos ${inexistentes.length === 1 ? 'al beneficiario' : 'a los beneficiarios'} ` +
          `${inexistentes.map((id) => `#${id}`).join(', ')}.`,
      );
    }
    const inactivos = beneficiarios.filter((u) => u.isActive === false);
    if (inactivos.length > 0) {
      throw new BadRequestException(
        `${inactivos.map((u) => u.nombre).join(', ')} ` +
          `${inactivos.length === 1 ? 'está inactivo' : 'están inactivos'}: ` +
          'quítalo de la lista antes de asignar.',
      );
    }

    // Actividades: de esta empresa. Repartir hacia la actividad de otra
    // empresa sería una fuga de datos disfrazada de contabilidad.
    if (actividadIds.length > 0) {
      const existentes = await this.prisma.activity.findMany({
        where: { id: { in: actividadIds }, ...companyWhere(tenantId) },
        select: { id: true },
      });
      const encontradas = new Set(existentes.map((a) => a.id));
      const faltantes = actividadIds.filter((id) => !encontradas.has(id));
      if (faltantes.length > 0) {
        throw new BadRequestException(
          `No encontramos ${faltantes.length === 1 ? 'la actividad' : 'las actividades'} ` +
            `${faltantes.map((id) => `#${id}`).join(', ')} en tu empresa.`,
        );
      }
    }

    const montoPorPersona = Number(dto?.montoPorPersona);
    if (!Number.isFinite(montoPorPersona) || montoPorPersona <= 0) {
      throw new BadRequestException('El monto por persona debe ser mayor que cero.');
    }

    // Con una sola actividad el viático cuelga de ella, como siempre. Con
    // varias, `actividadId` queda como ancla y el reparto es quien manda.
    const actividadId = actividadIds[0] ?? null;
    const partes =
      actividadIds.length > 1
        ? repartirEnPartesIguales(montoPorPersona, actividadIds)
        : undefined;

    const motivo = this.motivoDeLote(dto, actividadIds.length);

    const creados: any[] = [];
    for (const usuarioId of usuarioIds) {
      creados.push(
        await this.assign(
          {
            usuarioId,
            actividadId,
            projectId,
            vehicleId: dto?.vehicleId ? Number(dto.vehicleId) : null,
            categoria: dto?.categoria,
            montoSolicitado: montoPorPersona,
            motivo,
            partes,
            ...(destino ?? { foraneo: esForaneo(dto ?? {}) }),
          },
          actor,
          tenantId,
        ),
      );
    }

    return {
      creados: creados.length,
      montoPorPersona,
      montoTotal: Number((montoPorPersona * creados.length).toFixed(2)),
      actividadesCubiertas: actividadIds.length,
      viaticos: creados,
    };
  }

  /**
   * El texto que verá quien lo reciba y quien lo apruebe. Un viático semanal
   * sin decir de qué semana es imposible de conciliar tres meses después.
   */
  private motivoDeLote(dto: any, cuantasActividades: number): string {
    const base = String(dto?.motivo ?? '').trim();
    const periodo = this.periodoLegible(dto?.desde, dto?.hasta);
    const cobertura =
      cuantasActividades > 1 ? `${cuantasActividades} actividades` : null;
    const partes = [base || 'Viático asignado', periodo, cobertura].filter(Boolean);
    return partes.join(' · ').slice(0, 255);
  }

  private periodoLegible(desde?: string, hasta?: string): string | null {
    const dia = (v?: string) => {
      if (!v) return null;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const a = dia(desde);
    const b = dia(hasta);
    if (!a && !b) return null;
    const fmt = (d: Date) =>
      d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    if (a && b) return `del ${fmt(a)} al ${fmt(b)}`;
    return a ? `desde el ${fmt(a)}` : `hasta el ${fmt(b!)}`;
  }

  /**
   * Sustituye el reparto de un viático. Una lista vacía lo deja sin repartir:
   * vuelve a ser el viático de una sola actividad de toda la vida.
   *
   * Solo hasta que se paga. Después el asiento contable ya salió y mover la
   * imputación cambiaría un P&L que alguien ya firmó.
   */
  async setReparto(id: number, partesRaw: unknown, actor: any, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const viatico = await this.prisma['viatico'].findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
      select: { id: true, usuarioId: true, estatus: true, montoSolicitado: true, companyId: true },
    });
    assertCompanyAccess(viatico, tenantId, 'Viático');

    this.assertPuedeTocarSuViatico(viatico, actor, 'repartir');

    if (viatico.estatus === 'Pagado') {
      throw new BadRequestException(
        'Este viático ya se pagó y su costo ya está en la contabilidad. ' +
          'Para cambiar el reparto, pídele a contabilidad una corrección del asiento.',
      );
    }

    const partes = await this.persistirReparto(id, partesRaw, viatico.montoSolicitado, tenantId);
    await this.audit
      .log(
        {
          entityType: 'Viatico',
          entityId: id,
          action: 'SET_REPARTO',
          changes: { partes: partes.length, actividades: partes.map((p) => p.actividadId) },
        },
        actor?.id,
      )
      .catch(() => undefined);

    return this.findOne(id, undefined, tenantId);
  }

  /**
   * Cierra el círculo del anticipo: se entregó un monto, se comprueba con
   * tickets y queda un saldo a favor o en contra.
   *
   * Sin esto solo existía «monto solicitado»: nadie sabía si el dinero volvió.
   */
  async comprobar(
    id: number,
    dto: { montoComprobado: unknown; ticketEvidenciaUrl?: string | null; nota?: string | null; foto?: Buffer },
    actor: any,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const viatico = await this.prisma['viatico'].findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(viatico, tenantId, 'Viático');

    this.assertPuedeTocarSuViatico(viatico, actor, 'comprobar');

    if (!['Aprobado', 'Pagado'].includes(viatico.estatus)) {
      throw new BadRequestException(
        `Este viático está en «${viatico.estatus}»: todavía no se ha entregado dinero que comprobar, espera a que se autorice y vuelve a intentarlo.`,
      );
    }

    const comprobadoCent = aCentavos(dto.montoComprobado);
    if (!Number.isFinite(comprobadoCent) || comprobadoCent < 0) {
      throw new BadRequestException(
        'Captura cuánto se comprobó con tickets. Si no se gastó nada, captura 0.',
      );
    }

    const entregadoCent = aCentavos(viatico.montoAprobado ?? viatico.montoSolicitado);
    if (comprobadoCent > entregadoCent * 2) {
      throw new BadRequestException(
        'Lo comprobado supera al doble de lo entregado: revisa la cifra y, si de verdad se gastó tanto de más, levanta un viático nuevo por la diferencia en vez de inflar este.',
      );
    }

    const evidencia = typeof dto.ticketEvidenciaUrl === 'string' ? dto.ticketEvidenciaUrl.trim() : '';
    // Quien gastó comprueba con fotos y administración las revisa: un total tecleado no cierra su propio viático.
    if (Number(viatico.usuarioId) === Number(actor?.id)) {
      if (!evidencia || !dto.foto?.length || !this.tickets) {
        throw new BadRequestException(
          'Sube la foto de cada ticket en «Comprobar con tickets»: administración la revisa y entonces cuenta como comprobado.',
        );
      }
      await this.tickets.crearTicket(
        actor,
        tenantId,
        { viaticoId: id, monto: comprobadoCent / 100, notas: dto.nota?.trim() || undefined },
        evidencia,
        dto.foto,
      );
      return this.findOne(id, undefined, tenantId);
    }
    const trailEntry: TrailEntry = {
      role: this.resolveActorRole(actor) ?? 'comprobacion',
      userId: actor?.id ?? 0,
      userName: actor?.nombre ?? 'Comprobación',
      action: 'comprobar',
      at: new Date().toISOString(),
      note:
        (typeof dto.nota === 'string' && dto.nota.trim()) ||
        `Comprobado ${(comprobadoCent / 100).toFixed(2)} de ${(entregadoCent / 100).toFixed(2)}`,
    };
    const trail = appendTrail(viatico.approvalTrail as TrailEntry[] | null, trailEntry);

    const updated = await this.prisma['viatico'].update({
      where: { id },
      data: {
        montoComprobado: comprobadoCent / 100,
        fechaComprobacion: new Date(),
        comprobadoPorId: actor?.id ?? null,
        approvalTrail: trail,
        ...(evidencia ? { ticketEvidenciaUrl: evidencia } : {}),
      },
      include: {
        User: { select: { id: true, nombre: true, avatarUrl: true } },
        repartos: { select: { id: true, actividadId: true, monto: true, nota: true } },
      },
    });
    this.anotarCambio(id, viatico, updated, actor?.id, tenantId);

    await this.audit
      .log(
        {
          entityType: 'Viatico',
          entityId: id,
          action: 'COMPROBAR',
          changes: { montoComprobado: comprobadoCent / 100 },
        },
        actor?.id,
      )
      .catch(() => undefined);

    return { ...updated, liquidacion: resumenLiquidacion(updated) };
  }

  /**
   * Quien no administra viáticos solo puede tocar los suyos.
   *
   * No añade permisos: `viatics.manage` sigue siendo lo que habilita operar
   * sobre los de terceros; esto solo evita que `viatics.create` sirva para
   * repartir o comprobar el viático de otra persona.
   */
  private assertPuedeTocarSuViatico(
    viatico: { usuarioId: number },
    actor: any,
    accion: 'repartir' | 'comprobar',
  ) {
    const administra =
      actor?.isSuperAdmin ||
      actor?.permissions?.includes('viatics.manage') ||
      actor?.permissions?.includes('CONSOLE_ADMIN');
    if (administra && !sinViaticosAjenos(actor)) return;
    if (Number(viatico.usuarioId) === Number(actor?.id)) return;
    throw new ForbiddenException(
      `Solo puedes ${accion} tus propios viáticos: este es de otra persona, pídeselo a quien administra viáticos.`,
    );
  }

  async findAll(currentUser?: any, query?: PaginationQueryDto, companyId?: number | null) {
    const include = {
      Activity: { include: { project: { select: { title: true } } } },
      User: true,
      project: { select: { id: true, name: true } },
      proyecto: { select: { id: true, title: true } },
      servicioCliente: { select: { id: true, nombre: true } },
      vehicle: { select: { id: true, nombre: true, placas: true } },
      repartos: {
        select: { id: true, actividadId: true, monto: true, nota: true },
        orderBy: { id: 'asc' as const },
      },
      // Los tickets que esperan a la gestora, para que el saldo diga «en revisión» en vez de parecer que no se subieron.
      tickets: TICKETS_DE_LIQUIDACION,
    };
    const where = this.buildListWhere(currentUser, companyId);

    const mapRow = ({ tickets, ...row }: any) => ({
      ...montosEnNumero(row),
      actividad: row.Activity,
      usuario: row.User,
      ...comprobacionParaApps(row, tickets),
      /** A qué se carga, ya resuelto: la misma separación (proyecto, servicio u operativo) en la web y en las apps. */
      cargo: destinoDeFila(row),
      /** Tope por día (comida) o por noche (hotel), para que quien autoriza recorte sin hacer cuentas. */
      topePorUnidad: topeDeViatico(row.categoria),
    });

    const memoria: MemoriaDeFirmas = new Map();
    // Solo los abiertos llevan la cuenta de si quien mira puede decidir; los cerrados van en falso sin consultar.
    const conDecision = async (rows: any[]) => {
      const aprobados = currentUser ? rows.filter((r) => r.estatus === 'Aprobado') : [];
      const nomina = aprobados.length ? await pagadoPorNomina(this.prisma, companyId ?? aprobados[0].companyId, aprobados.map((r) => r.id)) : null;
      return Promise.all(
        rows.map(async (row) => ({
          ...mapRow(row),
          ...faltaDepositar(row, sumaPorNomina(nomina?.get(row.id))),
          puedeDecidir: currentUser ? await this.puedeDecidir(row, currentUser, companyId, memoria) : { aprobar: false, rechazar: false },
        })),
      );
    };

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma['viatico'].findMany({
          where,
          include,
          orderBy: { fechaSolicitud: 'desc' },
          skip: query.skip,
          take: query.take,
        }),
        this.prisma['viatico'].count({ where }),
      ]);
      return buildPaginatedResponse(await conDecision(data), total, query);
    }

    const data = await this.prisma['viatico'].findMany({
      where,
      include,
      orderBy: { fechaSolicitud: 'desc' },
      take: DEFAULT_LIST_TAKE,
    });
    // Los 200 más recientes y, además, todo lo que sigue abierto: uno viejo sin comprobar no se puede perder de vista.
    if (data.length === DEFAULT_LIST_TAKE && currentUser) {
      const sinCubrir = await pagadosSinCubrir(this.prisma, requireCompanyId(companyId));
      const abiertos = await this.prisma['viatico'].findMany({
        where: {
          AND: [where, { id: { notIn: data.map((v: { id: number }) => v.id) } }, { OR: [{ estatus: { in: ['Pendiente', 'Aprobado'] } }, { id: { in: sinCubrir } }] }],
        },
        include,
        orderBy: { fechaSolicitud: 'desc' },
        take: DEFAULT_LIST_TAKE,
      });
      data.push(...abiertos);
    }
    return conDecision(data);
  }

  /**
   * Viáticos de una actividad: los que cuelgan de ella y los repartidos que le
   * cargan una parte. Sin lo segundo, una actividad que comparte el viaje se
   * vería «sin viáticos» aunque esté pagando la mitad de la gasolina.
   */
  async findByActivity(actividadId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const data = await this.prisma['viatico'].findMany({
      where: {
        deletedAt: null,
        ...companyWhere(tenantId),
        OR: [{ actividadId }, { repartos: { some: { actividadId } } }],
      },
      include: {
        Activity: true,
        User: true,
        repartos: {
          select: { id: true, actividadId: true, monto: true, nota: true },
          orderBy: { id: 'asc' },
        },
      tickets: TICKETS_DE_LIQUIDACION,
      },
      orderBy: { fechaSolicitud: 'desc' },
    });
    return data.map(({ tickets, ...row }: any) => ({
      ...row,
      actividad: row.Activity,
      usuario: row.User,
      ...comprobacionParaApps(row, tickets),
      /** Lo que carga ESTA actividad: su parte del reparto, o el total si no hay reparto. */
      montoEnEstaActividad:
        row.repartos?.length > 0
          ? Number(row.repartos.find((p: any) => p.actividadId === actividadId)?.monto ?? 0)
          : this.amountOf(row),
    }));
  }

  async findByAllowedUsers(userIds: number[], companyId?: number | null) {
    if (!userIds?.length) return [];
    const tenantId = requireCompanyId(companyId);
    const data = await this.prisma['viatico'].findMany({
      where: { usuarioId: { in: userIds }, deletedAt: null, ...companyWhere(tenantId) },
      include: { Activity: true, User: true, tickets: TICKETS_DE_LIQUIDACION },
    });
    return data.map(({ tickets, ...row }: any) => ({
      ...row,
      actividad: row.Activity,
      usuario: row.User,
      ...comprobacionParaApps(row, tickets),
    }));
  }

  async findOne(id: number, currentUser?: any, companyId?: number | null) {
    const where = { id, ...this.buildListWhere(currentUser, companyId) };
    const row = await this.prisma['viatico'].findFirst({
      where,
      include: {
        Activity: { include: { project: { select: { title: true } } } },
        User: true,
        project: { select: { id: true, name: true } },
        proyecto: { select: { id: true, title: true } },
        servicioCliente: { select: { id: true, nombre: true } },
        vehicle: { select: { id: true, nombre: true, placas: true } },
        repartos: {
          select: {
            id: true,
            actividadId: true,
            monto: true,
            nota: true,
            actividad: { select: { id: true, anNumber: true, titulo: true } },
          },
          orderBy: { id: 'asc' },
        },
        _count: { select: { tickets: true } },
        tickets: TICKETS_DE_LIQUIDACION,
      },
    });
    if (!row && currentUser) {
      const exists = await this.prisma['viatico'].findUnique({ where: { id }, select: { id: true } });
      if (exists) throw new ForbiddenException('No tienes acceso a este viático');
    }
    if (row) assertCompanyAccess(row, companyId, 'Viático');
    if (!row) return row;
    const { _count, tickets, ...resto } = row as any;
    // Solo a quien abre el detalle de uno por pagar: cuánto depositar si la nómina ya le devolvió algo.
    const yaPagado =
      currentUser && resto.estatus === 'Aprobado'
        ? sumaPorNomina((await pagadoPorNomina(this.prisma, companyId ?? resto.companyId, [id])).get(id))
        : 0;
    return {
      ...montosEnNumero(resto),
      // Con los mismos nombres que la lista: sin ellos la app aprobaba sin decir de quién ni para qué.
      actividad: resto.Activity,
      usuario: resto.User,
      ...comprobacionParaApps(resto, tickets),
      cargo: destinoDeFila(resto),
      ...faltaDepositar(resto, yaPagado),
      // Solo con sesión (la vista del detalle): si te toca regresar la decisión, con la regla de `revertirDecision`.
      // Y si te toca firmarlo: quien llega desde el aviso no pasó por la lista.
      ...(currentUser ? { puedeDecidir: await this.puedeDecidir(resto, currentUser, companyId), puedeRegresar: puedeRegresarViatico(resto, currentUser, Number(_count?.tickets ?? 0)) } : {}),
    };
  }

  /**
   * Si quien mira puede autorizar o rechazar este viático ahora, con las mismas reglas que `approveOrReject`
   * (auditoría 19-12): así la pantalla no enseña «Autorizar» a quien el servidor se lo va a negar.
   */
  async puedeDecidir(viatico: any, actor: any, companyId?: number | null, memoria?: MemoriaDeFirmas): Promise<{ aprobar: boolean; rechazar: boolean; motivo?: string; espera?: string }> {
    if (!actor?.id || ['Rechazado', 'Aprobado', 'Pagado'].includes(viatico?.estatus)) return { aprobar: false, rechazar: false };
    try {
      return await firmaDe(this.prisma, this.reglasAprobacion, viatico, actor, companyId, memoria);
    } catch {
      return { aprobar: false, rechazar: false };
    }
  }

  async approveOrReject(
    id: number,
    actor: any,
    action: 'approve' | 'reject',
    note?: string,
    companyId?: number | null,
    montoAprobado?: unknown,
  ) {
    const viatico = await this.findOne(id, undefined, companyId);
    if (!viatico) throw new BadRequestException('Viático no encontrado');
    if (['Rechazado', 'Aprobado', 'Pagado'].includes(viatico.estatus)) {
      const autorizada = viatico.estatus !== 'Rechazado';
      const quien = quienDecidio(viatico.approvalTrail, autorizada);
      return { ...viatico, avisoDecision: avisoDeDecisionRepetida(action, { autorizada, quien }, actor?.id) };
    }

    const amount = this.amountOf(viatico);

    // Quien autoriza puede recortar la cifra —«te doy 800, no 1,200»—, nunca
    // subirla: eso sería aprobar un gasto que nadie pidió ni revisó.
    let aprobadoCent: number | null = null;
    if (action === 'approve' && montoAprobado != null && montoAprobado !== '') {
      aprobadoCent = aCentavos(montoAprobado);
      const solicitadoCent = aCentavos(amount);
      if (!Number.isFinite(aprobadoCent) || aprobadoCent <= 0) {
        throw new BadRequestException(
          'El monto autorizado tiene que ser mayor que cero: si no vas a autorizar nada, rechaza la solicitud.',
        );
      }
      if (aprobadoCent > solicitadoCent) {
        throw new BadRequestException(
          `No puedes autorizar más de lo solicitado (${(solicitadoCent / 100).toFixed(2)}): si hace falta más dinero, que la persona levante otro viático por la diferencia.`,
        );
      }
    }
    // Primero el project manager y luego el dueño, en ese orden (21-12-2026): las reglas y sus motivos viven en
    // `autorizan-viaticos.ts`, las mismas que enseñan o esconden el botón.
    const { chain, personas } = await firmasDeViatico(this.prisma, this.reglasAprobacion, viatico as any, companyId);
    const step = viatico.approvalStep ?? 0;
    const actorRole = rolQueFirma(actor);
    const puede = firmaPosible(chain, viatico as any, actor, personas);
    if (action === 'approve' ? !puede.aprobar : !puede.rechazar) {
      throw new ForbiddenException(puede.motivo ?? 'No tienes permisos para autorizar en este paso del flujo');
    }
    const cubrioDireccion = loCubreDireccion(chain, step, viatico as any, personas);

    const recorte =
      aprobadoCent != null && aprobadoCent !== aCentavos(amount)
        ? `Autoriza ${(aprobadoCent / 100).toFixed(2)} de ${amount.toFixed(2)} solicitados`
        : null;
    const trailEntry: TrailEntry = {
      // Con qué puesto firmó: el del paso, o dirección si lo cubrió o lo rechazó antes de su turno.
      role: actorRole ?? stepRoleAt(chain, pasoVigente(chain, step)) ?? 'unknown',
      userId: actor.id,
      userName: actor.nombre,
      action,
      at: new Date().toISOString(),
      note: [note?.trim(), recorte].filter(Boolean).join(' · ') || undefined,
      ...(recorte && aprobadoCent != null ? { monto: aprobadoCent / 100 } : {}),
    };
    const trail = appendTrail(viatico.approvalTrail as TrailEntry[] | null, trailEntry);

    // Reclama el registro condicionado a su estatus/paso ya leídos: si otra
    // aprobación/rechazo concurrente ya lo movió, esta actualización afecta 0
    // filas en vez de aplicarse igual sobre un estado obsoleto y duplicar el
    // avance del flujo (p. ej. dos clics rápidos en "Aprobar").
    // También contra el monto que se leyó: si quien lo pidió lo corrigió en este instante, no se autoriza una cifra
    // que quien decide no vio.
    const claimWhere = {
      id,
      estatus: viatico.estatus,
      approvalStep: viatico.approvalStep,
      montoSolicitado: viatico.montoSolicitado,
    };

    if (action === 'reject') {
      const claim = await this.prisma['viatico'].updateMany({
        where: claimWhere,
        data: { estatus: 'Rechazado', approvalTrail: trail },
      });
      if (claim.count === 0) throw new BadRequestException('Este viático ya fue actualizado por otra solicitud');
      const updated = await this.prisma['viatico'].findUnique({
        where: { id },
        include: { User: { select: { id: true, nombre: true, avatarUrl: true } } },
      });
      this.anotarCambio(id, viatico, updated, actor?.id, companyId);
      if (updated?.usuarioId) {
        await this.notificationHierarchy.notifyViaticReview(updated.usuarioId, id, 'rejected', 0, note);
      }
      await this.audit
        .log({ entityType: 'Viatico', entityId: id, action: 'REJECT', changes: { note } }, actor?.id)
        .catch(() => undefined);
      return updated;
    }

    const nextStep = pasoSiguiente(chain, step, cubrioDireccion);
    if (isTerminalApproved(nextStep, chain)) {
      const contabilidadRef = `VIAT-${id}-${workDateKey(new Date())}`;
      const claim = await this.prisma['viatico'].updateMany({
        where: claimWhere,
        data: {
          approvalStep: nextStep,
          approvalTrail: trail,
          estatus: 'Aprobado',
          contabilidadRef,
          // Se sella lo entregado. Sin esto no hay contra qué comprobar los
          // tickets después: solo quedaría lo que alguien pidió, no lo que se dio.
          // Si nadie cambia la cifra en este paso, vale la del anterior (p. ej. lo que recortó el project manager).
          montoAprobado: (aprobadoCent ?? aCentavos(montoQueVa(amount, viatico.approvalTrail))) / 100,
        },
      });
      if (claim.count === 0) throw new BadRequestException('Este viático ya fue actualizado por otra solicitud');
      const updated = await this.prisma['viatico'].findUnique({
        where: { id },
        include: {
          User: { select: { id: true, nombre: true, avatarUrl: true } },
          Activity: { select: { anNumber: true } },
        },
      });
      this.anotarCambio(id, viatico, updated, actor?.id, companyId);
      if (updated?.usuarioId) {
        await this.notificationHierarchy.notifyViaticReview(updated.usuarioId, id, 'approved', Number(updated.montoAprobado ?? amount));
      }
      // Administración ya no firma, así que aquí se entera de que ya puede pagarlo.
      await this.notificationHierarchy.notifyViaticPorPagar?.({
        viaticId: id,
        requesterName: updated?.User?.nombre ?? 'Un compañero',
        amount: Number(updated?.montoAprobado ?? amount),
      });
      await this.audit
        .log({ entityType: 'Viatico', entityId: id, action: 'APPROVE', changes: { contabilidadRef } }, actor?.id)
        .catch(() => undefined);
      return updated;
    }

    const claim = await this.prisma['viatico'].updateMany({
      where: claimWhere,
      data: { approvalStep: nextStep, approvalTrail: trail, estatus: 'Pendiente' },
    });
    if (claim.count === 0) throw new BadRequestException('Este viático ya fue actualizado por otra solicitud');
    await this.audit
      .log(
        { entityType: 'Viatico', entityId: id, action: 'APPROVE_STEP', changes: { nextStep } },
        actor?.id,
      )
      .catch(() => undefined);
    const avanzado = await this.prisma['viatico'].findUnique({
      where: { id },
      include: { User: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    this.anotarCambio(id, viatico, avanzado, actor?.id, companyId);
    // Avisa solo a quien le toca ahora: a los demás «ya llegó a tu paso» no les sería cierto.
    const siguiente = await turnoDe(this.prisma, this.reglasAprobacion, { ...(viatico as any), approvalStep: nextStep }, companyId).catch(() => null);
    if (siguiente) {
      void this.notificationHierarchy
        .notifyViaticNextApprover({
          viaticId: id,
          requesterName: avanzado?.User?.nombre ?? 'Un compañero',
          amount: montoQueVa(amount, trail),
          ...turnoParaAviso(siguiente),
          companyId: viatico.companyId ?? companyId ?? null,
        })
        .catch(() => undefined);
    }
    return avanzado;
  }

  /**
   * Regresar una decisión (Adam, 20-12-2026). Autorizado o rechazado vuelve a pendiente y empieza su cadena de firmas
   * otra vez; pagado vuelve a autorizado solo con el dueño, revirtiendo la póliza del pago. Si ya tiene comprobantes
   * no se reabre el pago: primero se resuelven los tickets. Motivo obligatorio y antes/después en la bitácora.
   */
  async revertirDecision(id: number, actor: QuienRevierte & { nombre?: string | null }, motivo: string, companyId?: number | null) {
    const texto = String(motivo ?? '').trim();
    if (texto.length < 10) throw new BadRequestException('Escribe el motivo (al menos 10 caracteres).');
    const tenantId = requireCompanyId(companyId);
    const viatico = await this.prisma['viatico'].findFirst({ where: { id, deletedAt: null, ...companyWhere(tenantId) } });
    assertCompanyAccess(viatico, tenantId, 'Viático');
    const no = motivoParaNoRevertir(
      { estatusPago: viatico.estatus, usuarioId: viatico.usuarioId, createdById: viatico.asignadoPorId ?? null, montoSolicitado: viatico.montoSolicitado },
      actor,
      'viático',
    );
    if (no) throw new ForbiddenException(no);
    const pagado = viatico.estatus === 'Pagado';
    const actorId = Number(actor.id);
    // Con comprobantes ya cargados (se pueden subir desde «Aprobado») no se reabre: primero se resuelven los tickets.
    const tickets = await this.prisma.viaticoTicket.count({ where: { viaticoId: id } });
    if (tickets > 0 && viatico.estatus !== 'Rechazado') {
      throw new BadRequestException('Este viático ya tiene comprobantes: resuélvelos antes de regresar la decisión.');
    }
    const trail = appendTrail(viatico.approvalTrail as TrailEntry[] | null, {
      role: 'correccion',
      userId: actorId,
      userName: actor.nombre ?? undefined,
      action: 'revert',
      at: new Date().toISOString(),
      note: pagado ? `Pago reabierto: ${texto}` : `Regresado a pendiente: ${texto}`,
    });
    const data = pagado
      ? { estatus: 'Aprobado', journalEntryId: null, pagadoAt: null, pagadoPorId: null, comprobantePagoUrl: null, contabilidadRef: null, approvalTrail: trail }
      : { estatus: 'Pendiente', approvalStep: 0, montoAprobado: null, contabilidadRef: null, approvalTrail: trail };
    // Primero se reclama el registro (lo que serializa contra «pagar» y contra un doble toque); luego la contrapóliza.
    const claim = await this.prisma['viatico'].updateMany({
      where: { id, estatus: viatico.estatus, deletedAt: null, ...companyWhere(tenantId) },
      data,
    });
    if (claim.count === 0) throw new BadRequestException('Este viático ya fue actualizado por otra solicitud');
    let reversaId: number | null = null;
    if (pagado && viatico.journalEntryId) {
      try {
        reversaId = (await this.accounting.reverseJournalEntry(viatico.journalEntryId, actorId, tenantId)).id;
      } catch (error) {
        // Si la contrapóliza no se pudo (periodo cerrado…), el viático vuelve a como estaba: nada a medias.
        await this.prisma['viatico'].updateMany({
          where: { id, estatus: 'Aprobado', journalEntryId: null },
          data: {
            estatus: 'Pagado',
            journalEntryId: viatico.journalEntryId,
            pagadoAt: viatico.pagadoAt,
            pagadoPorId: viatico.pagadoPorId,
            comprobantePagoUrl: viatico.comprobantePagoUrl,
            contabilidadRef: viatico.contabilidadRef,
            approvalTrail: viatico.approvalTrail ?? undefined,
          },
        });
        throw error;
      }
    }
    const updated = await this.prisma['viatico'].findUnique({
      where: { id },
      include: { User: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    this.anotarCambio(id, viatico, updated, actorId, tenantId);
    await this.prisma.auditLog
      .create({
        data: {
          entityType: 'Viatico',
          entityId: id,
          action: pagado ? 'pago_revertido' : 'decision_revertida',
          previousData: JSON.parse(JSON.stringify(viatico)),
          changes: { motivo: texto, de: viatico.estatus, a: data.estatus, contrapolizaId: reversaId, despues: JSON.parse(JSON.stringify(updated)) },
          userId: actorId,
          companyId: tenantId,
          source: 'correccion',
        },
      })
      .catch((e) => this.bitacora.error(`Bitácora de la corrección del viático ${id} sin guardar: ${String(e)}`));
    // Vuelve a esperar firma: al decidirse se quitó el aviso de quien autoriza y nadie se enteraba de que regresó.
    if (updated?.estatus === 'Pendiente') {
      void this.notificationHierarchy
        .notifyViaticNextApprover({
          viaticId: id,
          requesterName: updated.User?.nombre ?? 'Un compañero',
          amount: this.amountOf(updated),
          ...turnoParaAviso(await this.quienFirmaPrimero({ ...updated, User: undefined })),
          companyId: tenantId,
        })
        ?.catch(() => undefined);
    }
    return updated;
  }

  /**
   * `pago.monto` es lo que quien paga dice haber depositado. Solo hace falta si la nómina ya le devolvió parte: entonces se
   * deposita el resto, y si ya se le devolvió todo se cierra sin depósito ni póliza (24-12-2026).
   */
  async markPagado(id: number, actorId?: number, companyId?: number | null, pago: { comprobanteUrl?: string | null; monto?: number | null } = {}) {
    const viatico = await this.findOne(id, undefined, companyId);
    if (viatico?.estatus === 'Pagado') {
      throw new BadRequestException('Este viático ya está pagado: no hace falta registrarlo otra vez. Actualiza la pantalla.');
    }
    if (!viatico || viatico.estatus !== 'Aprobado') {
      throw new BadRequestException('Este viático todavía no está aprobado: se paga cuando dirección lo aprueba.');
    }
    const autorizado = this.amountOf({ montoSolicitado: viatico.montoAprobado ?? viatico.montoSolicitado });
    const enNomina = (await pagadoPorNomina(this.prisma, companyId ?? viatico.companyId, [id])).get(id) ?? [];
    const yaPagado = sumaPorNomina(enNomina);
    const deposito = porDepositar(autorizado, yaPagado);
    if (yaPagado > 0 && deposito > 0 && Math.round((pago.monto ?? -1) * 100) !== Math.round(deposito * 100)) {
      throw new ConflictException(
        `Por nómina ya se le pagaron ${enPesos(yaPagado)} de este viático: deposita solo ${enPesos(deposito)}. Actualiza la pantalla y vuelve a registrarlo.`,
      );
    }
    if (deposito > 0 && pago.comprobanteUrl === null) throw new BadRequestException('Sube el comprobante del envío');

    let journalEntryId = viatico.journalEntryId as number | null | undefined;
    let contabilidadRef = viatico.contabilidadRef as string | null | undefined;
    if (!journalEntryId && actorId && deposito > 0) {
      const entry = await this.accounting.postOperationalDisbursement({
        kind: 'viatic',
        entityId: id,
        // Se contabiliza lo autorizado, no lo pedido: si el jefe recortó la
        // cifra, la póliza tiene que salir por lo que de verdad se entregó.
        amount: deposito,
        date: viatico.fechaSolicitud,
        description: `Pago viático #${id}: ${viatico.motivo || viatico.categoria || 'Viático'}`,
        userId: actorId,
        // Sin la empresa, la póliza automática fallaba con 403 al contabilizarse
        // y "marcar pagado" reventaba entero.
        companyId: companyId ?? viatico.companyId,
      });
      journalEntryId = entry.id;
      contabilidadRef = entry.entryNumber;
    }

    // Reclama el pago condicionado al estatus ya leído, como la autorización: si otra petición (un doble toque) ya lo
    // pagó, esta afecta 0 filas y no deja un segundo «lo pagó» idéntico en el historial.
    const claim = await this.prisma['viatico'].updateMany({
      where: { id, estatus: viatico.estatus },
      data: {
        estatus: 'Pagado',
        pagadoAt: new Date(),
        pagadoPorId: actorId ?? null,
        ...(pago.comprobanteUrl ? { comprobantePagoUrl: pago.comprobanteUrl } : {}),
        ...(yaPagado > 0
          ? {
              approvalTrail: appendTrail(viatico.approvalTrail as TrailEntry[] | null, {
                role: 'pago',
                userId: Number(actorId) || 0,
                action: 'deposito',
                at: new Date().toISOString(),
                monto: deposito,
                porNomina: enNomina,
                note: deposito > 0
                  ? `Se depositaron ${enPesos(deposito)}; ${enPesos(yaPagado)} ya se habían pagado por nómina`
                  : `Sin depósito: ${enPesos(yaPagado)} ya se habían pagado por nómina`,
              }),
            }
          : {}),
        journalEntryId: journalEntryId ?? undefined,
        contabilidadRef: contabilidadRef || `VIAT-${id}-${workDateKey(new Date())}`,
      },
    });
    if (claim.count === 0) {
      // Otra petición lo movió (p. ej. alguien regresó la decisión): la póliza que esta acaba de levantar no debe
      // quedar contabilizada sobre un viático que no se pagó.
      if (journalEntryId && journalEntryId !== viatico.journalEntryId && actorId) {
        await this.accounting
          .reverseJournalEntry(journalEntryId, actorId, companyId ?? viatico.companyId)
          .catch((e) => this.bitacora.error(`Póliza ${journalEntryId} del viático ${id} sin revertir: ${String(e)}`));
      }
      throw new BadRequestException('Este viático ya fue actualizado por otra solicitud');
    }
    const updated = await this.prisma['viatico'].findUnique({
      where: { id },
      include: { User: { select: { id: true, nombre: true, avatarUrl: true } }, journalEntry: true },
    });
    this.anotarCambio(id, viatico, updated, actorId, companyId);
    // Al técnico: ya tiene el dinero y lo que sigue es subir tickets (antes no se enteraba del depósito).
    if (updated?.usuarioId && updated.usuarioId !== actorId && deposito > 0) {
      void this.notificationHierarchy
        .notifyViaticReview(updated.usuarioId, id, 'paid', yaPagado > 0 ? deposito : this.amountOf(updated))
        .catch(() => undefined);
    }
    await this.audit
      .log(
        {
          entityType: 'Viatico',
          entityId: id,
          action: 'MARK_PAID',
          changes: { journalEntryId, contabilidadRef },
        },
        actorId,
      )
      .catch(() => undefined);
    return updated;
  }

  /**
   * Lo que quien pidió el viático puede corregir o retirar: su propia solicitud (no una asignación que le hizo otra
   * persona), todavía pendiente, en el primer paso y sin una sola firma en el rastro. Si no, dice por qué.
   */
  private async viaticoPropioSinTocar(id: number, actorId: number | null | undefined, tenantId: number) {
    const viatico = await this.prisma['viatico'].findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(viatico, tenantId, 'Viático');
    const yo = Number(actorId);
    if (!Number.isInteger(yo) || yo <= 0 || Number(viatico.usuarioId) !== yo) {
      throw new ForbiddenException('Solo quien pidió el viático lo puede corregir o cancelar');
    }
    if (viatico.origen !== 'SOLICITUD') {
      throw new BadRequestException('Este viático te lo asignaron: pídele a quien lo asignó que lo cambie.');
    }
    // Una decisión regresada (acción «revert») borra las firmas anteriores: cuenta lo que vino después.
    const rastro = Array.isArray(viatico.approvalTrail) ? (viatico.approvalTrail as Array<{ action?: string }>) : [];
    const ultimoRegreso = rastro.map((x) => x?.action).lastIndexOf('revert');
    const firmas = rastro.slice(ultimoRegreso + 1).length;
    if (
      viatico.estatus !== 'Pendiente' ||
      Number(viatico.approvalStep ?? 0) > 0 ||
      firmas > 0 ||
      viatico.journalEntryId
    ) {
      throw new BadRequestException(VIATICO_YA_REVISADO);
    }
    return viatico;
  }

  /**
   * Quien pidió el viático corrige categoría, motivo, monto, comprobante o reparto mientras nadie lo haya tocado. La
   * escritura va condicionada a que siga «Pendiente», en el primer paso (sin una sola firma) y sin póliza: si alguien
   * firmó entre la revisión y el guardado, el monto no se cambia (antes quedaba pisado).
   */
  async updatePropio(id: number, dto: any, actorId: number | null | undefined, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const viatico = await this.viaticoPropioSinTocar(id, actorId, tenantId);
    const permitido: Record<string, unknown> = {};
    for (const key of ['categoria', 'motivo', 'montoSolicitado', 'ticketEvidenciaUrl', 'partes'] as const) {
      if (dto?.[key] !== undefined) permitido[key] = dto[key];
    }
    if (Object.keys(permitido).length === 0) {
      throw new BadRequestException('Indica qué corregir: categoría, motivo, monto, comprobante o reparto.');
    }
    const url = permitido['ticketEvidenciaUrl'];
    if (url !== undefined && url !== viatico.ticketEvidenciaUrl && !comprobanteDeViaticoValido(url)) {
      throw new BadRequestException('El comprobante debe ser un archivo subido desde la app o la web.');
    }
    return this.update(id, permitido, tenantId, actorId ?? null, { soloIntacto: true });
  }

  /**
   * Quien pidió el viático lo retira mientras nadie lo haya tocado. Borrado lógico, nunca físico: queda con estado
   * «Cancelado», en el historial del viático y en la auditoría. Ya no sale en listas, pendientes ni reportes.
   */
  async cancelarPropio(id: number, actorId: number | null | undefined, companyId?: number | null, motivo?: string) {
    const tenantId = requireCompanyId(companyId);
    const viatico = await this.viaticoPropioSinTocar(id, actorId, tenantId);
    // Reclama el cambio solo si sigue igual de intacto: si alguien lo autorizó en este instante, no se pisa.
    const claim = await this.prisma['viatico'].updateMany({
      where: { id, deletedAt: null, estatus: 'Pendiente', approvalStep: 0, ...companyWhere(tenantId) },
      data: { estatus: 'Cancelado', deletedAt: new Date() },
    });
    if (claim.count === 0) throw new BadRequestException(VIATICO_YA_REVISADO);
    // Si un flujo de aprobación lo tenía abierto, se cierra para que no siga en la bandeja de quien iba a decidir.
    // El viático ya quedó cancelado: si cerrar el flujo falla no se deshace, pero queda en el registro del servidor.
    try {
      await this.prisma.workflowApproval.updateMany({
        where: { status: 'PENDING', instance: { entityType: 'VIATIC', entityId: id, isComplete: false, isCancelled: false, ...companyWhere(tenantId) } },
        data: { status: 'REJECTED', comments: 'Cancelado por quien lo pidió', decidedAt: new Date() },
      });
      await this.prisma.workflowInstance.updateMany({
        where: { entityType: 'VIATIC', entityId: id, isComplete: false, isCancelled: false, ...companyWhere(tenantId) },
        data: { isComplete: true, isCancelled: true, completedAt: new Date() },
      });
    } catch (error) {
      this.bitacora.error(
        `Viático ${id} cancelado, pero no se pudo cerrar su flujo de aprobación: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    this.anotarCambio(id, viatico, { ...viatico, estatus: 'Cancelado' }, actorId, tenantId);
    await this.audit
      .log(
        { entityType: 'Viatico', entityId: id, action: 'CANCEL', changes: { motivo: motivo?.trim() || null, por: 'quien lo pidió' } },
        actorId ?? undefined,
      )
      .catch(() => undefined);
    return { ok: true as const, id, estatus: 'Cancelado', cancelado: true as const };
  }

  /** `actorId`: quién hizo el cambio (queda en el historial del viático). Sin él, el cambio se anota sin autor. */
  async update(
    id: number,
    dto: any,
    companyId?: number | null,
    actorId?: number | null,
    /** `soloIntacto`: quien edita es quien lo pidió; la escritura entra solo si nadie lo ha tocado (paso 0, sin póliza). */
    opciones?: { soloIntacto?: boolean },
  ) {
    const tenantId = requireCompanyId(companyId);
    const currentViatico = await this.prisma['viatico'].findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(currentViatico, tenantId, 'Viático');
    // Lo aprobado o pagado ya no se edita: el monto y la póliza los firmaron otros (auditoría 29-11-2026, dinero 2).
    // La web ya solo ofrecía editar en Pendiente; ahora lo exige la API. El comprobante va por `/comprobar`.
    if (['Aprobado', 'Pagado'].includes(currentViatico.estatus)) {
      throw new BadRequestException(`Este viático ya está ${currentViatico.estatus.toLowerCase()}: no se puede editar.`);
    }

    // Solo campos editables — estatus/approval/usuarioId solo vía approve/pagado.
    const allowed = [
      'categoria',
      'motivo',
      'montoSolicitado',
      'ticketEvidenciaUrl',
      'projectId',
      'actividadId',
      'vehicleId',
    ] as const;
    const data: Record<string, unknown> = {};
    for (const key of allowed) {
      if (dto[key] !== undefined) data[key] = dto[key];
    }
    const destino = limpiarDestino({ ...dto, categoria: dto.categoria ?? currentViatico.categoria });
    if (destino) Object.assign(data, columnasDestino(destino), { servicioClienteId: destino.servicioClienteId });
    else if (dto.foraneo !== undefined) data.foraneo = esForaneo({ foraneo: dto.foraneo, categoria: dto.categoria ?? currentViatico.categoria });
    if (data.categoria !== undefined) {
      data.categoria = this.normalizeCategory(data.categoria as string | null | undefined);
    }
    if (data.vehicleId !== undefined) {
      data.vehicleId = data.vehicleId ? Number(data.vehicleId) : null;
    }
    if (data.projectId !== undefined) {
      data.projectId = data.projectId ? Number(data.projectId) : null;
    }
    if (data.actividadId !== undefined) {
      data.actividadId = data.actividadId ? Number(data.actividadId) : null;
    }
    if (data.actividadId !== undefined && data.actividadId !== currentViatico.actividadId) {
      const comercial = await this.resolveSalesProjectId(data.actividadId as number | null, null, tenantId);
      // Con otra actividad ya no vale el proyecto o cliente de la anterior: el cargo sigue a la actividad nueva.
      if (data.actividadId && !destino) Object.assign(data, { destino: null, proyectoId: null, servicioClienteId: null, projectId: data.projectId ?? comercial });
    }

    const nextActividadId =
      data.actividadId !== undefined
        ? (data.actividadId as number | null)
        : currentViatico.actividadId;
    const nextProjectId =
      data.projectId !== undefined
        ? (data.projectId as number | null)
        : currentViatico.projectId;
    if (!nextActividadId && !nextProjectId && !destino && !currentViatico.destino) {
      throw new BadRequestException(
        'Di si el viático es de un proyecto, de un servicio u operativo.',
      );
    }

    // Cambiar el total deja el reparto descuadrado. Antes de escribir nada, o
    // llega un reparto nuevo que cuadre, o se avisa: si no, el costo repartido
    // dejaría de sumar lo que cuesta el viaje y nadie lo notaría hasta el cierre.
    const nuevoTotal =
      data.montoSolicitado !== undefined ? data.montoSolicitado : currentViatico.montoSolicitado;
    if (dto.partes !== undefined) {
      // Se valida antes de tocar nada para que un reparto malo no deje el monto
      // ya cambiado y el reparto viejo colgando.
      this.revisarPartes(dto.partes, nuevoTotal);
    } else if (data.montoSolicitado !== undefined) {
      const repartos = await this.prisma.viaticoReparto.findMany({
        where: { viaticoId: id, ...companyWhere(tenantId) },
        select: { actividadId: true, monto: true, nota: true },
      });
      if (repartos.length > 0) {
        const veredicto = validarReparto(
          repartos.map((r) => ({
            actividadId: r.actividadId,
            monto: Number(r.monto),
            nota: r.nota,
          })),
          nuevoTotal,
        );
        if (!veredicto.ok) {
          throw new BadRequestException(
            `${veredicto.mensaje} Este viático está repartido entre ${repartos.length} actividades: ` +
              'ajusta el reparto en el mismo guardado.',
          );
        }
      }
    }

    const incluir = {
      User: { select: { nombre: true, id: true, avatarUrl: true } },
      Activity: { select: { anNumber: true } },
    };
    let actualizado;
    if (opciones?.soloIntacto) {
      // Una sola operación condicionada: «Pendiente», primer paso y sin póliza. Una firma que entre justo ahora (paso
      // 0→1) o una autorización final dejan 0 filas, y el monto no se cambia.
      const claim = await this.prisma['viatico'].updateMany({
        where: { id, deletedAt: null, estatus: 'Pendiente', approvalStep: 0, journalEntryId: null, ...companyWhere(tenantId) },
        data,
      });
      if (claim.count === 0) throw new BadRequestException(VIATICO_YA_REVISADO);
      actualizado = await this.prisma['viatico'].findFirst({ where: { id, ...companyWhere(tenantId) }, include: incluir });
    } else {
      actualizado = await this.prisma['viatico'].update({ where: { id }, data, include: incluir });
    }
    this.anotarCambio(id, currentViatico, actualizado, actorId, tenantId);

    if (dto.partes !== undefined) {
      await this.persistirReparto(id, dto.partes, nuevoTotal, tenantId);
    }

    return actualizado;
  }

  async remove(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma['viatico'].findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Viático');
    return this.prisma['viatico'].delete({ where: { id } });
  }

  async analytics(
    filters: { from?: string; to?: string; projectId?: number },
    currentUser?: any,
    companyId?: number | null,
  ) {
    // `buildListWhere` sin empresa cae en deny-all (`companyId: -1`) y el
    // panel salía en ceros para todo el mundo. La empresa viaja desde el
    // controlador como en el resto del módulo.
    const where: Record<string, unknown> = { ...this.buildListWhere(currentUser, companyId) };
    if (filters.projectId) where.projectId = filters.projectId;
    if (filters.from || filters.to) {
      // Días de la empresa, no del servidor: un viático pedido a las 19:00 es de ese día.
      where.fechaSolicitud = workDateRange(filters.from, filters.to);
    }

    const rows = await this.prisma['viatico'].findMany({
      where,
      include: {
        User: { select: { id: true, nombre: true, avatarUrl: true } },
        project: { select: { id: true, name: true } },
        repartos: { select: { actividadId: true, monto: true } },
      },
      orderBy: { fechaSolicitud: 'desc' },
      take: 5000,
    });

    // Los repartos apuntan a actividades; el desglose por proyecto habla de
    // proyectos comerciales. Se resuelve el puente de una vez para todas las
    // filas en lugar de una consulta por viático.
    const idsActividadRepartida = [
      ...new Set(
        rows.flatMap((r: any) => (r.repartos ?? []).map((p: any) => p.actividadId as number)),
      ),
    ];
    const proyectoDeActividad = new Map<number, { id: number; name: string }>();
    if (idsActividadRepartida.length > 0) {
      const actividades = await this.prisma.activity.findMany({
        where: {
          id: { in: idsActividadRepartida },
          ...companyWhere(companyId ?? null),
        },
        select: {
          id: true,
          project: { select: { salesProject: { select: { id: true, name: true } } } },
        },
      });
      for (const a of actividades) {
        const sp = a.project?.salesProject;
        if (sp) proyectoDeActividad.set(a.id, { id: sp.id, name: sp.name });
      }
    }

    const sumMap = () => new Map<string, { name: string; total: number; count: number }>();
    const byProject = sumMap();
    const byPerson = sumMap();
    const byCategory = sumMap();
    let totalSolicitado = 0;
    let totalAprobado = 0;
    let totalPagado = 0;
    let pendientes = 0;

    for (const row of rows) {
      const amount = this.amountOf(row);
      totalSolicitado += amount;
      if (row.estatus === 'Aprobado') totalAprobado += amount;
      if (row.estatus === 'Pagado') {
        totalPagado += amount;
        totalAprobado += amount;
      }
      if (row.estatus === 'Pendiente') pendientes += 1;

      const spendStatuses = ['Aprobado', 'Pagado', 'Pendiente'];
      if (!spendStatuses.includes(row.estatus)) continue;

      // Un viático repartido no es de un proyecto: es de varios, en la
      // proporción que se pactó. Cargarlo entero al primero era la mentira que
      // este reparto viene a arreglar.
      const tramos: { key: string; name: string; monto: number }[] =
        row.repartos?.length > 0
          ? row.repartos.map((parte: any) => {
              const proyecto = proyectoDeActividad.get(parte.actividadId);
              return {
                key: proyecto ? String(proyecto.id) : 'sin-proyecto',
                name: proyecto?.name || 'Sin proyecto',
                monto: Number(parte.monto) || 0,
              };
            })
          : [
              {
                key: row.projectId ? String(row.projectId) : 'sin-proyecto',
                name: row.project?.name || 'Sin proyecto',
                monto: amount,
              },
            ];
      for (const tramo of tramos) {
        const p = byProject.get(tramo.key) ?? { name: tramo.name, total: 0, count: 0 };
        p.total += tramo.monto;
        p.count += 1;
        byProject.set(tramo.key, p);
      }

      const uKey = String(row.usuarioId);
      const uName = row.User?.nombre || `Usuario #${row.usuarioId}`;
      const u = byPerson.get(uKey) ?? { name: uName, total: 0, count: 0 };
      u.total += amount;
      u.count += 1;
      byPerson.set(uKey, u);

      const cKey = row.categoria || 'OTROS';
      const c = byCategory.get(cKey) ?? { name: cKey, total: 0, count: 0 };
      c.total += amount;
      c.count += 1;
      byCategory.set(cKey, c);
    }

    const sortDesc = (a: { total: number }, b: { total: number }) => b.total - a.total;

    return {
      from: filters.from ?? null,
      to: filters.to ?? null,
      projectId: filters.projectId ?? null,
      totals: {
        count: rows.length,
        pendientes,
        totalSolicitado,
        totalAprobado,
        totalPagado,
      },
      byProject: [...byProject.values()].sort(sortDesc),
      byPerson: [...byPerson.values()].sort(sortDesc),
      byCategory: [...byCategory.values()].sort(sortDesc),
    };
  }

  async reportPdf(
    filters: { from?: string; to?: string; projectId?: number },
    preparedBy?: string | null,
    currentUser?: any,
    companyId?: number | null,
  ) {
    const analytics = await this.analytics(filters, currentUser, companyId);
    const where: Record<string, unknown> = { ...this.buildListWhere(currentUser, companyId) };
    if (filters.projectId) where.projectId = filters.projectId;
    if (filters.from || filters.to) {
      // Días de la empresa, no del servidor: un viático pedido a las 19:00 es de ese día.
      where.fechaSolicitud = workDateRange(filters.from, filters.to);
    }
    const rows = await this.prisma['viatico'].findMany({
      where,
      include: {
        User: { select: { nombre: true, avatarUrl: true } },
        project: { select: { name: true } },
      },
      orderBy: { fechaSolicitud: 'desc' },
      take: 200,
    });

    // El encabezado ya rotula «Periodo:»; aquí solo van las fechas, escritas como se leen.
    const periodLabel = pdfPeriodo(filters.from, filters.to);

    return generateViaticsReportPdf({
      title: 'Control de viáticos',
      periodLabel,
      generatedAt: pdfFechaHora(new Date()),
      preparedBy,
      currency: 'MXN',
      totalSolicitado: analytics.totals.totalSolicitado,
      totalAprobado: analytics.totals.totalAprobado,
      totalPagado: analytics.totals.totalPagado,
      byProject: analytics.byProject,
      byPerson: analytics.byPerson,
      byCategory: analytics.byCategory,
      rows: rows.map((r) => ({
        id: r.id,
        fecha: r.fechaSolicitud ? pdfFecha(r.fechaSolicitud) : '—',
        solicitante: r.User?.nombre || '—',
        proyecto: r.project?.name || '—',
        categoria: r.categoria || 'OTROS',
        monto: this.amountOf(r),
        estatus: r.estatus,
        contabilidadRef: r.contabilidadRef || '—',
        motivo: r.motivo || '',
      })),
    });
  }

  /** Aprobación vía workflow — idempotente si ya no está pendiente. */
  async onWorkflowApproved(id: number, companyId: number, actorId?: number) {
    const viatico = await this.prisma['viatico'].findFirst({
      where: { id, estatus: 'Pendiente', ...companyWhere(companyId) },
    });
    if (!viatico) return;

    const contabilidadRef = `VIAT-${id}-${workDateKey(new Date())}`;
    const claim = await this.prisma['viatico'].updateMany({
      where: { id, estatus: 'Pendiente' },
      data: {
        estatus: 'Aprobado',
        contabilidadRef,
        // Igual que en la aprobación manual: sin monto aprobado no hay contra
        // qué comprobar los tickets.
        montoAprobado: viatico.montoAprobado ?? viatico.montoSolicitado,
      },
    });
    if (claim.count === 0) return;

    const updated = await this.prisma['viatico'].findUnique({
      where: { id },
      include: { User: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    // Si el flujo aprobó solo (paso con condición automática), `actorId` es quien pidió el viático, no quien lo aprobó.
    const porElFlujo = await aprobadoPorElFlujoSolo(this.prisma, { entityType: 'VIATIC', entityId: id, companyId });
    this.anotarCambio(id, viatico, updated, actorId, companyId, { porElFlujo });
    if (updated?.usuarioId) {
      const amount = this.amountOf(updated);
      await this.notificationHierarchy.notifyViaticReview(updated.usuarioId, id, 'approved', Number(updated.montoAprobado ?? amount));
    }
    await this.audit
      .log({ entityType: 'Viatico', entityId: id, action: 'APPROVE_WORKFLOW' }, actorId)
      .catch(() => undefined);
  }

  async onWorkflowRejected(id: number, companyId: number, actorId?: number, note?: string) {
    const viatico = await this.findOne(id, undefined, companyId);
    if (!viatico || ['Rechazado', 'Aprobado', 'Pagado'].includes(viatico.estatus)) return;

    const trailEntry: TrailEntry = {
      role: 'workflow',
      userId: actorId ?? 0,
      userName: 'Workflow',
      action: 'reject',
      at: new Date().toISOString(),
      note: note?.trim() || 'Rechazado en flujo de aprobación',
    };
    const trail = appendTrail(viatico.approvalTrail as TrailEntry[] | null, trailEntry);

    const claim = await this.prisma['viatico'].updateMany({
      where: { id, estatus: viatico.estatus },
      data: { estatus: 'Rechazado', approvalTrail: trail },
    });
    if (claim.count === 0) return;

    // La fila no se relee: el flujo solo escribió el estatus (y la bitácora de aprobación, que no se sigue).
    this.anotarCambio(id, viatico, { ...viatico, estatus: 'Rechazado' }, actorId, companyId);
    if (viatico.usuarioId) {
      void this.notificationHierarchy
        .notifyViaticReview(viatico.usuarioId, id, 'rejected', 0)
        .catch(() => undefined);
    }
    await this.audit
      .log({ entityType: 'Viatico', entityId: id, action: 'REJECT', changes: { note } }, actorId)
      .catch(() => undefined);
  }
}
