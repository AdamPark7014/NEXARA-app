import { avisoDeDecisionRepetida } from '../common/decision-ya-tomada.js';
import { Injectable, BadRequestException, ForbiddenException, NotFoundException, Optional } from '@nestjs/common';
import { isCeoEquivalentEmail } from '../common/platform-accounts.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '@prisma/client';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { WarehouseService } from '../warehouse/warehouse.service.js';
import { AccountingService } from '../accounting/accounting.service.js';
import { AuditService } from '../audit/audit.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId, resolveRequiredCompanyId } from '../common/tenant/tenant-scope.js';
import { FolioService } from '../common/folio/folio.service.js';
import { ApprovalThresholdService } from '../workflow/approval-thresholds.service.js';
import { assertRefsBelongToCompany } from '../common/tenant/assert-refs.js';
import { EmpaqueInvalidoError, convertirCaptura, type Empaque } from '../warehouse/empaque.js';
import { generatePurchaseOrderPdf, type PurchaseOrderPdfPayload } from './purchase-order-pdf.js';
import { generateGoodsReceiptPdf, type GoodsReceiptPdfPayload } from './goods-receipt-pdf.js';
import { pedidoPropio } from './pedido-compra.js';
import { ESTADOS_POR_RECIBIR, leerRecepcion, ordenPorRecibir, recepcionReciente, DIAS_DE_RECIBIDAS, revisarPartidas } from './por-recibir.js';
import { workDateColumn, workDateKey } from '../common/time/workday.js';

