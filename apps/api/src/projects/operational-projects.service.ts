import { ProyectosIncompletosService } from '../projects/proyectos-incompletos.service.js';
import { ModuleRef } from '@nestjs/core';
import { ClaudeService } from '../ai/claude/claude.service.js';
import {
  ESQUEMA_PASO,
  SISTEMA_PASO,
  esPasoConActividad,
  indicacionesBase,
  indicacionesValidas,
  pedidoDePaso,
  tituloConPaso,
} from './indicaciones-paso.js';
import { Optional as ProyectoOptional } from '@nestjs/common';
import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { esNombreDeRelleno } from '../ventas/client-sectors.js';
import { evaluarCompletitud, mensajeFaltantes } from './proyecto-completitud.js';
import { normalizarFuenteRef } from './proyecto-nas.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { tipoPorClave } from '../activities/tipos-actividad.js';
import { ActivitiesService } from '../activities/activities.service.js';
import type { CreateActivityDto } from '../activities/dto/create-activity.dto.js';
import { CreateOperationalProjectDto, UpdateOperationalProjectDto, ProjectStatusChangeDto, AssignProjectEngineerDto, CreateProjectActivityDto, QuickCreateOperationalProjectDto } from './dto/create-operational-project.dto.js';
import { salesPatchFromOps, opsStatusToSales } from '../common/project-handoff.js';
import { resolveRequiredCompanyId, companyWhere, requireCompanyId, assertCompanyAccess } from '../common/tenant/tenant-scope.js';
import { canDeleteOrDeactivateClient, type ClientActor } from '../ventas/client-permissions.js';
import { assertPuedeVerCliente, type ActorDelPadron } from '../ventas/client-access.js';
import { marcarClienteDeProyectoSinFallar } from './cliente-de-proyecto.js';
import { actividadEnComercial, cierreDelProyecto, motivoParaNoPasar, nombreComercial } from './pasar-a-comercial.js';
import {
  esEstadoProyecto,
  etiquetaEstadoProyecto,
  puedeTransicionar,
  PROYECTO_ESTADOS,
} from './proyecto-estado.js';

const salesProjectInclude = {
  id: true,
  name: true,
  status: true,
} as const;

export const PROJECT_DEACTIVATE_FORBIDDEN =
  'Solo Christian (Dirección General) puede desactivar o reactivar proyectos';
export const PROJECT_DELETE_FORBIDDEN = 'Solo Christian (Dirección General) puede eliminar proyectos';

