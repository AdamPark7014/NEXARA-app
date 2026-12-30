import { avisoDeDecisionRepetida } from '../common/decision-ya-tomada.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { isCeoEquivalentEmail, PLATFORM_SUPER_ADMIN_EMAILS } from '../common/platform-accounts.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '@prisma/client';
import { ParametrosService } from '../parametros/parametros.service.js';
import { DESTINOS_GASTO, ETIQUETA_DESTINO, limpiarDestino, type DestinoGasto } from '../viaticos/destino-gasto.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { PERMISSIONS } from '../common/permissions.js';
import { assertCompanyAccess, companyWhere, mergeCompanyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import {
  LARGO_PICKUP_CODE,
  generarPickupCode,
  horasRestantesPickup,
  normalizarPickupCode,
  validarPickup,
  vencimientoPickup,
} from './pickup-code.js';
import {
  estadoProgramacion,
  normalizarCadencia,
  normalizarEstadoInspeccion,
  normalizarFotosInspeccion,
  proximaInspeccion,
} from './kit-inspecciones.js';
import {
  assertCanCreateToolLoan,
  assertCanManageTools,
  canManageTools,
  hasToolsManageAccess,
} from './tools-access.js';
import {
  LARGO_MAXIMO_CODIGO_ETIQUETA,
  buildCodigoInterno,
  codigoDeEtiqueta,
  normalizarCodigoEtiqueta,
  pistaDeSerie,
} from './tool-nomenclature.js';
import { buildToolLabelPdf, buildToolLabelZpl } from './tool-label.js';
import { workDateColumn, workDateKey, workDateKeyOf } from '../common/time/workday.js';
import { ACTIVITY_STATUS, normalizeActivityStatus } from '../activities/activity-status.js';
import { diasEnPalabras } from './plazo-prestamo.js';
import { normalizarFotosEvidencia, resolverDevolucion } from './evidencia-prestamo.js';
import {
  diaDePrestamo,
  inicioDeHoyEnMexico,
  nuevaDevolucion,
  plazoDePrestamo,
  prestamoVencido,
  textoDiaDePrestamo,
} from './plazo-prestamo.js';

const FIELD_KIT_ROLE_KEYS = ['ing_campo', 'ing_soporte'] as const;
const BROAD_KIT_ASSIGN_SCOPE = new Set(['ceo', 'dir_operaciones', 'arquitecto', 'super_admin']);

// Definir el tipo localmente
type ToolRequestStatus = 'PENDING' | 'APPROVED' | 'IN_USE' | 'RETURNED' | 'DAMAGED' | 'REJECTED';
type RenewalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface CreateToolRequestDto {
  usuarioId: number;
  inventoryItemId: number;
  toolName?: string;
  model?: string;
  serialNumber?: string;
  reason: string;
  startDate: Date;
  expectedReturnDate: Date;
  generalPhotoUrl?: string;
  specificationsPhotoUrl?: string;
  /**
   * OT para la que se pide la herramienta. El dueño la quiere: «con base en las
   * instalaciones/servicios asignados, hacer el requerimiento de herramientas
   * particulares». null = préstamo suelto, sin OT.
   */
  activityId?: number | null;
  /**
   * Propósito (Adam, 14-12-2026: «pide con propósito (proyecto, servicio)»): los mismos tres
   * destinos que viáticos y vehículos. Sin él la solicitud sigue siendo válida (apps viejas).
   */
  destino?: string | null;
  proyectoId?: number | null;
  servicioClienteId?: number | null;
}

/** Lo que el formulario ofrece en «¿Para qué es?». */
export type DestinosParaSolicitud = {
  destinos: Array<{ clave: DestinoGasto; etiqueta: string }>;
  proyectos: Array<{ id: number; title: string }>;
  servicios: Array<{ id: number; nombre: string }>;
};

/** Con qué se lee el propósito en cada lista: nombre del proyecto o del cliente de servicio. */
type AvisoDePrestamo = 'TOOL_EXPIRATION_WARNING' | 'TOOL_EXPIRATION_DUE' | 'TOOL_RENEWAL_APPROVED' | 'TOOL_RENEWAL_REJECTED';

const TITULO_AVISO_PRESTAMO: Record<AvisoDePrestamo, string> = {
  TOOL_EXPIRATION_WARNING: 'Tu herramienta se devuelve pronto',
  TOOL_EXPIRATION_DUE: 'Tienes una herramienta por devolver',
  TOOL_RENEWAL_APPROVED: 'Te dieron más días con la herramienta',
  TOOL_RENEWAL_REJECTED: 'No se aprobaron más días',
};

const PROPOSITO_INCLUDE = {
  proyecto: { select: { id: true, title: true } },
  servicioCliente: { select: { id: true, nombre: true } },
} as const;

/** Una OT del selector «¿para qué actividad?» del formulario de solicitud. */
export type ActividadSolicitable = {
  id: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  fechaMaxima: Date | null;
  client: { id: number; name: string } | null;
  /** La que trae corriendo: el formulario la propone y no hay que buscarla. */
  enCurso?: boolean;
  /** La que se propone al pedir algo: la que trae corriendo o, sin ninguna corriendo, la única que vence hoy. */
  sugerida?: boolean;
};

export interface UpdateToolRequestDto {
  status?: ToolRequestStatus;
  approvalDate?: Date;
  deliveryDate?: Date;
  returnDate?: Date;
  expectedReturnDate?: Date;
  damageDescription?: string;
  damagePhotoUrl?: string;
  adminNotes?: string;
  approvedBy?: number;
}

export interface CreateRenewalDto {
  toolRequestId: number;
  newReturnDate: Date;
  renewalReason?: string;
}

export interface CreateInventoryItemDto {
  toolName: string;
  model: string;
  serialNumber: string;
  panoramicPhotoUrl: string;
  serialPhotoUrl: string;
  codigoInterno?: string;
  barcode?: string;
}

export interface UpdateInventoryItemDto {
  toolName?: string;
  model?: string;
  serialNumber?: string;
  panoramicPhotoUrl?: string;
  serialPhotoUrl?: string;
  codigoInterno?: string | null;
  barcode?: string | null;
  status?: 'AVAILABLE' | 'ASSIGNED' | 'IN_REPAIR' | 'RETIRED';
  retiredReason?: string;
}

export interface ReplaceInventoryItemDto {
  toolName: string;
  model: string;
  serialNumber: string;
  panoramicPhotoUrl: string;
  serialPhotoUrl: string;
  retiredReason?: string;
}

export interface AssignKitItemDto {
  inventoryItemId: number;
  userId: number;
  assignmentType: 'KIT' | 'LOAN';
  dueReturnDate?: Date;
  notes?: string;
  /** Cada cuántos días se revisa el kit. null / 0 = sin revisión periódica. */
  inspeccionCadaDias?: number | null;
}

export interface RegistrarInspeccionDto {
  estado?: unknown;
  notas?: string;
  fotos?: unknown;
}

export interface ReportKitEventDto {
  description: string;
}

export interface ResolveKitEventDto {
  resolution: 'USER_MISUSE' | 'EQUIPMENT_FAILURE';
  notes?: string;
  fineAmount?: number;
  fineReason?: string;
  replacementItemId?: number;
}

/** La nota de una solicitud que canceló quien la pidió; las apps la reconocen para decir «Cancelada». */
export const NOTA_CANCELADA = 'La canceló quien la pidió.';

@Injectable()
export class ToolRequestsService {
  private readonly superAdminEmails: string[] = [...PLATFORM_SUPER_ADMIN_EMAILS];

  constructor(
    private prisma: PrismaService,
    private notificationHierarchy: NotificationHierarchyService,
    /** Parámetros › Herramientas (vigencia del código). Sin él, o si falla, las 48 horas de fábrica. */
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  async create(
    data: CreateToolRequestDto,
    companyId?: number | null,
    solicitante?: { roleKey?: string | null; isSuperAdmin?: boolean | null } | null,
  ) {
    assertCanCreateToolLoan(solicitante);
    const inventoryItemId = Number(data.inventoryItemId);
    if (!Number.isFinite(inventoryItemId) || inventoryItemId <= 0) {
      throw new BadRequestException('Debes seleccionar una herramienta del inventario');
    }
    const inventoryScope =
      companyId != null && Number(companyId) > 0
        ? { id: inventoryItemId, ...companyWhere(companyId) }
        : { id: inventoryItemId };

    const inventoryItem = await (this.prisma as any).toolInventoryItem.findFirst({
      where: inventoryScope,
    });

    if (!inventoryItem) {
      throw new BadRequestException('La herramienta seleccionada no existe en inventario');
    }

    const tenantId =
      inventoryItem.companyId != null && Number(inventoryItem.companyId) > 0
        ? Number(inventoryItem.companyId)
        : requireCompanyId(companyId);

    if (inventoryItem.status !== 'AVAILABLE') {
      throw new BadRequestException('La herramienta seleccionada no está disponible en inventario');
    }

    const activeRequest = await this.prisma.toolRequest.findFirst({
      where: {
        inventoryItemId,
        status: { in: ['PENDING', 'APPROVED', 'IN_USE'] },
        ...companyWhere(tenantId),
      },
      select: { id: true },
    });

    if (activeRequest) {
      throw new BadRequestException('La herramienta ya tiene una solicitud activa y no puede duplicarse');
    }

    const toolName = inventoryItem.toolName as string;
    const model = inventoryItem.model as string;
    const serialNumber = inventoryItem.serialNumber as string;
    const generalPhotoUrl = (data.generalPhotoUrl || inventoryItem.panoramicPhotoUrl) as string;
    const specificationsPhotoUrl = (data.specificationsPhotoUrl || inventoryItem.serialPhotoUrl) as string;

    if (!generalPhotoUrl?.trim() || !specificationsPhotoUrl?.trim()) {
      throw new BadRequestException(
        'La herramienta no tiene fotos registradas en inventario. Solicita a operaciones que las cargue antes de continuar.',
      );
    }

    const actividad = await this.resolverActividadDeSolicitud(
      data.activityId,
      data.usuarioId,
      tenantId,
    );
    const activityId = actividad?.id ?? null;
    // Con actividad no se pregunta para qué ni por qué: se carga a su proyecto y el motivo es su título.
    // Motivo y fechas se revisan aquí: la app o una integración pueden mandar solo el día.
    const plazo = plazoDePrestamo({ ...data, reason: String(data.reason ?? '').trim() || actividad?.titulo });
    const proposito = await this.resolverPropositoDeSolicitud(
      !data.destino && actividad?.projectId ? { destino: 'PROYECTO', proyectoId: actividad.projectId } : data,
      tenantId,
    );

    const toolRequest = await this.prisma.toolRequest.create({
      data: {
        companyId: tenantId,
        usuarioId: data.usuarioId,
        inventoryItemId,
        activityId,
        destino: proposito?.destino ?? null,
        proyectoId: proposito?.proyectoId ?? null,
        servicioClienteId: proposito?.servicioClienteId ?? null,
        toolName,
        model,
        serialNumber,
        reason: plazo.reason,
        startDate: plazo.startDate,
        expectedReturnDate: plazo.expectedReturnDate,
        generalPhotoUrl,
        specificationsPhotoUrl,
        status: 'PENDING',
      },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        activity: { select: { id: true, anNumber: true, titulo: true } },
        ...PROPOSITO_INCLUDE,
      },
    });

    // Notify supervisors about tool request
    await this.notificationHierarchy.notifyToolRequested(
      data.usuarioId,
      toolRequest.id,
      toolRequest.usuario?.nombre || 'Usuario',
      toolName,
    );

    return toolRequest;
  }

  /**
   * Para qué se pide: proyecto, servicio u operativo, con la misma regla que viáticos y vehículos
   * (`limpiarDestino`). El proyecto y el cliente de servicio se buscan en la empresa: no se puede
   * cargar un préstamo a algo ajeno ni a un cliente archivado. Sin destino devuelve null.
   */
  async resolverPropositoDeSolicitud(
    data: Pick<CreateToolRequestDto, 'destino' | 'proyectoId' | 'servicioClienteId'>,
    tenantId: number,
  ) {
    const proposito = limpiarDestino({
      destino: data.destino,
      proyectoId: data.proyectoId,
      servicioClienteId: data.servicioClienteId,
    });
    if (!proposito) return null;

    if (proposito.proyectoId) {
      const proyecto = await this.prisma.operationalProject.findFirst({
        where: { id: proposito.proyectoId, companyId: tenantId },
        select: { id: true },
      });
      if (!proyecto) throw new BadRequestException('Proyecto no encontrado');
    }
    if (proposito.servicioClienteId) {
      const cliente = await this.prisma.servicioCliente.findFirst({
        where: { id: proposito.servicioClienteId, companyId: tenantId, archivadoEn: null },
        select: { id: true },
      });
      if (!cliente) throw new BadRequestException('Cliente de servicio no encontrado');
    }
    return proposito;
  }

  /** Opciones de «¿Para qué es?»: proyectos vivos y clientes de servicio vigentes de la empresa. */
  async destinosParaSolicitud(companyId?: number | null): Promise<DestinosParaSolicitud> {
    const tenantId = requireCompanyId(companyId);
    const [proyectos, servicios] = await Promise.all([
      this.prisma.operationalProject.findMany({
        where: { companyId: tenantId, status: { in: ['ACTIVE', 'PLANNED'] } },
        select: { id: true, title: true },
        orderBy: { title: 'asc' },
        take: 300,
      }),
      this.prisma.servicioCliente.findMany({
        where: { companyId: tenantId, archivadoEn: null },
        select: { id: true, nombre: true },
        orderBy: { nombre: 'asc' },
        take: 300,
      }),
    ]);
    return {
      destinos: DESTINOS_GASTO.map((clave) => ({ clave, etiqueta: ETIQUETA_DESTINO[clave] })),
      proyectos,
      servicios,
    };
  }

  /**
   * La OT de la solicitud, verificando que sea del solicitante.
   *
   * El dueño pidió que la herramienta se pida «con base en las instalaciones/servicios
   * asignados»: pedir para una OT ajena es exactamente lo que no debe pasar, porque el
   * almacén entrega contra esa OT. Sin `activityId` la solicitud sigue siendo válida
   * (préstamo suelto), que es como funcionaba hasta ahora.
   */
  private async resolverActividadDeSolicitud(
    activityId: number | null | undefined,
    usuarioId: number,
    tenantId: number,
  ): Promise<{ id: number; titulo: string; projectId: number | null } | null> {
    if (activityId == null || activityId === ('' as unknown)) return null;
    const id = Number(activityId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('La actividad seleccionada no es válida');
    }

    const asignacion = await this.prisma.activityAssignee.findFirst({
      where: {
        activityId: id,
        userId: usuarioId,
        retiradoAt: null,
        ...companyWhere(tenantId),
        activity: { deletedAt: null },
      },
      select: { id: true, activity: { select: { titulo: true, projectId: true } } },
    });
    if (!asignacion) {
      throw new BadRequestException(
        'Solo puedes pedir herramienta para una actividad que tengas asignada.',
      );
    }
    return { id, titulo: asignacion.activity?.titulo ?? '', projectId: asignacion.activity?.projectId ?? null };
  }

  /** Sus actividades abiertas, para el selector del formulario de solicitud. */
  async actividadesParaSolicitud(usuarioId: number, companyId?: number | null, ahora: Date = new Date()) {
    const tenantId = requireCompanyId(companyId);
    const filas = await this.prisma.activityAssignee.findMany({
      where: {
        userId: usuarioId,
        retiradoAt: null,
        ...companyWhere(tenantId),
        activity: { deletedAt: null },
      },
      select: {
        activity: {
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            fechaMaxima: true,
            client: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { id: 'desc' },
      take: 100,
    });

    const mias = filas
      .map((f) => (f as { activity?: ActividadSolicitable | null }).activity)
      .filter((a): a is ActividadSolicitable => Boolean(a))
      .filter((a) => !/^(finalizada|completada|cancelada|cerrada)/i.test(a.estatus || ''))
      .map((a) => ({ ...a, enCurso: normalizeActivityStatus(a.estatus) === ACTIVITY_STATUS.EN_PROCESO }));
    // Con dos no se adivina: la elige la persona.
    const corriendo = mias.filter((a) => a.enCurso);
    const hoy = workDateKey(ahora);
    const candidatas = corriendo.length
      ? corriendo
      : mias.filter((a) => {
          const e = normalizeActivityStatus(a.estatus);
          return (e === ACTIVITY_STATUS.PENDIENTE || e === ACTIVITY_STATUS.ASIGNADA) && a.fechaMaxima != null && workDateKeyOf(a.fechaMaxima) === hoy;
        });
    const sugeridaId = candidatas.length === 1 ? candidatas[0].id : null;
    return mias.map((a) => ({ ...a, sugerida: a.id === sugeridaId }));
  }

  async findAll(currentUser?: any, query?: PaginationQueryDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const include = {
      usuario: {
        select: { id: true, nombre: true, avatarUrl: true, email: true, departmentId: true, department: { select: { id: true, nombre: true } }, role: { select: { id: true, nombre: true, accesoConsoleAdmin: true } } },
      },
      approver: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
      activity: { select: { id: true, anNumber: true, titulo: true } },
      ...PROPOSITO_INCLUDE,
      deliveredBy: { select: { id: true, nombre: true, avatarUrl: true } },
      receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
      pickedUpBy: { select: { id: true, nombre: true, avatarUrl: true } },
      asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
    };

    let where: any = { ...companyWhere(tenantId) };

    if (currentUser?.isSuperAdmin) {
      // tenant scope only
    } else if (
      hasToolsManageAccess(currentUser?.email, currentUser?.permissions) ||
      currentUser?.permissions?.includes(PERMISSIONS.TOOLS_INVENTORY)
    ) {
      // Quien administra herramientas (Iván) y dirección ven los préstamos de toda la empresa. Antes
      // se recortaba al departamento de quien mira, y a Iván le escondía a casi todos.
    } else {
      return [];
    }

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.toolRequest.findMany({ where, include, orderBy: { requestDate: 'desc' }, skip: query.skip, take: query.take }),
        this.prisma.toolRequest.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }

    return this.prisma.toolRequest.findMany({ where, include, orderBy: { requestDate: 'desc' } });
  }

  async findByUser(usuarioId: number, companyId?: number | null) {
    const where: any = { usuarioId };
    if (companyId != null && Number(companyId) > 0) {
      Object.assign(where, companyWhere(companyId));
    }
    return this.prisma.toolRequest.findMany({
      where,
      include: {
        approver: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        activity: { select: { id: true, anNumber: true, titulo: true } },
        ...PROPOSITO_INCLUDE,
        deliveredBy: { select: { id: true, nombre: true, avatarUrl: true } },
        receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        pickedUpBy: { select: { id: true, nombre: true, avatarUrl: true } },
        asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
      orderBy: {
        requestDate: 'desc',
      },
    });
  }

  async findByStatus(status: ToolRequestStatus, companyId?: number | null) {
    const where: any = { status };
    if (companyId != null && Number(companyId) > 0) {
      Object.assign(where, companyWhere(companyId));
    }
    return this.prisma.toolRequest.findMany({
      where,
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        approver: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        deliveredBy: { select: { id: true, nombre: true, avatarUrl: true } },
        receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        pickedUpBy: { select: { id: true, nombre: true, avatarUrl: true } },
        asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
      orderBy: {
        requestDate: 'desc',
      },
    });
  }

  async findActiveByUser(usuarioId: number, companyId?: number | null) {
    const where: any = {
      usuarioId,
      status: {
        in: ['APPROVED', 'IN_USE'],
      },
    };
    if (companyId != null && Number(companyId) > 0) {
      Object.assign(where, companyWhere(companyId));
    }
    return this.prisma.toolRequest.findMany({
      where,
      include: {
        approver: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        deliveredBy: { select: { id: true, nombre: true, avatarUrl: true } },
        receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        pickedUpBy: { select: { id: true, nombre: true, avatarUrl: true } },
        asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
      orderBy: {
        requestDate: 'desc',
      },
    });
  }

  async findById(id: number, companyId?: number | null) {
    const where =
      companyId != null && Number(companyId) > 0
        ? { id, ...companyWhere(companyId) }
        : { id };
    const row = await this.prisma.toolRequest.findFirst({
      where,
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
            department: {
              select: {
                id: true,
                nombre: true,
              },
            },
          },
        },
        approver: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        deliveredBy: { select: { id: true, nombre: true, avatarUrl: true } },
        receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        pickedUpBy: { select: { id: true, nombre: true, avatarUrl: true } },
        asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });
    if (companyId != null && Number(companyId) > 0) {
      assertCompanyAccess(row, companyId, 'Solicitud de herramienta');
    }
    return row;
  }

  async update(id: number, data: UpdateToolRequestDto, companyId?: number | null) {
    // Get current tool request to check for status changes
    const where =
      companyId != null && Number(companyId) > 0
        ? { id, ...companyWhere(companyId) }
        : { id };
    const currentToolRequest = await this.prisma.toolRequest.findFirst({
      where,
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
          },
        },
      },
    });
    if (companyId != null && Number(companyId) > 0) {
      assertCompanyAccess(currentToolRequest, companyId, 'Solicitud de herramienta');
    }

    const updated = await this.prisma.toolRequest.update({
      where: { id },
      data,
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        approver: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        deliveredBy: { select: { id: true, nombre: true, avatarUrl: true } },
        receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        pickedUpBy: { select: { id: true, nombre: true, avatarUrl: true } },
        asignadoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });

    // Notify user about rejection
    if (currentToolRequest && data.status && currentToolRequest.status !== data.status) {
      if (data.status === 'REJECTED' && currentToolRequest.usuarioId) {
        await this.notificationHierarchy.notifyToolReview(
          currentToolRequest.usuarioId,
          id,
          'rejected',
          currentToolRequest.toolName || 'Herramienta',
        );
      }
    }

    return updated;
  }

  /**
   * Aprobar genera la credencial de recolección.
   *
   * El dueño lo pidió así: «una vez aprobada la solicitud se da acceso a almacén para
   * la recolección». El control de acceso de oficinas no sabe otorgar permisos de puerta
   * temporales (`AccessControlService.createAccessRule` responde 501 y no hay puerta de
   * almacén modelada), así que la llave es el código: se lo enseñamos al técnico y al
   * almacén, y caduca a las horas de Parámetros › Herramientas (de fábrica, `PICKUP_VIGENCIA_HORAS`).
   */
  async approve(
    id: number,
    approvedBy: number,
    companyId?: number | null,
    managerEmail?: string | null,
  ): Promise<any> {
    // Defensa en profundidad: RbacGuard puede dejar pasar isSuperAdmin (developer@).
    assertCanManageTools(managerEmail);
    const toolRequest = await this.findById(id, companyId);
    if (!toolRequest) throw new BadRequestException('Solicitud no encontrada');
    // Nadie aprueba su propia herramienta (auditoría 19-12): la de Iván la aprueba Christian.
    if (Number((toolRequest as any).usuarioId) === Number(approvedBy) && !isCeoEquivalentEmail(managerEmail)) {
      throw new ForbiddenException('No puedes aprobar tu propia solicitud: la aprueba dirección.');
    }

    const ahora = new Date();
    // Ya aprobada con su código vigente, o ya entregada: no se genera otro código ni regresa a «lista para entregar».
    // Con el código vencido sí se vuelve a aprobar.
    const estado = String((toolRequest as any).status ?? 'PENDING');
    const vence = (toolRequest as any).pickupExpiresAt as Date | null | undefined;
    const porRenovarCodigo = estado === 'APPROVED' && vence != null && new Date(vence).getTime() <= ahora.getTime();
    if (estado !== 'PENDING' && !porRenovarCodigo) {
      const avisoDecision = await this.avisoSiYaSeDecidio('approve', estado !== 'REJECTED', (toolRequest as any).approvedBy, approvedBy);
      return { ...(toolRequest as any), avisoDecision };
    }
    const pickupCode = generarPickupCode();
    const horasDeVigencia = await this.parametros?.numero('herramientas.codigo_vigencia_h', companyId ?? null).catch(() => undefined);
    const pickupExpiresAt = vencimientoPickup(ahora, horasDeVigencia && horasDeVigencia > 0 ? horasDeVigencia : undefined);

    // Solo si sigue como se leyó: si otra persona decidió en este instante, se contesta lo que ella dejó.
    const { count } = await this.prisma.toolRequest.updateMany({
      where: { id, status: estado as any, pickupCode: (toolRequest as any).pickupCode ?? null },
      data: {
        status: 'APPROVED',
        approvalDate: ahora,
        approvedBy,
        pickupCode,
        pickupExpiresAt,
        // Reaprobar una solicitud vencida limpia la recolección anterior.
        pickedUpAt: null,
        pickedUpById: null,
      },
    });
    if (!count) return this.approve(id, approvedBy, companyId, managerEmail);
    const approved = await this.prisma.toolRequest.findUniqueOrThrow({
      where: { id },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
        activity: { select: { id: true, anNumber: true, titulo: true } },
        ...PROPOSITO_INCLUDE,
      },
    });

    // Notify user about approval
    if (toolRequest?.usuarioId) {
      await this.notificationHierarchy.notifyToolReview(
        toolRequest.usuarioId,
        id,
        'approved',
        toolRequest.toolName,
      );
      await this.notificationHierarchy.notifyToolPickupReady({
        requesterId: toolRequest.usuarioId,
        approverId: approvedBy,
        toolRequestId: id,
        toolName: toolRequest.toolName,
        pickupCode,
        pickupExpiresAt,
      });
    }

    return approved;
  }

  /** Solicitud por código de recolección: lo que teclea el almacén en su mostrador. */
  async buscarPorPickupCode(codigo: unknown, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const normalizado = normalizarPickupCode(codigo);
    if (normalizado.length !== LARGO_PICKUP_CODE) {
      throw new BadRequestException(`El código tiene ${LARGO_PICKUP_CODE} caracteres`);
    }

    const solicitud = await this.prisma.toolRequest.findFirst({
      where: { pickupCode: normalizado, status: 'APPROVED', ...companyWhere(tenantId) },
      include: {
        usuario: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
        activity: { select: { id: true, anNumber: true, titulo: true } },
        ...PROPOSITO_INCLUDE,
        inventoryItem: { select: { id: true, toolName: true, model: true, serialNumber: true } },
      },
    });
    if (!solicitud) {
      throw new NotFoundException('No hay ninguna solicitud aprobada con ese código');
    }

    const estado = validarPickup(solicitud, normalizado, new Date());
    return {
      solicitud,
      valido: estado.valido,
      motivo: estado.valido ? null : estado.motivo,
      mensaje: estado.valido ? null : estado.mensaje,
      horasRestantes: horasRestantesPickup(solicitud.pickupExpiresAt, new Date()),
    };
  }

  /**
   * Las solicitudes aprobadas que esperan en el mostrador: lo que el almacén tiene
   * pendiente de entregar hoy.
   */
  async pendientesDeRecoleccion(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const ahora = new Date();
    const filas = await this.prisma.toolRequest.findMany({
      where: {
        status: 'APPROVED',
        pickedUpAt: null,
        pickupCode: { not: null },
        ...companyWhere(tenantId),
      },
      include: {
        usuario: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
        activity: { select: { id: true, anNumber: true, titulo: true } },
        ...PROPOSITO_INCLUDE,
      },
      orderBy: { approvalDate: 'desc' },
      take: 200,
    });

    return filas.map((f) => ({
      ...f,
      vencido: Boolean(f.pickupExpiresAt && f.pickupExpiresAt.getTime() < ahora.getTime()),
      horasRestantes: horasRestantesPickup(f.pickupExpiresAt, ahora),
    }));
  }

  /**
   * Entrega en almacén. Si la solicitud tiene código de recolección se exige teclearlo:
   * es lo único que separa a cualquiera de llevarse la herramienta. Quien la recoge
   * queda registrado en `pickedUpAt`/`pickedUpById`.
   */
  async deliver(
    id: number,
    companyId?: number | null,
    opciones?: {
      pickupCode?: unknown;
      recogidaPorId?: number;
      managerEmail?: string | null;
      /** Quien entrega en almacén (la sesión). */
      entregadoPorId?: number | null;
      /** Fotos de cómo sale la herramienta («antes»). */
      fotos?: unknown;
    },
  ) {
    assertCanManageTools(opciones?.managerEmail);
    const request = await this.findById(id, companyId);
    if (!request) {
      throw new BadRequestException('Solicitud no encontrada');
    }

    const ahora = new Date();
    if (request.pickupCode) {
      const estado = validarPickup(request, opciones?.pickupCode, ahora);
      if (!estado.valido) throw new BadRequestException(estado.mensaje);
    }
    const fotosEntrega = normalizarFotosEvidencia(opciones?.fotos);

    return (this.prisma as any).$transaction(async (tx: any) => {
      if (request.inventoryItemId) {
        const inventoryItem = await tx.toolInventoryItem.findFirst({
          where: {
            id: request.inventoryItemId,
            ...(companyId != null && Number(companyId) > 0 ? companyWhere(companyId) : {}),
          },
          select: { status: true },
        });

        if (!inventoryItem || inventoryItem.status !== 'AVAILABLE') {
          throw new BadRequestException('La herramienta ya no está disponible para entrega');
        }
      }

      const updatedRequest = await tx.toolRequest.update({
        where: { id },
        data: {
          status: 'IN_USE',
          deliveryDate: ahora,
          pickedUpAt: ahora,
          pickedUpById: opciones?.recogidaPorId ?? request.usuarioId,
          deliveredById: opciones?.entregadoPorId ?? null,
          ...(fotosEntrega.length ? { deliveryPhotos: fotosEntrega } : {}),
        },
        include: {
          usuario: {
            select: {
              id: true,
              nombre: true,
              avatarUrl: true,
              email: true,
            },
          },
          activity: { select: { id: true, anNumber: true, titulo: true } },
          ...PROPOSITO_INCLUDE,
        },
      });

      if (request.inventoryItemId) {
        // La comprobación de arriba lee el estado y decide; entre esa lectura y
        // esta escritura cabe otra entrega. Con un `update` simple las dos
        // pasaban y la misma herramienta física quedaba asignada a dos
        // personas. La condición viaja dentro del UPDATE, que Postgres
        // reevalúa al aplicar la fila.
        const asignada = await tx.toolInventoryItem.updateMany({
          where: { id: request.inventoryItemId, status: 'AVAILABLE' },
          data: { status: 'ASSIGNED' },
        });
        if (asignada.count === 0) {
          throw new BadRequestException('La herramienta ya no está disponible para entrega');
        }
      }

      return updatedRequest;
    });
  }

  /**
   * Recibe la herramienta de vuelta. `evidencia` trae en qué estado llegó, las fotos de
   * «después» y quién la recibió; las apps anteriores al 21-11 solo mandan la descripción del
   * daño y siguen funcionando (`resolverDevolucion`).
   */
  async return(
    id: number,
    damageDescription?: string,
    damagePhotoUrl?: string,
    companyId?: number | null,
    evidencia?: { condicion?: unknown; fotos?: unknown; recibidoPorId?: number | null },
  ) {
    const request = await this.findById(id, companyId);
    if (!request) {
      throw new BadRequestException('Solicitud no encontrada');
    }
    // Doble toque o dos ventanillas: lo recibido no se recibe otra vez (pisaría fecha y evidencia).
    if (request.status === 'RETURNED' || request.status === 'DAMAGED') {
      throw new BadRequestException('Este préstamo ya se recibió');
    }

    const fotos = normalizarFotosEvidencia(evidencia?.fotos);
    const devolucion = resolverDevolucion({
      condicion: evidencia?.condicion,
      descripcion: damageDescription,
      fotos,
    });
    const conDanio = devolucion.estatusPrestamo === 'DAMAGED';

    return (this.prisma as any).$transaction(async (tx: any) => {
      const updatedRequest = await tx.toolRequest.update({
        where: { id },
        data: {
          status: devolucion.estatusPrestamo,
          returnDate: new Date(),
          damageDescription: conDanio ? devolucion.descripcion : null,
          // La primera foto de un daño sigue llenando la columna que ya leían las pantallas.
          damagePhotoUrl: damagePhotoUrl || (conDanio ? fotos[0]?.url : undefined) || null,
          returnCondition: devolucion.condicion,
          returnPhotos: fotos.length ? fotos : undefined,
          receivedById: evidencia?.recibidoPorId ?? null,
          // Una nota sin daño (desgaste normal) no es un daño: va en su propia columna.
          returnNotes: !conDanio ? devolucion.descripcion : null,
        },
        include: {
          usuario: {
            select: {
              id: true,
              nombre: true,
              avatarUrl: true,
              email: true,
            },
          },
        },
      });

      if (request.inventoryItemId) {
        await tx.toolInventoryItem.update({
          where: { id: request.inventoryItemId },
          data: {
            status: devolucion.estatusPieza,
            ...(devolucion.motivoBaja ? { retiredReason: devolucion.motivoBaja } : {}),
          },
        });
      }

      return updatedRequest;
    });
  }

  /** Una decisión sobre algo ya decidido: el aviso si quedó igual, o un 400 con el nombre de quien decidió lo contrario. */
  private async avisoSiYaSeDecidio(pide: 'approve' | 'reject', autorizada: boolean, decidioId: number | null | undefined, actorId: number) {
    const quien = decidioId
      ? await this.prisma.user.findUnique({ where: { id: decidioId }, select: { id: true, nombre: true } })
      : null;
    return avisoDeDecisionRepetida(pide, { autorizada, quien }, actorId, 'a');
  }

  async reject(
    id: number,
    approvedBy: number,
    adminNotes: string,
    companyId?: number | null,
    managerEmail?: string | null,
  ): Promise<any> {
    assertCanManageTools(managerEmail);
    const antes = (await this.findById(id, companyId)) as any;
    const estado = String(antes?.status ?? 'PENDING');
    if (estado !== 'PENDING') {
      const avisoDecision = await this.avisoSiYaSeDecidio('reject', estado !== 'REJECTED', antes.approvedBy, approvedBy);
      return { ...antes, avisoDecision };
    }
    const { count } = await this.prisma.toolRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', approvedBy, adminNotes } });
    if (!count) return this.reject(id, approvedBy, adminNotes, companyId, managerEmail);
    return this.prisma.toolRequest.findUniqueOrThrow({
      where: { id },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
      },
    });
  }

  /**
   * Cancelar la solicitud propia (28-12-2026): solo quien la pidió y mientras nadie la haya contestado. Queda como
   * rechazada sin quien rechace y con la nota `NOTA_CANCELADA`; las apps la enseñan como «Cancelada».
   */
  async cancelarPropia(id: number, usuarioId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const solicitud = (await this.findById(id, tenantId)) as any;
    if (Number(solicitud?.usuarioId) !== Number(usuarioId)) {
      throw new ForbiddenException('Solo quien pidió la herramienta puede cancelar su solicitud.');
    }
    // Doble toque o respuesta perdida: ya estaba cancelada, no es un error.
    if (solicitud.status === 'REJECTED' && solicitud.adminNotes === NOTA_CANCELADA) return solicitud;
    const { count } = await this.prisma.toolRequest.updateMany({
      where: { id, usuarioId, status: 'PENDING', ...companyWhere(tenantId) },
      data: { status: 'REJECTED', adminNotes: NOTA_CANCELADA },
    });
    if (!count) throw new BadRequestException('Ya contestaron esta solicitud: actualiza para ver cómo quedó.');
    return this.findById(id, tenantId);
  }

  /**
   * Deshacer una entrega, una devolución o un rechazo capturados por error (24-12-2026). Solo quien administra
   * herramientas; la fila de antes queda en `audit_logs`.
   * - Entrega: vuelve a «Lista para entregar» y la pieza, a disponible. - Devolución: vuelve a «En uso», si la pieza no
   *   salió ya con otra persona. - Rechazo: vuelve a esperar respuesta.
   */
  async deshacerMovimiento(
    id: number,
    que: 'entrega' | 'devolucion' | 'rechazo',
    actor: { id: number; email?: string | null },
    motivo: string,
    companyId?: number | null,
  ) {
    assertCanManageTools(actor.email);
    const request: any = await this.findById(id, companyId);
    const esperado = que === 'entrega' ? ['IN_USE'] : que === 'devolucion' ? ['RETURNED', 'DAMAGED'] : ['REJECTED'];
    if (!esperado.includes(request.status)) throw new BadRequestException('Ese préstamo ya cambió: actualiza la pantalla');
    const itemId: number | null = request.inventoryItemId ?? null;
    const data: Prisma.ToolRequestUncheckedUpdateManyInput =
      que === 'entrega'
        ? {
            status: 'APPROVED',
            deliveryDate: null,
            pickedUpAt: null,
            pickedUpById: null,
            deliveredById: null,
            deliveryPhotos: Prisma.DbNull,
            comprobacionFotos: Prisma.DbNull,
            comprobacionNota: null,
            comprobadoAt: null,
            // El código de recogida vuelve a servir: quizá ya venció mientras estuvo «entregada».
            ...(request.pickupCode ? { pickupExpiresAt: vencimientoPickup(new Date()) } : {}),
          }
        : que === 'devolucion'
          ? {
              status: 'IN_USE',
              returnDate: null,
              returnCondition: null,
              returnPhotos: Prisma.DbNull,
              returnNotes: null,
              damageDescription: null,
              damagePhotoUrl: null,
              receivedById: null,
            }
          : { status: 'PENDING', approvedBy: null, adminNotes: null };

    await this.prisma.$transaction(async (tx) => {
      const pieza = itemId
        ? await tx.toolInventoryItem.findFirst({ where: { id: itemId, ...companyWhere(request.companyId) }, select: { status: true, retiredReason: true } })
        : null;
      if (que === 'devolucion' && itemId) {
        const otra = await tx.toolRequest.count({ where: { inventoryItemId: itemId, id: { not: id }, status: { in: ['APPROVED', 'IN_USE'] } } });
        if (otra || pieza?.status === 'ASSIGNED') {
          throw new BadRequestException('La herramienta ya está apartada o prestada a otra persona: no se puede deshacer la devolución');
        }
      }
      const r = await tx.toolRequest.updateMany({ where: { id, status: request.status }, data });
      if (!r.count) throw new BadRequestException('Ese préstamo acaba de cambiar: actualiza la pantalla');
      if (itemId && que === 'entrega') {
        await tx.toolInventoryItem.updateMany({ where: { id: itemId, status: 'ASSIGNED' }, data: { status: 'AVAILABLE' } });
      }
      if (itemId && que === 'devolucion') {
        await tx.toolInventoryItem.update({ where: { id: itemId }, data: { status: 'ASSIGNED', retiredReason: null } });
      }
      await tx.auditLog.create({
        data: {
          entityType: 'tool_request',
          entityId: id,
          action: `${que}_deshecha`.replace('rechazo_deshecha', 'rechazo_deshecho'),
          previousData: JSON.parse(JSON.stringify({ request, pieza })),
          changes: { motivo, que },
          userId: actor.id,
          companyId: request.companyId,
          source: 'correccion',
        },
      });
    });
  }

  async delete(id: number, companyId?: number | null) {
    await this.findById(id, companyId);
    return this.prisma.toolRequest.delete({
      where: { id },
    });
  }

  /**
   * Borra una herramienta del inventario para siempre (solo nivel alto: el controlador lo exige con
   * `assertBorradoDefinitivo`). Sus asignaciones de kit caen con ella; los préstamos pasados se
   * quedan como historial de quien la pidió, sin la liga. Si está prestada, primero se recibe.
   * Antes de borrar se guarda una foto en `audit_logs` (`HerramientaBorrada`).
   */
  async eliminarHerramientaDefinitiva(id: number, actorId: number | null, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const item = await this.prisma.toolInventoryItem.findFirst({
      where: { id, companyId: tenantId },
      select: { id: true, toolName: true, model: true, serialNumber: true, codigoInterno: true, status: true },
    });
    if (!item) throw new NotFoundException('Herramienta no encontrada');
    const prestada = await this.prisma.toolRequest.count({
      where: { inventoryItemId: id, status: { in: ['APPROVED', 'IN_USE'] } },
    });
    if (prestada > 0) {
      throw new BadRequestException('La herramienta está apartada o prestada: recíbela o rechaza la solicitud antes de borrarla.');
    }
    await this.prisma.toolInventoryItem.delete({ where: { id } });
    await this.prisma.auditLog
      .create({
        data: {
          entityType: 'HerramientaBorrada',
          entityId: id,
          action: 'DELETE',
          userId: actorId ?? null,
          companyId: tenantId,
          previousData: item as unknown as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
    return { ok: true, id, mensaje: 'Se borró la herramienta del inventario.' };
  }

  async getStatsByUser(usuarioId: number, companyId?: number | null) {
    const scope =
      companyId != null && Number(companyId) > 0 ? companyWhere(companyId) : {};
    const [inUse, pending, returned, damaged] = await Promise.all([
      this.prisma.toolRequest.count({
        where: { usuarioId, status: 'IN_USE', ...scope },
      }),
      this.prisma.toolRequest.count({
        where: { usuarioId, status: 'PENDING', ...scope },
      }),
      this.prisma.toolRequest.count({
        where: { usuarioId, status: 'RETURNED', ...scope },
      }),
      this.prisma.toolRequest.count({
        where: { usuarioId, status: 'DAMAGED', ...scope },
      }),
    ]);

    return {
      inUse,
      pending,
      returned,
      damaged,
      total: inUse + pending + returned + damaged,
    };
  }

  async getInventory(search?: string, includeRetired = false, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };

    if (!includeRetired) {
      where.status = { not: 'RETIRED' };
    }

    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { toolName: { contains: q, mode: 'insensitive' } },
        { model: { contains: q, mode: 'insensitive' } },
        { serialNumber: { contains: q, mode: 'insensitive' } },
        // El lector escribe en el buscador el código de la etiqueta.
        { codigoInterno: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
      ];
    }

    const items = await (this.prisma as any).toolInventoryItem.findMany({
      where,
      include: {
        replacementOf: {
          select: {
            id: true,
            serialNumber: true,
          },
        },
        replacements: {
          select: {
            id: true,
            serialNumber: true,
            status: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ toolName: 'asc' }, { model: 'asc' }, { serialNumber: 'asc' }],
    });
    return this.conCodigosDeEtiqueta(items);
  }

  /**
   * Toda herramienta lleva su código interno. Las que se dieron de alta antes de la
   * nomenclatura (o entraron como reemplazo) lo tienen vacío: se les calcula con la
   * misma regla para que la lista, la etiqueta y el lector hablen del mismo código. No
   * inventa una numeración: es `buildCodigoInterno`, la de siempre.
   *
   * Solo lo calcula en memoria: guardarlo es `completarCodigosPendientes`, un paso
   * explícito del gestor. Antes se escribía de paso en cada GET, y un GET no escribe.
   */
  private conCodigosDeEtiqueta<
    T extends {
      id: number;
      toolName: string;
      serialNumber: string;
      codigoInterno?: string | null;
      barcode?: string | null;
    },
  >(items: T[]): T[] {
    for (const item of items ?? []) {
      if (item.codigoInterno && item.barcode) continue;
      const codigoInterno =
        (item.codigoInterno || '').trim() ||
        buildCodigoInterno({ toolName: item.toolName, serialNumber: item.serialNumber });
      item.codigoInterno = codigoInterno;
      item.barcode = (item.barcode || '').trim() || codigoInterno;
    }
    return items;
  }

  /**
   * El paso que sí escribe: guarda el código calculado a las herramientas de la
   * empresa que no lo tienen, por lotes con cursor por id (nunca el inventario entero
   * de golpe). Lo dispara el gestor desde `POST tool-requests/inventory/codigos/completar`.
   */
  async completarCodigosPendientes(
    companyId?: number | null,
    opciones: { lote?: number } = {},
  ): Promise<{ revisadas: number; completadas: number; errores: number[] }> {
    const tenantId = requireCompanyId(companyId);
    const lote = Math.min(Math.max(Math.trunc(Number(opciones.lote)) || 200, 1), 500);
    const modelo = (this.prisma as any).toolInventoryItem;
    let desdeId = 0;
    let revisadas = 0;
    let completadas = 0;
    const errores: number[] = [];

    for (;;) {
      const pendientes: Array<{
        id: number;
        toolName: string;
        serialNumber: string;
        codigoInterno: string | null;
        barcode: string | null;
      }> = await modelo.findMany({
        where: {
          ...companyWhere(tenantId),
          id: { gt: desdeId },
          OR: [{ codigoInterno: null }, { barcode: null }],
        },
        select: { id: true, toolName: true, serialNumber: true, codigoInterno: true, barcode: true },
        orderBy: { id: 'asc' },
        take: lote,
      });
      if (pendientes.length === 0) break;

      for (const item of pendientes) {
        revisadas += 1;
        const codigoInterno =
          (item.codigoInterno || '').trim() ||
          buildCodigoInterno({ toolName: item.toolName, serialNumber: item.serialNumber });
        const barcode = (item.barcode || '').trim() || codigoInterno;
        try {
          await modelo.update({ where: { id: item.id }, data: { codigoInterno, barcode } });
          completadas += 1;
        } catch {
          // Una fila que no se deja guardar no detiene el lote: se reporta y se sigue.
          errores.push(item.id);
        }
      }

      desdeId = pendientes[pendientes.length - 1].id;
      if (pendientes.length < lote) break;
    }

    return { revisadas, completadas, errores };
  }

  /**
   * La herramienta de una etiqueta escaneada, con quién la tiene ahora. Es lo que
   * consultan el mostrador de almacén (lector USB) y las apps (cámara) antes de
   * entregar, recibir o asignar: el código decide la herramienta, no una lista.
   */
  async buscarHerramientaPorCodigo(
    codigo: unknown,
    currentUser: { id: number; email?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const code = normalizarCodigoEtiqueta(codigo);
    if (code.length < 3) {
      throw new BadRequestException('Escanea la etiqueta de la herramienta');
    }
    if (code.length > LARGO_MAXIMO_CODIGO_ETIQUETA) {
      // Ninguna etiqueta cabe en más de 64: la columna mide eso y el lector tampoco.
      throw new BadRequestException(
        `El código es demasiado largo (máximo ${LARGO_MAXIMO_CODIGO_ETIQUETA} caracteres)`,
      );
    }

    const modelo = (this.prisma as any).toolInventoryItem;
    let candidatas: any[] = await modelo.findMany({
      where: {
        ...companyWhere(tenantId),
        OR: [
          { barcode: { equals: code, mode: 'insensitive' } },
          { codigoInterno: { equals: code, mode: 'insensitive' } },
          { serialNumber: { equals: code, mode: 'insensitive' } },
        ],
      },
      orderBy: { id: 'asc' },
      take: 10,
    });

    // Herramientas sin código guardado: su etiqueta lleva el calculado (`PREFIJO-SERIE`).
    // Se compara en memoria, sin escribir (eso es `completarCodigosPendientes`), y la
    // búsqueda se acota por la serie que va dentro del código: nada de leer el inventario
    // entero por cada etiqueta desconocida.
    const pista = candidatas.length === 0 ? pistaDeSerie(code) : undefined;
    if (candidatas.length === 0 && pista !== undefined) {
      const sinCodigo: any[] = await modelo.findMany({
        where: {
          ...companyWhere(tenantId),
          OR: [{ codigoInterno: null }, { barcode: null }],
          ...(pista ? { serialNumber: { contains: pista, mode: 'insensitive' } } : {}),
        },
        orderBy: { id: 'asc' },
        take: 50,
      });
      candidatas = this.conCodigosDeEtiqueta(
        sinCodigo.filter((i) => codigoDeEtiqueta(i).toUpperCase() === code),
      );
    }

    // Una serie retirada puede compartir código con su reemplazo: gana la que sigue viva.
    const vivas = candidatas.filter((i) => i.status !== 'RETIRED');
    const elegibles = vivas.length > 0 ? vivas : candidatas;
    if (elegibles.length === 0) {
      throw new NotFoundException(
        `Ninguna herramienta tiene la etiqueta «${code}»: si es anterior a la nomenclatura, pide a almacén «Completar códigos» en el inventario.`,
      );
    }
    if (elegibles.length > 1) {
      throw new ConflictException(
        `Hay ${elegibles.length} herramientas con el código «${code}»: corrige el código de una de ellas en el inventario.`,
      );
    }
    const item = elegibles[0];

    const [prestamo, kit] = await Promise.all([
      this.prisma.toolRequest.findFirst({
        where: {
          inventoryItemId: item.id,
          status: { in: ['PENDING', 'APPROVED', 'IN_USE'] },
          ...companyWhere(tenantId),
        },
        include: {
          usuario: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
          activity: { select: { id: true, anNumber: true, titulo: true } },
          ...PROPOSITO_INCLUDE,
        },
        orderBy: { requestDate: 'desc' },
      }),
      (this.prisma as any).toolKitAssignment.findFirst({
        where: { inventoryItemId: item.id, isActive: true, ...companyWhere(tenantId) },
        include: { user: { select: { id: true, nombre: true, email: true, avatarUrl: true } } },
        orderBy: { assignedAt: 'desc' },
      }),
    ]);

    const gestiona = Boolean(
      currentUser.isSuperAdmin || hasToolsManageAccess(currentUser.email, currentUser.permissions),
    );
    const ahora = new Date();

    return {
      codigo: code,
      item: {
        id: item.id,
        toolName: item.toolName,
        model: item.model,
        serialNumber: item.serialNumber,
        codigoInterno: item.codigoInterno ?? null,
        barcode: item.barcode ?? null,
        status: item.status,
        panoramicPhotoUrl: item.panoramicPhotoUrl ?? null,
        serialPhotoUrl: item.serialPhotoUrl ?? null,
      },
      prestamo: prestamo
        ? {
            id: prestamo.id,
            status: prestamo.status,
            usuario: prestamo.usuario ?? null,
            activity: prestamo.activity ?? null,
            expectedReturnDate: prestamo.expectedReturnDate,
            // El código de recolección es la llave de la entrega: solo lo ve quien entrega.
            pickupCode: gestiona ? (prestamo.pickupCode ?? null) : null,
            pickupExpiresAt: prestamo.pickupExpiresAt ?? null,
            vencido: Boolean(
              prestamo.pickupExpiresAt && prestamo.pickupExpiresAt.getTime() < ahora.getTime(),
            ),
            // Cómo salió: quien recibe la devolución la compara contra estas fotos.
            deliveryDate: prestamo.deliveryDate ?? null,
            deliveryPhotos: normalizarFotosEvidencia(prestamo.deliveryPhotos),
          }
        : null,
      kit: kit
        ? {
            id: kit.id,
            assignmentType: kit.assignmentType,
            assignedAt: kit.assignedAt,
            user: kit.user ?? null,
          }
        : null,
      /** ¿La tiene (o la pidió) quien escanea? Las apps lo usan para «confirmar mi kit». */
      esMia: Boolean(
        (prestamo && prestamo.usuarioId === currentUser.id) ||
          (kit && kit.userId === currentUser.id),
      ),
    };
  }

  async searchInventoryOptions(search: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const q = (search || '').trim();
    if (!q) return [];

    const opciones = await (this.prisma as any).toolInventoryItem.findMany({
      where: mergeCompanyWhere(
        {
          status: 'AVAILABLE',
          OR: [
            { toolName: { contains: q, mode: 'insensitive' } },
            { model: { contains: q, mode: 'insensitive' } },
            { serialNumber: { contains: q, mode: 'insensitive' } },
            { codigoInterno: { contains: q, mode: 'insensitive' } },
            { barcode: { contains: q, mode: 'insensitive' } },
          ],
        },
        tenantId,
      ),
      select: {
        id: true,
        toolName: true,
        model: true,
        serialNumber: true,
        codigoInterno: true,
        barcode: true,
        status: true,
        panoramicPhotoUrl: true,
        serialPhotoUrl: true,
      },
      take: 15,
      orderBy: [{ toolName: 'asc' }, { model: 'asc' }],
    });
    if (!opciones.length) return opciones;

    // Está en almacén, pero alguien ya la pidió: `createRequest` rechaza otra solicitud, así que se avisa desde la
    // búsqueda y no después de llenar el formulario entero.
    const pedidas = await this.prisma.toolRequest.findMany({
      where: {
        inventoryItemId: { in: opciones.map((o: { id: number }) => o.id) },
        status: { in: ['PENDING', 'APPROVED', 'IN_USE'] },
        ...companyWhere(tenantId),
      },
      select: { inventoryItemId: true, startDate: true, expectedReturnDate: true },
    });
    const conSolicitud = new Map(pedidas.map((r) => [r.inventoryItemId, diasEnPalabras(r.startDate, r.expectedReturnDate)]));
    // Para cuándo la pidieron, nunca quién: con eso se decide si se espera o se busca otra.
    return opciones.map((o: { id: number }) => ({ ...o, yaPedida: conSolicitud.has(o.id), pedidaPara: conSolicitud.get(o.id) ?? null }));
  }

  async createInventoryItem(data: CreateInventoryItemDto, currentUserId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const codigoInterno =
      (data.codigoInterno || '').trim() ||
      buildCodigoInterno({ toolName: data.toolName, serialNumber: data.serialNumber });
    const barcode = (data.barcode || '').trim() || codigoInterno;
    return (this.prisma as any).toolInventoryItem.create({
      data: {
        companyId: tenantId,
        toolName: data.toolName,
        model: data.model,
        serialNumber: data.serialNumber,
        codigoInterno,
        barcode,
        panoramicPhotoUrl: data.panoramicPhotoUrl,
        serialPhotoUrl: data.serialPhotoUrl,
        createdById: currentUserId,
        updatedById: currentUserId,
      },
    });
  }

  /** Etiqueta PDF o ZPL para impresora térmica / PDF. */
  async getInventoryLabel(
    id: number,
    format: 'pdf' | 'zpl',
    companyId?: number | null,
  ): Promise<{ body: Buffer | string; contentType: string; filename: string }> {
    const tenantId = requireCompanyId(companyId);
    const item = await (this.prisma as any).toolInventoryItem.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(item, tenantId, 'Herramienta de inventario');

    const codigoInterno =
      item.codigoInterno ||
      buildCodigoInterno({ toolName: item.toolName, serialNumber: item.serialNumber });
    const barcode = item.barcode || codigoInterno;
    const payload = {
      codigoInterno,
      barcode,
      toolName: item.toolName as string,
      model: item.model as string,
      serialNumber: item.serialNumber as string,
    };

    if (format === 'zpl') {
      return {
        body: buildToolLabelZpl(payload),
        contentType: 'text/plain; charset=utf-8',
        filename: `etiqueta-${codigoInterno}.zpl`,
      };
    }
    const pdf = await buildToolLabelPdf(payload);
    return {
      body: pdf,
      contentType: 'application/pdf',
      filename: `etiqueta-${codigoInterno}.pdf`,
    };
  }

  async updateInventoryItem(
    id: number,
    data: UpdateInventoryItemDto,
    currentUserId: number,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const existing = await (this.prisma as any).toolInventoryItem.findFirst({
      where: { id, ...companyWhere(tenantId) },
      select: { id: true, companyId: true, status: true },
    });
    assertCompanyAccess(existing, tenantId, 'Herramienta de inventario');
    // Solo estos campos: el cuerpo llega tal cual del cliente y no debe poder mover la pieza de empresa ni de dueño.
    const cambios: Record<string, unknown> = {};
    for (const [campo, nombre] of [['toolName', 'el nombre'], ['model', 'el modelo'], ['serialNumber', 'el número de serie']] as const) {
      if (data[campo] === undefined) continue;
      const texto = String(data[campo] ?? '').trim();
      if (!texto) throw new BadRequestException(`Escribe ${nombre} de la herramienta`);
      cambios[campo] = texto;
    }
    for (const campo of ['panoramicPhotoUrl', 'serialPhotoUrl', 'codigoInterno', 'barcode', 'retiredReason'] as const) {
      if (data[campo] !== undefined) cambios[campo] = data[campo];
    }
    if (data.status !== undefined && data.status !== existing.status) {
      cambios.status = await this.estatusPermitido(id, existing.status, data.status, tenantId);
    }
    return (this.prisma as any).toolInventoryItem.update({
      where: { id },
      data: { ...cambios, updatedById: currentUserId },
    });
  }

  /**
   * A qué estado puede pasar la pieza cuando alguien lo cambia a mano. Lo que anda fuera cambia solo al recibirla;
   * si no, el inventario diría «disponible» de algo que trae una persona. Una pieza de kit ya reparada vuelve a su kit.
   */
  private async estatusPermitido(id: number, actual: string, pedido: string, tenantId: number): Promise<string> {
    if (!['AVAILABLE', 'ASSIGNED', 'IN_REPAIR', 'RETIRED'].includes(pedido)) {
      throw new BadRequestException('Ese estado no existe');
    }
    const [prestamo, kit] = await Promise.all([
      (this.prisma as any).toolRequest.findFirst({
        where: { inventoryItemId: id, status: { in: ['APPROVED', 'IN_USE'] }, ...companyWhere(tenantId) },
        select: { usuario: { select: { nombre: true } } },
      }),
      (this.prisma as any).toolKitAssignment.findFirst({
        where: { inventoryItemId: id, isActive: true, ...companyWhere(tenantId) },
        select: { user: { select: { nombre: true } } },
      }),
    ]);
    if (prestamo) {
      throw new BadRequestException(`La tiene ${prestamo.usuario?.nombre ?? 'alguien'} en préstamo: recíbela y aquí cambia sola`);
    }
    if (kit) {
      if (pedido === 'IN_REPAIR') return pedido;
      if (actual === 'IN_REPAIR' && pedido !== 'RETIRED') return 'ASSIGNED';
      throw new BadRequestException(`Es del kit de ${kit.user?.nombre ?? 'alguien'}: primero regrésala al almacén`);
    }
    if (pedido === 'ASSIGNED') throw new BadRequestException('Para que alguien la tenga, asígnala en su kit o préstala');
    return pedido;
  }

  async replaceInventoryItem(
    id: number,
    data: ReplaceInventoryItemDto,
    currentUserId: number,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const current = await (this.prisma as any).toolInventoryItem.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(current, tenantId, 'Herramienta de inventario');

    // El reemplazo es otra pieza física, con otra serie: lleva su propio código y su
    // propia etiqueta. Antes entraba sin código y no había qué imprimirle.
    const codigoInterno = buildCodigoInterno({
      toolName: data.toolName,
      serialNumber: data.serialNumber,
    });

    return (this.prisma as any).$transaction(async (tx: any) => {
      const replacement = await tx.toolInventoryItem.create({
        data: {
          companyId: tenantId,
          toolName: data.toolName,
          model: data.model,
          serialNumber: data.serialNumber,
          codigoInterno,
          barcode: codigoInterno,
          panoramicPhotoUrl: data.panoramicPhotoUrl,
          serialPhotoUrl: data.serialPhotoUrl,
          replacementOfId: id,
          createdById: currentUserId,
          updatedById: currentUserId,
          status: 'AVAILABLE',
        },
      });

      await tx.toolInventoryItem.update({
        where: { id },
        data: {
          status: 'RETIRED',
          retiredReason: data.retiredReason || 'Reemplazada por nuevo equipo',
          updatedById: currentUserId,
        },
      });

      await tx.toolKitAssignment.updateMany({
        where: { inventoryItemId: id, isActive: true },
        data: {
          isActive: false,
          returnedAt: new Date(),
        },
      });

      return replacement;
    });
  }

  private async isSuperAdminByEmail(userId: number, currentUser?: { isSuperAdmin?: boolean }) {
    if (currentUser?.isSuperAdmin) return true;

    const dbUser = await (this.prisma as any).user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    return Boolean(dbUser?.email && this.superAdminEmails.includes(String(dbUser.email).toLowerCase()));
  }

  async getMyKit(userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const asignaciones = await (this.prisma as any).toolKitAssignment.findMany({
      where: { userId, isActive: true, ...companyWhere(tenantId) },
      include: {
        inventoryItem: true,
        events: {
          orderBy: { reportedAt: 'desc' },
          take: 20,
        },
      },
      orderBy: { assignedAt: 'desc' },
    });
    return this.conCodigosDeKit(asignaciones);
  }

  /** Las herramientas de un kit salen con su código: la etiqueta se imprime desde aquí. */
  private conCodigosDeKit<T extends { inventoryItem?: any }>(asignaciones: T[]): T[] {
    this.conCodigosDeEtiqueta(
      (asignaciones ?? []).map((a) => a.inventoryItem).filter((i) => i && typeof i.id === 'number'),
    );
    return asignaciones;
  }

  private async kitVisibilityUserFilter(
    currentUser: { id: number; email?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
  ) {
    const isSuperAdmin = await this.isSuperAdminByEmail(currentUser.id, currentUser);
    if (isSuperAdmin) return {};

    const canManage = hasToolsManageAccess(currentUser.email, currentUser.permissions);
    if (!canManage) return null;

    const dbUser = await (this.prisma as any).user.findUnique({
      where: { id: currentUser.id },
      select: { roleKey: true },
    });
    const roleKey = String(dbUser?.roleKey || '').toLowerCase();

    // Quien administra las herramientas de la empresa ve el kit de todos, sea cual sea su puesto: el
    // encargado es ingeniero de campo y antes solo le salían «los que dependen de él», o sea nadie.
    if (canManageTools(currentUser.email)) return { email: { notIn: this.superAdminEmails } };

    if (BROAD_KIT_ASSIGN_SCOPE.has(roleKey)) {
      return {
        roleKey: { in: [...FIELD_KIT_ROLE_KEYS] },
        email: { notIn: this.superAdminEmails },
      };
    }

    return {
      managerId: currentUser.id,
      roleKey: { in: [...FIELD_KIT_ROLE_KEYS] },
      email: { notIn: this.superAdminEmails },
    };
  }

  async getUsersKit(
    currentUser: { id: number; email?: string | null; isSuperAdmin?: boolean; roleKey?: string | null; permissions?: string[] },
    userId?: number,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    // Dirección ve los kits de todos, aunque no los administre.
    const canManageTools =
      hasToolsManageAccess(currentUser.email, currentUser.permissions) ||
      Boolean(currentUser.isSuperAdmin) ||
      currentUser.roleKey === 'ceo';
    const canAssign = Boolean(
      currentUser.isSuperAdmin ||
        currentUser.permissions?.includes(PERMISSIONS.ACTIVITIES_MANAGE) ||
        currentUser.roleKey === 'rh',
    );
    // Quien asigna una actividad consulta el kit de esa persona. Sin userId no
    // se lista el inventario de herramientas de toda la empresa.
    if (!canManageTools) {
      if (!canAssign || !userId) return [];
      return (this.prisma as any).toolKitAssignment.findMany({
        where: { ...companyWhere(tenantId), userId },
        include: {
          user: {
            select: {
              id: true,
              nombre: true,
              avatarUrl: true,
              email: true,
              role: { select: { nombre: true, accesoConsoleAdmin: true } },
            },
          },
          inventoryItem: true,
          events: { orderBy: { reportedAt: 'desc' } },
        },
        orderBy: [{ userId: 'asc' }, { assignedAt: 'desc' }],
      });
    }

    const userFilter = await this.kitVisibilityUserFilter(currentUser);
    if (userFilter === null) return [];

    const whereUser: any = { ...userFilter };
    if (userId) {
      whereUser.id = userId;
    }

    const assignments: any[] = await (this.prisma as any).toolKitAssignment.findMany({
      where: {
        ...companyWhere(tenantId),
        ...(userId ? { userId } : {}),
        user: whereUser,
      },
      include: {
        user: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
            role: {
              select: {
                nombre: true,
                accesoConsoleAdmin: true,
              },
            },
          },
        },
        inventoryItem: true,
        events: {
          orderBy: { reportedAt: 'desc' },
        },
      },
      orderBy: [{ userId: 'asc' }, { assignedAt: 'desc' }],
    });

    return this.conCorregible(this.conCodigosDeKit(assignments));
  }

  /** `corregible`: la pieza tiene un daño dictaminado o una revisión, y la web le pone el botón «Corregir». */
  private async conCorregible(asignaciones: any[]) {
    const activas = asignaciones.filter((a) => a.isActive);
    if (!activas.length) return asignaciones;
    const [revisadas, reemplazos] = await Promise.all([
      this.prisma.toolKitInspection.findMany({
        where: { assignmentId: { in: activas.map((a) => a.id) } },
        distinct: ['assignmentId'],
        select: { assignmentId: true },
      }),
      this.prisma.toolKitEvent.findMany({
        where: { replacementItemId: { in: activas.map((a) => a.inventoryItemId) }, resolution: { not: 'PENDING' } },
        select: { replacementItemId: true, assignment: { select: { userId: true } } },
      }),
    ]);
    const conRevision = new Set(revisadas.map((r) => r.assignmentId));
    const deReemplazo = new Set(reemplazos.map((r) => `${r.replacementItemId}:${r.assignment.userId}`));
    return asignaciones.map((a) => ({
      ...a,
      corregible: Boolean(
        a.isActive &&
          (conRevision.has(a.id) ||
            deReemplazo.has(`${a.inventoryItemId}:${a.userId}`) ||
            (a.events ?? []).some((e: any) => e.resolution !== 'PENDING')),
      ),
    }));
  }

  async assignKitItem(
    data: AssignKitItemDto,
    currentUser: { id: number; email?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const inventoryItem = await (this.prisma as any).toolInventoryItem.findFirst({
      where: { id: data.inventoryItemId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(inventoryItem, tenantId, 'Herramienta de inventario');
    if (inventoryItem.status !== 'AVAILABLE') {
      throw new BadRequestException('La herramienta seleccionada no está disponible para asignación');
    }

    const activeAssignment = await (this.prisma as any).toolKitAssignment.findFirst({
      where: {
        inventoryItemId: data.inventoryItemId,
        isActive: true,
        ...companyWhere(tenantId),
      },
      select: { id: true },
    });

    if (activeAssignment) {
      throw new BadRequestException('La herramienta ya está asignada a otro usuario');
    }

    const isSuperAdmin = await this.isSuperAdminByEmail(currentUser.id, currentUser);
    const canAssign = Boolean(
      isSuperAdmin || hasToolsManageAccess(currentUser.email, currentUser.permissions),
    );

    if (!canAssign) {
      throw new BadRequestException('No tienes permisos para asignar herramientas');
    }

    const destinatario = await (this.prisma as any).user.findUnique({
      where: { id: data.userId },
      select: { isActive: true },
    });
    if (destinatario && destinatario.isActive === false) {
      throw new BadRequestException('Esa persona está desactivada; no se le pueden asignar herramientas');
    }

    if (!isSuperAdmin) {
      const target = await (this.prisma as any).user.findUnique({
        where: { id: data.userId },
        select: {
          id: true,
          email: true,
          roleKey: true,
          managerId: true,
        },
      });

      const assigner = await (this.prisma as any).user.findUnique({
        where: { id: currentUser.id },
        select: { roleKey: true },
      });
      const assignerRoleKey = String(assigner?.roleKey || '').toLowerCase();
      const targetRoleKey = String(target?.roleKey || '').toLowerCase();

      const isFieldEngineer = FIELD_KIT_ROLE_KEYS.includes(targetRoleKey as typeof FIELD_KIT_ROLE_KEYS[number]);
      // El encargado de herramientas le asigna kit a cualquier ingeniero de campo, no solo a los que dependen de él.
      const hasBroadScope = BROAD_KIT_ASSIGN_SCOPE.has(assignerRoleKey) || canManageTools(currentUser.email);
      const isDirectReport = target?.managerId === currentUser.id;

      if (
        !target ||
        this.superAdminEmails.includes(String(target.email).toLowerCase()) ||
        !isFieldEngineer ||
        (!hasBroadScope && !isDirectReport)
      ) {
        throw new BadRequestException('Solo puedes asignar kits a ingenieros de campo bajo tu coordinación');
      }
    }

    const cadencia = normalizarCadencia(data.inspeccionCadaDias);

    return (this.prisma as any).$transaction(async (tx: any) => {
      const assignment = await tx.toolKitAssignment.create({
        data: {
          inventoryItemId: data.inventoryItemId,
          userId: data.userId,
          assignmentType: data.assignmentType,
          dueReturnDate: data.dueReturnDate,
          notes: data.notes,
          assignedById: currentUser.id,
          isActive: true,
          inspeccionCadaDias: cadencia,
          // La primera revisión se cuenta desde la entrega.
          proximaInspeccion: proximaInspeccion(new Date(), cadencia),
          companyId: tenantId,
        },
        include: {
          user: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
          inventoryItem: true,
        },
      });

      await tx.toolInventoryItem.update({
        where: { id: data.inventoryItemId },
        data: {
          status: 'ASSIGNED',
          updatedById: currentUser.id,
        },
      });

      return assignment;
    });
  }

  /** Saca una pieza del kit de alguien y la regresa al almacén: se asignó por error, o la persona ya no la ocupa. */
  async regresarKit(
    assignmentId: number,
    currentUser: { id: number; email?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const { asignacion, puedeGestionar } = await this.asignacionParaRevision(assignmentId, currentUser, tenantId);
    if (!puedeGestionar) {
      throw new BadRequestException('Solo quien administra herramientas las regresa al almacén');
    }
    if (!asignacion.isActive) throw new BadRequestException('Esa herramienta ya no está en su kit');
    const reporte = await (this.prisma as any).toolKitEvent.findFirst({
      where: { assignmentId, resolution: 'PENDING' },
      select: { id: true },
    });
    if (reporte) throw new BadRequestException('Tiene un daño reportado sin resolver: resuélvelo antes de regresarla');

    await (this.prisma as any).$transaction(async (tx: any) => {
      // Dos toques a la vez: solo el primero la cierra.
      const cerradas = await tx.toolKitAssignment.updateMany({
        where: { id: assignmentId, isActive: true },
        data: { isActive: false, returnedAt: new Date(), proximaInspeccion: null },
      });
      if (!cerradas.count) throw new BadRequestException('Esa herramienta ya no está en su kit');
      // En reparación se queda en reparación: regresa al almacén cuando la marquen como reparada.
      await tx.toolInventoryItem.updateMany({
        where: { id: asignacion.inventoryItemId, status: 'ASSIGNED' },
        data: { status: 'AVAILABLE', updatedById: currentUser.id },
      });
    });
    return { ok: true, id: assignmentId };
  }

  // ===== REVISIÓN PERIÓDICA DEL KIT =====

  /** La asignación, comprobando que quien la toca puede verla. */
  private async asignacionParaRevision(
    assignmentId: number,
    currentUser: { id: number; email?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    tenantId: number,
  ) {
    const asignacion = await (this.prisma as any).toolKitAssignment.findFirst({
      where: { id: assignmentId, ...companyWhere(tenantId) },
      include: {
        inventoryItem: { select: { id: true, toolName: true, model: true, serialNumber: true } },
        user: { select: { id: true, nombre: true, email: true, managerId: true, avatarUrl: true } },
      },
    });
    assertCompanyAccess(asignacion, tenantId, 'Asignación de kit');

    const puedeGestionar = Boolean(
      currentUser.isSuperAdmin ||
        hasToolsManageAccess(currentUser.email, currentUser.permissions),
    );
    // Su propio kit lo puede mirar; revisarlo de oficio es del supervisor.
    if (!puedeGestionar && asignacion.userId !== currentUser.id) {
      throw new BadRequestException('No tienes permiso sobre esta asignación de kit');
    }
    return { asignacion, puedeGestionar };
  }

  /**
   * Fija (o quita) el ritmo de revisión de una asignación. Cambiar la cadencia recorre
   * la próxima fecha desde hoy: si se pasa de 90 a 30 días, no tiene sentido seguir
   * esperando la fecha vieja.
   */
  async programarInspeccionKit(
    assignmentId: number,
    inspeccionCadaDias: unknown,
    currentUser: { id: number; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const { puedeGestionar } = await this.asignacionParaRevision(assignmentId, currentUser, tenantId);
    if (!puedeGestionar) {
      throw new BadRequestException('Solo quien administra herramientas programa las revisiones');
    }

    const cadencia = normalizarCadencia(inspeccionCadaDias);
    return (this.prisma as any).toolKitAssignment.update({
      where: { id: assignmentId },
      data: {
        inspeccionCadaDias: cadencia,
        proximaInspeccion: proximaInspeccion(new Date(), cadencia),
      },
      include: { inventoryItem: true, user: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
  }

  /**
   * «Revisar kit»: deja constancia del estado con notas y fotos, y recorre la próxima
   * revisión. Un kit observado o dañado se vuelve a mirar antes (ver `kit-inspecciones`).
   */
  async registrarInspeccionKit(
    assignmentId: number,
    data: RegistrarInspeccionDto,
    currentUser: { id: number; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const { asignacion, puedeGestionar } = await this.asignacionParaRevision(
      assignmentId,
      currentUser,
      tenantId,
    );
    if (!puedeGestionar) {
      throw new BadRequestException('La revisión del kit la registra el supervisor');
    }

    const estado = normalizarEstadoInspeccion(data.estado) ?? 'OK';
    const notas = String(data.notas ?? '').trim().slice(0, 2000) || null;
    const fotos = normalizarFotosInspeccion(data.fotos);
    if (estado !== 'OK' && !notas) {
      throw new BadRequestException('Escribe qué observaste: un kit no queda marcado sin explicación');
    }

    const ahora = new Date();
    const inspeccion = await (this.prisma as any).$transaction(async (tx: any) => {
      const creada = await tx.toolKitInspection.create({
        data: {
          assignmentId,
          inspectorId: currentUser.id,
          fecha: ahora,
          estado,
          notas,
          fotos: fotos.length ? fotos : undefined,
          companyId: tenantId,
        },
        include: { inspector: { select: { id: true, nombre: true, avatarUrl: true } } },
      });

      await tx.toolKitAssignment.update({
        where: { id: assignmentId },
        data: {
          proximaInspeccion: proximaInspeccion(ahora, asignacion.inspeccionCadaDias, estado),
        },
      });

      return creada;
    });

    // Un kit dañado o con observaciones no se queda en la pantalla del supervisor:
    // quien lo trae tiene que enterarse de lo que se le anotó.
    if (estado !== 'OK' && asignacion.userId !== currentUser.id) {
      await this.notificationHierarchy
        .notifyKitInspectionFlagged({
          userId: asignacion.userId,
          assignmentId,
          toolName: asignacion.inventoryItem?.toolName || 'Kit',
          estado,
          notas: notas || '',
        })
        .catch(() => undefined);
    }

    return inspeccion;
  }

  /** Historial de revisiones de una asignación. */
  async listarInspeccionesKit(
    assignmentId: number,
    currentUser: { id: number; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    await this.asignacionParaRevision(assignmentId, currentUser, tenantId);
    return (this.prisma as any).toolKitInspection.findMany({
      where: { assignmentId, ...companyWhere(tenantId) },
      include: { inspector: { select: { id: true, nombre: true, avatarUrl: true } } },
      orderBy: { fecha: 'desc' },
      take: 100,
    });
  }

  /**
   * Kits con revisión pendiente. Por defecto solo los vencidos (lo que hay que hacer
   * hoy); `incluirPorVencer` suma los de la próxima semana.
   */
  async kitsPorInspeccionar(
    companyId?: number | null,
    opciones?: { incluirPorVencer?: boolean },
  ) {
    const tenantId = requireCompanyId(companyId);
    const ahora = new Date();
    // `proximaInspeccion` es un día de calendario (medianoche UTC): se corta en el día de la empresa.
    const hoy = workDateColumn(ahora);
    const corte = opciones?.incluirPorVencer ? new Date(hoy.getTime() + 7 * 86_400_000) : hoy;

    const filas = await (this.prisma as any).toolKitAssignment.findMany({
      where: {
        isActive: true,
        proximaInspeccion: { not: null, lte: corte },
        ...companyWhere(tenantId),
      },
      include: {
        inventoryItem: { select: { id: true, toolName: true, model: true, serialNumber: true } },
        user: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
        inspections: { orderBy: { fecha: 'desc' }, take: 1 },
      },
      orderBy: { proximaInspeccion: 'asc' },
      take: 300,
    });

    return filas.map((fila: any) => ({
      ...fila,
      ultimaInspeccion: fila.inspections?.[0] ?? null,
      ...estadoProgramacion(fila.proximaInspeccion, ahora),
    }));
  }

  /**
   * Aviso diario de kits vencidos. Cada supervisor recibe los suyos; sin supervisor, el
   * aviso va a quien administra herramientas (lo resuelve la jerarquía).
   */
  async avisarKitsPorInspeccionar(companyId?: number | null) {
    const vencidos = (await this.kitsPorInspeccionar(companyId)).filter(
      (k: any) => k.vencida,
    );
    for (const kit of vencidos) {
      await this.notificationHierarchy
        .notifyKitInspectionDue({
          userId: kit.userId,
          assignmentId: kit.id,
          toolName: kit.inventoryItem?.toolName || 'Kit',
          diasDeAtraso: kit.diasDeAtraso,
        })
        .catch(() => undefined);
    }
    return vencidos.length;
  }

  /** Recorre todas las empresas: lo llama el cron. */
  async avisarKitsPorInspeccionarTodasLasEmpresas() {
    const empresas = await this.prisma.companyProfile.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    let total = 0;
    for (const empresa of empresas) {
      try {
        total += await this.avisarKitsPorInspeccionar(empresa.id);
      } catch {
        // Una empresa mal configurada no debe tumbar el aviso de las demás.
      }
    }
    return total;
  }

  async reportKitEvent(
    assignmentId: number,
    data: ReportKitEventDto,
    currentUser: { id: number; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const assignment = await (this.prisma as any).toolKitAssignment.findFirst({
      where: { id: assignmentId, ...companyWhere(tenantId) },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: { select: { accesoConsoleAdmin: true } },
          },
        },
      },
    });
    assertCompanyAccess(assignment, tenantId, 'Asignación de kit');

    const isSuperAdmin = await this.isSuperAdminByEmail(currentUser.id, currentUser);
    const isAdmin = Boolean(currentUser.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN));
    const isOwner = assignment.userId === currentUser.id;

    if (!isOwner && !isAdmin && !isSuperAdmin) {
      throw new BadRequestException('No tienes permisos para reportar este evento');
    }

    if (isAdmin && !isSuperAdmin) {
      const targetEmail = String(assignment.user?.email || '').toLowerCase();
      const isSelfTarget = assignment.userId === currentUser.id;
      if (!isSelfTarget && (assignment.user?.role?.accesoConsoleAdmin || this.superAdminEmails.includes(targetEmail))) {
        throw new BadRequestException('Como admin solo puedes gestionar herramientas de usuarios normales');
      }
    }

    return (this.prisma as any).toolKitEvent.create({
      data: {
        assignmentId,
        reportedById: currentUser.id,
        description: data.description,
        resolution: 'PENDING',
      },
    });
  }

  async resolveKitEvent(
    eventId: number,
    data: ResolveKitEventDto,
    currentUser: { id: number; email?: string | null; isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const isSuperAdmin = await this.isSuperAdminByEmail(currentUser.id, currentUser);
    const isAdmin = hasToolsManageAccess(currentUser.email, currentUser.permissions);

    if (!isSuperAdmin && !isAdmin) {
      throw new BadRequestException('No tienes permisos para resolver incidentes de kit');
    }

    const event = await (this.prisma as any).toolKitEvent.findFirst({
      where: {
        id: eventId,
        assignment: companyWhere(tenantId),
      },
      include: {
        assignment: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                role: { select: { accesoConsoleAdmin: true } },
              },
            },
            inventoryItem: {
              select: {
                id: true,
                toolName: true,
                model: true,
                companyId: true,
              },
            },
          },
        },
      },
    });
    assertCompanyAccess(event?.assignment, tenantId, 'Incidente de kit');

    if (event.resolution !== 'PENDING') {
      throw new BadRequestException('Este incidente ya fue resuelto');
    }

    if (!isSuperAdmin) {
      const targetEmail = String(event.assignment.user?.email || '').toLowerCase();
      const isSelfTarget = event.assignment.user?.id === currentUser.id;
      if (
        !isSelfTarget &&
        (event.assignment.user?.role?.accesoConsoleAdmin || this.superAdminEmails.includes(targetEmail))
      ) {
        throw new BadRequestException('Como admin solo puedes gestionar kits de usuarios normales');
      }
    }

    return (this.prisma as any).$transaction(async (tx: any) => {
      let replacementItemId = data.replacementItemId;

      if (!replacementItemId && data.resolution === 'EQUIPMENT_FAILURE') {
        const autoReplacement = await tx.toolInventoryItem.findFirst({
          where: {
            ...companyWhere(tenantId),
            status: 'AVAILABLE',
            toolName: event.assignment.inventoryItem.toolName,
            model: event.assignment.inventoryItem.model,
            id: { not: event.assignment.inventoryItem.id },
          },
          orderBy: { createdAt: 'asc' },
        });
        replacementItemId = autoReplacement?.id;
      }

      let fineId: number | null = null;
      if (data.resolution === 'USER_MISUSE') {
        const fineAmount = Number(data.fineAmount || 0);
        if (fineAmount <= 0) {
          throw new BadRequestException('Debes indicar un monto válido para multa por mal uso');
        }

        const fine = await tx.fine.create({
          data: {
            usuarioId: event.assignment.userId,
            tipo: 'herramienta',
            razon: data.fineReason || 'Mal uso de herramienta de kit',
            descripcion: data.notes || event.description,
            monto: fineAmount,
            referenciaId: event.assignmentId,
            estatusPago: 'Pendiente',
            creadoPorId: currentUser.id,
            companyId: tenantId,
          },
        });
        fineId = fine.id;
      }

      if (replacementItemId) {
        const replacement = await tx.toolInventoryItem.findFirst({
          where: { id: replacementItemId, ...companyWhere(tenantId) },
        });
        if (!replacement || replacement.status !== 'AVAILABLE') {
          throw new BadRequestException('La herramienta de reemplazo no está disponible');
        }

        await tx.toolKitAssignment.update({
          where: { id: event.assignmentId },
          data: {
            isActive: false,
            returnedAt: new Date(),
            replacementCount: {
              increment: 1,
            },
          },
        });

        await tx.toolKitAssignment.create({
          data: {
            inventoryItemId: replacementItemId,
            userId: event.assignment.userId,
            assignmentType: event.assignment.assignmentType,
            assignedById: currentUser.id,
            isActive: true,
            notes: data.notes || `Reemplazo por incidente #${event.id}`,
            // El reemplazo se revisa igual que la pieza que sustituye.
            inspeccionCadaDias: event.assignment.inspeccionCadaDias ?? null,
            proximaInspeccion: proximaInspeccion(new Date(), event.assignment.inspeccionCadaDias),
            companyId: tenantId,
          },
        });

        await tx.toolInventoryItem.update({
          where: { id: replacementItemId },
          data: { status: 'ASSIGNED', updatedById: currentUser.id },
        });

        await tx.toolInventoryItem.update({
          where: { id: event.assignment.inventoryItemId },
          data: { status: 'IN_REPAIR', updatedById: currentUser.id },
        });
      } else {
        await tx.toolInventoryItem.update({
          where: { id: event.assignment.inventoryItemId },
          data: { status: 'IN_REPAIR', updatedById: currentUser.id },
        });
      }

      return tx.toolKitEvent.update({
        where: { id: eventId },
        data: {
          resolution: data.resolution,
          resolvedById: currentUser.id,
          resolvedAt: new Date(),
          fineId,
          replacementItemId: replacementItemId || null,
          description: data.notes ? `${event.description}\n\nResolución: ${data.notes}` : event.description,
        },
      });
    });
  }

  // Renovaciones (Extensions)
  async requestRenewal(data: CreateRenewalDto, usuarioId: number, companyId?: number | null) {
    // Verificar que la herramienta pertenece al usuario
    const toolRequest = await this.findById(data.toolRequestId, companyId);

    if (!toolRequest || toolRequest.usuarioId !== usuarioId) {
      throw new BadRequestException('No tienes permiso para renovar esta solicitud');
    }

    if (toolRequest.status !== 'IN_USE') {
      throw new BadRequestException('Solo se pide más tiempo de una herramienta que ya traes');
    }
    // El día pedido, a mediodía de México (ver `plazo-prestamo.ts`).
    const newReturnDate = nuevaDevolucion(data.newReturnDate);
    const pendiente = await this.prisma.toolRenewal.findFirst({
      where: { toolRequestId: data.toolRequestId, status: 'PENDING' },
      select: { id: true },
    });
    if (pendiente) throw new BadRequestException('Ya pediste más tiempo; falta que te lo aprueben');

    const renewal = await this.prisma.toolRenewal.create({
      data: {
        toolRequestId: data.toolRequestId,
        previousReturnDate: toolRequest.expectedReturnDate,
        newReturnDate,
        renewalReason: data.renewalReason,
        status: 'PENDING',
        companyId: requireCompanyId(companyId ?? toolRequest.companyId),
      },
      include: {
        toolRequest: {
          select: {
            toolName: true,
            usuario: {
              select: {
                nombre: true,
                avatarUrl: true,
                email: true,
              },
            },
          },
        },
      },
    });

    // Notify supervisors about renewal request
    await this.notificationHierarchy.notifyToolRenewalRequested(
      usuarioId,
      renewal.id,
      toolRequest.usuario?.nombre || 'Usuario',
      toolRequest.toolName,
    );

    return renewal;
  }

  async findRenewals(
    toolRequestId?: number,
    status?: RenewalStatus,
    currentUser?: {
      id: number;
      email?: string | null;
      isSuperAdmin?: boolean;
      permissions?: string[];
      departmentId?: number;
    },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };
    if (toolRequestId) where.toolRequestId = toolRequestId;
    if (status) where.status = status;

    if (currentUser) {
      const isSuperAdmin = currentUser.isSuperAdmin === true;
      const canManage = hasToolsManageAccess(currentUser.email, currentUser.permissions);

      if (!isSuperAdmin && !canManage) {
        return [];
      }
    }

    return this.prisma.toolRenewal.findMany({
      where,
      include: {
        toolRequest: {
          include: {
            usuario: {
              select: {
                id: true,
                nombre: true,
                avatarUrl: true,
                email: true,
                department: {
                  select: {
                    id: true,
                    nombre: true,
                  },
                },
              },
            },
          },
        },
        approver: {
          select: {
            id: true,
            nombre: true,
            avatarUrl: true,
            email: true,
          },
        },
      },
      orderBy: {
        requestDate: 'desc',
      },
    });
  }

  async approveRenewal(
    renewalId: number,
    approver: {
      id: number;
      email?: string | null;
      isSuperAdmin?: boolean;
      permissions?: string[];
      departmentId?: number;
    },
    companyId?: number | null,
  ): Promise<any> {
    const tenantId = requireCompanyId(companyId);
    // Email allowlist — no CONSOLE_ADMIN ni isSuperAdmin bypass (developer@ no aprueba).
    assertCanManageTools(approver.email);
    const renewal = await this.prisma.toolRenewal.findFirst({
      where: { id: renewalId, ...companyWhere(tenantId) },
      include: {
        toolRequest: {
          include: {
            usuario: {
              select: {
                id: true,
                department: { select: { id: true } },
              },
            },
          },
        },
      },
    });
    assertCompanyAccess(renewal, tenantId, 'Renovación');
    if (Number((renewal as any).toolRequest?.usuarioId ?? (renewal as any).toolRequest?.usuario?.id) === Number(approver.id) && !isCeoEquivalentEmail(approver.email)) {
      throw new ForbiddenException('No puedes aprobar la renovación de tu propia herramienta: la aprueba dirección.');
    }

    // Repetida no se cuenta otra vez como prórroga ni se vuelve a mover la fecha.
    if (((renewal as any).status ?? 'PENDING') !== 'PENDING') {
      const avisoDecision = await this.avisoSiYaSeDecidio('approve', (renewal as any).status === 'APPROVED', (renewal as any).approvedBy, approver.id);
      return { ...renewal, avisoDecision };
    }

    // Primero se aparta la decisión: con dos personas a la vez solo una mueve la fecha y cuenta la prórroga.
    const { count } = await this.prisma.toolRenewal.updateMany({
      where: { id: renewalId, status: 'PENDING' },
      data: { status: 'APPROVED', approvalDate: new Date(), approvedBy: approver.id },
    });
    if (!count) return this.approveRenewal(renewalId, approver, companyId);

    // Actualizar la solicitud de herramienta con la nueva fecha de devolución
    await this.prisma.toolRequest.update({
      where: { id: renewal.toolRequestId },
      data: {
        expectedReturnDate: renewal.newReturnDate,
        renewalCount: {
          increment: 1,
        },
      },
    });

    const updated = await this.prisma.toolRenewal.findUniqueOrThrow({ where: { id: renewalId } });

    // Crear notificación
    const toolRequest = renewal.toolRequest;
    await this.createNotification(
      renewal.toolRequestId,
      toolRequest.usuarioId,
      'TOOL_RENEWAL_APPROVED',
      `Tu solicitud de renovación para "${toolRequest.toolName}" ha sido aprobada`
    );

    return updated;
  }

  async rejectRenewal(
    renewalId: number,
    approver: {
      id: number;
      email?: string | null;
      isSuperAdmin?: boolean;
      permissions?: string[];
      departmentId?: number;
    },
    reason: string,
    companyId?: number | null,
  ): Promise<any> {
    const tenantId = requireCompanyId(companyId);
    assertCanManageTools(approver.email);
    const renewal = await this.prisma.toolRenewal.findFirst({
      where: { id: renewalId, ...companyWhere(tenantId) },
      include: {
        toolRequest: {
          include: {
            usuario: {
              select: {
                id: true,
                department: { select: { id: true } },
              },
            },
          },
        },
      },
    });
    assertCompanyAccess(renewal, tenantId, 'Renovación');

    if (((renewal as any).status ?? 'PENDING') !== 'PENDING') {
      const avisoDecision = await this.avisoSiYaSeDecidio('reject', (renewal as any).status === 'APPROVED', (renewal as any).approvedBy, approver.id);
      return { ...renewal, avisoDecision };
    }

    // Actualizar la renovación
    const { count } = await this.prisma.toolRenewal.updateMany({ where: { id: renewalId, status: 'PENDING' }, data: { status: 'REJECTED', approvedBy: approver.id } });
    if (!count) return this.rejectRenewal(renewalId, approver, reason, companyId);
    const updated = await this.prisma.toolRenewal.findUniqueOrThrow({ where: { id: renewalId } });

    // Crear notificación de rechazo
    const toolRequest = renewal.toolRequest;
    await this.createNotification(
      renewal.toolRequestId,
      toolRequest.usuarioId,
      'TOOL_RENEWAL_REJECTED',
      `Tu solicitud de renovación para "${toolRequest.toolName}" ha sido rechazada. Motivo: ${reason}`
    );

    return updated;
  }

  /**
   * «Otra fecha» y «Renovar»: quien administra mueve el día de devolución sin esperar a que se lo pidan.
   * En una solicitud por aprobar solo corrige el plazo; en una herramienta que ya anda fuera cuenta como
   * renovación y queda en el historial. A la persona se le avisa el día nuevo.
   */
  async moverDevolucion(
    id: number,
    dia: unknown,
    quien: { id: number; email?: string | null },
    companyId?: number | null,
    ahora: Date = new Date(),
  ) {
    const tenantId = requireCompanyId(companyId);
    assertCanManageTools(quien.email);
    const prestamo = await this.prisma.toolRequest.findFirst({
      where: { id, ...companyWhere(tenantId) },
      select: { id: true, usuarioId: true, toolName: true, status: true, startDate: true, expectedReturnDate: true },
    });
    if (!prestamo) throw new NotFoundException('Ese préstamo ya no existe');
    if (!['PENDING', 'APPROVED', 'IN_USE'].includes(prestamo.status)) {
      throw new BadRequestException('Ese préstamo ya se cerró; no se le puede mover la fecha');
    }
    if (prestamo.usuarioId === quien.id && !isCeoEquivalentEmail(quien.email)) {
      throw new ForbiddenException('No puedes mover la fecha de tu propia herramienta: lo hace dirección.');
    }
    const nueva = nuevaDevolucion(dia);
    if (prestamoVencido(nueva, ahora)) throw new BadRequestException('Elige hoy o un día que venga');
    if (nueva.getTime() < prestamo.startDate.getTime() && diaDePrestamo(nueva) !== diaDePrestamo(prestamo.startDate)) {
      throw new BadRequestException('La devolución no puede ser antes del día en que empieza el préstamo');
    }
    const enUso = prestamo.status === 'IN_USE';

    await this.prisma.$transaction(async (tx) => {
      await tx.toolRequest.update({
        where: { id },
        data: {
          expectedReturnDate: nueva,
          ...(enUso ? { renewalCount: { increment: 1 }, notificationSent: false } : {}),
        },
      });
      if (!enUso) return;
      // Si la persona ya había pedido más tiempo, queda contestado con esta fecha.
      const contestadas = await tx.toolRenewal.updateMany({
        where: { toolRequestId: id, status: 'PENDING' },
        data: { status: 'APPROVED', approvalDate: ahora, approvedBy: quien.id, newReturnDate: nueva },
      });
      if (contestadas.count > 0) return;
      await tx.toolRenewal.create({
        data: {
          toolRequestId: id,
          previousReturnDate: prestamo.expectedReturnDate,
          newReturnDate: nueva,
          renewalReason: 'La movió quien administra herramientas',
          status: 'APPROVED',
          approvalDate: ahora,
          approvedBy: quien.id,
          companyId: tenantId,
        },
      });
    });
    await this.createNotification(
      id,
      prestamo.usuarioId,
      'TOOL_RENEWAL_APPROVED',
      `La herramienta «${prestamo.toolName}» ahora se devuelve el ${textoDiaDePrestamo(nueva)}.`,
    );
    return { id, vuelve: diaDePrestamo(nueva) };
  }

  /** «Avisarle»: recordatorio a mano a quien trae la herramienta. No repite en la misma hora. */
  async recordarDevolucion(id: number, quien: { email?: string | null }, companyId?: number | null, ahora: Date = new Date()) {
    const tenantId = requireCompanyId(companyId);
    assertCanManageTools(quien.email);
    const prestamo = await this.prisma.toolRequest.findFirst({
      where: { id, status: 'IN_USE', ...companyWhere(tenantId) },
      select: { usuarioId: true, toolName: true, expectedReturnDate: true, usuario: { select: { nombre: true } } },
    });
    if (!prestamo) throw new NotFoundException('Esa herramienta ya no está prestada');
    const reciente = await this.prisma.toolRequestNotification.findFirst({
      where: { toolRequestId: id, type: 'TOOL_EXPIRATION_DUE', sentAt: { gte: new Date(ahora.getTime() - 3_600_000) } },
      select: { id: true },
    });
    if (reciente) throw new BadRequestException('Ya se le avisó hace menos de una hora');
    const dia = textoDiaDePrestamo(prestamo.expectedReturnDate);
    await this.createNotification(
      id,
      prestamo.usuarioId,
      'TOOL_EXPIRATION_DUE',
      prestamoVencido(prestamo.expectedReturnDate, ahora)
        ? `La herramienta «${prestamo.toolName}» debía regresar el ${dia}. Devuélvela o pide más plazo.`
        : `Te recuerdan que la herramienta «${prestamo.toolName}» se devuelve el ${dia}.`,
    );
    return { ok: true, avisado: prestamo.usuario?.nombre ?? null };
  }

  /** A quién se le puede asignar kit: el personal de campo, que es lo que `assignKitItem` acepta. */
  async personasParaKit(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        roleKey: { in: [...FIELD_KIT_ROLE_KEYS] },
        email: { notIn: this.superAdminEmails },
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: { id: true, nombre: true, email: true, avatarUrl: true, puesto: true },
      orderBy: { nombre: 'asc' },
    });
  }

  // Notificaciones
  async createNotification(toolRequestId: number, usuarioId: number, type: AvisoDePrestamo, message: string) {
    const guardado = await this.prisma.toolRequestNotification.create({
      data: {
        toolRequestId,
        usuarioId,
        type: type as any,
        message,
      },
    });
    // La campana y el teléfono leen de los avisos generales, no de esta tabla.
    await this.notificationHierarchy.notifyToolHolder({
      userId: usuarioId,
      toolRequestId,
      type,
      title: TITULO_AVISO_PRESTAMO[type],
      message,
    });
    return guardado;
  }

  async getUserNotifications(usuarioId: number) {
    return this.prisma.toolRequestNotification.findMany({
      where: { usuarioId },
      include: {
        toolRequest: {
          select: {
            id: true,
            toolName: true,
            status: true,
          },
        },
      },
      orderBy: {
        sentAt: 'desc',
      },
    });
  }

  async markNotificationAsRead(notificationId: number) {
    return this.prisma.toolRequestNotification.update({
      where: { id: notificationId },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });
  }

  /**
   * Un aviso al día por préstamo cuyo día de devolución ya pasó. Antes corría cada hora y creaba
   * un aviso «URGENTE» nuevo cada vez (24 al día por herramienta), contando como vencido desde la
   * hora exacta y no desde que pasa el día. Devuelve cuántos avisó.
   */
  async avisarPrestamosVencidos(ahora: Date = new Date()): Promise<number> {
    const enUso = await this.prisma.toolRequest.findMany({
      where: { status: 'IN_USE' },
      select: { id: true, usuarioId: true, toolName: true, expectedReturnDate: true },
    });
    const vencidos = enUso.filter((p) => prestamoVencido(p.expectedReturnDate, ahora));
    if (!vencidos.length) return 0;

    const deHoy = await this.prisma.toolRequestNotification.findMany({
      where: {
        toolRequestId: { in: vencidos.map((p) => p.id) },
        type: 'TOOL_EXPIRATION_DUE',
        sentAt: { gte: inicioDeHoyEnMexico(ahora) },
      },
      select: { toolRequestId: true },
    });
    const yaAvisados = new Set(deHoy.map((n) => n.toolRequestId));

    let total = 0;
    for (const p of vencidos) {
      if (yaAvisados.has(p.id)) continue;
      await this.createNotification(
        p.id,
        p.usuarioId,
        'TOOL_EXPIRATION_DUE',
        `La herramienta «${p.toolName}» debía regresar el ${textoDiaDePrestamo(p.expectedReturnDate)}. Devuélvela o pide más plazo.`,
      );
      total += 1;
    }
    return total;
  }

  // Verificar y enviar alertas de vencimiento próximo (debe ejecutarse via cron)
  async checkExpiringTools() {
    const now = new Date();
    // Alertar herramientas que vencen en 2 días
    const twoDaysFromNow = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);

    const expiringTools = await this.prisma.toolRequest.findMany({
      where: {
        status: 'IN_USE',
        expectedReturnDate: {
          lte: twoDaysFromNow,
          gt: now,
        },
        notificationSent: false,
      },
    });

    for (const tool of expiringTools) {
      await this.createNotification(
        tool.id,
        tool.usuarioId,
        'TOOL_EXPIRATION_WARNING',
        `La herramienta «${tool.toolName}» se devuelve el ${textoDiaDePrestamo(tool.expectedReturnDate)}. Devuélvela ese día o pide más plazo.`,
      );

      // Marcar como notificado
      await this.prisma.toolRequest.update({
        where: { id: tool.id },
        data: {
          notificationSent: true,
          notificationSentAt: new Date(),
        },
      });
    }

    return expiringTools.length;
  }
}