@Injectable()
export class ProcurementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    private readonly domainEvents: DomainEventBusService,
    private readonly warehouse: WarehouseService,
    private readonly accounting: AccountingService,
    private readonly audit: AuditService,
    private readonly folio: FolioService,
    // Topes de aprobación por monto (política de empresa). Opcional: sin tope configurado no se exige nada.
    @Optional() private readonly aprobacionPorMonto?: ApprovalThresholdService,
  ) {}

  /**
   * Presentaciones de varios productos de un jalón: la orden de compra trae muchas
   * partidas y una consulta por partida eran N viajes a la base por orden.
   */
  private async empaquesDeProductos(
    productIds: Array<number | undefined>,
    companyId: number,
  ): Promise<Map<number, Empaque[]>> {
    const ids = [...new Set(productIds.filter((id): id is number => typeof id === 'number'))];
    const mapa = new Map<number, Empaque[]>();
    if (!ids.length) return mapa;

    const filas = await this.prisma.productPackaging.findMany({
      where: { productId: { in: ids }, ...companyWhere(companyId) },
      select: { id: true, productId: true, nombre: true, piezasPorUnidad: true, esDefaultCompra: true },
      orderBy: [{ esDefaultCompra: 'desc' }, { piezasPorUnidad: 'desc' }],
    });
    for (const fila of filas) {
      const lista = mapa.get(fila.productId) ?? [];
      lista.push({
        id: fila.id,
        nombre: fila.nombre,
        piezasPorUnidad: Number(fila.piezasPorUnidad),
        esDefaultCompra: fila.esDefaultCompra,
      });
      mapa.set(fila.productId, lista);
    }
    return mapa;
  }

  // ── Purchase Requisitions ─────────────────────────────────────────
  private generateReqNumber(companyId: number): Promise<string> {
    return this.folio.next('PURCHASE_REQUISITION', companyId);
  }

  async createRequisition(
    dto: {
      title: string;
      description?: string;
      priority?: string;
      requiredDate?: string;
      departmentId?: number;
      items: Array<{
        productId?: number;
        description: string;
        quantity: number;
        estimatedCost?: number;
        notes?: string;
      }>;
    },
    userId: number,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    if (dto.departmentId) {
      const dept = await this.prisma.department.findFirst({
        where: { id: dto.departmentId, ...companyWhere(tenantId) },
        select: { id: true },
      });
      if (!dept) throw new BadRequestException('Departamento inválido para esta empresa');
    }
    const reqNumber = await this.generateReqNumber(tenantId);
    const created = await this.prisma.purchaseRequisition.create({
      data: {
        reqNumber,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        priority: dto.priority || 'NORMAL',
        // Nace pedida: nadie la «envía» después. Como borrador no salía en el Inicio ni tenía botón de aprobar.
        status: 'SUBMITTED',
        requiredDate: dto.requiredDate ? new Date(dto.requiredDate) : null,
        departmentId: dto.departmentId ?? null,
        requestedById: userId,
        companyId: tenantId,
        items: {
          create: dto.items.map((i) => ({
            productId: i.productId ?? null,
            description: i.description.trim(),
            quantity: new Prisma.Decimal(i.quantity),
            estimatedCost: i.estimatedCost ? new Prisma.Decimal(i.estimatedCost) : null,
            notes: i.notes?.trim() || null,
          })),
        },
      },
      include: { items: true, requestedBy: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
    void this.notificationHierarchy
      .notifyPurchaseRequisitionCreated(userId, created.id, created.reqNumber, created.title)
      .catch(() => undefined);
    return created;
  }

  async listRequisitions(
    filters?: { status?: string; departmentId?: number },
    query?: PaginationQueryDto,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };
    if (filters?.status) where.status = filters.status;
    if (filters?.departmentId) where.departmentId = filters.departmentId;
    const include = {
      items: true,
      requestedBy: { select: { id: true, nombre: true, avatarUrl: true } },
      approvedBy: { select: { id: true, nombre: true, avatarUrl: true } },
    };
    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.purchaseRequisition.findMany({
          where,
          include,
          orderBy: { createdAt: 'desc' },
          skip: query.skip,
          take: query.take,
        }),
        this.prisma.purchaseRequisition.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }
    return this.prisma.purchaseRequisition.findMany({
      where,
      include,
      orderBy: { createdAt: 'desc' },
    });
  }

  private readonly incluirPedido = {
    items: { orderBy: { id: 'asc' as const } },
    approvedBy: { select: { nombre: true } },
  };

  /** Lo que ha pedido una persona, lo más nuevo primero. */
  async misPedidos(userId: number, companyId?: number | null) {
    const filas = await this.prisma.purchaseRequisition.findMany({
      where: { requestedById: userId, ...companyWhere(requireCompanyId(companyId)) },
      include: this.incluirPedido,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return filas.map(pedidoPropio);
  }

  async miPedido(id: number, userId: number, companyId?: number | null) {
    const fila = await this.prisma.purchaseRequisition.findFirst({
      where: { id, requestedById: userId, ...companyWhere(requireCompanyId(companyId)) },
      include: this.incluirPedido,
    });
    if (!fila) throw new NotFoundException('No encontramos ese pedido entre los tuyos');
    return pedidoPropio(fila);
  }

  async cancelarMiPedido(id: number, userId: number, companyId?: number | null) {
    await this.miPedido(id, userId, companyId);
    // Condicionado al estado: si la aprobaron mientras tanto, no se pisa la decisión.
    const { count } = await this.prisma.purchaseRequisition.updateMany({
      where: { id, requestedById: userId, status: { in: ['DRAFT', 'SUBMITTED'] }, ...companyWhere(requireCompanyId(companyId)) },
      data: { status: 'CANCELLED' },
    });
    if (!count) throw new BadRequestException('Ese pedido ya se decidió: no se puede cancelar');
    return this.miPedido(id, userId, companyId);
  }

  async getRequisition(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const req = await this.prisma.purchaseRequisition.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        items: { include: { product: true } },
        requestedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        approvedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        department: true,
      },
    });
    assertCompanyAccess(req, tenantId, 'Requisición');
    return req;
  }

  /** Dirección (CEO o súper admin): la única que puede aprobar lo que ella misma pidió o creó. */
  private async esDireccionCompras(userId: number): Promise<boolean> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { roleKey: true, email: true } });
    return u?.roleKey === 'ceo' || u?.roleKey === 'super_admin' || isCeoEquivalentEmail(u?.email);
  }

  async approveRequisition(id: number, userId: number, companyId?: number | null): Promise<any> {
    const before = await this.getRequisition(id, companyId);
    // Quien pide la requisición no la aprueba (auditoría 19-12).
    if (Number(before.requestedById) === Number(userId) && !(await this.esDireccionCompras(userId))) {
      throw new ForbiddenException('No puedes aprobar tu propia requisición: la aprueba alguien de más rango.');
    }
    const avisoDecision = await this.requisicionYaDecidida('approve', before, userId);
    if (avisoDecision) return { ...before, avisoDecision };
    // Solo si sigue como se leyó: si otra persona decidió en este instante, se contesta lo que ella dejó.
    const { count } = await this.prisma.purchaseRequisition.updateMany({
      where: { id, status: before.status },
      data: { status: 'APPROVED', approvedById: userId, approvedAt: new Date() },
    });
    if (!count) return this.approveRequisition(id, userId, companyId);
    const updated = await this.prisma.purchaseRequisition.findUniqueOrThrow({ where: { id } });
    void this.notificationHierarchy
      .notifyPurchaseRequisitionApproved(userId, before.requestedById, id, before.reqNumber, before.title)
      .catch(() => undefined);
    return updated;
  }

  /** Una requisición ya decidida no se decide otra vez: con orden de compra hecha, volvería a «Aprobada» y se pediría dos veces. */
  private async requisicionYaDecidida(pide: 'approve' | 'reject', r: { status?: string; approvedById?: number | null }, actorId: number) {
    if (r.status === 'CANCELLED') throw new BadRequestException('Esta requisición ya fue cancelada.');
    if (!['APPROVED', 'ORDERED', 'REJECTED'].includes(String(r.status))) return null;
    return avisoDeDecisionRepetida(pide, { autorizada: r.status !== 'REJECTED', quien: await this.quienDecidioCompra(r.approvedById) }, actorId, 'a');
  }

  private async quienDecidioCompra(id: number | null | undefined) {
    return id ? this.prisma.user.findUnique({ where: { id }, select: { id: true, nombre: true } }) : null;
  }

  async rejectRequisition(id: number, userId: number, reason: string, companyId?: number | null): Promise<any> {
    const before = await this.getRequisition(id, companyId);
    const avisoDecision = await this.requisicionYaDecidida('reject', before, userId);
    if (avisoDecision) return { ...before, avisoDecision };
    const { count } = await this.prisma.purchaseRequisition.updateMany({
      where: { id, status: before.status },
      data: {
        status: 'REJECTED',
        approvedById: userId,
        approvedAt: new Date(),
        rejectionReason: reason.trim(),
      },
    });
    if (!count) return this.rejectRequisition(id, userId, reason, companyId);
    const updated = await this.prisma.purchaseRequisition.findUniqueOrThrow({ where: { id } });
    void this.notificationHierarchy
      .notifyPurchaseRequisitionRejected(
        userId,
        before.requestedById,
        id,
        before.reqNumber,
        before.title,
        reason.trim(),
      )
      .catch(() => undefined);
    return updated;
  }

  // ── Purchase Orders ───────────────────────────────────────────────
  private generatePONumber(companyId: number): Promise<string> {
    return this.folio.next('PURCHASE_ORDER', companyId);
  }

  async listSuppliers(companyId?: number | null) {
    const cid = await resolveRequiredCompanyId(this.prisma, companyId);
    return this.prisma.supplier.findMany({
      where: { isActive: true, companyId: cid },
      select: { id: true, name: true, description: true, apiUrl: true, rfc: true },
      orderBy: { name: 'asc' },
    });
  }

  async createSupplier(
    dto: { name: string; description?: string; apiUrl?: string; rfc?: string },
    companyId?: number | null,
  ) {
    const name = dto.name?.trim();
    if (!name) throw new BadRequestException('Nombre de proveedor requerido');
    const cid = await resolveRequiredCompanyId(this.prisma, companyId);
    return this.prisma.supplier.upsert({
      where: { companyId_name: { companyId: cid, name } },
      update: {
        description: dto.description?.trim() || undefined,
        apiUrl: dto.apiUrl?.trim() || undefined,
        // Ausente no toca el RFC; vacío lo borra (uno mal capturado no tenía cómo quitarse).
        rfc: dto.rfc === undefined ? undefined : dto.rfc.trim().toUpperCase() || null,
        isActive: true,
      },
      create: {
        name,
        description: dto.description?.trim() || null,
        apiUrl: dto.apiUrl?.trim() || null,
        rfc: dto.rfc?.trim().toUpperCase() || null,
        companyId: cid,
      },
      select: { id: true, name: true, description: true, apiUrl: true, rfc: true },
    });
  }

  async createPurchaseOrder(dto: {
    supplierId?: number;
    supplierName?: string;
    requisitionId?: number;
    orderDate: string;
    expectedDate?: string;
    currency?: string;
    paymentTerms?: string;
    shippingAddress?: string;
    notes?: string;
    companyId?: number | null;
    items: Array<{
      productId?: number;
      description: string;
      quantity: number;
      unitPrice: number;
      taxRate?: number;
      /**
       * Norma de empaque: se pide en cajas y se guarda en piezas. `unitPrice` sigue
       * siendo el precio de la **unidad base**, para no descuadrar recepciones ni
       * facturas; lo que cambia es la cantidad.
       */
      packagingId?: number;
      unidadCaptura?: string;
      cantidadCapturada?: number;
    }>;
  }, userId: number) {
    if (!dto.supplierId && !dto.supplierName) {
      throw new BadRequestException('Se requiere supplierId o supplierName');
    }
    if (!Array.isArray(dto.items) || !dto.items.length) {
      throw new BadRequestException('Agrega al menos un artículo a la orden de compra');
    }
    for (const i of dto.items) {
      const nombre = i.description?.trim();
      if (!nombre) throw new BadRequestException('Cada artículo de la orden necesita su descripción');
      // Pedido en cajas: la cantidad la da la presentación y la revisa `convertirCaptura`.
      if (i.cantidadCapturada == null && !(Number(i.quantity) > 0)) throw new BadRequestException(`${nombre}: escribe cuántas piezas se piden`);
      if (!Number.isFinite(Number(i.unitPrice)) || Number(i.unitPrice) < 0) throw new BadRequestException(`${nombre}: el precio no es válido`);
    }
    const companyId = await resolveRequiredCompanyId(this.prisma, dto.companyId);
    let supplierId = dto.supplierId;
    if (!supplierId && dto.supplierName) {
      const supplier = await this.prisma.supplier.upsert({
        where: {
          companyId_name: {
            companyId,
            name: dto.supplierName.trim(),
          },
        },
        update: {},
        create: { name: dto.supplierName.trim(), companyId },
      });
      supplierId = supplier.id;
    }

    // Cuando llega `supplierId` en lugar de `supplierName` no pasa por el
    // upsert de arriba, así que nadie comprobaba que ese proveedor —ni la
    // requisición, ni los productos de las partidas— fueran de esta empresa.
    await assertRefsBelongToCompany(companyId, [
      { modelo: this.prisma.supplier, ids: [supplierId], etiqueta: 'Proveedor' },
      {
        modelo: this.prisma.purchaseRequisition,
        ids: [dto.requisitionId],
        etiqueta: 'Requisición',
      },
      { modelo: this.prisma.product, ids: dto.items.map((i) => i.productId), etiqueta: 'Producto' },
    ]);

    const poNumber = await this.generatePONumber(companyId);

    // Quien compra teclea «3 cajas»; la partida queda en piezas y conserva lo tecleado.
    const empaquesPorProducto = await this.empaquesDeProductos(
      dto.items.map((i) => i.productId),
      companyId,
    );
    const items = dto.items.map((i) => {
      let captura;
      try {
        captura = convertirCaptura(
          {
            packagingId: i.packagingId,
            unidadCaptura: i.unidadCaptura,
            cantidadCapturada: i.cantidadCapturada,
            quantity: i.quantity,
          },
          i.productId ? (empaquesPorProducto.get(i.productId) ?? []) : [],
        );
      } catch (err) {
        if (err instanceof EmpaqueInvalidoError) {
          throw new BadRequestException(`${i.description.trim()}: ${err.message}`);
        }
        throw err;
      }
      return {
        ...i,
        ...captura,
        total: captura.quantity * i.unitPrice * (1 + (i.taxRate || 0) / 100),
      };
    });
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const taxAmount = items.reduce((s, i) => s + i.quantity * i.unitPrice * ((i.taxRate || 0) / 100), 0);

    const created = await this.prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId: supplierId!,
        requisitionId: dto.requisitionId ?? null,
        orderDate: new Date(dto.orderDate),
        expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
        subtotal: new Prisma.Decimal(subtotal),
        taxAmount: new Prisma.Decimal(taxAmount),
        totalAmount: new Prisma.Decimal(subtotal + taxAmount),
        currency: dto.currency || 'MXN',
        paymentTerms: dto.paymentTerms?.trim() || null,
        shippingAddress: dto.shippingAddress?.trim() || null,
        notes: dto.notes?.trim() || null,
        createdById: userId,
        companyId,
        items: {
          create: items.map((i) => ({
            productId: i.productId ?? null,
            description: i.description.trim(),
            quantity: new Prisma.Decimal(i.quantity),
            unidadCaptura: i.unidadCaptura,
            factorConversion:
              i.factorConversion != null ? new Prisma.Decimal(i.factorConversion) : null,
            cantidadCapturada:
              i.cantidadCapturada != null ? new Prisma.Decimal(i.cantidadCapturada) : null,
            unitPrice: new Prisma.Decimal(i.unitPrice),
            taxRate: new Prisma.Decimal(i.taxRate || 0),
            total: new Prisma.Decimal(i.total),
          })),
        },
      },
      include: { items: true, supplier: true },
    });
    const supplierName = created.supplier?.name?.trim() || 'Proveedor';
    void this.notificationHierarchy
      .notifyPurchaseOrderCreated(userId, created.id, created.poNumber, supplierName)
      .catch(() => undefined);

    // Workflow: toda OC > $0 requiere validación de Compras + autorización
    // de Dirección Administrativa. El servicio es idempotente.
    this.domainEvents.requestAutoApproval({
      entityType: 'PURCHASE_ORDER',
      entityId: created.id,
      userId,
      companyId: created.companyId ?? companyId,
      payload: {
        amount: subtotal + taxAmount,
        totalAmount: subtotal + taxAmount,
        supplierId,
        supplierName,
        poNumber: created.poNumber,
      },
    });
    return created;
  }

  async listPurchaseOrders(
    filters?: { status?: string; supplierId?: number; companyId?: number | null },
    query?: PaginationQueryDto,
  ) {
    const where: any = { ...companyWhere(filters?.companyId ?? null) };
    if (filters?.status) where.status = filters.status;
    if (filters?.supplierId) where.supplierId = filters.supplierId;
    const include = { items: true, supplier: true, createdBy: { select: { id: true, nombre: true, avatarUrl: true } } };
    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma.purchaseOrder.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: query.skip, take: query.take }),
        this.prisma.purchaseOrder.count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }
    return this.prisma.purchaseOrder.findMany({ where, include, orderBy: { createdAt: 'desc' } });
  }

  async getPurchaseOrder(id: number, companyId?: number | null) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        items: { include: { product: true } },
        supplier: true,
        receipts: { include: { items: true } },
        createdBy: { select: { id: true, nombre: true, avatarUrl: true } },
        approvedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        requisition: { select: { id: true, reqNumber: true } },
        company: true,
      },
    });
    assertCompanyAccess(po, companyId, 'Orden de compra');
    return po!;
  }

  async getPurchaseOrderPdfBuffer(id: number, companyId?: number | null) {
    const po = await this.getPurchaseOrder(id, companyId);
    const company = po.company;
    const payload: PurchaseOrderPdfPayload = {
      poNumber: po.poNumber,
      status: po.status,
      orderDate: po.orderDate.toISOString().slice(0, 10),
      expectedDate: po.expectedDate ? po.expectedDate.toISOString().slice(0, 10) : null,
      currency: po.currency || 'MXN',
      paymentTerms: po.paymentTerms,
      shippingAddress: po.shippingAddress,
      notes: po.notes,
      subtotal: Number(po.subtotal),
      taxAmount: Number(po.taxAmount),
      totalAmount: Number(po.totalAmount),
      company: {
        legalName: company?.legalName || 'NEXARA',
        tradeName: company?.tradeName,
        rfc: company?.rfc,
        fiscalAddress: company?.fiscalAddress,
        fiscalPostalCode: company?.fiscalPostalCode,
        contactEmail: company?.contactEmail,
        contactPhone: company?.contactPhone,
        websiteUrl: company?.websiteUrl,
      },
      vendor: {
        name: po.supplier?.name || 'Proveedor',
        rfc: po.supplier?.rfc,
        creditoDias: po.supplier?.creditoDias ?? null,
        leadTimeDias: po.supplier?.leadTimeDias ?? null,
        esMayorista: po.supplier?.esMayorista ?? null,
      },
      createdByName: po.createdBy?.nombre ?? null,
      approvedByName: po.approvedBy?.nombre ?? null,
      // La autorización es un instante: su día es el de la empresa (a las 19:00 no es «mañana»).
      approvedAt: po.approvedAt ? workDateKey(po.approvedAt) : null,
      requisitionNumber: po.requisition?.reqNumber ?? null,
      items: (po.items ?? []).map((item) => ({
        description: item.description,
        sku: item.product?.sku ?? null,
        unit: item.product?.unitName || item.product?.satUnitKey || 'PZA',
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        taxRate: Number(item.taxRate || 0),
        lineTotal: Number(item.total),
      })),
    };
    return { pdf: await generatePurchaseOrderPdf(payload), poNumber: po.poNumber };
  }

  async approvePurchaseOrder(id: number, userId: number, companyId?: number | null): Promise<any> {
    const po = await this.getPurchaseOrder(id, companyId);
    if (po.status === 'CANCELLED') throw new BadRequestException('Esta orden ya fue cancelada: no se puede aprobar.');
    // Quien arma la orden de compra no la confirma (auditoría 19-12).
    if (po.createdById != null && Number(po.createdById) === Number(userId) && !(await this.esDireccionCompras(userId))) {
      throw new ForbiddenException('No puedes aprobar una orden de compra que tú creaste: la aprueba alguien de más rango.');
    }
    // Ya confirmada o recibida: aprobarla otra vez la regresaría a «Confirmada» y borraría lo recibido de su estado.
    if (['CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'INVOICED'].includes(po.status)) {
      const quien = await this.quienDecidioCompra(po.approvedById);
      return { ...po, avisoDecision: avisoDeDecisionRepetida('approve', { autorizada: true, quien }, userId, 'a') };
    }
    await this.aprobacionPorMonto?.exigir({
      tipo: 'PURCHASE_ORDER',
      entityId: id,
      monto: Number(po.totalAmount),
      actorId: userId,
      companyId: po.companyId,
    });
    const { count } = await this.prisma.purchaseOrder.updateMany({
      where: { id, status: po.status },
      data: { status: 'CONFIRMED', approvedById: userId, approvedAt: new Date() },
    });
    if (!count) return this.approvePurchaseOrder(id, userId, companyId);
    const updated = await this.prisma.purchaseOrder.findUniqueOrThrow({ where: { id } });
    void this.notificationHierarchy
      .notifyPurchaseOrderApproved(userId, po.createdById ?? null, id, po.poNumber)
      .catch(() => undefined);
    return updated;
  }

  /** «Rechazar» una orden por aprobar: queda cancelada, con el motivo en sus notas, y se le avisa a quien la hizo. */
  async rejectPurchaseOrder(id: number, userId: number, reason: string | undefined, companyId?: number | null) {
    const motivo = (reason ?? '').trim();
    if (motivo.length < 5) throw new BadRequestException('Escribe el motivo del rechazo (mínimo 5 letras).');
    const po = await this.getPurchaseOrder(id, companyId);
    if (po.status === 'CANCELLED' && /(^|\n)Rechazada: /.test(po.notes ?? '')) {
      return { ...po, avisoDecision: avisoDeDecisionRepetida('reject', { autorizada: false }, userId, 'a') };
    }
    if (po.status !== 'DRAFT') throw new BadRequestException('Esta orden ya se decidió: solo se rechaza una que está por aprobar.');
    const nota = `Rechazada: ${motivo}`;
    const notes = po.notes?.trim() ? `${po.notes.trim()}\n${nota}` : nota;
    const { count } = await this.prisma.purchaseOrder.updateMany({
      where: { id, companyId: po.companyId, status: 'DRAFT' },
      data: { status: 'CANCELLED', notes },
    });
    if (!count) throw new BadRequestException('Alguien más ya decidió esta orden.');
    void this.notificationHierarchy.notifyPurchaseOrderRejected(userId, po.createdById ?? null, id, po.poNumber, motivo).catch(() => undefined);
    return { ...po, status: 'CANCELLED' as const, notes };
  }

  // ── Goods Receipts ────────────────────────────────────────────────
  private generateReceiptNumber(companyId: number): Promise<string> {
    return this.folio.next('GOODS_RECEIPT', companyId);
  }

  async createGoodsReceipt(dto: {
    purchaseOrderId: number;
    warehouseId?: number;
    receiptDate: string;
    notes?: string;
    createApInvoice?: boolean;
    freightCost?: number;
    insuranceCost?: number;
    customsCost?: number;
    otherLandedCost?: number;
    items: Array<{ purchaseOrderItemId: number; quantityReceived: number; quantityRejected?: number; lotNumber?: string; notes?: string }>;
  }, userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id: dto.purchaseOrderId, ...companyWhere(tenantId) },
      include: {
        items: { include: { product: { select: { id: true, itemType: true } } } },
      },
    });
    if (!po || po.deletedAt) throw new NotFoundException('Orden de compra no encontrada');
    if (!['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new BadRequestException('Solo se pueden recibir OC confirmadas o parcialmente recibidas');
    }
    const partidas = revisarPartidas(dto.items, po.items);

    let warehouseId = dto.warehouseId ? Number(dto.warehouseId) : null;
    if (warehouseId) {
      const wh = await this.prisma.warehouse.findFirst({
        where: { id: warehouseId, isActive: true, ...companyWhere(tenantId) },
      });
      if (!wh) throw new BadRequestException('Almacén inválido');
    } else {
      const fallback = await this.prisma.warehouse.findFirst({
        where: { isActive: true, ...companyWhere(tenantId) },
        orderBy: { id: 'asc' },
      });
      warehouseId = fallback?.id ?? null;
    }

    // Landed cost: prorratea flete/seguro/aranceles/otros por valor recibido (solo líneas PRODUCT).
    const freightCost = Number(dto.freightCost) > 0 ? Number(dto.freightCost) : 0;
    const insuranceCost = Number(dto.insuranceCost) > 0 ? Number(dto.insuranceCost) : 0;
    const customsCost = Number(dto.customsCost) > 0 ? Number(dto.customsCost) : 0;
    const otherLandedCost = Number(dto.otherLandedCost) > 0 ? Number(dto.otherLandedCost) : 0;
    const totalLandedCost = freightCost + insuranceCost + customsCost + otherLandedCost;

    const lineValueByPoItemId = new Map<number, number>();
    let totalReceivedValue = 0;
    for (const i of partidas) {
      const qty = Number(i.quantityReceived) || 0;
      if (qty <= 0) continue;
      const poItem = po.items.find((p) => p.id === i.purchaseOrderItemId);
      const itemType = poItem?.product?.itemType || (poItem?.productId ? 'PRODUCT' : 'SERVICE');
      if (!poItem?.productId || itemType !== 'PRODUCT') continue;
      const value = qty * (Number(poItem.unitPrice) || 0);
      lineValueByPoItemId.set(i.purchaseOrderItemId, value);
      totalReceivedValue += value;
    }
    const landedCostByPoItemId = new Map<number, number>();
    const perUnitExtraByPoItemId = new Map<number, number>();
    if (totalLandedCost > 0 && totalReceivedValue > 0) {
      for (const [poItemId, value] of lineValueByPoItemId) {
        const share = (value / totalReceivedValue) * totalLandedCost;
        landedCostByPoItemId.set(poItemId, share);
        const qty = Number(partidas.find((i) => i.purchaseOrderItemId === poItemId)!.quantityReceived) || 0;
        if (qty > 0) perUnitExtraByPoItemId.set(poItemId, share / qty);
      }
    }

    const receiptNumber = await this.generateReceiptNumber(tenantId);
    // Primero se aparta lo que falta, con la condición en la misma escritura: dos toques seguidos (o dos personas a la
    // vez) recibían la orden dos veces, con existencias y cuenta por pagar dobles.
    const receipt = await this.prisma.$transaction(async (tx) => {
      for (const item of partidas) {
        const linea = po.items.find((p) => p.id === item.purchaseOrderItemId)!;
        const cantidad = new Prisma.Decimal(item.quantityReceived);
        const apartada = await tx.purchaseOrderItem.updateMany({
          where: { id: linea.id, purchaseOrderId: po.id, receivedQty: { lte: new Prisma.Decimal(linea.quantity).minus(cantidad) } },
          data: { receivedQty: { increment: cantidad } },
        });
        if (apartada.count === 0) {
          throw new BadRequestException(`Alguien acaba de recibir «${linea.description}». Vuelve a abrir la orden para ver lo que falta.`);
        }
      }
      return tx.goodsReceipt.create({
        data: {
          receiptNumber,
          purchaseOrderId: dto.purchaseOrderId,
          warehouseId,
          receiptDate: new Date(dto.receiptDate),
          notes: dto.notes?.trim() || null,
          receivedById: userId,
          companyId: tenantId,
          freightCost: new Prisma.Decimal(freightCost),
          insuranceCost: new Prisma.Decimal(insuranceCost),
          customsCost: new Prisma.Decimal(customsCost),
          otherLandedCost: new Prisma.Decimal(otherLandedCost),
          items: {
            create: partidas.map((i) => ({
              purchaseOrderItemId: i.purchaseOrderItemId,
              quantityReceived: new Prisma.Decimal(i.quantityReceived),
              quantityRejected: new Prisma.Decimal(i.quantityRejected || 0),
              lotNumber: i.lotNumber?.trim() || null,
              notes: i.notes?.trim() || null,
              landedCostAllocated: new Prisma.Decimal(landedCostByPoItemId.get(i.purchaseOrderItemId) ?? 0),
            })),
          },
        },
        include: { items: true },
      });
    });

    // Stock movements for PRODUCT lines with productId
    if (warehouseId) {
      for (const item of partidas) {
        const qty = Number(item.quantityReceived) || 0;
        if (qty <= 0) continue;
        const poItem = po.items.find((i) => i.id === item.purchaseOrderItemId);
        if (!poItem?.productId) continue;
        const itemType = poItem.product?.itemType || 'PRODUCT';
        if (itemType !== 'PRODUCT') continue;

        const landedPerUnit = perUnitExtraByPoItemId.get(item.purchaseOrderItemId) ?? 0;
        const effectiveUnitCost = (Number(poItem.unitPrice) || 0) + landedPerUnit;

        await this.warehouse.createStockMovement(
          {
            type: 'RECEIPT',
            productId: poItem.productId,
            toWarehouseId: warehouseId,
            quantity: qty,
            unitCost: effectiveUnitCost,
            purchaseOrderId: dto.purchaseOrderId,
            reference: receipt.receiptNumber,
            notes: landedPerUnit > 0
              ? `GR ${receipt.receiptNumber} (incluye landed cost $${landedPerUnit.toFixed(4)}/u)`
              : `GR ${receipt.receiptNumber}`,
          },
          userId,
          tenantId,
        );
      }
    }

    // Check if all items fully received → update PO status
    const poAfter = await this.prisma.purchaseOrder.findUnique({
      where: { id: dto.purchaseOrderId },
      include: { items: true },
    });
    if (poAfter) {
      const allReceived = poAfter.items.every((i) => Number(i.receivedQty) >= Number(i.quantity));
      const someReceived = poAfter.items.some((i) => Number(i.receivedQty) > 0);
      await this.prisma.purchaseOrder.update({
        where: { id: dto.purchaseOrderId },
        data: { status: allReceived ? 'RECEIVED' : someReceived ? 'PARTIALLY_RECEIVED' : undefined },
      });
    }

    let journalEntry = null as Awaited<ReturnType<AccountingService['postPurchaseReceiptAccrual']>> | null;
    let apInvoice = null as Awaited<ReturnType<AccountingService['createInvoiceFromGoodsReceipt']>> | null;
    try {
      journalEntry = await this.accounting.postPurchaseReceiptAccrual({
        goodsReceiptId: receipt.id,
        userId,
        companyId: tenantId,
      });
    } catch (err) {
      // No bloquear recepción operativa si falla contabilidad; queda auditable
      await this.audit
        .log(
          {
            entityType: 'GoodsReceipt',
            entityId: receipt.id,
            action: 'JOURNAL_FAILED',
            changes: { error: err instanceof Error ? err.message : String(err) },
          },
          userId,
        )
        .catch(() => undefined);
    }

    if (dto.createApInvoice !== false) {
      try {
        apInvoice = await this.accounting.createInvoiceFromGoodsReceipt(receipt.id, userId, tenantId);
      } catch (err) {
        await this.audit
          .log(
            {
              entityType: 'GoodsReceipt',
              entityId: receipt.id,
              action: 'AP_INVOICE_FAILED',
              changes: { error: err instanceof Error ? err.message : String(err) },
            },
            userId,
          )
          .catch(() => undefined);
      }
    }

    void this.notificationHierarchy
      .notifyGoodsReceiptPosted(
        userId,
        receipt.id,
        receipt.receiptNumber,
        po.poNumber,
        dto.purchaseOrderId,
        po.createdById ?? null,
      )
      .catch(() => undefined);

    await this.audit
      .log(
        {
          entityType: 'GoodsReceipt',
          entityId: receipt.id,
          action: 'CREATE',
          changes: {
            warehouseId,
            journalEntryId: journalEntry?.id ?? null,
            invoiceId: apInvoice?.id ?? null,
          },
        },
        userId,
      )
      .catch(() => undefined);

    return {
      ...receipt,
      warehouseId,
      journalEntryId: journalEntry?.id ?? null,
      journalEntry,
      apInvoice,
    };
  }

  /** Órdenes aprobadas que esperan mercancía, para quien mueve el almacén. Sin precios. */
  async ordenesPorRecibir(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const [ordenes, almacenes, recibidas] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: { ...companyWhere(tenantId), deletedAt: null, status: { in: [...ESTADOS_POR_RECIBIR] } },
        select: {
          id: true,
          poNumber: true,
          status: true,
          expectedDate: true,
          supplier: { select: { name: true } },
          items: {
            select: { id: true, productId: true, description: true, quantity: true, receivedQty: true, product: { select: { sku: true, unitName: true } } },
            orderBy: { id: 'asc' },
          },
        },
        orderBy: [{ expectedDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
        take: 200,
      }),
      this.prisma.warehouse.findMany({
        where: { ...companyWhere(tenantId), isActive: true },
        select: { id: true, name: true },
        orderBy: { id: 'asc' },
      }),
      this.prisma.goodsReceipt.findMany({
        where: { ...companyWhere(tenantId), createdAt: { gte: new Date(Date.now() - DIAS_DE_RECIBIDAS * 86_400_000) } },
        select: {
          id: true,
          receiptNumber: true,
          createdAt: true,
          receivedBy: { select: { nombre: true } },
          purchaseOrder: { select: { poNumber: true, supplier: { select: { name: true } } } },
          items: { select: { quantityReceived: true, purchaseOrderItem: { select: { description: true } } }, orderBy: { id: 'asc' } },
        },
        orderBy: { id: 'desc' },
        take: 20,
      }),
    ]);
    const hoy = workDateKey(new Date());
    return {
      ordenes: ordenes.map((o) => ordenPorRecibir(o, hoy)).filter((o) => o.partidas.length > 0),
      almacenes: almacenes.map((a) => ({ id: a.id, nombre: a.name })),
      recibidas: recibidas.map(recepcionReciente),
    };
  }

  async recibirEnAlmacen(id: number, body: unknown, userId: number, companyId?: number | null) {
    const { partidas, almacenId, nota } = leerRecepcion(body);
    const r = await this.createGoodsReceipt(
      { purchaseOrderId: id, warehouseId: almacenId, receiptDate: workDateKey(new Date()), notes: nota, items: partidas },
      userId,
      companyId,
    );
    const orden = await this.prisma.purchaseOrder.findUnique({ where: { id }, select: { poNumber: true, status: true } });
    return { id: r.id, folio: r.receiptNumber, orden: orden?.poNumber ?? null, completa: orden?.status === 'RECEIVED' };
  }

  async listGoodsReceipts(purchaseOrderId?: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };
    if (purchaseOrderId) where.purchaseOrderId = purchaseOrderId;
    return this.prisma.goodsReceipt.findMany({
      where,
      include: {
        items: {
          include: {
            purchaseOrderItem: {
              select: {
                id: true,
                description: true,
                unitPrice: true,
                product: { select: { id: true, sku: true, name: true } },
              },
            },
          },
        },
        warehouse: { select: { id: true, code: true, name: true } },
        purchaseOrder: {
          select: {
            id: true,
            poNumber: true,
            supplier: { select: { id: true, name: true } },
          },
        },
        receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getGoodsReceipt(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        items: {
          include: {
            purchaseOrderItem: {
              select: {
                id: true,
                description: true,
                unitPrice: true,
                product: { select: { id: true, sku: true, name: true } },
              },
            },
          },
        },
        warehouse: { select: { id: true, code: true, name: true } },
        purchaseOrder: {
          select: {
            id: true,
            poNumber: true,
            supplier: { select: { id: true, name: true } },
          },
        },
        receivedBy: { select: { id: true, nombre: true, avatarUrl: true } },
        company: {
          select: {
            id: true,
            legalName: true,
            tradeName: true,
          },
        },
      },
    });
    if (!receipt) throw new NotFoundException('Recepción no encontrada');
    return receipt;
  }

  async getGoodsReceiptPdfBuffer(id: number, companyId?: number | null) {
    const receipt = await this.getGoodsReceipt(id, companyId);
    const payload: GoodsReceiptPdfPayload = {
      receiptNumber: receipt.receiptNumber,
      receiptDate: receipt.receiptDate.toISOString().slice(0, 10),
      notes: receipt.notes,
      companyName: receipt.company?.tradeName || receipt.company?.legalName || 'NEXARA',
      warehouseName: receipt.warehouse?.name ?? null,
      warehouseCode: receipt.warehouse?.code ?? null,
      poNumber: receipt.purchaseOrder?.poNumber ?? null,
      supplierName: receipt.purchaseOrder?.supplier?.name ?? null,
      receivedByName: receipt.receivedBy?.nombre ?? null,
      freightCost: Number(receipt.freightCost || 0),
      insuranceCost: Number(receipt.insuranceCost || 0),
      customsCost: Number(receipt.customsCost || 0),
      otherLandedCost: Number(receipt.otherLandedCost || 0),
      items: (receipt.items ?? []).map((item) => ({
        sku: item.purchaseOrderItem?.product?.sku ?? null,
        description:
          item.purchaseOrderItem?.description ||
          item.purchaseOrderItem?.product?.name ||
          `Partida #${item.purchaseOrderItemId}`,
        quantityReceived: Number(item.quantityReceived),
        quantityRejected: Number(item.quantityRejected || 0),
        lotNumber: item.lotNumber,
        unitPrice: item.purchaseOrderItem?.unitPrice != null ? Number(item.purchaseOrderItem.unitPrice) : null,
        landedCostAllocated: Number(item.landedCostAllocated || 0),
      })),
    };
    return {
      pdf: await generateGoodsReceiptPdf(payload),
      receiptNumber: receipt.receiptNumber,
    };
  }

  // ── Supplier Evaluations ──────────────────────────────────────────
  async createSupplierEvaluation(dto: {
    supplierId: number;
    evaluationDate: string;
    qualityScore: number;
    deliveryScore: number;
    priceScore: number;
    serviceScore: number;
    notes?: string;
  }, userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: dto.supplierId, ...companyWhere(tenantId) },
    });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    const overallScore = (dto.qualityScore + dto.deliveryScore + dto.priceScore + dto.serviceScore) / 4;
    return this.prisma.supplierEvaluation.create({
      data: {
        supplierId: dto.supplierId,
        evaluationDate: new Date(dto.evaluationDate),
        qualityScore: dto.qualityScore,
        deliveryScore: dto.deliveryScore,
        priceScore: dto.priceScore,
        serviceScore: dto.serviceScore,
        overallScore: new Prisma.Decimal(overallScore),
        notes: dto.notes?.trim() || null,
        evaluatedById: userId,
        companyId: tenantId,
      },
      include: { supplier: true },
    });
  }

  async listSupplierEvaluations(supplierId?: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { ...companyWhere(tenantId) };
    if (supplierId) where.supplierId = supplierId;
    return this.prisma.supplierEvaluation.findMany({
      where,
      include: { supplier: true, evaluatedBy: { select: { id: true, nombre: true, avatarUrl: true } } },
      orderBy: { evaluationDate: 'desc' },
    });
  }

  // ── Procurement Dashboard ─────────────────────────────────────────
  async getProcurementDashboard(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const scope = companyWhere(tenantId);
    const [
      pendingReqs,
      activePOs,
      overdueDeliveries,
      totalSpend,
      topSuppliers,
    ] = await Promise.all([
      this.prisma.purchaseRequisition.count({ where: { status: 'SUBMITTED', ...scope } }),
      this.prisma.purchaseOrder.count({ where: { status: { in: ['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED'] }, ...scope } }),
      this.prisma.purchaseOrder.count({
        // La entrega estimada es un día de calendario: se atrasa cuando ese día termina.
        where: { status: { in: ['CONFIRMED', 'PARTIALLY_RECEIVED'] }, expectedDate: { lt: workDateColumn(new Date()) }, ...scope },
      }),
      this.prisma.purchaseOrder.aggregate({
        where: { status: { notIn: ['CANCELLED'] }, ...scope },
        _sum: { totalAmount: true },
      }),
      this.prisma.supplierEvaluation.groupBy({
        by: ['supplierId'],
        where: { ...scope },
        _avg: { overallScore: true },
        _count: true,
        orderBy: { _avg: { overallScore: 'desc' } },
        take: 5,
      }),
    ]);

    return {
      pendingRequisitions: pendingReqs,
      activePurchaseOrders: activePOs,
      overdueDeliveries,
      totalSpend: Number(totalSpend._sum.totalAmount || 0),
      topSupplierIds: topSuppliers.map((s) => ({
        supplierId: s.supplierId,
        avgScore: Number(s._avg.overallScore || 0),
        evaluationCount: s._count,
      })),
    };
  }

  async getProcurementDashboardForPdf(fromDate?: string, toDate?: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const scope = companyWhere(tenantId);
    const from = fromDate ? new Date(fromDate) : new Date(Date.now() - 30 * 86_400_000);
    const to = toDate ? new Date(toDate) : new Date();

    const [
      pendingReqs,
      activePOs,
      overdueDeliveries,
      totalSpend,
      topSuppliers,
      requisitions,
      orders,
    ] = await Promise.all([
      this.prisma.purchaseRequisition.count({
        where: { status: 'SUBMITTED', createdAt: { gte: from, lte: to }, ...scope },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          status: { in: ['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED'] },
          orderDate: { gte: from, lte: to },
          ...scope,
        },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          status: { in: ['CONFIRMED', 'PARTIALLY_RECEIVED'] },
          expectedDate: { lt: workDateColumn(new Date()), gte: from, lte: to },
          ...scope,
        },
      }),
      this.prisma.purchaseOrder.aggregate({
        where: {
          status: { notIn: ['CANCELLED'] },
          orderDate: { gte: from, lte: to },
          ...scope,
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.supplierEvaluation.groupBy({
        by: ['supplierId'],
        where: { createdAt: { gte: from, lte: to }, ...scope },
        _avg: { overallScore: true },
        _count: true,
        orderBy: { _avg: { overallScore: 'desc' } },
        take: 5,
      }),
      this.prisma.purchaseRequisition.findMany({
        where: { createdAt: { gte: from, lte: to }, ...scope },
        select: {
          id: true,
          title: true,
          description: true,
          priority: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.purchaseOrder.findMany({
        where: { orderDate: { gte: from, lte: to }, ...scope },
        select: {
          id: true,
          poNumber: true,
          orderDate: true,
          expectedDate: true,
          totalAmount: true,
          status: true,
          supplier: { select: { name: true } },
        },
        orderBy: { orderDate: 'desc' },
        take: 50,
      }),
    ]);

    const topSuppliersWithNames = await Promise.all(
      topSuppliers.map(async (s) => {
        const supplier = await this.prisma.supplier.findFirst({
          where: { id: s.supplierId, ...scope },
          select: { name: true },
        });
        return {
          supplierName: supplier?.name || `Proveedor #${s.supplierId}`,
          evaluationCount: s._count,
          avgScore: Number(s._avg.overallScore || 0),
        };
      })
    );

    return {
      fromDate,
      toDate,
      pendingRequisitions: pendingReqs,
      activePurchaseOrders: activePOs,
      overdueDeliveries,
      totalSpend: Number(totalSpend._sum.totalAmount || 0),
      topSuppliers: topSuppliersWithNames,
      requisitions: requisitions.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description || '',
        priority: r.priority || 'NORMAL',
        status: r.status || 'SUBMITTED',
        createdAt: r.createdAt,
      })),
      orders: orders.map((o) => ({
        id: o.id,
        supplierName: o.supplier?.name || 'N/A',
        orderDate: o.orderDate,
        expectedDate: o.expectedDate,
        totalAmount: Number(o.totalAmount || 0),
        status: o.status || 'DRAFT',
      })),
    };
  }

  // ── RFQ multi-proveedor ─────────────────────────────────────────────
  private generateRfqNumber(companyId: number): Promise<string> {
    return this.folio.next('PURCHASE_RFQ', companyId);
  }

  /**
   * Crea una RFQ hacia N proveedores a partir de una requisición: una línea
   * por (producto de la requisición × proveedor), lista para capturar precio
   * y comparar. Adjudicar reutiliza createPurchaseOrder — no duplica el flujo.
   */
  async createRfq(
    dto: { requisitionId: number; supplierIds: number[]; dueDate?: string; notes?: string },
    userId: number,
    companyId?: number | null,
  ) {
    if (!dto.supplierIds?.length) {
      throw new BadRequestException('Selecciona al menos un proveedor para cotizar');
    }
    const requisition = await this.prisma.purchaseRequisition.findUnique({
      where: { id: dto.requisitionId },
      include: { items: true },
    });
    if (!requisition) throw new NotFoundException('Requisición no encontrada');
    if (!requisition.items.length) {
      throw new BadRequestException('La requisición no tiene artículos para cotizar');
    }

    const cid = await resolveRequiredCompanyId(this.prisma, companyId);
    const rfqNumber = await this.generateRfqNumber(cid);

    return this.prisma.purchaseRFQ.create({
      data: {
        rfqNumber,
        requisitionId: dto.requisitionId,
        status: 'SENT',
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        notes: dto.notes?.trim() || null,
        companyId: cid,
        createdById: userId,
        lines: {
          create: dto.supplierIds.flatMap((supplierId) =>
            requisition.items.map((item) => ({
              supplierId,
              productId: item.productId,
              description: item.description,
              quantity: item.quantity,
            })),
          ),
        },
      },
      include: {
        requisition: { select: { id: true, reqNumber: true, title: true } },
        lines: { include: { supplier: { select: { id: true, name: true } }, product: { select: { id: true, name: true, sku: true } } } },
      },
    });
  }

  async listRfqs(filters?: { requisitionId?: number; status?: string; companyId?: number | null }) {
    const where: any = { ...companyWhere(filters?.companyId ?? null) };
    if (filters?.requisitionId) where.requisitionId = filters.requisitionId;
    if (filters?.status) where.status = filters.status;
    return this.prisma.purchaseRFQ.findMany({
      where,
      include: {
        requisition: { select: { id: true, reqNumber: true, title: true } },
        _count: { select: { lines: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getRfq(id: number, companyId?: number | null) {
    const rfq = await this.prisma.purchaseRFQ.findUnique({
      where: { id },
      include: {
        requisition: { select: { id: true, reqNumber: true, title: true } },
        lines: { include: { supplier: { select: { id: true, name: true } }, product: { select: { id: true, name: true, sku: true } } } },
        awardedPurchaseOrder: { select: { id: true, poNumber: true } },
      },
    });
    if (!rfq) throw new NotFoundException('RFQ no encontrada');
    assertCompanyAccess(rfq, companyId ?? null, 'RFQ');
    return rfq;
  }

  /** Captura o actualiza la cotización de un proveedor para una línea de la RFQ. */
  async submitRfqQuote(
    rfqId: number,
    lineId: number,
    dto: { unitPrice: number; leadTimeDays?: number; notes?: string },
    companyId?: number | null,
  ) {
    const rfq = await this.prisma.purchaseRFQ.findFirst({
      where: { id: rfqId, ...companyWhere(companyId ?? null) },
    });
    if (!rfq) throw new NotFoundException('RFQ no encontrada');
    assertCompanyAccess(rfq, companyId ?? null, 'RFQ');

    const line = await this.prisma.purchaseRFQLine.findFirst({ where: { id: lineId, rfqId } });
    if (!line) throw new NotFoundException('Línea de RFQ no encontrada');
    if (!Number.isFinite(dto.unitPrice) || dto.unitPrice < 0) {
      throw new BadRequestException('Precio unitario inválido');
    }

    await this.prisma.purchaseRFQLine.update({
      where: { id: lineId },
      data: {
        unitPrice: new Prisma.Decimal(dto.unitPrice),
        leadTimeDays: dto.leadTimeDays ?? null,
        // La web guarda solo precio y días: sin esto borraba la nota que se escribió desde el teléfono.
        ...(dto.notes === undefined ? {} : { notes: dto.notes?.trim() || null }),
        quotedAt: new Date(),
      },
    });

    if (rfq.status === 'DRAFT' || rfq.status === 'SENT') {
      await this.prisma.purchaseRFQ.update({ where: { id: rfqId }, data: { status: 'QUOTED' } });
    }

    return this.getRfq(rfqId, companyId);
  }

  /** Comparación lado a lado: total cotizado y cobertura de líneas por proveedor. */
  async compareRfq(rfqId: number, companyId?: number | null) {
    const rfq = await this.getRfq(rfqId, companyId);
    const bySupplier = new Map<number, { supplierId: number; supplierName: string; lines: typeof rfq.lines; totalPrice: number; maxLeadTimeDays: number; quotedLines: number; totalLines: number }>();

    for (const line of rfq.lines) {
      const key = line.supplierId;
      if (!bySupplier.has(key)) {
        bySupplier.set(key, {
          supplierId: key,
          supplierName: line.supplier?.name ?? `Proveedor #${key}`,
          lines: [],
          totalPrice: 0,
          maxLeadTimeDays: 0,
          quotedLines: 0,
          totalLines: 0,
        });
      }
      const entry = bySupplier.get(key)!;
      entry.lines.push(line);
      entry.totalLines += 1;
      if (line.unitPrice != null) {
        entry.quotedLines += 1;
        entry.totalPrice += Number(line.unitPrice) * Number(line.quantity);
        entry.maxLeadTimeDays = Math.max(entry.maxLeadTimeDays, line.leadTimeDays ?? 0);
      }
    }

    const suppliers = [...bySupplier.values()].sort((a, b) => {
      const aComplete = a.quotedLines === a.totalLines;
      const bComplete = b.quotedLines === b.totalLines;
      if (aComplete !== bComplete) return aComplete ? -1 : 1;
      return a.totalPrice - b.totalPrice;
    });

    const bestPriceSupplierId = suppliers.find((s) => s.quotedLines === s.totalLines)?.supplierId ?? null;
    // Sin días capturados no se sabe cuándo entrega: antes contaba como «hoy» y ganaba.
    const bestLeadTimeSupplierId = [...suppliers]
      .filter((s) => s.quotedLines === s.totalLines && s.lines.every((l) => l.leadTimeDays != null))
      .sort((a, b) => a.maxLeadTimeDays - b.maxLeadTimeDays)[0]?.supplierId ?? null;

    return { rfq, suppliers, bestPriceSupplierId, bestLeadTimeSupplierId };
  }

  /** Adjudica la RFQ a un proveedor: genera la PurchaseOrder con las líneas cotizadas de ese proveedor. */
  async awardRfq(rfqId: number, supplierId: number, userId: number, companyId?: number | null) {
    const rfq = await this.getRfq(rfqId, companyId);
    if (rfq.status === 'AWARDED') throw new BadRequestException('La RFQ ya fue adjudicada');
    if (rfq.status === 'CANCELLED') throw new BadRequestException('La RFQ está cancelada');

    const lines = rfq.lines.filter((l) => l.supplierId === supplierId);
    if (!lines.length) throw new BadRequestException('El proveedor no tiene líneas en esta RFQ');
    const missing = lines.filter((l) => l.unitPrice == null);
    if (missing.length) {
      throw new BadRequestException(`${missing.length === 1 ? 'Falta 1 precio' : `Faltan ${missing.length} precios`} por capturar para este proveedor antes de adjudicar`);
    }

    const po = await this.createPurchaseOrder(
      {
        supplierId,
        requisitionId: rfq.requisitionId,
        orderDate: workDateKey(new Date()),
        companyId,
        notes: `Adjudicado desde RFQ ${rfq.rfqNumber}`,
        items: lines.map((l) => ({
          productId: l.productId ?? undefined,
          description: l.description,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
        })),
      },
      userId,
    );

    await this.prisma.purchaseRFQ.update({
      where: { id: rfqId },
      data: { status: 'AWARDED', awardedPurchaseOrderId: po.id },
    });

    return po;
  }

  async cancelRfq(rfqId: number, companyId?: number | null) {
    const rfq = await this.prisma.purchaseRFQ.findFirst({
      where: { id: rfqId, ...companyWhere(companyId ?? null) },
    });
    if (!rfq) throw new NotFoundException('RFQ no encontrada');
    assertCompanyAccess(rfq, companyId ?? null, 'RFQ');
    if (rfq.status === 'AWARDED') throw new BadRequestException('No se puede cancelar una RFQ ya adjudicada');
    return this.prisma.purchaseRFQ.update({ where: { id: rfqId }, data: { status: 'CANCELLED' } });
  }

  /** Aprobación de OC en workflow — confirma borradores pendientes. */
  async onPurchaseOrderWorkflowApproved(id: number, companyId: number, actorId?: number) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, status: 'DRAFT', ...companyWhere(companyId) },
    });
    if (!po) return;

    await this.prisma.purchaseOrder.updateMany({
      where: { id, status: 'DRAFT' },
      data: { status: 'CONFIRMED', approvedById: actorId ?? null, approvedAt: new Date() },
    });
  }

  /** Rechazo de OC en workflow — cancela borradores pendientes de aprobación. */
  async onPurchaseOrderWorkflowRejected(
    id: number,
    companyId: number,
    actorId?: number,
    reason?: string,
  ) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, ...companyWhere(companyId) },
    });
    if (!po || po.status !== 'DRAFT') return;

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    this.domainEvents.publishEntityLifecycle('updated', {
      entityType: 'PURCHASE_ORDER',
      entityId: id,
      companyId,
      userId: actorId,
      payload: {
        status: 'CANCELLED',
        poNumber: po.poNumber,
        reason: reason?.trim() || null,
      },
    });
  }
}
