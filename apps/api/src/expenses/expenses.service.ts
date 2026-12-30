import { Injectable, BadRequestException, ForbiddenException, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ExpedienteService } from '../common/expediente/expediente.service.js';
import { registrarSinFallar } from '../common/expediente/registrar-sin-fallar.js';
import { aprobadoPorElFlujoSolo, NOTA_APROBADO_POR_EL_FLUJO } from '../common/expediente/aprobacion-automatica.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { CreateExpenseDto } from './dto/create-expense.dto.js';
import { UpdateExpenseDto } from './dto/update-expense.dto.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { generateExpensesReportPdf } from './expenses-report-pdf.js';
import { AccountingService } from '../accounting/accounting.service.js';
import { AuditService } from '../audit/audit.service.js';
import { avisoDeDecisionRepetida } from '../common/decision-ya-tomada.js';
import { assertCompanyAccess, companyWhere, resolveRequiredCompanyId, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ACTIVITY_STATUS } from '../activities/activity-status.js';
import { pdfFechaHora, pdfPeriodo, pdfZona } from '../common/pdf/nexara-pdf-theme.js';
import { workDateKey, workDateRange } from '../common/time/workday.js';
import { motivoParaNoRevertir, type QuienRevierte, motivoParaNoAutorizar, type QuienAutoriza } from './autorizacion-gasto.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import type { DecisionGasto } from '../notifications/aviso-gasto.js';
import type { DatosDelPago } from './datos-del-pago.js';

const ADMIN_EXPENSE_ACTIVITY_AN = 'SYS-ADMIN-GASTOS';

export const EXPENSE_CATEGORIES = [
  'Renta',
  'Servicios',
  'Suscripciones',
  'Material',
  'Papelería',
  'Publicidad',
  'Equipo',
  'Nómina',
  'Impuestos',
  'Otro',
] as const;

/** `AAAA-MM-DD` del día de un gasto: en la hora de la empresa si es un instante, tal cual si es un día de calendario. */
const diaDe = (fecha?: Date | null): string =>
  fecha && !Number.isNaN(fecha.getTime()) ? fecha.toLocaleDateString('en-CA', { timeZone: pdfZona(fecha) }) : '';

/** De quien pagó solo viajan el nombre y el id. */
const PAGADO_POR = { select: { id: true, nombre: true } } as const;

const STATUS = {
  PENDIENTE: 'Pendiente',
  APROBADO: 'Aprobado',
  PAGADO: 'Pagado',
  RECHAZADO: 'Rechazado',
  /** Lo retiró quien lo pidió mientras nadie lo había tocado (borrado lógico: `deletedAt` + este estado). */
  CANCELADO: 'Cancelado',
} as const;

/** Lo que recibe quien llegó segundo cuando dos peticiones tocan el mismo gasto a la vez. */
const GASTO_YA_ACTUALIZADO = 'Este gasto ya fue actualizado por otra solicitud';
/** Lo que recibe el dueño que quiere corregir o cancelar un gasto que ya no está pendiente. */
const MENSAJE_YA_REVISADO =
  'Este gasto ya no está pendiente: solo contabilidad puede cambiarlo. Pídele que lo rechace o lo corrija.';

/**
 * El comprobante que acepta la corrección del dueño: un archivo de la propia carpeta de gastos que dejó la subida
 * (`/uploads/expenses/<nombre>`), sin rutas relativas ni enlaces a otro sitio. Cualquier otra cosa se rechaza.
 */
