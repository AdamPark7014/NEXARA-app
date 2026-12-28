import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  assertCompanyAccess,
  companyWhere,
  requireCompanyId,
} from '../common/tenant/tenant-scope.js';
import { matchesAutoApproveCondition } from './workflow-auto-approve-condition.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { appUrls } from '../common/app-urls.js';
import { resumenDe, resumirEntidades } from './entity-summary.js';
import { tipoBase } from './approval-thresholds.js';
import { esAprobadorDeRespaldo, filtroDeRespaldo } from './aprobador-respaldo.js';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { solicitantesDe, solicitantesDeEntidad } from './solicitantes-entidad.js';
import { DelegacionAprobacionesService, type Delegante } from './delegacion-aprobaciones.service.js';
import {
  clausulasDeBandeja,
  leTocaEnBandeja,
  motivoNoAprobarLoSuyo,
} from './delegacion-aprobaciones.js';

// Mismo nombre y mismo criterio de siempre (ahora vive en `aprobador-respaldo.ts` para no formar un ciclo).
export { esAprobadorDeRespaldo };

@Injectable()
export class WorkflowService {
  private readonly logger = new Logger(WorkflowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly domainEvents: DomainEventBusService,
    private readonly delegaciones: DelegacionAprobacionesService,
  ) {}