@Injectable()
export class OperationalProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activitiesService: ActivitiesService,
    @ProyectoOptional() private readonly avisosProyecto?: ProyectosIncompletosService,
    /** `proyectos.exigir_papel_equipo` (3.9). Sin el servicio no se exige. */
    @ProyectoOptional() private readonly parametros?: ParametrosService,
    // Perezoso, como en el chat: la IA solo hace falta al redactar indicaciones.
    @ProyectoOptional() private readonly moduleRef?: ModuleRef,
  ) {}

  /**
   * Qué documentar en un paso del proyecto (Adam, 18-12-2026). Haiku lo adapta al proyecto; sin IA, la lista base.
   * No crea nada: quien asigna lo revisa y lo edita antes de crear la actividad.
   */
  async indicacionesDePaso(projectId: number, paso: string, nota: string | null, companyId?: number | null) {
    if (!esPasoConActividad(paso)) throw new BadRequestException('Ese paso no se asigna como actividad.');
    const p: any = await this.findById(projectId, companyId);
    const base = indicacionesBase(paso, p.title);
    let claude: ClaudeService | null = null;
    try {
      claude = this.moduleRef?.get(ClaudeService, { strict: false }) ?? null;
    } catch {
      claude = null;
    }
    if (!claude) return { ...base, conIa: false };
    try {
      const { datos } = await claude.json<unknown>({
        proceso: 'indicaciones-paso-proyecto',
        companyId: p.companyId,
        sistema: SISTEMA_PASO,
        usuario: pedidoDePaso(paso, { ...p, cliente: p.client?.name ?? null }, nota),
        esquema: ESQUEMA_PASO,
        maxTokens: 500,
        esfuerzo: 'low',
        pensar: false,
        timeoutMs: 25_000,
      });
      const lista = indicacionesValidas(datos);
      return lista ? { titulo: base.titulo, indicaciones: lista, conIa: true } : { ...base, conIa: false };
    } catch {
      return { ...base, conIa: false };
    }
  }

  private get projectRepo() {
    return (this.prisma as any).operationalProject;
  }

  private get projectEngineerRepo() {
    return (this.prisma as any).projectEngineer;
  }

  /**
   * Espejo CRM ← OPS: si el proyecto de campo no tiene SalesProject,
   * crea SalesClient (si falta) + oportunidad WON + SalesProject y enlaza.
   * Así CRM y OPS muestran el mismo negocio.
   */
  async ensureCommercialMirror(operationalProjectId: number, actorId?: number, companyId?: number | null) {
    const tenantId = companyId != null ? requireCompanyId(companyId) : undefined;
    const op = await this.prisma.operationalProject.findFirst({
      where: {
        id: operationalProjectId,
        ...(tenantId != null ? companyWhere(tenantId) : {}),
      },
      include: {
        client: true,
        salesProject: { select: { id: true, name: true, status: true } },
      },
    });
    if (tenantId != null) {
      assertCompanyAccess(op, tenantId, 'Project');
    } else if (!op) {
      throw new NotFoundException('Proyecto no encontrado');
    }
    if (op.salesProjectId && op.salesProject) {
      return { operationalProject: op, salesProject: op.salesProject, created: false };
    }

    const serviceClient = op.client;
    if (!serviceClient) throw new BadRequestException('El proyecto OPS no tiene cliente de servicio');

    let salesClient = await this.prisma.salesClient.findFirst({
      where: { serviceClientId: serviceClient.id },
    });
    if (!salesClient) {
      salesClient = await this.prisma.salesClient.create({
        data: {
          name: serviceClient.name,
          legalName: serviceClient.name,
          billingEmail: serviceClient.contactEmail || null,
          billingPhone: serviceClient.contactPhone || null,
          ownerId: actorId || op.vendorId,
          serviceClientId: serviceClient.id,
          status: 'ACTIVE',
          notes: `Creado automáticamente desde proyecto OPS #${op.id}`,
          companyId: (op as any).companyId || (serviceClient as any).companyId || (
            await this.prisma.companyProfile.findFirst({
              where: { isPrimary: true, isActive: true },
              select: { id: true },
              orderBy: { id: 'asc' },
            })
          )?.id!,
        },
      });
    }

    const mirrorCompanyId =
      tenantId ??
      (op as any).companyId ??
      (
        await this.prisma.companyProfile.findFirst({
          where: { isPrimary: true, isActive: true },
          select: { id: true },
          orderBy: { id: 'asc' },
        })
      )?.id;
    if (!mirrorCompanyId) throw new BadRequestException('No hay empresa configurada');

    const opportunity = await this.prisma.salesOpportunity.create({
      data: {
        title: op.title,
        description: op.description || op.scopeSummary || null,
        stage: 'WON',
        value: 0,
        probability: 100,
        closedAt: new Date(),
        clientId: salesClient.id,
        ownerId: actorId || op.vendorId,
        companyId: mirrorCompanyId,
      },
    });

    const salesStatus = opsStatusToSales(op.status);
    const salesProject = await this.prisma.salesProject.create({
      data: {
        opportunityId: opportunity.id,
        name: op.title,
        projectType: op.projectType,
        scopeSummary: op.scopeSummary,
        siteCount: op.siteCount,
        status: salesStatus,
        startDate: op.startDate,
        endDate: op.endDate,
        companyId: mirrorCompanyId,
      },
    });

    const linked = await this.prisma.operationalProject.update({
      where: { id: op.id },
      data: { salesProjectId: salesProject.id },
      include: {
        client: { select: { id: true, name: true } },
        vendor: { select: { id: true, nombre: true, email: true, avatarUrl: true } },
        salesProject: { select: salesProjectInclude },
      },
    });

    return { operationalProject: linked, salesProject, created: true };
  }

  async linkOrphansToCrm(actorId?: number) {
    const orphans = await this.prisma.operationalProject.findMany({
      where: { deletedAt: null, salesProjectId: null },
      select: { id: true, title: true },
    });
    const results: Array<{ id: number; title: string; salesProjectId: number; created: boolean }> = [];
    for (const orphan of orphans) {
      const result = await this.ensureCommercialMirror(orphan.id, actorId);
      results.push({
        id: orphan.id,
        title: orphan.title,
        salesProjectId: result.salesProject.id,
        created: result.created,
      });
    }
    return { linked: results.length, results };
  }

  /**
   * `actor` es `req.user` de quien crea: con él se decide si al cliente del padrón se le
   * suma «Proyecto» (misma regla que la ficha). Sin actor, solo el id: no se le suma a nadie.
   */
  async create(createDto: CreateOperationalProjectDto, userId: number, actor?: ActorDelPadron, opts?: { permitirIncompleto?: boolean }) {
    // Si no eligen vendedor, el proyecto queda a nombre de quien lo crea.
    const vendor = await this.prisma.user.findUnique({
      where: { id: createDto.vendorId ?? userId },
    });

    if (!vendor) {
      throw new NotFoundException('Proveedor no encontrado');
    }

    // Verify that the client exists
    const client = await this.prisma.serviceClient.findUnique({
      where: { id: createDto.clientId },
    });

    if (!client) {
      throw new NotFoundException('Cliente no encontrado');
    }

    const ficha = evaluarCompletitud({
      title: createDto.title,
      clientName: client.name,
      clientDeletedAt: (client as any).deletedAt,
      clientId: client.id,
      clientEsRelleno: esNombreDeRelleno(client.name),
      projectType: createDto.projectType ?? 'OTRO',
      description: createDto.description,
      responsableId: opts?.permitirIncompleto ? (createDto.responsableId ?? userId) : createDto.responsableId,
      startDate: createDto.startDate,
      endDate: createDto.endDate,
    });
    if (!opts?.permitirIncompleto && !ficha.fichaOk) {
      throw new BadRequestException(
        `El proyecto no tiene la ficha mínima: ${mensajeFaltantes(
          ficha.faltantes.filter((f) =>
            ['nombre_descriptivo', 'cliente_valido', 'tipo', 'responsable', 'fecha_inicio', 'fecha_fin'].includes(f.clave),
          ),
        )}.`,
      );
    }

    // Create the operational project
    const companyId = await resolveRequiredCompanyId(this.prisma, (client as any).companyId);
    const vendorId = createDto.vendorId ?? userId;
    const created = await this.projectRepo.create({
      data: {
        title: createDto.title,
        description: createDto.description,
        projectType: createDto.projectType ?? 'OTRO',
        scopeSummary: createDto.scopeSummary?.trim() || null,
        siteCount: createDto.siteCount ?? null,
        salesProjectId: createDto.salesProjectId ?? null,
        status: 'ACTIVE',
        vendorId,
        createdById: userId,
        responsableId: createDto.responsableId ?? userId,
        clientId: createDto.clientId,
        startDate: createDto.startDate ? new Date(createDto.startDate) : null,
        endDate: createDto.endDate ? new Date(createDto.endDate) : null,
        companyId,
      },
      include: {
        vendor: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
        client: {
          select: { id: true, name: true },
        },
        salesProject: { select: salesProjectInclude },
        engineers: {
          select: {
            engineer: {
              select: { id: true, nombre: true, avatarUrl: true, email: true },
            },
          },
        },
        activities: {
          where: { deletedAt: null },
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
          },
        },
      },
    });

    if (opts?.permitirIncompleto) await this.avisosProyecto?.avisarAlNacer(created.id);

    // El cliente queda en el padrón como cliente de proyecto (sin perder sus otros tipos),
    // si quien crea puede sumarle el tipo; si no, lo suma coordinación desde la ficha.
    await marcarClienteDeProyectoSinFallar(this.prisma, createDto.clientId, actor ?? { id: userId });

    // Si no vino ya enlazado desde CRM, crear espejo comercial automáticamente.
    if (!created.salesProjectId) {
      try {
        const mirror = await this.ensureCommercialMirror(created.id, userId);
        return { ...created, salesProjectId: mirror.salesProject.id, salesProject: mirror.salesProject };
      } catch {
        return created;
      }
    }

    return created;
  }

  /**
   * Proyecto mínimo para poder asignar la actividad o arrancarlo desde la ficha del
   * cliente: nombre y un cliente del padrón de la misma empresa. El responsable es quien
   * lo crea. Fechas, alcance y equipo quedan vacíos y se completan después en Proyectos.
   *
   * El cliente se elige por su id del padrón, así que aplica la puerta de la ficha
   * (`getClient`): un comercial ajeno no sirve de asidero. Si el cliente ya es de proyecto,
   * no hace falta nada más. Si aún no lo es, abrirle un proyecto le suma el tipo y lo vuelve
   * visible para toda la empresa: pide lo mismo que `addClientSector` (administrar el padrón
   * y llevar el sector); si no puede, se rechaza en vez de dejar un proyecto sobre un cliente
   * que no es de proyecto.
   */
  async quickCreate(dto: QuickCreateOperationalProjectDto, user: any, companyId?: number | null) {
    if (!user?.id || user?.isClient || user?.isBranchUser) {
      throw new ForbiddenException('No puedes crear un proyecto desde esta cuenta');
    }
    const tenantId = requireCompanyId(companyId);
    if (!dto.salesClientId && !dto.serviceClientId && dto.clienteFinalId) {
      dto = { ...dto, salesClientId: await this.fichaDelClienteFinal(dto.clienteFinalId, user, tenantId) };
    }
    if (!dto.salesClientId && dto.serviceClientId) {
      const operacion = await this.prisma.serviceClient.findFirst({
        where: { id: dto.serviceClientId, companyId: tenantId },
        select: { id: true, companyId: true },
      });
      assertCompanyAccess(operacion, tenantId, 'Cliente');
      return this.create(
        {
          title: dto.title.trim(),
          clientId: operacion.id,
          vendorId: Number(user.id),
          responsableId: dto.responsableId ?? Number(user.id),
          projectType: dto.projectType ?? 'OTRO',
          startDate: dto.startDate,
          endDate: dto.endDate,
        } as any,
        Number(user.id),
        user,
        { permitirIncompleto: true },
      );
    }
    if (!dto.salesClientId) throw new BadRequestException('Falta el cliente del proyecto.');
    const sales = await this.prisma.salesClient.findFirst({
      where: { id: dto.salesClientId, ...companyWhere(tenantId) },
      include: { sectors: { select: { sector: true } } },
    });
    assertCompanyAccess(sales, tenantId, 'Cliente');
    // Quien ve al cliente le abre el proyecto, aunque solo lleve comerciales (Adam, 17-12-2026, «Sí, los cuatro»):
    // `marcarClienteDeProyecto` le suma el tipo Proyecto con la misma puerta de la ficha.
    assertPuedeVerCliente(sales, user);
    const serviceClientId = await this.ensureServiceClientForProject(sales, tenantId);
    return this.create(
      {
        title: dto.title.trim(),
        clientId: serviceClientId,
        vendorId: Number(user.id),
        responsableId: dto.responsableId ?? Number(user.id),
        projectType: dto.projectType ?? 'OTRO',
        startDate: dto.startDate,
        endDate: dto.endDate,
      } as any,
      Number(user.id),
      user,
      { permitirIncompleto: true },
    );
  }

  /**
   * La ficha del padrón de un cliente final. Casi todos la traen; al que no, se le liga la que ya exista con su mismo
   * nombre o se le crea una mínima, para no dejar un proyecto de un cliente que no está en Clientes.
   */
  private async fichaDelClienteFinal(clienteFinalId: number, user: any, tenantId: number): Promise<number> {
    const final = await this.prisma.clienteFinal.findFirst({
      where: { id: clienteFinalId, companyId: tenantId, archivadoAt: null },
      select: { id: true, nombre: true, origenSalesClientId: true },
    });
    if (!final) throw new NotFoundException('Ese cliente comercial ya no está disponible');
    if (final.origenSalesClientId) return final.origenSalesClientId;
    const nombre = final.nombre.trim();
    const ficha =
      (await this.prisma.salesClient.findFirst({ where: { companyId: tenantId, name: { equals: nombre, mode: 'insensitive' } }, select: { id: true } })) ??
      (await this.prisma.salesClient.create({
        data: {
          name: nombre,
          status: 'Activo',
          tipo: 'COMERCIAL',
          ownerId: Number(user.id),
          companyId: tenantId,
          sectors: { create: [{ sector: 'COMERCIAL', companyId: tenantId }] },
        },
        select: { id: true },
      }));
    await this.prisma.clienteFinal.update({ where: { id: final.id }, data: { origenSalesClientId: ficha.id } });
    return ficha.id;
  }

  /** Cliente de operación de la misma empresa. Si el padrón aún no lo tiene, se crea aquí. */
  async ensureServiceClientForProject(
    sales: {
      id: number;
      name: string;
      legalName?: string | null;
      taxId?: string | null;
      billingEmail?: string | null;
      billingPhone?: string | null;
      fiscalAddress?: string | null;
      serviceClientId?: number | null;
    },
    tenantId: number,
  ): Promise<number> {
    if (sales.serviceClientId) {
      const existing = await this.prisma.serviceClient.findFirst({
        where: { id: sales.serviceClientId, ...companyWhere(tenantId) },
      });
      assertCompanyAccess(existing, tenantId, 'Cliente');
      return existing.id;
    }
    const serviceClient = await this.prisma.serviceClient.create({
      data: {
        name: sales.legalName?.trim() || sales.name,
        contactName: sales.name,
        contactEmail: sales.billingEmail ?? null,
        contactPhone: sales.billingPhone ?? null,
        address: sales.fiscalAddress ?? null,
        accountCode: sales.taxId?.trim() || `SC-${sales.id}`,
        isActive: true,
        companyId: tenantId,
      },
    });
    await this.prisma.salesClient.update({
      where: { id: sales.id },
      data: { serviceClientId: serviceClient.id },
    });
    return serviceClient.id;
  }

  async findAll(vendorId?: number, clientId?: number, status?: string, companyId?: number | null) {
    const where: any = { ...companyWhere(companyId ?? null) };
    if (vendorId) where.vendorId = vendorId;
    if (clientId) where.clientId = clientId;
    if (status) where.status = status;

    const proyectos = await this.projectRepo.findMany({
      where,
      include: {
        vendor: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
        client: {
          select: { id: true, name: true },
        },
        salesProject: { select: salesProjectInclude },
        engineers: {
          select: {
            id: true,
            engineer: {
              select: { id: true, nombre: true, avatarUrl: true, email: true },
            },
          },
        },
        activities: {
          where: { deletedAt: null },
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    // Esta lista la abre todo el que asigna (también RH): el presupuesto se ve en Proyectos, con sus reglas de montos.
    return proyectos.map((p: (typeof proyectos)[number]) => ({ ...p, budgetAmount: undefined }));
  }

  async findById(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const project = await this.projectRepo.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        vendor: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
        client: {
          select: {
            id: true,
            name: true,
            salesClients: { select: { id: true, name: true }, take: 1, orderBy: { id: 'asc' } },
          },
        },
        salesProject: { select: salesProjectInclude },
        engineers: {
          select: {
            id: true,
            engineer: {
              select: { id: true, nombre: true, avatarUrl: true, email: true },
            },
          },
        },
        activities: {
          where: { deletedAt: null },
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            activityType: true,
            ticketType: true,
          },
        },
      },
    });

    assertCompanyAccess(project, tenantId, 'Project');
    return project;
  }

  async update(id: number, updateDto: UpdateOperationalProjectDto, companyId?: number | null) {
    await this.findById(id, companyId);

    const updated = await this.projectRepo.update({
      where: { id },
      data: {
        ...(updateDto.title && { title: updateDto.title }),
        ...(updateDto.description && { description: updateDto.description }),
        ...(updateDto.endDate && { endDate: new Date(updateDto.endDate) }),
        ...(updateDto.actualEndDate && { actualEndDate: new Date(updateDto.actualEndDate) }),
        ...(updateDto.fuente !== undefined && { fuente: updateDto.fuente.trim() || null }),
        ...(updateDto.fuenteRef !== undefined && { fuenteRef: normalizarFuenteRef(updateDto.fuenteRef) || null }),
      },
      include: {
        vendor: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
        client: {
          select: { id: true, name: true },
        },
        salesProject: { select: { id: true } },
        engineers: {
          select: {
            id: true,
            engineer: {
              select: { id: true, nombre: true, avatarUrl: true, email: true },
            },
          },
        },
        activities: {
          where: { deletedAt: null },
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
          },
        },
      },
    });

    // Propagar identidad al SalesProject vinculado.
    if (updated.salesProjectId) {
      await this.prisma.salesProject.update({
        where: { id: updated.salesProjectId },
        data: {
          ...(updateDto.title ? { name: updateDto.title } : {}),
          ...(updateDto.endDate ? { endDate: new Date(updateDto.endDate) } : {}),
        },
      }).catch(() => undefined);
    }

    return updated;
  }

  async changeStatus(
    id: number,
    statusDto: ProjectStatusChangeDto,
    companyId?: number | null,
    actor?: ClientActor | null,
  ) {
    const actual = await this.findById(id, companyId);

    if (!esEstadoProyecto(statusDto.status)) {
      throw new BadRequestException(`Estado no válido. Debe ser uno de: ${PROYECTO_ESTADOS.join(', ')}`);
    }
    if (actual?.status && !puedeTransicionar(actual.status, statusDto.status)) {
      throw new BadRequestException(
        `No se puede pasar de «${etiquetaEstadoProyecto(actual.status)}» a «${etiquetaEstadoProyecto(statusDto.status)}»`,
      );
    }
    // Poner o quitar la pausa es desactivar/reactivar: la misma regla que en clientes.
    // Cancelar es lo mismo pero peor, así que pide el mismo permiso.
    const detenido = (estado?: string | null) => estado === 'ON_HOLD' || estado === 'CANCELLED';
    if (detenido(statusDto.status) !== detenido(actual?.status) && !canDeleteOrDeactivateClient(actor)) {
      throw new ForbiddenException(PROJECT_DEACTIVATE_FORBIDDEN);
    }
    if (statusDto.status === 'CANCELLED' && !statusDto.cancelReason?.trim()) {
      throw new BadRequestException('Para cancelar un proyecto hay que decir por qué');
    }

    // Proyecto de más de $500 mil con su autorización abierta (Dir. Comercial + Ops + CEO): no arranca ni se cierra
    // hasta que se resuelva (auditoría 19-12). Dirección sí, porque es la última firma.
    if ((statusDto.status === 'ACTIVE' || statusDto.status === 'COMPLETED') && (actual as any)?.salesProjectId) {
      const esDireccion = actor?.roleKey === 'ceo' || actor?.roleKey === 'super_admin';
      const pendiente = esDireccion
        ? null
        : await this.prisma.workflowInstance.findFirst({
            where: { entityType: 'SALES_PROJECT', entityId: (actual as any).salesProjectId, isComplete: false, isCancelled: false },
            select: { id: true },
          });
      if (pendiente) {
        throw new BadRequestException(
          'Este proyecto espera la autorización de dirección por su monto (más de $500 mil): se puede arrancar o cerrar cuando la den.',
        );
      }
    }

    if (statusDto.status === 'ACTIVE' || statusDto.status === 'COMPLETED') {
      const full = await this.prisma.operationalProject.findFirst({
        where: { id },
        include: {
          client: { select: { id: true, name: true } },
          scopeItems: { select: { kind: true } },
          milestones: { select: { plannedDate: true, status: true } },
          activities: { where: { deletedAt: null }, select: { estatus: true } },
          documents: { select: { kind: true, nombre: true } },
          members: { select: { role: true, notas: true, user: { select: { nombre: true } } } },
        },
      });
      if (!full) throw new NotFoundException("Proyecto no encontrado");
      if (full) {
        const f = full as any;
        // 3.9: sin el equipo con su papel el proyecto no arranca (se apaga en Parámetros).
        const exigirPapelEquipo = this.parametros
          ? (await this.parametros.numero('proyectos.exigir_papel_equipo', f.companyId ?? companyId ?? null).catch(() => 0)) >= 1
          : false;
        const c = evaluarCompletitud({
          exigirPapelEquipo,
          members: (f.members ?? []).map((m: any) => ({ role: m.role, notas: m.notas, nombre: m.user?.nombre })),
          title: f.title,
          clientName: f.client?.name,
          clientId: f.clientId,
          clientEsRelleno: esNombreDeRelleno(f.client?.name),
          projectType: f.projectType,
          description: f.description,
          responsableId: f.responsableId,
          startDate: f.startDate,
          endDate: f.endDate,
          objective: f.objective,
          scopeSummary: f.scopeSummary,
          scopeItems: f.scopeItems,
          milestones: f.milestones,
          activities: f.activities,
          documents: (f.documents ?? []).map((d: any) => ({ kind: d.kind, nombre: d.nombre, titulo: d.nombre })),
        });
        if (statusDto.status === 'ACTIVE' && !c.planOk) {
          throw new BadRequestException(
            `No se puede poner En curso: ${mensajeFaltantes(c.faltantes)}. `,
          );
        }
        if (statusDto.status === 'COMPLETED' && !c.listoOk) {
          throw new BadRequestException(
            `No se puede dar por terminado: ${mensajeFaltantes(c.faltantes)}.`,
          );
        }
      }
    }

    const updated = await this.projectRepo.update({
      where: { id },
      data: {
        status: statusDto.status as any,
        // Terminar es fijar el fin **real**; si se reabre, esa fecha deja de ser cierta.
        ...(statusDto.status === 'COMPLETED' && {
          actualEndDate: statusDto.actualEndDate ? new Date(statusDto.actualEndDate) : actual.actualEndDate ?? new Date(),
        }),
        ...(statusDto.status === 'ACTIVE' && {
          actualEndDate: null,
          ...(!(actual as any)?.actualStartDate ? { actualStartDate: new Date() } : {}),
        }),
        ...(statusDto.status === 'CANCELLED' && { cancelReason: statusDto.cancelReason?.trim() || null }),
      },
      include: {
        vendor: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
        client: {
          select: { id: true, name: true },
        },
        salesProject: { select: { id: true } },
        engineers: {
          select: {
            id: true,
            engineer: {
              select: { id: true, nombre: true, avatarUrl: true, email: true },
            },
          },
        },
        activities: {
          where: { deletedAt: null },
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
          },
        },
      },
    });

    if (updated.salesProjectId) {
      const salesStatus = salesPatchFromOps({
        title: updated.title,
        projectType: updated.projectType,
        scopeSummary: updated.scopeSummary,
        siteCount: updated.siteCount,
        startDate: updated.startDate,
        endDate: updated.endDate,
        status: updated.status,
      }).status;
      await this.prisma.salesProject.update({
        where: { id: updated.salesProjectId },
        data: { status: salesStatus },
      }).catch(() => undefined);
    }

    return updated;
  }

  async assignEngineer(projectId: number, assignDto: AssignProjectEngineerDto, companyId?: number | null) {
    await this.findById(projectId, companyId);

    // Check if engineer already assigned
    const existing = await this.projectEngineerRepo.findUnique({
      where: {
        projectId_engineerId: {
          projectId,
          engineerId: assignDto.engineerId,
        },
      },
    });

    if (existing) {
      throw new BadRequestException('Esa persona ya está asignada a este proyecto');
    }

    return this.projectEngineerRepo.create({
      data: {
        projectId,
        engineerId: assignDto.engineerId,
      },
      include: {
        engineer: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
        project: {
          select: { id: true, title: true },
        },
      },
    });
  }

  async removeEngineer(projectId: number, engineerId: number, companyId?: number | null) {
    await this.findById(projectId, companyId);

    const assignment = await this.projectEngineerRepo.findUnique({
      where: {
        projectId_engineerId: {
          projectId,
          engineerId,
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException('Esa asignación ya no existe');
    }

    return this.projectEngineerRepo.delete({
      where: {
        projectId_engineerId: {
          projectId,
          engineerId,
        },
      },
    });
  }

  async getProjectActivities(projectId: number, companyId?: number | null) {
    await this.findById(projectId, companyId);

    return this.prisma['activity'].findMany({
      where: { projectId } as any,
      select: {
        id: true,
        anNumber: true,
        titulo: true,
        descripcion: true,
        estatus: true,
        ticketType: true,
        workType: true,
        responsable: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
        branchName: true,
        branchNumber: true,
        fechaInicio: true,
        fechaFinalizacion: true,
      },
      orderBy: { fechaAsignacion: 'desc' },
    });
  }

  async getProjectEngineersActivityCount(projectId: number, companyId?: number | null) {
    await this.findById(projectId, companyId);

    const engineers = await this.projectEngineerRepo.findMany({
      where: { projectId },
      include: {
        engineer: {
          select: { id: true, nombre: true, avatarUrl: true, email: true },
        },
      },
    });

    const engineerIds = engineers.map((e: any) => e.engineerId);

    const activities = await this.prisma['activity'].groupBy({
      by: ['responsableId'],
      where: {
        projectId,
        responsableId: { in: engineerIds },
      } as any,
      _count: {
        id: true,
      },
    });

    const activityMap = activities.reduce((acc: Record<number, number>, act: any) => {
      acc[act.responsableId] = act?._count?.id || 0;
      return acc;
    }, {} as Record<number, number>);

    return engineers.map((e: any) => ({
      engineer: e.engineer,
      activityCount: activityMap[e.engineerId] || 0,
    }));
  }

  async getProjectDuration(projectId: number, companyId?: number | null) {
    const project = await this.findById(projectId, companyId);

    const startDate = project.startDate ? new Date(project.startDate) : null;
    const endDate = project.actualEndDate ? new Date(project.actualEndDate) : project.endDate ? new Date(project.endDate) : null;
    const durationDays =
      startDate && endDate
        ? Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
        : null;

    return {
      startDate,
      endDate,
      durationDays,
      isActive: project.status === 'ACTIVE',
    };
  }

  async createProjectActivity(projectId: number, dto: CreateProjectActivityDto, userId: number, companyId?: number | null) {
    const project = await this.findById(projectId, companyId);
    // Antes toda actividad del proyecto se guardaba como instalación, también el levantamiento (Adam, 24-12-2026).
    const tipo = tipoPorClave(dto.tipoClave ?? (dto.paso && dto.paso !== 'cronologia' ? `proyectos.${dto.paso}` : null));
    return this.activitiesService.create(
      {
        titulo: tituloConPaso(dto.paso, dto.titulo),
        descripcion: dto.descripcion,
        indicaciones: dto.indicaciones?.trim() || undefined,
        projectId,
        clientId: project.clientId,
        activityType: 'CLIENT',
        ticketType: tipo?.ticketType ?? 'INSTALACION',
        ticketTypeCustom: tipo?.ticketTypeCustom ?? undefined,
        workType: 'ISSUE',
        coreKind: tipo?.coreKind ?? 'proyecto',
        ...(tipo ? { tipoClave: tipo.clave } : {}),
        ...(dto.sistema?.trim() ? { sistema: dto.sistema } : {}),
        assignmentCharge: 'ejecucion',
        prioridad: 'MEDIA',
        branchName: dto.branchName,
        branchNumber: dto.branchNumber,
        creadoPorId: userId,
        responsableId: dto.responsableId,
        ...(dto.fecha ? { periodoInicio: dto.fecha, periodoFin: dto.fecha } : {}),
      } as CreateActivityDto,
      (project as any).companyId,
    );
  }

  async createSiteActivities(projectId: number, userId: number, responsableId?: number, companyId?: number | null) {
    const project = await this.findById(projectId, companyId);
    const siteCount = project.siteCount ?? 0;
    if (siteCount < 1) {
      throw new BadRequestException('El proyecto no tiene sitios/sucursales definidos');
    }

    const assigneeId = responsableId ?? project.vendorId;
    const created = [];
    for (let i = 1; i <= siteCount; i += 1) {
      const activity = await this.activitiesService.create(
        {
          titulo: `${project.title} — Sucursal ${i}`,
          descripcion: project.scopeSummary || project.description || undefined,
          projectId,
          clientId: project.clientId,
          activityType: 'CLIENT',
          ticketType: 'INSTALACION',
          workType: 'ISSUE',
          branchName: `Sucursal ${i}`,
          branchNumber: String(i),
          creadoPorId: userId,
          responsableId: assigneeId,
        },
        (project as any).companyId,
      );
      created.push(activity);
    }
    return { count: created.length, activities: created };
  }

  /** Desactivar = «En pausa»; reactivar = «Activo». Solo Christian. */
  async setActive(id: number, activo: boolean, actor: ClientActor | null | undefined, companyId?: number | null) {
    if (!canDeleteOrDeactivateClient(actor)) throw new ForbiddenException(PROJECT_DEACTIVATE_FORBIDDEN);
    return this.changeStatus(id, { status: activo ? 'ACTIVE' : 'ON_HOLD' }, companyId, actor);
  }

  /** Borrado lógico (`deletedAt`): desaparece de listas y buscadores; las actividades conservan su historial. */
  async remove(id: number, actor: ClientActor | null | undefined, companyId?: number | null) {
    if (!canDeleteOrDeactivateClient(actor)) throw new ForbiddenException(PROJECT_DELETE_FORBIDDEN);
    await this.findById(id, companyId);
    await this.prisma.operationalProject.update({ where: { id }, data: { deletedAt: new Date() } });
    return { ok: true, id };
  }

  /**
   * Pasar a Comercial (Adam, 18-12-2026): lo que se dio de alta como proyecto y es comercial (suministro de
   * consumibles, renovación de licencias, suministro de equipos) se va a la parte comercial del mismo cliente, su
   * cliente final en Operativo › Comercial, y el proyecto queda cancelado (borrado lógico). Mismo permiso que eliminar.
   */
  async pasarAComercial(id: number, actor: ClientActor | null | undefined, companyId?: number | null) {
    if (!canDeleteOrDeactivateClient(actor)) throw new ForbiddenException(PROJECT_DELETE_FORBIDDEN);
    const tenantId = requireCompanyId(companyId);
    const p = this.prisma as any;
    const proyecto = await p.operationalProject.findFirst({
      where: { id, companyId: tenantId, deletedAt: null },
      select: {
        id: true,
        title: true,
        clientId: true,
        client: { select: { id: true, name: true } },
        maintenanceContract: { select: { id: true } },
        _count: {
          select: {
            facturas: { where: { deletedAt: null } },
            viaticosDestino: { where: { deletedAt: null } },
            prestamosVehiculo: true,
            prestamosHerramienta: true,
            stockMovements: true,
          },
        },
      },
    });
    if (!proyecto) throw new NotFoundException('Proyecto no encontrado');
    const motivo = motivoParaNoPasar({
      facturas: proyecto._count.facturas,
      viaticos: proyecto._count.viaticosDestino,
      prestamosVehiculo: proyecto._count.prestamosVehiculo,
      prestamosHerramienta: proyecto._count.prestamosHerramienta,
      movimientosAlmacen: proyecto._count.stockMovements,
      contratoMantenimiento: Boolean(proyecto.maintenanceContract),
    });
    if (motivo) throw new BadRequestException(motivo);

    const padron = await p.salesClient.findFirst({
      where: { companyId: tenantId, serviceClientId: proyecto.clientId },
      orderBy: { id: 'asc' },
      select: { id: true, name: true },
    });
    const nombre = nombreComercial(padron, proyecto.client);
    if (!nombre) throw new BadRequestException('El proyecto no tiene cliente: elige su cliente antes de pasarlo a Comercial.');

    return this.prisma.$transaction(async (tx: any) => {
      // Su cliente comercial: el que ya salió del padrón, uno con el mismo nombre, o uno nuevo.
      let comercial =
        (padron
          ? await tx.clienteFinal.findFirst({ where: { companyId: tenantId, origenSalesClientId: padron.id }, orderBy: { id: 'asc' } })
          : null) ??
        (await tx.clienteFinal.findFirst({ where: { companyId: tenantId, nombre: { equals: nombre, mode: 'insensitive' } }, orderBy: { id: 'asc' } }));
      if (!comercial) {
        comercial = await tx.clienteFinal.create({
          data: { companyId: tenantId, nombre, origenSalesClientId: padron?.id ?? null, createdById: Number(actor?.id) || null },
        });
      } else if (comercial.archivadoAt) {
        comercial = await tx.clienteFinal.update({ where: { id: comercial.id }, data: { archivadoAt: null } });
      }
      // En el padrón, el cliente queda también con su cara comercial.
      if (padron) {
        await tx.salesClientSector.upsert({
          where: { salesClientId_sector: { salesClientId: padron.id, sector: 'COMERCIAL' } },
          create: { salesClientId: padron.id, sector: 'COMERCIAL', companyId: tenantId },
          update: {},
        });
      }
      const actividades = await tx.activity.updateMany({
        where: { companyId: tenantId, projectId: id },
        data: actividadEnComercial(comercial.id),
      });
      const cotizaciones = await tx.cotizacion.updateMany({
        where: { companyId: tenantId, proyectoId: id },
        data: { proyectoId: null, clienteFinalId: comercial.id, destino: 'OPERATIVO', area: null },
      });
      const documentos = await tx.documento.updateMany({
        where: { companyId: tenantId, proyectoId: id },
        data: { proyectoId: null, clienteFinalId: comercial.id, destino: 'OPERATIVO' },
      });
      const reuniones = await tx.operationalMeeting.updateMany({
        where: { companyId: tenantId, projectId: id },
        data: { projectId: null, clienteFinalId: comercial.id },
      });
      await tx.operationalProject.update({ where: { id }, data: cierreDelProyecto(comercial.nombre, new Date()) });
      return {
        ok: true,
        id,
        clienteFinal: { id: comercial.id, nombre: comercial.nombre },
        movidas: { actividades: actividades.count, cotizaciones: cotizaciones.count, documentos: documentos.count, reuniones: reuniones.count },
      };
    });
  }
}