const COMPROBANTE_PROPIO = /^\/uploads\/expenses\/[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
export const comprobanteDeGastoValido = (url: unknown): url is string =>
  typeof url === 'string' && COMPROBANTE_PROPIO.test(url) && !url.includes('..');

@Injectable()
export class ExpensesService {
  private readonly logger = new Logger(ExpensesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly domainEvents: DomainEventBusService,
    private readonly accounting: AccountingService,
    private readonly audit: AuditService,
    /** Historial de cambios del gasto (global). Sin él, el gasto se edita igual y no se anota nada. */
    @Optional() private readonly expediente?: ExpedienteService,
    /** Avisos a quien pidió el gasto (plan a 10, ola 2). Sin él, el gasto se decide igual y no avisa. */
    @Optional() private readonly avisos?: NotificationHierarchyService,
  ) {}

  /** Avisa sin esperar ni fallar: la decisión ya quedó guardada. */
  private avisar(gasto: any, decision: DecisionGasto, actorId?: number | null, motivo?: string | null) {
    if (!gasto || !this.avisos) return;
    void this.avisos.notifyExpenseDecision(gasto, decision, actorId, motivo).catch(() => undefined);
  }

  /**
   * Historial: estado del pago, monto, categoría y persona, con su antes y su después. No espera ni falla. Se llama con
   * el gasto como estaba y como quedó, ya leídos por quien edita; si falta alguno de los dos no hay nada que anotar.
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
      tipo: 'Expense',
      registroId: id,
      companyId: (despues as { companyId?: number | null }).companyId ?? companyId ?? null,
      autorId: opciones?.porElFlujo ? null : (actorId ?? null),
      ...(opciones?.porElFlujo ? { origen: 'sistema' as const, nota: NOTA_APROBADO_POR_EL_FLUJO } : {}),
      antes: antes as Record<string, unknown>,
      despues: despues as Record<string, unknown>,
    });
  }

  private normalizeStatus(value?: string | null): string {
    const raw = String(value || STATUS.PENDIENTE).trim().toLowerCase();
    if (['pagado', 'paid', 'aprobado_pagado'].includes(raw)) return STATUS.PAGADO;
    if (['aprobado', 'approved', 'autorizado'].includes(raw)) return STATUS.APROBADO;
    if (['rechazado', 'rejected', 'cancelado'].includes(raw)) return STATUS.RECHAZADO;
    if (['pendiente', 'borrador', 'pendiente_aprobacion', 'draft'].includes(raw)) return STATUS.PENDIENTE;
    // Legacy uppercase UI values
    if (raw === 'pagado' || value === 'PAGADO') return STATUS.PAGADO;
    if (value === 'APROBADO') return STATUS.APROBADO;
    if (value === 'RECHAZADO') return STATUS.RECHAZADO;
    if (value === 'BORRADOR' || value === 'PENDIENTE_APROBACION') return STATUS.PENDIENTE;
    return STATUS.PENDIENTE;
  }

  private normalizeCategory(value?: string | null): string {
    const raw = String(value || 'Servicios').trim();
    const found = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === raw.toLowerCase());
    return found || 'Otro';
  }

  /** OT interna para gastos administrativos (renta, SaaS, servicios). */
  private async ensureAdministrativeActivity(usuarioId: number, empresa?: number | null): Promise<number> {
    const companyId = await resolveRequiredCompanyId(this.prisma, empresa);
    const existing = await this.prisma.activity.findFirst({
      where: { anNumber: ADMIN_EXPENSE_ACTIVITY_AN, deletedAt: null, ...companyWhere(companyId) },
      select: { id: true },
    });
    if (existing) return existing.id;

    const created = await this.prisma.activity.create({
      data: {
        anNumber: ADMIN_EXPENSE_ACTIVITY_AN,
        titulo: 'Gastos administrativos',
        descripcion: 'Contenedor interno para gastos de oficina, renta y servicios (no operación de campo).',
        estatus: ACTIVITY_STATUS.FINALIZADA,
        activityType: 'INTERNAL',
        // Contenedor ya cerrado: igual lleva tiempo y entrega (ninguna actividad sin ellos).
        tiempoEstimadoMin: 5,
        tiempoEstandarMin: 5,
        fechaEntregaEsperada: new Date(),
        fechaMaxima: new Date(),
        creadoPorId: usuarioId,
        responsableId: usuarioId,
        companyId,
      },
      select: { id: true },
    });
    return created.id;
  }

  async create(createExpenseDto: CreateExpenseDto) {
    const companyId = await resolveRequiredCompanyId(this.prisma, (createExpenseDto as any).companyId);
    const expense = await this.prisma.expense.create({
      data: { ...createExpenseDto, companyId } as any,
    });

    this.domainEvents.publishEntityLifecycle('created', {
      entityType: 'EXPENSE',
      entityId: expense.id,
      companyId: expense.companyId ?? companyId,
      userId: createExpenseDto.usuarioId ?? undefined,
      payload: {
        estatusPago: expense.estatusPago,
        montoSolicitado: Number(createExpenseDto.montoSolicitado || 0),
        isAdministrative: Boolean(expense.isAdministrative),
      },
    });

    if (createExpenseDto.usuarioId) {
      this.domainEvents.requestAutoApproval({
        entityType: 'EXPENSE',
        entityId: expense.id,
        userId: createExpenseDto.usuarioId,
        companyId: expense.companyId ?? companyId,
        payload: { amount: Number(createExpenseDto.montoSolicitado || 0) },
      });
      this.domainEvents.publishEntityLifecycle('updated', {
        entityType: 'EXPENSE',
        entityId: expense.id,
        companyId: expense.companyId ?? companyId,
        userId: createExpenseDto.usuarioId,
        payload: {
          submittedForApproval: true,
          estatusPago: expense.estatusPago,
          montoSolicitado: Number(createExpenseDto.montoSolicitado || 0),
        },
      });
    }

    return expense;
  }

  async createAdministrative(dto: {
    usuarioId: number;
    createdById?: number;
    companyId?: number | null;
    concepto: string;
    monto: number;
    categoria?: string;
    esRecurrente?: boolean;
    fecha?: string;
    ticketEvidenciaUrl?: string | null;
    actividadId?: number;
  }) {
    if (!dto.concepto?.trim()) throw new BadRequestException('Concepto requerido');
    if (!dto.monto || Number.isNaN(Number(dto.monto)) || Number(dto.monto) <= 0) {
      throw new BadRequestException('Monto inválido');
    }
    if (!dto.ticketEvidenciaUrl) {
      throw new BadRequestException('Debes adjuntar el comprobante del gasto');
    }

    const actividadId = dto.actividadId ?? (await this.ensureAdministrativeActivity(dto.usuarioId, dto.companyId));
    const categoria = this.normalizeCategory(dto.categoria);
    const fechaGasto = dto.fecha ? new Date(`${dto.fecha}T12:00:00`) : new Date();
    if (Number.isNaN(fechaGasto.getTime())) throw new BadRequestException('Fecha inválida');

    const companyId = await resolveRequiredCompanyId(this.prisma, dto.companyId);

    const expense = await this.prisma.expense.create({
      data: {
        actividadId,
        usuarioId: dto.usuarioId,
        createdById: dto.createdById ?? dto.usuarioId,
        companyId,
        montoSolicitado: new Prisma.Decimal(dto.monto),
        isAdministrative: true,
        concepto: dto.concepto.trim().slice(0, 255),
        categoria,
        esRecurrente: Boolean(dto.esRecurrente),
        fechaGasto,
        fechaSolicitud: fechaGasto,
        ticketEvidenciaUrl: dto.ticketEvidenciaUrl,
        estatusPago: STATUS.PENDIENTE,
        razonGasto: dto.concepto.trim().slice(0, 255),
      },
      include: { usuario: true, actividad: true, createdBy: true },
    });

    this.domainEvents.publishEntityLifecycle('created', {
      entityType: 'EXPENSE',
      entityId: expense.id,
      companyId: expense.companyId ?? companyId,
      userId: dto.usuarioId,
      payload: {
        estatusPago: expense.estatusPago,
        montoSolicitado: Number(dto.monto),
        concepto: expense.concepto,
        isAdministrative: true,
      },
    });

    this.domainEvents.requestAutoApproval({
      entityType: 'EXPENSE',
      entityId: expense.id,
      userId: dto.usuarioId,
      companyId: expense.companyId ?? companyId,
      payload: { amount: Number(dto.monto) },
    });
    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: 'EXPENSE',
      entityId: expense.id,
      companyId: expense.companyId ?? companyId,
      userId: dto.usuarioId,
      payload: {
        submittedForApproval: true,
        estatusPago: expense.estatusPago,
        montoSolicitado: Number(dto.monto),
        concepto: expense.concepto,
      },
    });

    void this.avisos?.notifyExpenseRequested?.(expense, expense.createdBy?.nombre ?? expense.usuario?.nombre).catch(() => undefined);
    return expense;
  }

  async updateAdministrative(
    id: number,
    dto: Partial<{
      concepto: string;
      monto: number;
      categoria: string;
      esRecurrente: boolean;
      fecha: string;
      ticketEvidenciaUrl: string;
    }>,
    companyId?: number | null,
    actorId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, isAdministrative: true, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Gasto');
    if (existing.estatusPago === STATUS.PAGADO) {
      throw new BadRequestException('No se puede editar un gasto ya pagado');
    }

    const data = this.cambiosDelGasto(dto, existing);
    const actualizado = await this.prisma.expense.update({
      where: { id },
      data,
      include: { usuario: true, actividad: true, createdBy: true },
    });
    this.anotarCambio(id, existing, actualizado, actorId, tenantId);
    return actualizado;
  }

  /** Lo que se escribe al corregir un gasto administrativo, ya validado contra el gasto como está guardado. */
  private cambiosDelGasto(
    dto: Parameters<ExpensesService['updateAdministrative']>[1],
    existing: { estatusPago: string | null; montoSolicitado: Prisma.Decimal | null },
  ): Prisma.ExpenseUpdateManyMutationInput {
    const data: Prisma.ExpenseUpdateManyMutationInput = {};
    if (dto.concepto !== undefined) {
      data.concepto = dto.concepto.trim().slice(0, 255);
      data.razonGasto = dto.concepto.trim().slice(0, 255);
    }
    if (dto.categoria !== undefined) data.categoria = this.normalizeCategory(dto.categoria);
    if (dto.esRecurrente !== undefined) data.esRecurrente = Boolean(dto.esRecurrente);
    if (dto.monto !== undefined) {
      if (Number.isNaN(Number(dto.monto)) || Number(dto.monto) <= 0) {
        throw new BadRequestException('Monto inválido');
      }
      // Lo autorizado se autorizó por ese monto: cambiarlo después dejaría pagar otra cifra (FIN-08).
      if (existing.estatusPago !== STATUS.PENDIENTE && Number(dto.monto) !== Number(existing.montoSolicitado)) {
        throw new BadRequestException('El monto de un gasto ya autorizado no se cambia: recházalo y regístralo de nuevo');
      }
      data.montoSolicitado = new Prisma.Decimal(dto.monto);
    }
    if (dto.fecha !== undefined) {
      const fechaGasto = new Date(`${dto.fecha}T12:00:00`);
      if (Number.isNaN(fechaGasto.getTime())) throw new BadRequestException('Fecha inválida');
      data.fechaGasto = fechaGasto;
      data.fechaSolicitud = fechaGasto;
    }
    if (dto.ticketEvidenciaUrl !== undefined) data.ticketEvidenciaUrl = dto.ticketEvidenciaUrl;
    return data;
  }

  /**
   * El gasto es de quien lo registró (`createdById`; al pedirlo uno mismo, es quien lo pide). Que el gasto «se le
   * cargue» a alguien (`usuarioId`) no basta: si lo capturó otra persona, la que lo capturó decide si se corrige o
   * se retira. Igual que en viáticos, donde solo la solicitud propia se cancela.
   */
  private esDeQuienLoPidio(gasto: { createdById: number | null }, actorId?: number | null) {
    const id = Number(actorId);
    if (!Number.isInteger(id) || id <= 0) return false;
    return Number(gasto.createdById) === id;
  }

  /**
   * Lo que el dueño puede corregir o cancelar: su propio gasto, todavía pendiente y sin que nadie lo haya tocado
   * (ningún paso del flujo de aprobación decidió algo). Si no, dice por qué.
   */
  private async gastoPropioSinTocar(id: number, actorId: number | null | undefined, tenantId: number) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, isAdministrative: true, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Gasto');
    if (!this.esDeQuienLoPidio(existing, actorId)) {
      throw new ForbiddenException('Solo quien pidió el gasto lo puede corregir o cancelar');
    }
    if (existing.estatusPago !== STATUS.PENDIENTE) throw new BadRequestException(MENSAJE_YA_REVISADO);
    const decisiones = await this.prisma.workflowApproval.count({
      where: {
        status: { in: ['APPROVED', 'REJECTED'] },
        instance: { entityType: 'EXPENSE', entityId: id, ...companyWhere(tenantId) },
      },
    });
    if (decisiones > 0) throw new BadRequestException(MENSAJE_YA_REVISADO);
    return existing;
  }

  /**
   * El dueño corrige monto, concepto, fecha o comprobante de su gasto mientras siga pendiente y sin tocar. La
   * escritura es una sola operación condicionada a que el gasto siga «Pendiente» (y sin borrar): si contabilidad lo
   * autorizó, rechazó o pagó entre leer y escribir, no se pisa. Y al autorizar se compara contra el monto visto, así
   * que tampoco se autoriza una cifra que el dueño acaba de cambiar.
   */
  async updatePropio(
    id: number,
    dto: Parameters<ExpensesService['updateAdministrative']>[1],
    actorId: number | null | undefined,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.gastoPropioSinTocar(id, actorId, tenantId);
    if (
      dto.ticketEvidenciaUrl !== undefined &&
      dto.ticketEvidenciaUrl !== existing.ticketEvidenciaUrl &&
      !comprobanteDeGastoValido(dto.ticketEvidenciaUrl)
    ) {
      throw new BadRequestException('El comprobante debe ser un archivo subido desde la app o la web.');
    }
    const data = this.cambiosDelGasto(dto, existing);
    const claim = await this.prisma.expense.updateMany({
      where: { id, estatusPago: STATUS.PENDIENTE, deletedAt: null, isAdministrative: true, ...companyWhere(tenantId) },
      data,
    });
    if (claim.count === 0) throw new BadRequestException(MENSAJE_YA_REVISADO);
    const actualizado = await this.prisma.expense.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: { usuario: true, actividad: true, createdBy: true },
    });
    this.anotarCambio(id, existing, actualizado, actorId, tenantId);
    return actualizado;
  }

  /**
   * El dueño retira su gasto mientras siga pendiente y sin tocar. Borrado lógico (`deletedAt`), nunca físico: la fila
   * queda con estado «Cancelado», en el historial del gasto y en la auditoría. Si un flujo de aprobación lo tenía
   * abierto (gastos de más de $5,000), se cierra para que no siga en la bandeja de quien iba a decidir.
   */
  async cancelarPropio(id: number, actorId: number | null | undefined, companyId?: number | null, motivo?: string) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.gastoPropioSinTocar(id, actorId, tenantId);
    // Reclama el cambio condicionado a que siga pendiente: si contabilidad lo autorizó en este instante, esto no pisa.
    const claim = await this.prisma.expense.updateMany({
      where: { id, estatusPago: STATUS.PENDIENTE, deletedAt: null, ...companyWhere(tenantId) },
      data: { estatusPago: STATUS.CANCELADO, deletedAt: new Date() },
    });
    if (claim.count === 0) throw new BadRequestException(GASTO_YA_ACTUALIZADO);
    // El gasto ya quedó cancelado: si cerrar su flujo falla no se deshace, pero queda en el registro del servidor
    // (antes se tragaba el error y la bandeja de quien iba a decidir seguía con un gasto que ya no existe).
    try {
      await this.prisma.workflowApproval.updateMany({
        where: { status: 'PENDING', instance: { entityType: 'EXPENSE', entityId: id, isComplete: false, isCancelled: false, ...companyWhere(tenantId) } },
        data: { status: 'REJECTED', comments: 'Cancelado por quien lo pidió', decidedAt: new Date() },
      });
      await this.prisma.workflowInstance.updateMany({
        where: { entityType: 'EXPENSE', entityId: id, isComplete: false, isCancelled: false, ...companyWhere(tenantId) },
        data: { isComplete: true, isCancelled: true, completedAt: new Date() },
      });
    } catch (error) {
      this.logger.error(
        `Gasto ${id} cancelado, pero no se pudo cerrar su flujo de aprobación: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    this.anotarCambio(id, existing, { ...existing, estatusPago: STATUS.CANCELADO }, actorId, tenantId);
    await this.audit
      .log(
        { entityType: 'Expense', entityId: id, action: 'CANCEL', changes: { motivo: motivo?.trim() || null, por: 'quien lo pidió' } },
        actorId ?? undefined,
      )
      .catch(() => undefined);
    return { ok: true as const, id, estatusPago: STATUS.CANCELADO, cancelado: true as const };
  }

  async approveOrReject(
    id: number,
    action: 'approve' | 'reject',
    note?: string,
    actorId?: number,
    companyId?: number | null,
    /** `porElFlujo`: lo aprueba el flujo de aprobación solo; en el historial queda sin autor. */
    opciones?: { porElFlujo?: boolean; quienAutoriza?: QuienAutoriza },
  ) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, isAdministrative: true, ...companyWhere(companyId ?? null) },
    });
    assertCompanyAccess(existing, companyId, 'Gasto');
    if (existing.estatusPago !== STATUS.PENDIENTE) {
      const autorizada = existing.estatusPago === STATUS.APROBADO || existing.estatusPago === STATUS.PAGADO;
      if (!autorizada && existing.estatusPago !== STATUS.RECHAZADO) {
        throw new BadRequestException('Solo se pueden autorizar gastos pendientes');
      }
      const ultima = await this.prisma.auditLog.findFirst({
        where: { entityType: 'Expense', entityId: id, action: autorizada ? 'APPROVE' : 'REJECT' },
        orderBy: { id: 'desc' },
        select: { user: { select: { id: true, nombre: true } } },
      });
      const avisoDecision = avisoDeDecisionRepetida(action, { autorizada, quien: ultima?.user }, actorId);
      const actual = await this.prisma.expense.findFirst({
        where: { id, ...companyWhere(companyId ?? null) },
        include: { usuario: true, actividad: true, createdBy: true },
      });
      return { ...actual!, avisoDecision };
    }
    // Autorizar a mano (no el flujo): nadie se autoriza a sí mismo y lo grande va a dirección (FIN-08).
    if (action === 'approve' && opciones?.quienAutoriza) {
      const motivo = motivoParaNoAutorizar(existing, opciones.quienAutoriza);
      if (motivo) throw new ForbiddenException(motivo);
    }

    // Reclama el cambio condicionado al estado ya leído: si otra petición se adelantó (dos toques rápidos en
    // «Autorizar»), esta afecta 0 filas y no deja un segundo cambio idéntico en el historial. Igual que en viáticos.
    // También contra el monto que se leyó: si el dueño lo corrigió en este instante, esto no autoriza una cifra que
    // quien decide no vio (la autorización es por ese monto, FIN-08).
    const claimWhere = {
      id,
      estatusPago: existing.estatusPago,
      montoSolicitado: existing.montoSolicitado,
      ...companyWhere(companyId ?? null),
    };
    const include = { usuario: true, actividad: true, createdBy: true } as const;

    if (action === 'reject') {
      const claim = await this.prisma.expense.updateMany({
        where: claimWhere,
        data: {
          estatusPago: STATUS.RECHAZADO,
          razonGasto: note?.trim()
            ? `${existing.concepto || existing.razonGasto || ''} · Rechazo: ${note.trim()}`.slice(0, 500)
            : existing.razonGasto,
        },
      });
      if (claim.count === 0) throw new BadRequestException(GASTO_YA_ACTUALIZADO);
      const updated = await this.prisma.expense.findFirst({ where: { id, ...companyWhere(companyId ?? null) }, include });
      this.anotarCambio(id, existing, updated, actorId, companyId);
      await this.audit
        .log({ entityType: 'Expense', entityId: id, action: 'REJECT', changes: { note } }, actorId)
        .catch(() => undefined);
      this.avisar(updated, 'rejected', actorId, note);
      return updated;
    }

    const claim = await this.prisma.expense.updateMany({
      where: claimWhere,
      data: {
        estatusPago: STATUS.APROBADO,
        contabilidadRef: existing.contabilidadRef || `GAS-${id}-${workDateKey(new Date())}`,
      },
    });
    if (claim.count === 0) throw new BadRequestException(GASTO_YA_ACTUALIZADO);
    const updated = await this.prisma.expense.findFirst({ where: { id, ...companyWhere(companyId ?? null) }, include });
    this.anotarCambio(id, existing, updated, actorId, companyId, opciones);
    await this.audit
      .log({ entityType: 'Expense', entityId: id, action: 'APPROVE' }, actorId)
      .catch(() => undefined);
    this.avisar(updated, 'approved', opciones?.porElFlujo ? null : actorId);
    return updated;
  }

  /**
   * Regresar una decisión (Adam, 20-12-2026). Pagado → Autorizado (solo el dueño; revierte la póliza del pago con su
   * contrapóliza) y Autorizado/Rechazado → Pendiente. Pide motivo y deja el antes y el después en la bitácora.
   */
  async revertirDecision(id: number, actor: QuienRevierte, motivo: string, companyId?: number | null) {
    const texto = String(motivo ?? '').trim();
    if (texto.length < 10) throw new BadRequestException('Escribe el motivo (al menos 10 caracteres).');
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, isAdministrative: true, ...companyWhere(companyId ?? null) },
    });
    assertCompanyAccess(existing, companyId, 'Gasto');
    const no = motivoParaNoRevertir(existing as any, actor);
    if (no) throw new ForbiddenException(no);
    const actorId = Number(actor.id);
    const pagado = existing.estatusPago === STATUS.PAGADO;
    const nuevo = pagado ? STATUS.APROBADO : STATUS.PENDIENTE;

    // Primero se reclama el gasto (serializa contra «pagar» y contra un doble toque); luego la contrapóliza.
    const claim = await this.prisma.expense.updateMany({
      where: { id, estatusPago: existing.estatusPago, deletedAt: null, ...companyWhere(companyId ?? null) },
      data: pagado
        ? {
            estatusPago: nuevo,
            journalEntryId: null,
            contabilidadRef: null,
            comprobantePagoUrl: null,
            fechaPago: null,
            formaPago: null,
            referenciaPago: null,
            pagadoPorId: null,
          }
        : { estatusPago: nuevo, contabilidadRef: null },
    });
    if (claim.count === 0) throw new BadRequestException(GASTO_YA_ACTUALIZADO);
    let reversaId: number | null = null;
    if (pagado && existing.journalEntryId) {
      try {
        reversaId = (await this.accounting.reverseJournalEntry(existing.journalEntryId, actorId, companyId ?? existing.companyId)).id;
      } catch (error) {
        // Sin contrapóliza (periodo cerrado…) el gasto vuelve a como estaba: nada a medias.
        await this.prisma.expense.updateMany({
          where: { id, estatusPago: nuevo, journalEntryId: null },
          data: {
            estatusPago: existing.estatusPago,
            journalEntryId: existing.journalEntryId,
            contabilidadRef: existing.contabilidadRef,
            comprobantePagoUrl: existing.comprobantePagoUrl,
            fechaPago: existing.fechaPago,
            formaPago: existing.formaPago,
            referenciaPago: existing.referenciaPago,
            pagadoPorId: existing.pagadoPorId,
          },
        });
        throw error;
      }
    }
    const updated = await this.prisma.expense.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      include: { usuario: true, actividad: true, createdBy: true },
    });
    this.anotarCambio(id, existing, updated, actorId, companyId);
    await this.prisma.auditLog
      .create({
        data: {
          entityType: 'Expense',
          entityId: id,
          action: pagado ? 'pago_revertido' : 'decision_revertida',
          previousData: JSON.parse(JSON.stringify(existing)),
          changes: { motivo: texto, de: existing.estatusPago, a: nuevo, contrapolizaId: reversaId, despues: JSON.parse(JSON.stringify(updated)) },
          userId: actorId,
          companyId: companyId ?? existing.companyId,
          source: 'correccion',
        },
      })
      .catch((e) => this.logger.error(`Bitácora de la corrección del gasto ${id} sin guardar: ${String(e)}`));
    this.avisar(updated, 'reopened', actorId, texto);
    if (updated && nuevo === STATUS.PENDIENTE) void this.avisos?.notifyExpenseRequested?.(updated as any, updated.usuario?.nombre).catch(() => undefined);
    return updated;
  }

  async markPagado(id: number, actorId?: number, companyId?: number | null, comprobantePagoUrl?: string, datos: DatosDelPago = {}) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, isAdministrative: true, ...companyWhere(companyId ?? null) },
    });
    assertCompanyAccess(existing, companyId, 'Gasto');
    if (existing.estatusPago !== STATUS.APROBADO && existing.estatusPago !== STATUS.PAGADO) {
      throw new BadRequestException('El gasto debe estar aprobado para marcarlo como pagado');
    }

    let journalEntryId = existing.journalEntryId;
    let contabilidadRef = existing.contabilidadRef;
    if (!journalEntryId && actorId) {
      const entry = await this.accounting.postOperationalDisbursement({
        kind: 'expense',
        entityId: id,
        amount: Number(existing.montoSolicitado),
        // El dinero sale el día del pago; sin ese dato (apps anteriores), la fecha del gasto, como siempre.
        date: datos.fechaPago ?? existing.fechaGasto ?? existing.fechaSolicitud,
        description: `Pago gasto administrativo #${id}: ${existing.concepto || existing.razonGasto || 'Gasto'}`,
        userId: actorId,
        // Sin la empresa, la póliza automática fallaba con 403 al contabilizarse
        // y "marcar pagado" reventaba entero.
        companyId: companyId ?? existing.companyId,
      });
      journalEntryId = entry.id;
      contabilidadRef = entry.entryNumber;
    }

    // Reclama el pago condicionado al estado ya leído: si otra petición (un doble toque) se adelantó, esta afecta
    // 0 filas y no deja un segundo «lo pagó» idéntico en el historial.
    const claim = await this.prisma.expense.updateMany({
      where: { id, estatusPago: existing.estatusPago, ...companyWhere(companyId ?? null) },
      data: {
        estatusPago: STATUS.PAGADO,
        journalEntryId: journalEntryId ?? undefined,
        contabilidadRef: contabilidadRef || `GAS-${id}-${workDateKey(new Date())}`,
        ...(comprobantePagoUrl ? { comprobantePagoUrl } : {}),
        // Un segundo toque sobre lo ya pagado no cambia quién lo pagó ni cuándo.
        ...(existing.estatusPago === STATUS.PAGADO
          ? {}
          : {
              fechaPago: new Date(`${datos.fechaPago ?? workDateKey(new Date())}T00:00:00.000Z`),
              formaPago: datos.formaPago ?? null,
              referenciaPago: datos.referenciaPago ?? null,
              pagadoPorId: actorId ?? null,
            }),
      },
    });
    const updated = await this.prisma.expense.findFirst({
      where: { id, ...companyWhere(companyId ?? null) },
      include: { usuario: true, actividad: true, createdBy: true, pagadoPor: PAGADO_POR, journalEntry: true },
    });
    if (claim.count === 0) {
      // La póliza que esta petición acaba de levantar no puede quedar sobre un gasto que no se pagó con ella.
      if (journalEntryId && journalEntryId !== existing.journalEntryId && actorId) {
        await this.accounting
          .reverseJournalEntry(journalEntryId, actorId, companyId ?? existing.companyId)
          .catch((e) => this.logger.error(`Póliza ${journalEntryId} del gasto ${id} sin revertir: ${String(e)}`));
      }
      // Pagar dos veces es lo mismo que pagar una: el que llegó segundo recibe el gasto ya pagado, sin repetir nada.
      if (updated?.estatusPago === STATUS.PAGADO) return updated;
      throw new BadRequestException(GASTO_YA_ACTUALIZADO);
    }
    this.anotarCambio(id, existing, updated, actorId, companyId);
    await this.audit
      .log(
        {
          entityType: 'Expense',
          entityId: id,
          action: 'MARK_PAID',
          changes: { journalEntryId, contabilidadRef },
        },
        actorId,
      )
      .catch(() => undefined);
    if (existing.estatusPago !== STATUS.PAGADO) this.avisar(updated, 'paid', actorId);
    return updated;
  }

  private adminWhere(departmentId?: number, companyId?: number | null) {
    const where: Prisma.ExpenseWhereInput = {
      deletedAt: null,
      isAdministrative: true,
      ...companyWhere(companyId ?? null),
    };
    if (departmentId != null) {
      where.usuario = { departmentId };
    }
    return where;
  }

  async findAllAdministrative(query?: PaginationQueryDto, departmentId?: number, companyId?: number | null) {
    const where = this.adminWhere(departmentId, companyId);
    const include = { usuario: true, actividad: true, createdBy: true, pagadoPor: PAGADO_POR } as const;
    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.expense.findMany({
          where,
          include,
          orderBy: { fechaSolicitud: 'desc' },
          skip: query.skip,
          take: query.take,
        }),
        this.prisma.expense.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }
    return this.prisma.expense.findMany({ where, include, orderBy: { fechaSolicitud: 'desc' } });
  }

  async findAll(query?: PaginationQueryDto, companyId?: number | null) {
    return this.findAllAdministrative(query, undefined, companyId);
  }

  async findByDepartment(departmentId: number, query?: PaginationQueryDto, companyId?: number | null) {
    return this.findAllAdministrative(query, departmentId, companyId);
  }

  async findOne(id: number, companyId?: number | null) {
    const row = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null },
      include: { usuario: true, actividad: true, createdBy: true, pagadoPor: PAGADO_POR },
    });
    assertCompanyAccess(row, companyId, 'Gasto');
    return row;
  }

  /** `actorId`: quién hizo el cambio (queda en el historial del gasto). Sin él, el cambio se anota sin autor. */
  async update(id: number, updateExpenseDto: UpdateExpenseDto, companyId?: number | null, actorId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Gasto');
    // Quién lo pidió, quién lo registró, el estatus y la empresa no se cambian por aquí: con eso se
    // saltaba «nadie autoriza un gasto suyo» (FIN-08).
    const {
      createdById: _c,
      usuarioId: _u,
      estatusPago: _e,
      companyId: _co,
      id: _i,
      ...data
    } = updateExpenseDto as UpdateExpenseDto & Record<string, unknown>;
    if (
      data.montoSolicitado !== undefined &&
      existing.estatusPago !== STATUS.PENDIENTE &&
      Number(data.montoSolicitado) !== Number(existing.montoSolicitado)
    ) {
      throw new BadRequestException('El monto de un gasto ya autorizado no se cambia: recházalo y regístralo de nuevo');
    }
    const actualizado = await this.prisma.expense.update({
      where: { id },
      data: data as Prisma.ExpenseUpdateInput,
    });
    this.anotarCambio(id, existing, actualizado, actorId, tenantId);
    return actualizado;
  }

  async remove(id: number, actorId?: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(existing, tenantId, 'Gasto');
    // Un gasto pagado ya tiene póliza: borrarlo la dejaba huérfana (auditoría 29-11-2026, dinero 4). Se cancela
    // con su contrapartida en Contabilidad, no aquí.
    if (this.normalizeStatus(existing.estatusPago) === STATUS.PAGADO) {
      throw new BadRequestException('Este gasto ya está pagado y tiene póliza: cancélalo desde Contabilidad, no se borra.');
    }
    const updated = await this.prisma.expense.update({
      where: { id },
      data: { deletedAt: new Date(), estatusPago: STATUS.RECHAZADO },
    });
    await this.audit
      .log({ entityType: 'Expense', entityId: id, action: 'DELETE' }, actorId)
      .catch(() => undefined);
    return updated;
  }

  /**
   * Resumen del panel de gastos administrativos.
   *
   * La empresa viaja desde el controlador. Antes no llegaba y `adminWhere` caía en el candado de
   * «sin empresa no hay filas» (`companyId: -1`): el panel y su PDF salían en ceros para todos,
   * aunque la lista de la misma pantalla sí mostraba los gastos.
   */
  async analytics(filters: { from?: string; to?: string }, departmentId?: number, companyId?: number | null) {
    const where = this.adminWhere(departmentId, companyId);
    if (filters.from || filters.to) {
      // Días de la empresa, no del servidor: un gasto capturado a las 19:00 es de ese día.
      where.fechaSolicitud = workDateRange(filters.from, filters.to);
    }

    const rows = await this.prisma.expense.findMany({
      where,
      include: { usuario: true },
      orderBy: { fechaSolicitud: 'desc' },
    });

    const sum = (list: typeof rows) => list.reduce((acc, r) => acc + Number(r.montoSolicitado || 0), 0);
    const byCategoryMap = new Map<string, { name: string; total: number; count: number }>();
    const byPersonMap = new Map<string, { name: string; total: number; count: number }>();

    for (const row of rows) {
      const cat = row.categoria || 'Otro';
      const catEntry = byCategoryMap.get(cat) || { name: cat, total: 0, count: 0 };
      catEntry.total += Number(row.montoSolicitado || 0);
      catEntry.count += 1;
      byCategoryMap.set(cat, catEntry);

      const person = row.usuario?.nombre || `Usuario #${row.usuarioId}`;
      const personEntry = byPersonMap.get(person) || { name: person, total: 0, count: 0 };
      personEntry.total += Number(row.montoSolicitado || 0);
      personEntry.count += 1;
      byPersonMap.set(person, personEntry);
    }

    const pendientes = rows.filter((r) => r.estatusPago === STATUS.PENDIENTE);
    const aprobados = rows.filter((r) => r.estatusPago === STATUS.APROBADO);
    const pagados = rows.filter((r) => r.estatusPago === STATUS.PAGADO);

    return {
      periodLabel:
        filters.from || filters.to
          ? `${filters.from || 'inicio'} – ${filters.to || 'hoy'}`
          : 'todos los registros',
      totalSolicitado: sum(rows),
      totalAprobado: sum([...aprobados, ...pagados]),
      totalPagado: sum(pagados),
      count: rows.length,
      pendientes: pendientes.length,
      byCategory: [...byCategoryMap.values()].sort((a, b) => b.total - a.total),
      byPerson: [...byPersonMap.values()].sort((a, b) => b.total - a.total),
      rows: rows.slice(0, 200).map((r) => ({
        id: r.id,
        // El día en que se hizo el gasto, en la hora de la empresa: un gasto de las 7 de la tarde
        // no es del día siguiente (el corte en UTC lo ponía ahí).
        fecha: diaDe(r.fechaGasto || r.fechaSolicitud),
        concepto: r.concepto || r.razonGasto || '—',
        categoria: r.categoria || '—',
        solicitante: r.usuario?.nombre || `Usuario #${r.usuarioId}`,
        monto: Number(r.montoSolicitado || 0),
        estatus: r.estatusPago,
        recurrente: r.esRecurrente,
      })),
    };
  }

  async reportPdf(
    filters: { from?: string; to?: string },
    preparedBy?: string | null,
    departmentId?: number,
    companyId?: number | null,
  ) {
    const analytics = await this.analytics(filters, departmentId, companyId);
    return generateExpensesReportPdf({
      title: 'Control de gastos administrativos',
      periodLabel: pdfPeriodo(filters.from, filters.to),
      generatedAt: pdfFechaHora(new Date()),
      preparedBy: preparedBy || null,
      currency: 'MXN',
      totalSolicitado: analytics.totalSolicitado,
      totalAprobado: analytics.totalAprobado,
      totalPagado: analytics.totalPagado,
      byCategory: analytics.byCategory,
      byPerson: analytics.byPerson,
      rows: analytics.rows.map((r) => ({ ...r, fecha: pdfPeriodo(r.fecha, r.fecha, '—') })),
    });
  }

  /** Aprobación vía workflow — idempotente si ya no está pendiente. */
  async onWorkflowApproved(id: number, companyId: number, actorId?: number) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, isAdministrative: true, ...companyWhere(companyId) },
    });
    if (!existing || existing.estatusPago !== STATUS.PENDIENTE) return;
    try {
      // Si el flujo aprobó solo (paso con condición automática), `actorId` es quien pidió el gasto, no quien lo aprobó.
      const porElFlujo = await aprobadoPorElFlujoSolo(this.prisma, { entityType: 'EXPENSE', entityId: id, companyId });
      await this.approveOrReject(id, 'approve', undefined, actorId, companyId, { porElFlujo });
    } catch {
      // concurrent update — ignorar
    }
  }

  /** Rechazo vía workflow de aprobación — idempotente si ya no está pendiente. */
  async onWorkflowRejected(id: number, companyId: number, actorId?: number, note?: string) {
    const existing = await this.prisma.expense.findFirst({
      where: { id, deletedAt: null, isAdministrative: true, ...companyWhere(companyId) },
    });
    if (!existing || existing.estatusPago !== STATUS.PENDIENTE) return;
    try {
      await this.approveOrReject(
        id,
        'reject',
        note?.trim() || 'Rechazado en flujo de aprobación',
        actorId,
        companyId,
      );
    } catch {
      // concurrent update — ignorar
    }
  }
}