  /**
   * Agrega `enNombreDe: { id, nombre } | null` a cada aprobación que se decidió por delegación («aprobó X en nombre
   * de Y»). Una sola consulta de nombres para todo el lote; sin delegaciones no consulta nada.
   */
  private async anotarEnNombreDe<A extends { enNombreDeId?: number | null }>(
    aprobaciones: A[],
  ): Promise<Array<A & { enNombreDe: { id: number; nombre: string | null } | null }>> {
    const ids = [...new Set(aprobaciones.map((a) => a.enNombreDeId).filter((id): id is number => typeof id === 'number'))];
    const nombres = new Map<number, string | null>();
    if (ids.length) {
      const filas = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } });
      for (const u of filas) nombres.set(u.id, u.nombre ?? null);
    }
    return aprobaciones.map((a) => ({
      ...a,
      enNombreDe: a.enNombreDeId ? { id: a.enNombreDeId, nombre: nombres.get(a.enNombreDeId) ?? null } : null,
    }));
  }

  private async anotarInstancias<I extends { approvals: Array<{ enNombreDeId?: number | null }> }>(instancias: I[]) {
    const todas = await this.anotarEnNombreDe(instancias.flatMap((i) => i.approvals));
    let corte = 0;
    return instancias.map((i) => {
      const propias = todas.slice(corte, corte + i.approvals.length);
      corte += i.approvals.length;
      return { ...i, approvals: propias };
    });
  }

  // ── Definiciones ──────────────────────────────────────────────
  async listDefinitions(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.workflowDefinition.findMany({
      where: companyWhere(tenantId),
      include: { steps: { orderBy: { stepNumber: 'asc' } }, _count: { select: { instances: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async createDefinition(
    dto: {
      name: string;
      description?: string;
      entityType: string;
      steps: Array<{
        stepNumber: number;
        name: string;
        description?: string;
        approverRoleId?: number;
        approverUserId?: number;
        timeoutHours?: number;
        autoApproveCondition?: string;
      }>;
    },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (!dto.steps?.length) throw new BadRequestException('Define al menos un paso de aprobación');
    return this.prisma.workflowDefinition.create({
      data: {
        companyId: tenantId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        entityType: dto.entityType.trim().toUpperCase(),
        steps: {
          create: dto.steps.map((s, idx) => ({
            stepNumber: s.stepNumber ?? idx + 1,
            name: s.name.trim(),
            description: s.description?.trim() || null,
            approverRoleId: s.approverRoleId ?? null,
            approverUserId: s.approverUserId ?? null,
            timeoutHours: s.timeoutHours ?? null,
            autoApproveCondition: s.autoApproveCondition ?? null,
            sortOrder: idx,
          })),
        },
      },
      include: { steps: { orderBy: { stepNumber: 'asc' } } },
    });
  }

  // ── Solicitar aprobación ─────────────────────────────────────
  async requestApproval(dto: {
    entityType: string;
    entityId: number;
    workflowDefinitionId?: number;
    startedById: number;
    companyId?: number | null;
  }) {
    const tenantId = requireCompanyId(dto.companyId);
    // Resuelve la definición: por id explícito o por entityType activo WITHIN company
    const def = dto.workflowDefinitionId
      ? await this.prisma.workflowDefinition.findFirst({
          where: { id: dto.workflowDefinitionId, ...companyWhere(tenantId) },
          include: { steps: { orderBy: { stepNumber: 'asc' } } },
        })
      : await this.prisma.workflowDefinition.findFirst({
          where: {
            entityType: dto.entityType.toUpperCase(),
            status: 'ACTIVE',
            ...companyWhere(tenantId),
          },
          include: { steps: { orderBy: { stepNumber: 'asc' } } },
        });
    if (!def) throw new NotFoundException(`Sin definición de workflow para ${dto.entityType}`);
    assertCompanyAccess(def, tenantId, 'Definición de workflow');
    if (!def.steps.length) throw new BadRequestException('La definición no tiene pasos');

    // Evita duplicar instancias abiertas
    const existing = await this.prisma.workflowInstance.findFirst({
      where: {
        workflowId: def.id,
        entityType: dto.entityType.toUpperCase(),
        entityId: dto.entityId,
        isComplete: false,
        isCancelled: false,
        ...companyWhere(tenantId),
      },
    });
    if (existing) return this.getInstance(existing.id, tenantId);

    const instance = await this.prisma.workflowInstance.create({
      data: {
        companyId: tenantId,
        workflowId: def.id,
        entityId: dto.entityId,
        entityType: dto.entityType.toUpperCase(),
        currentStep: 1,
        startedById: dto.startedById,
        approvals: {
          create: { stepId: def.steps[0].id, status: 'PENDING' },
        },
      },
    });

    // Notificar al aprobador del paso 1 (o, si el paso no tiene aprobador, a quien puede decidirlo)
    await this.notifyStep(def.steps[0], instance.id, def.name, dto.entityType, dto.entityId, tenantId);

    void this.tryAutoApproveChain(instance.id, tenantId).catch((err) =>
      this.logger.warn(
        `Auto-approve chain: ${err instanceof Error ? err.message : err}`,
      ),
    );

    return this.getInstance(instance.id, tenantId);
  }

  async getInstance(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const instance = await this.prisma.workflowInstance.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        workflow: { include: { steps: { orderBy: { stepNumber: 'asc' } } } },
        startedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        approvals: {
          include: {
            step: true,
            decidedBy: { select: { id: true, nombre: true, avatarUrl: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    assertCompanyAccess(instance, tenantId, 'Instancia');
    const [anotada] = await this.anotarInstancias([instance]);
    return anotada;
  }

  /**
   * Devuelve TODAS las instancias de workflow (open/closed/cancelled) asociadas
   * a una entidad concreta. Usado por la tab "Historial de aprobaciones" en
   * cada entidad (cotización, gasto, viático, OC, proyecto).
   */
  async listInstancesForEntity(entityType: string, entityId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const instancias = await this.prisma.workflowInstance.findMany({
      where: {
        entityType: entityType.toUpperCase(),
        entityId,
        ...companyWhere(tenantId),
      },
      include: {
        workflow: {
          include: {
            steps: { orderBy: { stepNumber: 'asc' } },
          },
        },
        startedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        approvals: {
          include: {
            step: true,
            decidedBy: { select: { id: true, nombre: true, avatarUrl: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { startedAt: 'desc' },
    });
    return this.anotarInstancias(instancias);
  }

  async listMyPending(userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    // Aprobaciones pendientes donde el usuario es approverUser o tiene el rol approverRole.
    // Incluye la cadena COMPLETA de aprobaciones de cada instancia para que la
    // bandeja `/erp/approvals` pueda dibujar el timeline (paso 1 ✓, paso 2 ✓, paso 3 ⏳…).
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { roleId: true, roleKey: true, role: { select: { nombre: true, accesoConsoleAdmin: true } } },
    });
    // Los pasos sin aprobador (los que trae la siembra) no le tocan a nadie en particular: los puede
    // decidir la dirección (`decide` ya la deja), pero antes no le aparecían en la bandeja.
    const yo = { id: userId, roleId: user?.roleId ?? null, roleKey: user?.roleKey, role: user?.role };
    // «Cuando no esté»: lo que hoy le tocaría a quien me delegó también me aparece a mí.
    const delegantes = await this.delegaciones.delegantesVigentes(userId, tenantId);
    const condiciones = new Map<string, ReturnType<typeof clausulasDeBandeja>[number]>();
    for (const persona of [yo, ...delegantes.map((d) => d.persona)]) {
      for (const c of clausulasDeBandeja(persona)) condiciones.set(JSON.stringify(c), c);
    }
    const pendientes = await this.prisma.workflowApproval.findMany({
      where: {
        status: 'PENDING',
        // Lo retirado ya no espera a nadie.
        instance: { ...companyWhere(tenantId), isCancelled: false },
        OR: [...condiciones.values()],
      },
      include: {
        step: { include: { approverRole: { select: { nombre: true } }, approverUser: { select: { nombre: true, avatarUrl: true } } } },
        instance: {
          include: {
            workflow: {
              select: {
                name: true,
                entityType: true,
                steps: {
                  orderBy: { stepNumber: 'asc' },
                  include: {
                    approverRole: { select: { nombre: true } },
                    approverUser: { select: { nombre: true, avatarUrl: true } },
                  },
                },
              },
            },
            startedBy: { select: { id: true, nombre: true, avatarUrl: true, role: { select: { nombre: true } } } },
            approvals: {
              orderBy: { createdAt: 'asc' },
              include: {
                step: true,
                decidedBy: { select: { id: true, nombre: true, avatarUrl: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // «Compra con folio 99» no alcanza para decidir: se agrega de qué es y de cuánto (`resumen`).
    // Un renglón sin resumen (tipo desconocido o entidad borrada) se entrega igual que siempre.
    const resumenes = await resumirEntidades(
      this.prisma,
      pendientes.map((p) => ({ entityType: p.instance.entityType, entityId: p.instance.entityId })),
      tenantId,
    );

    // Lo que no es mío por mí mismo me llegó por una delegación: se dice de quién y nunca se ofrece lo que yo mismo
    // pedí ni lo que pidió quien me delegó (nadie aprueba lo suyo).
    const delegadoDe = await this.cubiertasPorDelegacion(
      yo,
      delegantes,
      pendientes.filter((p) => !leTocaEnBandeja(yo, p.step)),
      tenantId,
    );
    const visibles = pendientes.filter((p) => leTocaEnBandeja(yo, p.step) || delegadoDe.has(p.id));
    const instancias = await this.anotarInstancias(visibles.map((p) => p.instance));
    return visibles.map((p, i) => {
      const por = delegadoDe.get(p.id);
      return {
        ...p,
        instance: instancias[i],
        resumen: resumenDe(resumenes, p.instance.entityType, p.instance.entityId),
        delegadoDe: por ? { id: por.persona.id, nombre: por.persona.nombre, delegacionId: por.delegacionId, hasta: por.hasta } : null,
      };
    });
  }

  /**
   * De las pendientes que no son suyas por sí mismo, cuáles le tocan por una delegación vigente (y de quién).
   * Si no se puede saber quién pidió cada cosa, se cierra: no se ofrece nada por delegación (queda en el log).
   */
  private async cubiertasPorDelegacion(
    yo: { id: number },
    delegantes: Delegante[],
    ajenas: Array<{
      id: number;
      step: { approverUserId: number | null; approverRoleId: number | null };
      instance: { entityType: string; entityId: number; startedById: number };
    }>,
    companyId: number,
  ): Promise<Map<number, Delegante>> {
    const salida = new Map<number, Delegante>();
    if (!delegantes.length || !ajenas.length) return salida;
    let solicitantes: Map<string, number[]>;
    try {
      solicitantes = await solicitantesDe(
        this.prisma,
        ajenas.map((p) => ({ entityType: p.instance.entityType, entityId: p.instance.entityId })),
        companyId,
      );
    } catch (error) {
      this.logger.warn(`Delegación: no se pudo saber quién pidió lo pendiente; no se ofrece nada por delegación (${String(error)})`);
      return salida;
    }
    for (const p of ajenas) {
      const involucrados = solicitantesDeEntidad(solicitantes, p.instance.entityType, p.instance.entityId);
      const elegido = delegantes.find(
        (d) =>
          leTocaEnBandeja(d.persona, p.step) &&
          motivoNoAprobarLoSuyo({ actorId: yo.id, delegador: d.persona, startedById: p.instance.startedById, solicitantes: involucrados }) == null,
      );
      if (elegido) salida.set(p.id, elegido);
    }
    return salida;
  }

  async decide(
    approvalId: number,
    userId: number,
    decision: 'APPROVED' | 'REJECTED',
    comments?: string,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const approval = await this.prisma.workflowApproval.findFirst({
      where: {
        id: approvalId,
        instance: { ...companyWhere(tenantId) },
      },
      include: {
        instance: {
          include: { workflow: { include: { steps: { orderBy: { stepNumber: 'asc' } } } } },
        },
        step: true,
      },
    });
    if (!approval) throw new NotFoundException('Aprobación no encontrada');
    assertCompanyAccess(approval.instance, tenantId, 'Instancia');
    if (approval.status !== 'PENDING') throw new BadRequestException('Esta aprobación ya fue decidida');

    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, roleId: true, roleKey: true, role: { select: { nombre: true, accesoConsoleAdmin: true } } },
    });
    const isElevated = esAprobadorDeRespaldo(actor);
    const isApprover =
      isElevated ||
      approval.step.approverUserId === userId ||
      (approval.step.approverRoleId != null && approval.step.approverRoleId === actor?.roleId);
    // «Cuando no esté»: quien no es el aprobador puede decidir si cubre hoy a quien sí lo es. Decide él (queda como
    // `decidedById`) y queda anotado en nombre de quién. Lo propio o lo del delegador nunca se aprueba así.
    const enNombreDe = isApprover ? null : await this.delegadoPara(userId, approval, tenantId);
    // Nadie aprueba lo suyo (auditoría 19-12): el aprobador del paso o el respaldo que pidió o es dueño de la solicitud
    // no la aprueba; solo dirección, que no tiene a quién pasarla. Rechazar lo propio (retirarlo) sí se puede.
    if (isApprover && decision === 'APPROVED' && !esDireccionDelFlujo(actor)) {
      const involucrados = await this.involucradosEn(approval.instance, tenantId);
      if (involucrados.includes(userId)) {
        throw new ForbiddenException('No puedes aprobar lo que tú mismo solicitaste: lo aprueba alguien de más arriba.');
      }
    }

    // Solo se decide una vez: si otra persona (el delegador o su delegado) se adelantó, esta ya no aplica.
    const decidir = (db: { workflowApproval: { updateMany: (args: any) => Promise<{ count: number }> } }) =>
      db.workflowApproval.updateMany({
        where: { id: approvalId, status: 'PENDING' },
        data: {
          status: decision,
          comments: comments?.trim() || null,
          decidedById: userId,
          decidedAt: new Date(),
          ...(enNombreDe ? { enNombreDeId: enNombreDe.persona.id, delegacionId: enNombreDe.delegacionId } : {}),
        },
      });
    // Por delegación, la decisión solo se escribe si la delegación sigue vigente en ese mismo instante.
    const guardada = enNombreDe
      ? await this.delegaciones.conDelegacionVigente(enNombreDe.delegacionId, userId, tenantId, decidir)
      : await decidir(this.prisma);
    if (guardada.count === 0) throw new BadRequestException('Esta aprobación ya fue decidida');
    const via = enNombreDe ? { enNombreDe: { id: enNombreDe.persona.id, nombre: enNombreDe.persona.nombre } } : {};
    if (enNombreDe) {
      await this.avisarAlDelegante(enNombreDe, userId, decision, approval.instance, comments, tenantId);
    }

    if (decision === 'REJECTED') {
      await this.prisma.workflowInstance.update({
        where: { id: approval.instanceId },
        data: { isComplete: true, isCancelled: true, completedAt: new Date() },
      });
      const inst = approval.instance;
      await this.notifications.createNotification({
        userId: inst.startedById,
        type: 'WORKFLOW_REJECTED',
        category: 'workflow',
        channel: 'approvals',
        title: '❌ Solicitud rechazada',
        message: `Tu solicitud "${inst.workflow.name}" para ${inst.entityType} #${inst.entityId} fue rechazada. ${comments ? `Motivo: ${comments}` : ''}`,
        entityType: inst.entityType,
        relatedEntityId: inst.entityId,
        relatedUrl: appUrls.erpApprovals(inst.id),
        triggerUserId: userId,
        excludeActor: true,
      } as any).catch(() => null);
      this.domainEvents.publishEntityLifecycle('updated', {
        entityType: inst.entityType,
        entityId: inst.entityId,
        companyId: inst.companyId,
        userId,
        payload: {
          workflowRejected: true,
          workflowName: inst.workflow.name,
          workflowInstanceId: inst.id,
          comments: comments?.trim() || null,
        },
      });
      return { decided: true, complete: true, cancelled: true, ...via };
    }

    // APPROVED: avanzar al siguiente paso, o cerrar instancia
    const steps = approval.instance.workflow.steps;
    const currentIdx = steps.findIndex((s) => s.id === approval.stepId);
    const nextStep = steps[currentIdx + 1];

    if (nextStep) {
      await this.prisma.workflowInstance.update({
        where: { id: approval.instanceId },
        data: {
          currentStep: nextStep.stepNumber,
          approvals: { create: { stepId: nextStep.id, status: 'PENDING' } },
        },
      });
      await this.notifyStep(
        nextStep,
        approval.instanceId,
        approval.instance.workflow.name,
        approval.instance.entityType,
        approval.instance.entityId,
        tenantId,
      );
      void this.tryAutoApproveChain(approval.instanceId, tenantId).catch((err) =>
        this.logger.warn(
          `Auto-approve chain: ${err instanceof Error ? err.message : err}`,
        ),
      );
      return { decided: true, complete: false, nextStep: nextStep.stepNumber, ...via };
    }

    // Sin más pasos → completado
    await this.prisma.workflowInstance.update({
      where: { id: approval.instanceId },
      data: { isComplete: true, completedAt: new Date() },
    });

    await this.finalizeWorkflowApproval(approval.instance, userId);
    await this.notifications.createNotification({
      userId: approval.instance.startedById,
      type: 'WORKFLOW_APPROVED',
      category: 'workflow',
      channel: 'approvals',
      title: '✅ Solicitud aprobada',
      message: `Tu solicitud "${approval.instance.workflow.name}" para ${approval.instance.entityType} #${approval.instance.entityId} fue aprobada en todos los niveles.`,
      entityType: approval.instance.entityType,
      relatedEntityId: approval.instance.entityId,
      relatedUrl: appUrls.erpApprovals(approval.instance.id),
      triggerUserId: userId,
      excludeActor: true,
    } as any).catch(() => null);
    return { decided: true, complete: true, ...via };
  }

  /**
   * ¿A quién cubre `userId` en este paso? La primera delegación vigente cuyo delegador es de quien le toca el paso
   * (su persona, su rol o, siendo dirección, un paso sin aprobador: lo mismo que ve en su bandeja) y que no choca
   * con «nadie aprueba lo suyo». Sin ninguna, 403 como siempre (o el motivo, si fue ese el choque).
   */
  private async delegadoPara(
    userId: number,
    approval: {
      step: { approverUserId: number | null; approverRoleId: number | null };
      instance: { entityType: string; entityId: number; startedById: number };
    },
    companyId: number,
  ): Promise<Delegante> {
    const delegantes = await this.delegaciones.delegantesVigentes(userId, companyId);
    const candidatos = delegantes.filter((d) => leTocaEnBandeja(d.persona, approval.step));
    if (!candidatos.length) throw new ForbiddenException('No eres el aprobador de este paso');

    // Si no se puede saber quién pidió esto, no se aprueba: el error sube y el paso queda pendiente.
    const solicitantes = await solicitantesDe(
      this.prisma,
      [{ entityType: approval.instance.entityType, entityId: approval.instance.entityId }],
      companyId,
    );
    const involucrados = solicitantesDeEntidad(solicitantes, approval.instance.entityType, approval.instance.entityId);
    let primerMotivo: string | null = null;
    for (const d of candidatos) {
      const motivo = motivoNoAprobarLoSuyo({
        actorId: userId,
        delegador: d.persona,
        startedById: approval.instance.startedById,
        solicitantes: involucrados,
      });
      if (!motivo) return d;
      primerMotivo ??= motivo;
    }
    throw new ForbiddenException(primerMotivo ?? 'No eres el aprobador de este paso');
  }

  /** Quien pidió la solicitud y los dueños de lo que se aprueba (gasto, viático…). Si no se pueden leer, al menos quien la inició. */
  private async involucradosEn(
    instance: { entityType: string; entityId: number; startedById: number },
    companyId: number,
  ): Promise<number[]> {
    try {
      const mapa = await solicitantesDe(this.prisma, [{ entityType: instance.entityType, entityId: instance.entityId }], companyId);
      return [instance.startedById, ...(solicitantesDeEntidad(mapa, instance.entityType, instance.entityId) ?? [])];
    } catch {
      return [instance.startedById];
    }
  }

  /** «X aprobó en tu nombre»: el delegador se entera de lo que se decidió por él. Un aviso caído no tumba la decisión. */
  private async avisarAlDelegante(
    delegante: Delegante,
    decididoPorId: number,
    decision: 'APPROVED' | 'REJECTED',
    instance: { id: number; entityType: string; entityId: number; workflow: { name: string } },
    comments: string | undefined,
    companyId: number,
  ): Promise<void> {
    try {
      const quien = await this.prisma.user.findUnique({ where: { id: decididoPorId }, select: { nombre: true } });
      const accion = decision === 'APPROVED' ? 'aprobó' : 'rechazó';
      await this.notifications.createNotification({
        userId: delegante.persona.id,
        type: decision === 'APPROVED' ? 'WORKFLOW_APPROVED' : 'WORKFLOW_REJECTED',
        category: 'workflow',
        channel: 'approvals',
        title: decision === 'APPROVED' ? '✅ Aprobaron en tu nombre' : '❌ Rechazaron en tu nombre',
        message: `${quien?.nombre ?? 'Tu delegado'} ${accion} en tu nombre "${instance.workflow.name}" (${instance.entityType} #${instance.entityId}).${
          comments?.trim() ? ` Comentario: ${comments.trim()}` : ''
        }`,
        entityType: instance.entityType,
        relatedEntityId: instance.entityId,
        relatedUrl: appUrls.erpApprovals(instance.id),
        triggerUserId: decididoPorId,
        companyId,
        dedupeSeconds: 0,
      } as any);
    } catch (error) {
      this.logger.warn(`No se pudo avisar al delegador (${delegante.persona.id}): ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async buildEntityContext(
    entityType: string,
    entityId: number,
    companyId: number,
  ): Promise<Record<string, unknown>> {
    const type = tipoBase(entityType);
    if (type === 'COTIZACION') {
      const quote = await this.prisma.cotizacion.findFirst({
        where: { id: entityId, ...companyWhere(companyId) },
        include: { items: true },
      });
      if (!quote) return {};
      const discounts = quote.items.map((it) => Number(it.discount ?? 0));
      const maxDiscountPercent = discounts.length ? Math.max(...discounts) : 0;
      return {
        maxDiscountPercent,
        total: Number(quote.total),
        amount: Number(quote.total),
      };
    }
    if (type === 'EXPENSE') {
      const expense = await this.prisma.expense.findFirst({
        where: { id: entityId, ...companyWhere(companyId) },
      });
      if (!expense) return {};
      const amount = Number(expense.montoSolicitado ?? 0);
      return { amount, montoSolicitado: amount };
    }
    if (type === 'VIATIC') {
      const viatic = await this.prisma.viatico.findFirst({
        where: { id: entityId, ...companyWhere(companyId) },
      });
      if (!viatic) return {};
      const amount = Number(viatic.montoSolicitado ?? 0);
      return { amount, montoSolicitado: amount };
    }
    if (type === 'SALES_PROJECT') {
      const project = await this.prisma.salesProject.findFirst({
        where: { id: entityId, ...companyWhere(companyId) },
      });
      if (!project) return {};
      return { budget: Number(project.budget ?? 0) };
    }
    if (type === 'PURCHASE_ORDER') {
      const po = await this.prisma.purchaseOrder.findFirst({
        where: { id: entityId, ...companyWhere(companyId) },
      });
      if (!po) return {};
      const amount = Number(po.totalAmount ?? 0);
      return { amount, totalAmount: amount };
    }
    return {};
  }

  private async tryAutoApproveChain(instanceId: number, companyId: number): Promise<void> {
    for (let guard = 0; guard < 8; guard++) {
      const pending = await this.prisma.workflowApproval.findFirst({
        where: { instanceId, status: 'PENDING' },
        include: {
          step: true,
          instance: {
            include: { workflow: { include: { steps: { orderBy: { stepNumber: 'asc' } } } } },
          },
        },
      });
      if (!pending?.step?.autoApproveCondition) break;

      const ctx = await this.buildEntityContext(
        pending.instance.entityType,
        pending.instance.entityId,
        companyId,
      );
      if (!matchesAutoApproveCondition(pending.step.autoApproveCondition, ctx)) break;

      const result = await this.systemAdvanceApproval(
        pending,
        `[AUTO] ${pending.step.autoApproveCondition.trim()}`,
      );
      if (result.complete || result.cancelled) break;
    }
  }

  private async systemAdvanceApproval(
    approval: {
      id: number;
      instanceId: number;
      stepId: number;
      instance: {
        id: number;
        entityId: number;
        entityType: string;
        companyId: number;
        startedById: number;
        workflow: {
          name: string;
          steps: Array<{ id: number; stepNumber: number; approverUserId: number | null }>;
        };
      };
      step: { id: number };
    },
    comments: string,
  ): Promise<{ complete: boolean; cancelled: boolean }> {
    await this.prisma.workflowApproval.update({
      where: { id: approval.id },
      data: {
        status: 'APPROVED',
        comments: comments.trim(),
        decidedById: approval.instance.startedById,
        decidedAt: new Date(),
      },
    });

    const steps = approval.instance.workflow.steps;
    const currentIdx = steps.findIndex((s) => s.id === approval.stepId);
    const nextStep = steps[currentIdx + 1];

    if (nextStep) {
      await this.prisma.workflowInstance.update({
        where: { id: approval.instanceId },
        data: {
          currentStep: nextStep.stepNumber,
          approvals: { create: { stepId: nextStep.id, status: 'PENDING' } },
        },
      });
      await this.notifyStep(
        nextStep,
        approval.instanceId,
        approval.instance.workflow.name,
        approval.instance.entityType,
        approval.instance.entityId,
        approval.instance.companyId,
      );
      return { complete: false, cancelled: false };
    }

    await this.prisma.workflowInstance.update({
      where: { id: approval.instanceId },
      data: { isComplete: true, completedAt: new Date() },
    });

    await this.finalizeWorkflowApproval(approval.instance, approval.instance.startedById);

    await this.notifications.createNotification({
      userId: approval.instance.startedById,
      type: 'WORKFLOW_APPROVED',
      category: 'workflow',
      channel: 'approvals',
      title: '✅ Solicitud aprobada',
      message: `Tu solicitud "${approval.instance.workflow.name}" para ${approval.instance.entityType} #${approval.instance.entityId} fue aprobada en todos los niveles.`,
      entityType: approval.instance.entityType,
      relatedEntityId: approval.instance.entityId,
      relatedUrl: appUrls.erpApprovals(approval.instance.id),
    } as any).catch(() => null);

    return { complete: true, cancelled: false };
  }

  private async finalizeWorkflowApproval(
    instance: {
      id: number;
      entityId: number;
      entityType: string;
      companyId: number;
      startedById: number;
      workflow: { name: string };
    },
    actorId: number,
  ) {
    const ctx = await this.buildEntityContext(instance.entityType, instance.entityId, instance.companyId);
    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: instance.entityType,
      entityId: instance.entityId,
      companyId: instance.companyId,
      userId: actorId,
      payload: {
        workflowComplete: true,
        workflowName: instance.workflow.name,
        workflowInstanceId: instance.id,
        startedById: instance.startedById,
        ...ctx,
      },
    });
  }

  /**
   * Avisa a quien le toca un paso: su aprobador por persona, o —si el paso no tiene ni persona ni
   * rol— a quienes pueden decidirlo (la dirección). Un paso por rol avisa solo si ese rol es de
   * dirección (el de cotizaciones, desde el 28-12-2026); los demás no avisan a nadie en particular, como hasta ahora.
   */
  private async notifyStep(
    step: { approverUserId: number | null; approverRoleId?: number | null },
    instanceId: number,
    workflowName: string,
    entityType: string,
    entityId: number,
    companyId: number,
  ) {
    if (step.approverUserId) {
      await this.notifyApprover(step.approverUserId, instanceId, workflowName, entityType, entityId, companyId);
      return;
    }
    try {
      const respaldo = await this.prisma.user.findMany({
        where: {
          isActive: true,
          ...(step.approverRoleId != null ? { roleId: step.approverRoleId } : {}),
          ...filtroDeRespaldo(),
          companyMemberships: { some: { companyId } },
        },
        select: { id: true },
      });
      for (const u of respaldo) {
        await this.notifyApprover(u.id, instanceId, workflowName, entityType, entityId, companyId);
      }
    } catch {
      // silent
    }
  }

  private async notifyApprover(
    userId: number,
    instanceId: number,
    workflowName: string,
    entityType: string,
    entityId: number,
    companyId?: number,
  ) {
    try {
      // El importe va en el aviso: para aprobar desde el teléfono hay que saber de cuánto es.
      let importe = '';
      if (companyId != null) {
        const ctx = await this.buildEntityContext(entityType, entityId, companyId).catch(() => ({}));
        const monto = Number((ctx as { amount?: unknown }).amount ?? (ctx as { budget?: unknown }).budget);
        if (Number.isFinite(monto) && monto > 0) {
          importe = ` por ${monto.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })}`;
        }
      }
      const aviso = {
        type: 'WORKFLOW_PENDING',
        category: 'workflow',
        channel: 'approvals',
        title: '🛡️ Aprobación pendiente',
        entityType,
        relatedEntityId: entityId,
        relatedUrl: appUrls.erpApprovals(instanceId),
      };
      await this.notifications.createNotification({
        ...aviso,
        userId,
        message: `Tienes una solicitud de aprobación: ${workflowName} — ${entityType} #${entityId}${importe}`,
      } as any);
      await this.avisarADelegados(userId, aviso, `${workflowName} — ${entityType} #${entityId}${importe}`, instanceId, companyId);
    } catch {
      // silent
    }
  }

  /** «Cuando no esté»: quien hoy cubre a este aprobador recibe también el aviso (salvo si la pidió él mismo). */
  private async avisarADelegados(
    aprobadorId: number,
    aviso: Record<string, unknown>,
    detalle: string,
    instanceId: number,
    companyId?: number,
  ): Promise<void> {
    if (companyId == null) return;
    try {
      const delegados = await this.delegaciones.delegadosVigentesDe(aprobadorId, companyId);
      if (!delegados.length) return;
      const [instancia, aprobador] = await Promise.all([
        this.prisma.workflowInstance.findUnique({ where: { id: instanceId }, select: { startedById: true } }),
        this.prisma.user.findUnique({ where: { id: aprobadorId }, select: { nombre: true } }),
      ]);
      for (const delegadoId of delegados) {
        if (delegadoId === instancia?.startedById) continue;
        await this.notifications.createNotification({
          ...aviso,
          userId: delegadoId,
          message: `Cubres a ${aprobador?.nombre ?? 'quien te delegó'}: tiene una solicitud de aprobación: ${detalle}`,
        } as any);
      }
    } catch (error) {
      this.logger.warn(`No se pudo avisar a los delegados de ${aprobadorId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/** Dirección (CEO, súper admin o la cuenta equivalente): la única que puede aprobar lo suyo, porque no hay nadie arriba. */
function esDireccionDelFlujo(actor: { roleKey?: string | null; email?: string | null } | null | undefined): boolean {
  return actor?.roleKey === 'ceo' || actor?.roleKey === 'super_admin' || isCeoEquivalentEmail(actor?.email);
}
