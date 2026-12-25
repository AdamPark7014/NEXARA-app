import { Injectable, BadRequestException, ConflictException, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '@prisma/client';
import { NotificationHierarchyService } from '../notifications/notification-hierarchy.service.js';
import { AccountingService } from '../accounting/accounting.service.js';
import { assertCompanyAccess, companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { FolioService } from '../common/folio/folio.service.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import {
  generateStockMovementSlipPdf,
  generateStockMovementsPdf,
  stockMovementTypeLabel,
  type StockMovementPdfRow,
} from './stock-movement-pdf.js';
import { pdfPeriodo } from '../common/pdf/nexara-pdf-theme.js';
import { ultimosDiasLaborales, workDateKey, workDateRange } from '../common/time/workday.js';
import { EmpaqueInvalidoError, convertirCaptura, type Empaque } from './empaque.js';
import {
  TIPOS_QUE_RECIBEN_LA_PIEZA,
  TIPOS_QUE_SACAN_LA_PIEZA,
  avisoSeriesDentro,
  avisoSeriesFuera,
  normalizarFotosMovimiento,
  normalizarSeries,
  seriesQueSiguenFuera,
  seriesQueYaEstanDentro,
  sumarEvidencia,
  validarSeriesContraCantidad,
} from './evidencia-salida.js';
import { clasificarCodigo, variantesDeBusqueda } from './codigo-barras.js';
import { contarEs } from '../common/contar-es.js';

const COGS_MOVEMENT_TYPES = new Set(['DISPATCH', 'SCRAP', 'PRODUCTION_OUT']);

/** El número de lote es único por empresa: que el choque se entienda. */
function loteRepetido(e: unknown): never {
  if ((e as { code?: string })?.code === 'P2002') throw new ConflictException('Ya hay un lote con ese número');
  throw e;
}

@Injectable()
export class WarehouseService {
  private readonly logger = new Logger(WarehouseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationHierarchy: NotificationHierarchyService,
    private readonly accounting: AccountingService,
    private readonly folio: FolioService,
    private readonly domainEvents: DomainEventBusService,
  ) {}

  // ── Warehouses ────────────────────────────────────────────────────
  async createWarehouse(dto: {
    code: string;
    name: string;
    address?: string;
    city?: string;
    state?: string;
    managerId?: number;
    companyId?: number | null;
  }) {
    const companyId =
      dto.companyId ??
      (
        await this.prisma.companyProfile.findFirst({
          where: { isPrimary: true, isActive: true },
          select: { id: true },
        })
      )?.id;
    if (companyId == null) throw new BadRequestException('Empresa requerida para crear almacén');
    if (!dto.name?.trim()) throw new BadRequestException('Escribe el nombre del almacén');
    if (!dto.code?.trim()) throw new BadRequestException('Escribe la clave del almacén, por ejemplo ALM-01');
    return this.prisma.warehouse.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        address: dto.address?.trim() || null,
        city: dto.city?.trim() || null,
        state: dto.state?.trim() || null,
        managerId: dto.managerId ?? null,
        companyId,
      },
      include: { manager: { select: { id: true, nombre: true, avatarUrl: true } } },
    });
  }

  async listWarehouses(companyId?: number | null) {
    return this.prisma.warehouse.findMany({
      where: { isActive: true, ...companyWhere(companyId ?? null) },
      include: { manager: { select: { id: true, nombre: true, avatarUrl: true } }, _count: { select: { locations: true, stockLevels: true } } },
      orderBy: { code: 'asc' },
    });
  }

  async getWarehouse(id: number, companyId?: number | null) {
    const wh = await this.prisma.warehouse.findUnique({
      where: { id },
      include: { manager: { select: { id: true, nombre: true, avatarUrl: true } }, locations: true },
    });
    assertCompanyAccess(wh, companyId, 'Almacén');
    return wh!;
  }

  async updateWarehouse(
    id: number,
    dto: Partial<{ code: string; name: string; address: string; city: string; state: string; managerId: number; isActive: boolean }>,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const wh = await this.prisma.warehouse.findFirst({
      where: { id, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(wh, tenantId, 'Almacén');
    return this.prisma.warehouse.update({ where: { id }, data: dto as any });
  }

  // ── Locations ─────────────────────────────────────────────────────
  async createLocation(
    warehouseId: number,
    dto: { code: string; name: string; aisle?: string; rack?: string; shelf?: string; bin?: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(wh, tenantId, 'Almacén');
    return this.prisma.warehouseLocation.create({
      data: {
        warehouseId,
        code: dto.code.trim(),
        name: dto.name.trim(),
        aisle: dto.aisle?.trim() || null,
        rack: dto.rack?.trim() || null,
        shelf: dto.shelf?.trim() || null,
        bin: dto.bin?.trim() || null,
        companyId: wh!.companyId,
      },
    });
  }

  async listLocations(warehouseId: number) {
    return this.prisma.warehouseLocation.findMany({
      where: { warehouseId },
      orderBy: { code: 'asc' },
    });
  }

  // ── Stock Levels ──────────────────────────────────────────────────
  async getStockLevels(filters?: {
    warehouseId?: number;
    productId?: number;
    belowReorder?: boolean;
    companyId?: number | null;
  }) {
    const tenantId = requireCompanyId(filters?.companyId);
    const where: any = { warehouse: companyWhere(tenantId) };
    if (filters?.warehouseId) where.warehouseId = filters.warehouseId;
    if (filters?.productId) where.productId = filters.productId;
    if (filters?.belowReorder) {
      // Filter in JS since Prisma can't compare two columns directly
    }

    const levels = await this.prisma.stockLevel.findMany({
      where,
      // Foto, categoría, unidad y precio de lista: la tabla de existencias los muestra y el
      // valor del inventario sale del costo promedio de cada existencia (`unitCost`).
      include: {
        product: {
          select: {
            id: true,
            name: true,
            sku: true,
            category: true,
            price: true,
            imageUrl: true,
            unitName: true,
            // Tipo y empaques: la web dice «3 botes + 40 pz» sin pedirlos uno por uno.
            tipoArticulo: true,
            packagings: { select: { nombre: true, piezasPorUnidad: true, esDefaultCompra: true } },
          },
        },
        warehouse: { select: { id: true, code: true, name: true, companyId: true } },
        location: true,
      },
      orderBy: { product: { name: 'asc' } },
    });

    if (filters?.belowReorder) {
      return levels.filter((l) => Number(l.quantity) <= Number(l.reorderPoint));
    }
    return levels;
  }

  async getStockLevel(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const sl = await this.prisma.stockLevel.findFirst({
      where: { id, warehouse: companyWhere(tenantId) },
      include: { product: true, warehouse: true, location: true, lotStocks: { include: { lot: true } } },
    });
    if (!sl) throw new NotFoundException('Stock no encontrado');
    assertCompanyAccess(sl.warehouse, tenantId, 'Stock');
    return sl;
  }

  async updateStockConfig(
    id: number,
    dto: { reorderPoint?: number; minStock?: number; maxStock?: number; valuationMethod?: string },
    companyId?: number | null,
  ) {
    await this.getStockLevel(id, companyId);
    for (const [key, value] of Object.entries({ reorderPoint: dto.reorderPoint, minStock: dto.minStock, maxStock: dto.maxStock })) {
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
        throw new BadRequestException(`${key} debe ser un número mayor o igual a cero`);
      }
    }
    return this.prisma.stockLevel.update({
      where: { id },
      data: {
        reorderPoint: dto.reorderPoint !== undefined ? new Prisma.Decimal(dto.reorderPoint) : undefined,
        minStock: dto.minStock !== undefined ? new Prisma.Decimal(dto.minStock) : undefined,
        maxStock: dto.maxStock !== undefined ? new Prisma.Decimal(dto.maxStock) : undefined,
        valuationMethod: dto.valuationMethod as any,
      },
    });
  }

  // ── Norma de empaque ──────────────────────────────────────────────
  /**
   * Presentaciones del producto («Caja» = 100 piezas). Devuelve vacío si el producto no
   * es de esta empresa: sin presentaciones la captura cae al flujo de unidad base y el
   * movimiento falla más abajo por producto inválido, no por empaque.
   */
  private async empaquesDeProducto(productId: number, tenantId: number): Promise<Empaque[]> {
    const filas = await this.prisma.productPackaging.findMany({
      where: { productId, ...companyWhere(tenantId) },
      select: {
        id: true,
        nombre: true,
        piezasPorUnidad: true,
        esDefaultCompra: true,
        codigoBarras: true,
      },
      orderBy: [{ esDefaultCompra: 'desc' }, { piezasPorUnidad: 'desc' }],
    });
    return filas.map((f) => ({
      id: f.id,
      nombre: f.nombre,
      piezasPorUnidad: Number(f.piezasPorUnidad),
      esDefaultCompra: f.esDefaultCompra,
      codigoBarras: f.codigoBarras,
    }));
  }

  async listPackagings(productId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.productPackaging.findMany({
      where: { productId, ...companyWhere(tenantId) },
      orderBy: [{ esDefaultCompra: 'desc' }, { piezasPorUnidad: 'desc' }],
    });
  }

  /** Existencia por almacén de un producto, para enseñarla junto al hallazgo del lector. */
  private async existenciasDeProducto(productId: number, tenantId: number) {
    const niveles = await this.prisma.stockLevel.findMany({
      where: { productId, warehouse: companyWhere(tenantId) },
      select: {
        quantity: true,
        reservedQty: true,
        warehouse: { select: { id: true, name: true } },
      },
    });
    const porAlmacen = new Map<
      number,
      { warehouseId: number; almacen: string; cantidad: number; reservado: number }
    >();
    for (const nivel of niveles ?? []) {
      if (!nivel.warehouse) continue;
      const fila = porAlmacen.get(nivel.warehouse.id) ?? {
        warehouseId: nivel.warehouse.id,
        almacen: nivel.warehouse.name,
        cantidad: 0,
        reservado: 0,
      };
      fila.cantidad += Number(nivel.quantity ?? 0);
      fila.reservado += Number(nivel.reservedQty ?? 0);
      porAlmacen.set(nivel.warehouse.id, fila);
    }
    return [...porAlmacen.values()].sort((a, b) => a.almacen.localeCompare(b.almacen));
  }

  /**
   * Lector de códigos (cuña USB en la web, cámara en las apps): resuelve empaque o
   * producto. Busca por UPC, EAN, código propio y clave; un UPC-A y su EAN-13 con cero
   * delante son el mismo artículo, llegue como llegue del lector.
   */
  async findByBarcode(codigo: string, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const { codigo: code, tipo } = clasificarCodigo(codigo);
    if (!code) throw new BadRequestException('Escanea o escribe un código de barras');
    const variantes = variantesDeBusqueda(code);

    const selectProducto = {
      id: true,
      sku: true,
      name: true,
      ean: true,
      upc: true,
      codigoBarras: true,
      unitName: true,
      imageUrl: true,
      companyId: true,
    } as const;

    const empaque = await this.prisma.productPackaging.findFirst({
      where: {
        codigoBarras: { in: variantes },
        product: { ...companyWhere(tenantId) },
      },
      include: { product: { select: selectProducto } },
    });
    if (empaque?.product) {
      return {
        match: 'empaque' as const,
        codigoBarras: code,
        tipo,
        packaging: {
          id: empaque.id,
          nombre: empaque.nombre,
          piezasPorUnidad: Number(empaque.piezasPorUnidad),
        },
        product: empaque.product,
        existencias: await this.existenciasDeProducto(empaque.product.id, tenantId),
      };
    }

    const product = await this.prisma.product.findFirst({
      where: {
        ...companyWhere(tenantId),
        OR: [
          { ean: { in: variantes } },
          { upc: { in: variantes } },
          { codigoBarras: { in: variantes } },
          { sku: { equals: code, mode: 'insensitive' } },
        ],
      },
      select: selectProducto,
      orderBy: { id: 'asc' },
    });
    if (!product) throw new NotFoundException(`No hay producto con código «${code}»`);
    return {
      match: 'producto' as const,
      codigoBarras: code,
      tipo,
      product,
      existencias: await this.existenciasDeProducto(product.id, tenantId),
    };
  }

  async createPackaging(
    productId: number,
    dto: { nombre: string; piezasPorUnidad: number; codigoBarras?: string; esDefaultCompra?: boolean },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const product = await this.prisma.product.findFirst({
      where: { id: productId, ...companyWhere(tenantId) },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');

    const nombre = (dto.nombre || '').trim();
    if (!nombre) throw new BadRequestException('Escribe el nombre de la presentación');
    const piezas = Number(dto.piezasPorUnidad);
    if (!Number.isFinite(piezas) || piezas <= 0) {
      throw new BadRequestException('Indica cuántas piezas trae la presentación');
    }

    const yaExiste = await this.prisma.productPackaging.findFirst({
      where: { productId, nombre },
      select: { id: true },
    });
    if (yaExiste) throw new BadRequestException(`El producto ya tiene la presentación «${nombre}»`);

    return this.prisma.$transaction(async (tx) => {
      if (dto.esDefaultCompra) {
        await tx.productPackaging.updateMany({
          where: { productId },
          data: { esDefaultCompra: false },
        });
      }
      return tx.productPackaging.create({
        data: {
          productId,
          nombre: nombre.slice(0, 60),
          piezasPorUnidad: new Prisma.Decimal(piezas),
          codigoBarras: dto.codigoBarras?.trim()?.slice(0, 64) || null,
          esDefaultCompra: Boolean(dto.esDefaultCompra),
          companyId: tenantId,
        },
      });
    });
  }

  async deletePackaging(packagingId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const fila = await this.prisma.productPackaging.findFirst({
      where: { id: packagingId, ...companyWhere(tenantId) },
      select: { id: true },
    });
    if (!fila) throw new NotFoundException('Presentación no encontrada');
    await this.prisma.productPackaging.delete({ where: { id: packagingId } });
    return { ok: true };
  }

  /**
   * Borrado definitivo de un artículo del almacén (solo nivel alto: el controlador lo exige con
   * `assertBorradoDefinitivo`). Quita su existencia en todos los almacenes, lotes, reservas,
   * conteos, movimientos y presentaciones. El producto sale también del catálogo, salvo que una
   * cotización, factura, compra o pedido lo use: entonces se queda en el catálogo (sin existencia)
   * para no romper esos documentos, y la respuesta lo dice.
   *
   * Antes de borrar se guarda una foto en `audit_logs` (`AlmacenArticuloBorrado`): cuánto había y
   * cuántos movimientos se fueron.
   */
  async eliminarArticuloDefinitivo(productId: number, actorId: number | null, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const producto = await this.prisma.product.findFirst({
      where: { id: productId, ...companyWhere(tenantId) },
      select: { id: true, sku: true, name: true, codigoBarras: true, upc: true, ean: true },
    });
    if (!producto) throw new NotFoundException('Artículo no encontrado');

    const [niveles, movimientos] = await Promise.all([
      this.prisma.stockLevel.findMany({
        where: { productId, ...companyWhere(tenantId) },
        select: { warehouseId: true, quantity: true, unitCost: true },
      }),
      this.prisma.stockMovement.count({ where: { productId, ...companyWhere(tenantId) } }),
    ]);

    const borrado = await this.prisma.$transaction(async (tx) => {
      await tx.stockReservation.deleteMany({ where: { productId } });
      await tx.cycleCountItem.deleteMany({ where: { productId } });
      // LotStock cae en cascada con el lote y con el nivel de existencia.
      await tx.stockMovement.deleteMany({ where: { productId } });
      await tx.lot.deleteMany({ where: { productId } });
      await tx.stockLevel.deleteMany({ where: { productId } });
      await tx.productPackaging.deleteMany({ where: { productId } });
      return { ok: true };
    });

    // El catálogo: se intenta aparte para que un documento que lo usa no deshaga lo de arriba.
    let quedaEnCatalogo = false;
    try {
      await this.prisma.product.delete({ where: { id: productId } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
        quedaEnCatalogo = true;
      } else {
        throw e;
      }
    }

    await this.prisma.auditLog
      .create({
        data: {
          entityType: 'AlmacenArticuloBorrado',
          entityId: productId,
          action: 'DELETE',
          userId: actorId ?? null,
          companyId: tenantId,
          previousData: {
            producto,
            existencias: niveles.map((n) => ({
              warehouseId: n.warehouseId,
              cantidad: Number(n.quantity),
              costoUnitario: Number(n.unitCost),
            })),
            movimientos,
            quedaEnCatalogo,
          } as Prisma.InputJsonValue,
        },
      })
      .catch((e) => this.logger.warn(`No se guardó la bitácora del borrado ${productId}: ${String(e)}`));

    return {
      ...borrado,
      productId,
      movimientosBorrados: movimientos,
      quedaEnCatalogo,
      mensaje: quedaEnCatalogo
        ? 'Se borró del almacén. Sigue en el catálogo porque lo usa una cotización, factura o compra.'
        : 'Se borró del almacén y del catálogo.',
    };
  }

  // ── Stock Movements ───────────────────────────────────────────────
  private generateMovementNumber(companyId: number): Promise<string> {
    return this.folio.next('STOCK_MOVEMENT', companyId);
  }

  async createStockMovement(dto: {
    type: string;
    productId: number;
    fromWarehouseId?: number;
    toWarehouseId?: number;
    quantity: number;
    unitCost?: number;
    lotId?: number;
    reference?: string;
    notes?: string;
    purchaseOrderId?: number;
    productionOrderId?: number;
    activityId?: number;
    projectId?: number;
    /** Empaque: presentación elegida y lo que tecleó la persona («3 cajas»). */
    packagingId?: number;
    unidadCaptura?: string;
    cantidadCapturada?: number;
    /** Evidencia de la salida: serie de cada pieza, quién recibe y fotos ya subidas. */
    series?: unknown;
    recibidoPorId?: number | null;
    fotos?: unknown;
  }, userId: number, companyId?: number | null, extra: {
    /** Reserva que esta salida consume: se libera y se descuenta en la misma transacción. */
    reservaId?: number | null;
    /** Lo que debe quedar guardado junto con el movimiento, o ninguno de los dos. */
    alGuardar?: (tx: Prisma.TransactionClient, movimientoId: number) => Promise<unknown>;
  } = {}) {
    const tenantId = requireCompanyId(companyId);
    const normalizedType = dto.type === 'IN' ? 'RECEIPT'
      : dto.type === 'OUT' ? 'DISPATCH'
      : dto.type;

    if (normalizedType === 'TRANSFER' && (!dto.fromWarehouseId || !dto.toWarehouseId)) {
      throw new BadRequestException('Transferencias requieren almacén origen y destino');
    }
    if (normalizedType === 'TRANSFER' && Number(dto.fromWarehouseId) === Number(dto.toWarehouseId)) {
      throw new BadRequestException('El almacén de origen y el de destino son el mismo: elige otro destino');
    }
    if (!dto.fromWarehouseId && !dto.toWarehouseId) {
      throw new BadRequestException('El movimiento requiere almacén de origen y/o destino');
    }

    // Se captura en cajas y se guarda en piezas: `quantity` sale ya en unidad base y
    // el movimiento conserva lo tecleado para poder enseñar «2 cajas · 24 pz».
    const empaques = await this.empaquesDeProducto(dto.productId, tenantId);
    let captura;
    try {
      captura = convertirCaptura(
        {
          packagingId: dto.packagingId,
          unidadCaptura: dto.unidadCaptura,
          cantidadCapturada: dto.cantidadCapturada,
          quantity: dto.quantity,
        },
        empaques,
      );
    } catch (err) {
      if (err instanceof EmpaqueInvalidoError) throw new BadRequestException(err.message);
      throw err;
    }
    const quantity = captura.quantity;

    // Evidencia (Adam 21-11): una serie es una pieza, y quien recibe es personal activo de la empresa.
    const series = normalizarSeries(dto.series);
    validarSeriesContraCantidad(series, quantity);
    const fotos = normalizarFotosMovimiento(dto.fotos);
    let recibidoPorId: number | null = null;
    if (dto.recibidoPorId != null && String(dto.recibidoPorId) !== '') {
      recibidoPorId = Number(dto.recibidoPorId);
      if (!Number.isInteger(recibidoPorId) || recibidoPorId <= 0) {
        throw new BadRequestException('Elige quién recibe el material');
      }
      const receptor = await this.prisma.user.findFirst({
        where: { id: recibidoPorId, isActive: true, companyMemberships: { some: { companyId: tenantId } } },
        select: { id: true },
      });
      if (!receptor) throw new BadRequestException('Quien recibe el material no es personal activo de la empresa');
    }

    if (dto.fromWarehouseId) {
      const fromWh = await this.prisma.warehouse.findFirst({
        where: { id: dto.fromWarehouseId, ...companyWhere(tenantId) },
      });
      if (!fromWh) throw new BadRequestException('Almacén de origen inválido');
    }
    if (dto.toWarehouseId) {
      const toWh = await this.prisma.warehouse.findFirst({
        where: { id: dto.toWarehouseId, ...companyWhere(tenantId) },
      });
      if (!toWh) throw new BadRequestException('Almacén de destino inválido');
    }
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, ...companyWhere(tenantId) },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');

    // Una serie es una pieza: la que ya salió y no ha regresado no puede salir otra vez.
    if (TIPOS_QUE_SACAN_LA_PIEZA.has(normalizedType)) {
      await this.assertSeriesEnAlmacen(dto.productId, tenantId, series);
    }
    // …y la que ya está en almacén no se recibe otra vez (la misma etiqueta leída en dos recepciones).
    if (TIPOS_QUE_RECIBEN_LA_PIEZA.has(normalizedType)) {
      await this.assertSeriesNoRecibidas(dto.productId, tenantId, series);
    }

    // La OT a la que se carga el material tiene que ser de esta empresa: si no se
    // comprueba, un movimiento de la empresa A queda ligado a una actividad de la B.
    let activityId: number | null = null;
    let projectId: number | null = null;
    if (dto.projectId != null) {
      projectId = Number(dto.projectId);
      if (!Number.isInteger(projectId) || projectId <= 0) throw new BadRequestException('Proyecto inválido');
      const project = await this.prisma.operationalProject.findFirst({
        where: { id: projectId, companyId: tenantId, deletedAt: null }, select: { id: true },
      });
      if (!project) throw new NotFoundException('Proyecto no encontrado');
    }
    if (dto.activityId != null) {
      activityId = Number(dto.activityId);
      if (!Number.isInteger(activityId) || activityId <= 0) {
        throw new BadRequestException('Actividad inválida');
      }
      const activity = await this.prisma.activity.findFirst({
        where: { id: activityId, ...companyWhere(tenantId) },
        select: { id: true, projectId: true },
      });
      if (!activity) throw new NotFoundException('Actividad no encontrada');
      if (projectId != null && activity.projectId !== projectId) {
        throw new BadRequestException('La actividad no pertenece al proyecto indicado');
      }
    }

    // Todo el movimiento — validación de stock disponible, ajuste de niveles y
    // registro del folio — corre en una sola transacción para que nunca quede
    // un StockMovement sin su contraparte en StockLevel (o viceversa).
    const movement = await this.prisma.$transaction(async (tx) => {
      if (extra.reservaId) await this.releaseReservation(extra.reservaId, tenantId, { tx, consumida: true });
      let unitCost = Number(dto.unitCost) > 0 ? Number(dto.unitCost) : 0;
      // WAC desde StockLevel origen si el despacho no trae costo explícito
      if (unitCost <= 0 && dto.fromWarehouseId && COGS_MOVEMENT_TYPES.has(normalizedType)) {
        const level = await tx.stockLevel.findFirst({
          where: {
            productId: dto.productId,
            warehouseId: dto.fromWarehouseId,
            locationId: null,
            ...companyWhere(tenantId),
          },
          select: { unitCost: true },
        });
        unitCost = level && Number(level.unitCost) > 0 ? Number(level.unitCost) : 0;
      }
      const totalCost = quantity * unitCost;

      let fromQtyBefore: number | null = null;
      let fromQtyAfter: number | null = null;
      let toQtyBefore: number | null = null;
      let toQtyAfter: number | null = null;

      if (dto.fromWarehouseId) {
        fromQtyBefore = await this.readOnHandQty(tx, dto.productId, dto.fromWarehouseId, tenantId);
        await this.decrementStockLevel(tx, dto.productId, dto.fromWarehouseId, quantity, tenantId);
        fromQtyAfter = fromQtyBefore - quantity;
      }
      if (dto.toWarehouseId) {
        toQtyBefore = await this.readOnHandQty(tx, dto.productId, dto.toWarehouseId, tenantId);
        await this.incrementStockLevel(tx, dto.productId, dto.toWarehouseId, quantity, unitCost, tenantId);
        toQtyAfter = toQtyBefore + quantity;
      }

      const movementNumber = await this.generateMovementNumber(tenantId);
      const creado = await tx.stockMovement.create({
        data: {
          movementNumber,
          type: normalizedType as any,
          productId: dto.productId,
          fromWarehouseId: dto.fromWarehouseId ?? null,
          toWarehouseId: dto.toWarehouseId ?? null,
          quantity: new Prisma.Decimal(quantity),
          fromQtyBefore: fromQtyBefore != null ? new Prisma.Decimal(fromQtyBefore) : null,
          fromQtyAfter: fromQtyAfter != null ? new Prisma.Decimal(fromQtyAfter) : null,
          toQtyBefore: toQtyBefore != null ? new Prisma.Decimal(toQtyBefore) : null,
          toQtyAfter: toQtyAfter != null ? new Prisma.Decimal(toQtyAfter) : null,
          unidadCaptura: captura.unidadCaptura,
          factorConversion:
            captura.factorConversion != null ? new Prisma.Decimal(captura.factorConversion) : null,
          cantidadCapturada:
            captura.cantidadCapturada != null ? new Prisma.Decimal(captura.cantidadCapturada) : null,
          unitCost: new Prisma.Decimal(unitCost),
          totalCost: new Prisma.Decimal(totalCost),
          lotId: dto.lotId ?? null,
          reference: dto.reference?.trim() || null,
          notes: dto.notes?.trim() || null,
          purchaseOrderId: dto.purchaseOrderId ?? null,
          productionOrderId: dto.productionOrderId ?? null,
          activityId,
          projectId,
          createdById: userId,
          companyId: tenantId,
          recibidoPorId,
          ...(series.length ? { series } : {}),
          ...(fotos.length ? { fotos } : {}),
        },
        include: {
          product: true,
          fromWarehouse: true,
          toWarehouse: true,
          purchaseOrder: { select: { id: true, poNumber: true } },
          productionOrder: { select: { id: true, orderNumber: true } },
          activity: { select: { id: true, anNumber: true, titulo: true } },
          createdBy: { select: { id: true, nombre: true, avatarUrl: true } },
          recibidoPor: { select: { id: true, nombre: true, avatarUrl: true } },
        },
      });
      await extra.alGuardar?.(tx, creado.id);
      return creado;
    });

    const productLabel = movement.product?.name?.trim() || movement.product?.sku?.trim() || `Producto #${dto.productId}`;
    void this.notificationHierarchy
      .notifyStockMovementPosted(userId, movement.id, movement.movementNumber, productLabel, normalizedType)
      .catch(() => undefined);

    if (COGS_MOVEMENT_TYPES.has(normalizedType) && Number(movement.totalCost) > 0) {
      try {
        await this.accounting.postInventoryIssueCogs({
          stockMovementId: movement.id,
          amount: Number(movement.totalCost),
          date: movement.createdAt,
          description: `COGS ${normalizedType} ${movement.movementNumber} — ${productLabel}`,
          userId,
          // Sin la empresa, getAccountByCode cae en resolveRequiredCompanyId:
          // 403 que el catch de abajo traga (el costo nunca llega a los libros)
          // o, con TENANT_ALLOW_PRIMARY_FALLBACK=1, el catálogo de otra empresa.
          companyId: tenantId,
        });
      } catch (err) {
        this.logger.warn(
          `No se pudo postear COGS para ${movement.movementNumber}: ${(err as Error).message}`,
        );
      }
    }

    const warehouseIds = [dto.fromWarehouseId, dto.toWarehouseId].filter(
      (id): id is number => typeof id === 'number',
    );
    void this.emitRealtimeLowStockAlerts(dto.productId, warehouseIds, tenantId, userId).catch(
      () => undefined,
    );

    return movement;
  }

  private async emitRealtimeLowStockAlerts(
    productId: number,
    warehouseIds: number[],
    tenantId: number,
    userId: number,
  ) {
    if (!warehouseIds.length) return;
    const levels = await this.prisma.stockLevel.findMany({
      where: {
        productId,
        warehouseId: { in: warehouseIds },
        locationId: null,
        ...companyWhere(tenantId),
      },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        warehouse: { select: { id: true, companyId: true } },
      },
    });
    const low = levels.filter(
      (l) => Number(l.reorderPoint) > 0 && Number(l.quantity) <= Number(l.reorderPoint),
    );
    if (!low.length) return;

    const byCompany = new Map<number, typeof low>();
    for (const l of low) {
      const cid = l.warehouse?.companyId;
      if (cid == null) continue;
      const list = byCompany.get(cid) || [];
      list.push(l);
      byCompany.set(cid, list);
    }

    for (const [companyId, items] of byCompany) {
      this.domainEvents.publishEntityLifecycle('updated', {
        entityType: 'INVENTORY',
        entityId: companyId,
        companyId,
        userId,
        payload: {
          alertType: 'low',
          source: 'stock_movement',
          count: items.length,
          items: items.slice(0, 30).map((l) => ({
            productId: l.productId,
            warehouseId: l.warehouseId,
            sku: l.product?.sku,
            name: l.product?.name,
            quantity: Number(l.quantity),
            reorderPoint: Number(l.reorderPoint),
          })),
        },
      });
    }
  }

  /** Existencia on-hand (locationId null) para auditoría before/after. */
  private async readOnHandQty(
    tx: Prisma.TransactionClient,
    productId: number,
    warehouseId: number,
    companyId: number,
  ): Promise<number> {
    const level = await tx.stockLevel.findFirst({
      where: {
        productId,
        warehouseId,
        locationId: null,
        ...companyWhere(companyId),
      },
      select: { quantity: true },
    });
    return level ? Number(level.quantity) : 0;
  }

  /**
   * Descuenta stock de forma atómica: valida disponible (quantity - reservedQty)
   * y aplica el decremento en la misma condición WHERE para que dos movimientos
   * concurrentes no puedan ambos leer el mismo saldo y sobregirarlo.
   */
  private async decrementStockLevel(
    tx: Prisma.TransactionClient,
    productId: number,
    warehouseId: number,
    quantity: number,
    companyId?: number | null,
  ) {
    const level = await tx.stockLevel.findFirst({
      where: {
        productId,
        warehouseId,
        locationId: null,
        ...(companyId != null ? companyWhere(companyId) : {}),
      },
    });
    // Sin fila de stock no hay nada que descontar. El llamador ya rechaza
    // cantidades <= 0, pero no dependemos de esa validación remota para evitar
    // desreferenciar `level` en null si algún día aparece otro llamador.
    if (!level) {
      throw new BadRequestException(
        `Stock insuficiente en el almacén de origen: disponible 0, solicitado ${quantity}`,
      );
    }

    const available = Number(level.quantity) - Number(level.reservedQty);
    if (available < quantity) {
      throw new BadRequestException(
        `Stock insuficiente en el almacén de origen: disponible ${available}, solicitado ${quantity}`,
      );
    }

    const result = await tx.stockLevel.updateMany({
      where: { id: level.id, quantity: { gte: quantity } },
      data: { quantity: { decrement: quantity } },
    });
    if (result.count === 0) {
      throw new BadRequestException(
        'Stock insuficiente en el almacén de origen (otro movimiento lo consumió al mismo tiempo)',
      );
    }
  }

  /**
   * Incrementa stock de forma atómica cuando ya existe el StockLevel (increment
   * a nivel de fila evita perder incrementos concurrentes). El alta inicial de
   * un StockLevel para un par producto/almacén nunca antes visto es un caso
   * extremadamente raro de correr en paralelo; si ocurre, el índice único falla
   * la transacción en vez de corromper datos.
   */
  private async incrementStockLevel(
    tx: Prisma.TransactionClient,
    productId: number,
    warehouseId: number,
    quantity: number,
    unitCost: number,
    companyId?: number | null,
  ) {
    const existing = await tx.stockLevel.findFirst({
      where: {
        productId,
        warehouseId,
        locationId: null,
        ...(companyId != null ? companyWhere(companyId) : {}),
      },
    });
    if (existing) {
      const prevQty = Number(existing.quantity);
      const prevCost = Number(existing.unitCost) || 0;
      const nextQty = prevQty + quantity;
      const weighted =
        unitCost > 0 && nextQty > 0
          ? (prevQty * prevCost + quantity * unitCost) / nextQty
          : prevCost;
      await tx.stockLevel.update({
        where: { id: existing.id },
        data: {
          quantity: { increment: quantity },
          ...(unitCost > 0 ? { unitCost: new Prisma.Decimal(weighted) } : {}),
        },
      });
    } else {
      const warehouse =
        companyId != null
          ? { companyId }
          : await tx.warehouse.findUnique({ where: { id: warehouseId }, select: { companyId: true } });
      if (!warehouse?.companyId) {
        throw new BadRequestException('Empresa requerida para crear nivel de stock');
      }
      await tx.stockLevel.create({
        data: {
          productId,
          warehouseId,
          quantity: new Prisma.Decimal(quantity),
          unitCost: new Prisma.Decimal(unitCost),
          companyId: warehouse.companyId,
        },
      });
    }
  }

  async listStockMovements(
    filters?: { productId?: number; warehouseId?: number; type?: string; from?: string; to?: string },
    companyId?: number | null,
  ) {
    const where: any = { ...companyWhere(companyId ?? null) };
    if (filters?.productId) where.productId = filters.productId;
    if (filters?.type) where.type = filters.type;
    if (filters?.warehouseId) {
      where.OR = [{ fromWarehouseId: filters.warehouseId }, { toWarehouseId: filters.warehouseId }];
    }
    if (filters?.from || filters?.to) {
      // Un `AAAA-MM-DD` es un día de la empresa: antes «hasta el 21» cortaba al empezar el 21 (en UTC).
      where.createdAt = workDateRange(filters.from, filters.to);
    }
    return this.prisma.stockMovement.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true } },
        fromWarehouse: { select: { id: true, code: true, name: true } },
        toWarehouse: { select: { id: true, code: true, name: true } },
        lot: { select: { id: true, lotNumber: true } },
        createdBy: { select: { id: true, nombre: true, avatarUrl: true } },
        purchaseOrder: { select: { id: true, poNumber: true } },
        productionOrder: { select: { id: true, orderNumber: true } },
        activity: { select: { id: true, anNumber: true, titulo: true } },
        recibidoPor: { select: { id: true, nombre: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }

  /** Personal activo de la empresa, para elegir quién recibe el material de una salida. */
  async receptoresDeMaterial(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId: tenantId } } },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
      take: 500,
    });
  }

  /**
   * Actividades abiertas de quien recibe: la salida se liga a una de ellas para que el material
   * quede cargado al trabajo (y a su proyecto).
   */
  async actividadesAbiertasDe(userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const filas = await this.prisma.activityAssignee.findMany({
      where: { userId, retiradoAt: null, ...companyWhere(tenantId), activity: { deletedAt: null } },
      select: {
        activity: { select: { id: true, anNumber: true, titulo: true, estatus: true, projectId: true } },
      },
      orderBy: { id: 'desc' },
      take: 100,
    });
    return filas
      .map((f) => f.activity)
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .filter((a) => !/^(finalizada|completada|cancelada|cerrada|no cumplida)/i.test(a.estatus || ''))
      .map((a) => ({ id: a.id, anNumber: a.anNumber, titulo: a.titulo, projectId: a.projectId ?? null }));
  }

  /**
   * Rechaza las series que ya salieron del almacén y no han regresado (su movimiento más reciente
   * es una salida, una baja o un consumo). Se busca en el mismo producto y la misma empresa;
   * `exceptoId` es la propia salida cuando se le agregan series después.
   */
  private async assertSeriesEnAlmacen(
    productId: number,
    tenantId: number,
    series: string[],
    exceptoId?: number,
  ): Promise<void> {
    if (!series.length) return;
    const fuera = seriesQueSiguenFuera(series, await this.historialDeSeries(productId, tenantId, series, exceptoId));
    if (fuera.length) throw new BadRequestException(avisoSeriesFuera(fuera));
  }

  /**
   * Rechaza las series que ya están en almacén (su movimiento más reciente es una entrada o una
   * transferencia): una pieza no se recibe dos veces. Mismo producto y misma empresa.
   */
  private async assertSeriesNoRecibidas(
    productId: number,
    tenantId: number,
    series: string[],
    exceptoId?: number,
  ): Promise<void> {
    if (!series.length) return;
    const dentro = seriesQueYaEstanDentro(series, await this.historialDeSeries(productId, tenantId, series, exceptoId));
    if (dentro.length) throw new BadRequestException(avisoSeriesDentro(dentro));
  }

  /** Movimientos del producto que nombran alguna de esas series, del más reciente al más viejo. */
  private historialDeSeries(productId: number, tenantId: number, series: string[], exceptoId?: number) {
    return this.prisma.stockMovement.findMany({
      where: {
        ...(exceptoId != null ? { id: { not: exceptoId } } : {}),
        productId,
        ...companyWhere(tenantId),
        OR: series.map((serie) => ({ series: { array_contains: [serie] } })),
      },
      select: { id: true, type: true, series: true, movementNumber: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Agrega fotos y números de serie a un movimiento ya registrado (la foto de lo que sale y la
   * de cada etiqueta de serie). Suma a lo que había; no borra evidencia ni cambia existencias.
   */
  async agregarEvidenciaMovimiento(
    id: number,
    evidencia: { fotos?: unknown; series?: unknown },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const movimiento = await this.prisma.stockMovement.findFirst({
      where: { id, ...companyWhere(tenantId) },
      select: { id: true, type: true, productId: true, quantity: true, fotos: true, series: true },
    });
    if (!movimiento) throw new NotFoundException('Movimiento no encontrado');

    const suma = sumarEvidencia({ fotos: movimiento.fotos, series: movimiento.series }, evidencia);
    validarSeriesContraCantidad(suma.series, Number(movimiento.quantity));
    if (!suma.fotos.length && !suma.series.length) {
      throw new BadRequestException('Agrega al menos una foto o un número de serie');
    }
    // Las series que se agregan a una salida tampoco pueden haber salido ya en otro movimiento.
    const yaTenia = new Set(normalizarSeries(movimiento.series));
    const seriesNuevas = suma.series.filter((serie) => !yaTenia.has(serie));
    if (TIPOS_QUE_SACAN_LA_PIEZA.has(String(movimiento.type))) {
      await this.assertSeriesEnAlmacen(movimiento.productId, tenantId, seriesNuevas, movimiento.id);
    }
    // Ni las que se agregan a una recepción pueden estar ya en almacén por otro movimiento.
    if (TIPOS_QUE_RECIBEN_LA_PIEZA.has(String(movimiento.type))) {
      await this.assertSeriesNoRecibidas(movimiento.productId, tenantId, seriesNuevas, movimiento.id);
    }

    return this.prisma.stockMovement.update({
      where: { id: movimiento.id },
      data: {
        ...(suma.fotos.length ? { fotos: suma.fotos } : {}),
        ...(suma.series.length ? { series: suma.series } : {}),
      },
      select: { id: true, movementNumber: true, fotos: true, series: true },
    });
  }

  private mapMovementToPdfRow(m: {
    movementNumber: string;
    type: string;
    quantity: unknown;
    fromQtyBefore?: unknown;
    fromQtyAfter?: unknown;
    toQtyBefore?: unknown;
    toQtyAfter?: unknown;
    unitCost?: unknown;
    totalCost?: unknown;
    reference?: string | null;
    notes?: string | null;
    createdAt: Date;
    product?: { name?: string | null; sku?: string | null } | null;
    fromWarehouse?: { name?: string | null; code?: string | null } | null;
    toWarehouse?: { name?: string | null; code?: string | null } | null;
    createdBy?: { nombre?: string | null } | null;
    purchaseOrder?: { poNumber?: string | null } | null;
    productionOrder?: { orderNumber?: string | null } | null;
    activity?: { anNumber?: string | null } | null;
  }): StockMovementPdfRow {
    const parts: string[] = [];
    if (m.purchaseOrder?.poNumber) parts.push(`OC ${m.purchaseOrder.poNumber}`);
    if (m.productionOrder?.orderNumber) parts.push(`OP ${m.productionOrder.orderNumber}`);
    if (m.activity?.anNumber) parts.push(`AN ${m.activity.anNumber}`);
    if (m.reference?.trim()) parts.push(m.reference.trim());

    const fmt = (v: unknown) => (v == null || v === '' ? null : Number(v));
    const fromB = fmt(m.fromQtyBefore);
    const fromA = fmt(m.fromQtyAfter);
    const toB = fmt(m.toQtyBefore);
    const toA = fmt(m.toQtyAfter);
    let balanceLabel = '—';
    if (fromB != null && fromA != null) balanceLabel = `${fromB} → ${fromA}`;
    else if (toB != null && toA != null) balanceLabel = `${toB} → ${toA}`;

    const whLabel = (w?: { name?: string | null; code?: string | null } | null) => {
      if (!w) return null;
      return [w.code, w.name].filter(Boolean).join(' ') || null;
    };

    return {
      movementNumber: m.movementNumber,
      type: m.type,
      typeLabel: stockMovementTypeLabel(m.type),
      sku: m.product?.sku ?? null,
      productName: m.product?.name ?? null,
      fromWarehouse: whLabel(m.fromWarehouse),
      toWarehouse: whLabel(m.toWarehouse),
      quantity: Number(m.quantity),
      balanceLabel,
      documentLabel: parts.length ? parts.join(' · ') : null,
      reference: m.reference ?? null,
      notes: m.notes ?? null,
      unitCost: m.unitCost != null ? Number(m.unitCost) : null,
      totalCost: m.totalCost != null ? Number(m.totalCost) : null,
      createdAt: m.createdAt.toISOString(),
      createdByName: m.createdBy?.nombre ?? null,
    };
  }

  async getStockMovementsPdfBuffer(
    filters?: { productId?: number; warehouseId?: number; type?: string; from?: string; to?: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const [movements, company, product, warehouse] = await Promise.all([
      this.listStockMovements(filters, tenantId),
      this.prisma.companyProfile.findFirst({
        where: { id: tenantId },
        select: { legalName: true, tradeName: true },
      }),
      filters?.productId
        ? this.prisma.product.findFirst({
            where: { id: filters.productId, ...companyWhere(tenantId) },
            select: { sku: true, name: true },
          })
        : Promise.resolve(null),
      filters?.warehouseId
        ? this.prisma.warehouse.findFirst({
            where: { id: filters.warehouseId, ...companyWhere(tenantId) },
            select: { code: true, name: true },
          })
        : Promise.resolve(null),
    ]);

    const filterLines: Array<{ label: string; value: string }> = [];
    if (filters?.type) filterLines.push({ label: 'Tipo', value: stockMovementTypeLabel(filters.type) });
    if (warehouse) filterLines.push({ label: 'Almacén', value: [warehouse.code, warehouse.name].filter(Boolean).join(' — ') });
    if (filters?.from || filters?.to) {
      filterLines.push({ label: 'Periodo', value: pdfPeriodo(filters?.from, filters?.to) });
    }

    const title = product
      ? `Historial · ${product.sku}`
      : filters?.type === 'TRANSFER'
        ? 'Traspasos de almacén'
        : filters?.type === 'ADJUSTMENT'
          ? 'Ajustes de inventario'
          : 'Kárdex de movimientos';

    const pdf = await generateStockMovementsPdf({
      title,
      subtitle: product ? product.name : 'Movimientos de inventario (máx. 500)',
      companyName: company?.tradeName || company?.legalName || 'NEXARA',
      generatedAt: new Date().toISOString(),
      filters: filterLines,
      productSku: product?.sku ?? null,
      productName: product?.name ?? null,
      rows: movements.map((m) => this.mapMovementToPdfRow(m)),
    });

    const stamp = workDateKey(new Date());
    const fileHint = product?.sku
      ? `historial-${product.sku}`
      : filters?.type
        ? `movimientos-${filters.type.toLowerCase()}`
        : 'kardex-movimientos';
    return { pdf, filename: `${fileHint}-${stamp}.pdf` };
  }

  async getStockMovementSlipPdfBuffer(id: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const movement = await this.prisma.stockMovement.findFirst({
      where: { id, ...companyWhere(tenantId) },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        fromWarehouse: { select: { id: true, code: true, name: true } },
        toWarehouse: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, nombre: true, avatarUrl: true } },
        purchaseOrder: { select: { id: true, poNumber: true } },
        productionOrder: { select: { id: true, orderNumber: true } },
        activity: { select: { id: true, anNumber: true, titulo: true } },
        company: { select: { legalName: true, tradeName: true } },
      },
    });
    if (!movement) throw new NotFoundException('Movimiento no encontrado');

    const row = this.mapMovementToPdfRow(movement);
    const pdf = await generateStockMovementSlipPdf({
      ...row,
      companyName: movement.company?.tradeName || movement.company?.legalName || 'NEXARA',
      notes: movement.notes,
    });
    const safe = String(movement.movementNumber).replace(/[^\w.-]+/g, '_');
    return { pdf, filename: `MOV-${safe}.pdf`, movementNumber: movement.movementNumber };
  }

  // ── Lots ──────────────────────────────────────────────────────────
  async createLot(
    dto: { lotNumber: string; productId: number; expirationDate?: string; manufacturingDate?: string; supplierId?: number; notes?: string },
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, ...companyWhere(tenantId) },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const lotNumber = String(dto.lotNumber ?? '').trim();
    if (!lotNumber) throw new BadRequestException('Escribe el número de lote');
    return this.prisma.lot
      .create({
        data: {
          lotNumber,
          productId: dto.productId,
          expirationDate: dto.expirationDate ? new Date(dto.expirationDate) : null,
          manufacturingDate: dto.manufacturingDate ? new Date(dto.manufacturingDate) : null,
          supplierId: dto.supplierId ?? null,
          notes: dto.notes?.trim() || null,
          companyId: tenantId,
        },
        include: { product: true },
      })
      .catch(loteRepetido);
  }

  private async loteConUso(id: number, companyId?: number | null) {
    const lote = await this.prisma.lot.findFirst({
      where: { id, ...companyWhere(requireCompanyId(companyId)) },
      include: { _count: { select: { movements: true, lotStocks: true, qualityInspections: true } } },
    });
    if (!lote) throw new NotFoundException('Ese lote ya no existe');
    const { movements, lotStocks, qualityInspections } = lote._count;
    return { lote, usado: movements + lotStocks + qualityInspections > 0 };
  }

  /** Corrige lo que se capturó mal. Un texto vacío quita la fecha o la nota; lo que no viene se queda igual. */
  async updateLot(
    id: number,
    dto: { lotNumber?: string; productId?: number; expirationDate?: string | null; manufacturingDate?: string | null; notes?: string | null },
    companyId?: number | null,
  ) {
    const { lote, usado } = await this.loteConUso(id, companyId);
    const fecha = (v: string | null | undefined, antes: Date | null) => {
      if (v === undefined) return antes;
      if (!v) return null;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) throw new BadRequestException('Esa fecha no es válida');
      return d;
    };
    const lotNumber = dto.lotNumber === undefined ? lote.lotNumber : String(dto.lotNumber ?? '').trim();
    if (!lotNumber) throw new BadRequestException('Escribe el número de lote');
    const manufacturingDate = fecha(dto.manufacturingDate, lote.manufacturingDate);
    const expirationDate = fecha(dto.expirationDate, lote.expirationDate);
    if (manufacturingDate && expirationDate && expirationDate < manufacturingDate) {
      throw new BadRequestException('La caducidad no puede ser antes de la fabricación');
    }
    const productId = dto.productId === undefined ? lote.productId : Number(dto.productId);
    if (productId !== lote.productId) {
      if (usado) throw new BadRequestException('Ese lote ya tiene movimientos: su producto no se puede cambiar');
      const producto = await this.prisma.product.findFirst({ where: { id: productId, ...companyWhere(lote.companyId) }, select: { id: true } });
      if (!producto) throw new NotFoundException('Producto no encontrado');
    }
    return this.prisma.lot
      .update({
        where: { id },
        data: { lotNumber, productId, manufacturingDate, expirationDate, notes: dto.notes === undefined ? lote.notes : dto.notes?.trim() || null },
        include: { product: { select: { id: true, name: true, sku: true } } },
      })
      .catch(loteRepetido);
  }

  /** Solo el que se registró por error: uno con movimientos es historia del almacén. */
  async deleteLot(id: number, companyId?: number | null) {
    const { lote, usado } = await this.loteConUso(id, companyId);
    if (usado) throw new BadRequestException('Ese lote ya tiene movimientos y no se puede borrar. Corrige sus datos.');
    await this.prisma.lot.delete({ where: { id: lote.id } });
    return { ok: true };
  }

  async listLots(productId?: number, companyId?: number | null) {
    const where: any = { ...companyWhere(companyId ?? null) };
    if (productId) where.productId = productId;
    return this.prisma.lot.findMany({
      where,
      include: { product: { select: { id: true, name: true, sku: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ── Stock Valuation Report ────────────────────────────────────────
  async getStockValuation(warehouseId?: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const where: any = { warehouse: companyWhere(tenantId) };
    if (warehouseId) where.warehouseId = warehouseId;
    const levels = await this.prisma.stockLevel.findMany({
      where,
      include: { product: { select: { id: true, name: true, sku: true } }, warehouse: { select: { id: true, code: true, name: true } } },
    });

    return levels.map((l) => ({
      ...l,
      totalValue: Number(l.quantity) * Number(l.unitCost),
      availableQty: Number(l.quantity) - Number(l.reservedQty),
    }));
  }

  // ── Low Stock Alerts ──────────────────────────────────────────────
  async getLowStockAlerts(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const levels = await this.prisma.stockLevel.findMany({
      where: { warehouse: companyWhere(tenantId) },
      include: { product: { select: { id: true, name: true, sku: true } }, warehouse: { select: { id: true, code: true, name: true } } },
    });
    return levels.filter((l) => Number(l.quantity) <= Number(l.reorderPoint) && Number(l.reorderPoint) > 0);
  }

  /**
   * Inteligencia de inventario: rotación, aging, dead stock, ABC,
   * cobertura proyectada y tendencias de movimiento.
   */
  async getInventoryInsights(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const tw = companyWhere(tenantId);
    const now = new Date();
    const d14 = new Date(now.getTime() - 14 * 86_400_000);
    const d30 = new Date(now.getTime() - 30 * 86_400_000);
    const d90 = new Date(now.getTime() - 90 * 86_400_000);

    const [levels, movements90, lots] = await Promise.all([
      this.prisma.stockLevel.findMany({
        where: { warehouse: tw },
        include: {
          product: { select: { id: true, name: true, sku: true, category: true } },
          warehouse: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.stockMovement.findMany({
        where: { ...tw, createdAt: { gte: d90 } },
        select: {
          id: true,
          type: true,
          productId: true,
          quantity: true,
          totalCost: true,
          unitCost: true,
          createdAt: true,
        },
      }),
      this.prisma.lot.findMany({
        where: { ...tw, expirationDate: { not: null } },
        select: { id: true, lotNumber: true, productId: true, expirationDate: true, product: { select: { name: true, sku: true } } },
      }),
    ]);

    // Por día de la empresa: con el del servidor, la salida de la tarde caía en «mañana».
    const dayKey = (d: Date) => workDateKey(d);
    const inflowByDay: Record<string, number> = {};
    const outflowByDay: Record<string, number> = {};
    for (const k of ultimosDiasLaborales(now, 14)) {
      inflowByDay[k] = 0;
      outflowByDay[k] = 0;
    }

    const dispatchQty30 = new Map<number, number>();
    const receiptQty30 = new Map<number, number>();
    const lastMovementAt = new Map<number, Date>();
    let cogs30 = 0;
    let receiptsValue30 = 0;

    for (const m of movements90) {
      const qty = Number(m.quantity);
      const cost = Number(m.totalCost);
      const prev = lastMovementAt.get(m.productId);
      if (!prev || m.createdAt > prev) lastMovementAt.set(m.productId, m.createdAt);

      const k = dayKey(m.createdAt);
      const isIn = m.type === 'RECEIPT' || m.type === 'RETURN' || m.type === 'PRODUCTION_IN';
      const isOut = m.type === 'DISPATCH' || m.type === 'SCRAP' || m.type === 'PRODUCTION_OUT';

      if (m.createdAt >= d14) {
        if (isIn && k in inflowByDay) inflowByDay[k] += qty;
        if (isOut && k in outflowByDay) outflowByDay[k] += qty;
      }

      if (m.createdAt >= d30) {
        if (isOut) {
          dispatchQty30.set(m.productId, (dispatchQty30.get(m.productId) ?? 0) + qty);
          cogs30 += cost;
        }
        if (isIn) {
          receiptQty30.set(m.productId, (receiptQty30.get(m.productId) ?? 0) + qty);
          receiptsValue30 += cost;
        }
      }
    }

    type LevelInsight = {
      stockLevelId: number;
      productId: number;
      sku: string;
      name: string;
      category: string | null;
      warehouse: string;
      quantity: number;
      reserved: number;
      available: number;
      unitCost: number;
      value: number;
      reorderPoint: number;
      maxStock: number;
      status: 'ok' | 'low' | 'zero' | 'overstock';
      lastMovementAt: string | null;
      idleDays: number | null;
      avgDailyDispatch: number;
      daysOfCover: number | null;
      abc: 'A' | 'B' | 'C';
    };

    const enriched: LevelInsight[] = levels.map((l) => {
      const quantity = Number(l.quantity);
      const reserved = Number(l.reservedQty);
      const available = quantity - reserved;
      const unitCost = Number(l.unitCost);
      const value = quantity * unitCost;
      const reorderPoint = Number(l.reorderPoint);
      const maxStock = Number(l.maxStock);
      const last = lastMovementAt.get(l.productId) ?? null;
      const idleDays = last ? Math.floor((now.getTime() - last.getTime()) / 86_400_000) : null;
      const dispatched30 = dispatchQty30.get(l.productId) ?? 0;
      const avgDailyDispatch = dispatched30 / 30;
      const daysOfCover =
        avgDailyDispatch > 0 ? Math.round((available / avgDailyDispatch) * 10) / 10 : null;

      let status: LevelInsight['status'] = 'ok';
      if (quantity <= 0) status = 'zero';
      else if (reorderPoint > 0 && quantity <= reorderPoint) status = 'low';
      else if (maxStock > 0 && quantity > maxStock) status = 'overstock';

      return {
        stockLevelId: l.id,
        productId: l.productId,
        sku: l.product?.sku ?? '—',
        name: l.product?.name ?? '—',
        category: l.product?.category ?? null,
        warehouse: l.warehouse?.name ?? l.warehouse?.code ?? '—',
        quantity,
        reserved,
        available,
        unitCost,
        value,
        reorderPoint,
        maxStock,
        status,
        lastMovementAt: last?.toISOString() ?? null,
        idleDays,
        avgDailyDispatch: Math.round(avgDailyDispatch * 100) / 100,
        daysOfCover,
        abc: 'C',
      };
    });

    // ABC por valor acumulado (Pareto)
    const byValue = [...enriched].sort((a, b) => b.value - a.value);
    const totalValue = byValue.reduce((s, r) => s + r.value, 0);
    let running = 0;
    for (const row of byValue) {
      running += row.value;
      const pct = totalValue > 0 ? running / totalValue : 1;
      row.abc = pct <= 0.8 ? 'A' : pct <= 0.95 ? 'B' : 'C';
      const target = enriched.find((e) => e.stockLevelId === row.stockLevelId);
      if (target) target.abc = row.abc;
    }

    const zero = enriched.filter((e) => e.status === 'zero');
    const low = enriched.filter((e) => e.status === 'low');
    const overstock = enriched.filter((e) => e.status === 'overstock');
    const dead = enriched.filter(
      (e) => e.quantity > 0 && (e.idleDays === null || e.idleDays >= 90),
    );
    const aging = {
      d0_30: enriched.filter((e) => e.idleDays !== null && e.idleDays < 30).length,
      d30_60: enriched.filter((e) => e.idleDays !== null && e.idleDays >= 30 && e.idleDays < 60).length,
      d60_90: enriched.filter((e) => e.idleDays !== null && e.idleDays >= 60 && e.idleDays < 90).length,
      d90_plus: enriched.filter((e) => e.idleDays === null || e.idleDays >= 90).length,
    };

    const topMovers = [...dispatchQty30.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([productId, qty]) => {
        const level = enriched.find((e) => e.productId === productId);
        return {
          productId,
          sku: level?.sku ?? '—',
          name: level?.name ?? `Producto #${productId}`,
          dispatched30d: qty,
          valueOnHand: level?.value ?? 0,
          daysOfCover: level?.daysOfCover ?? null,
        };
      });

    const slowMovers = enriched
      .filter((e) => e.quantity > 0)
      .sort((a, b) => (b.idleDays ?? 9999) - (a.idleDays ?? 9999))
      .slice(0, 10)
      .map((e) => ({
        productId: e.productId,
        sku: e.sku,
        name: e.name,
        quantity: e.quantity,
        value: e.value,
        idleDays: e.idleDays,
      }));

    const reorderSuggestions = enriched
      .filter((e) => e.status === 'low' || e.status === 'zero')
      .map((e) => {
        const target = e.maxStock > 0 ? e.maxStock : Math.max(e.reorderPoint * 2, e.reorderPoint + 1);
        const suggestedQty = Math.max(0, target - e.quantity);
        return {
          productId: e.productId,
          sku: e.sku,
          name: e.name,
          warehouse: e.warehouse,
          onHand: e.quantity,
          reorderPoint: e.reorderPoint,
          suggestedQty,
          estimatedCost: Math.round(suggestedQty * e.unitCost * 100) / 100,
        };
      })
      .filter((r) => r.suggestedQty > 0)
      .sort((a, b) => b.estimatedCost - a.estimatedCost)
      .slice(0, 15);

    const expiringLots = lots
      .filter((l) => l.expirationDate && l.expirationDate >= now && l.expirationDate <= new Date(now.getTime() + 60 * 86_400_000))
      .sort((a, b) => (a.expirationDate!.getTime() - b.expirationDate!.getTime()))
      .slice(0, 10)
      .map((l) => ({
        id: l.id,
        lotNumber: l.lotNumber,
        product: l.product?.name ?? '—',
        sku: l.product?.sku ?? '—',
        expirationDate: l.expirationDate!.toISOString(),
        daysLeft: Math.ceil((l.expirationDate!.getTime() - now.getTime()) / 86_400_000),
      }));

    const avgInventoryValue = totalValue;
    const turnoverProxy = avgInventoryValue > 0 ? Math.round((cogs30 * 12 / avgInventoryValue) * 100) / 100 : 0;

    const byWarehouse: Record<string, { skus: number; value: number; low: number }> = {};
    for (const e of enriched) {
      const wh = e.warehouse;
      if (!byWarehouse[wh]) byWarehouse[wh] = { skus: 0, value: 0, low: 0 };
      byWarehouse[wh].skus += 1;
      byWarehouse[wh].value += e.value;
      if (e.status === 'low' || e.status === 'zero') byWarehouse[wh].low += 1;
    }

    return {
      generatedAt: now.toISOString(),
      kpis: {
        skuLocations: enriched.length,
        totalValue: Math.round(totalValue * 100) / 100,
        zeroStock: zero.length,
        lowStock: low.length,
        overstock: overstock.length,
        deadStock: dead.length,
        deadStockValue: Math.round(dead.reduce((s, e) => s + e.value, 0) * 100) / 100,
        cogs30d: Math.round(cogs30 * 100) / 100,
        receiptsValue30d: Math.round(receiptsValue30 * 100) / 100,
        turnoverAnnualProxy: turnoverProxy,
        fillHealthyPct: enriched.length
          ? Math.round(((enriched.length - zero.length - low.length) / enriched.length) * 1000) / 10
          : 100,
        abcA: enriched.filter((e) => e.abc === 'A').length,
        abcB: enriched.filter((e) => e.abc === 'B').length,
        abcC: enriched.filter((e) => e.abc === 'C').length,
      },
      aging,
      trends: {
        inflow14d: Object.entries(inflowByDay).map(([date, qty]) => ({ date, qty })),
        outflow14d: Object.entries(outflowByDay).map(([date, qty]) => ({ date, qty })),
      },
      byWarehouse: Object.entries(byWarehouse)
        .map(([name, v]) => ({ name, ...v, value: Math.round(v.value * 100) / 100 }))
        .sort((a, b) => b.value - a.value),
      topMovers,
      slowMovers,
      reorderSuggestions,
      expiringLots,
      alerts: [
        ...(low.length ? [{ severity: 'warning' as const, message: `${contarEs(low.length, 'producto')} bajo el punto de reorden` }] : []),
        ...(zero.length ? [{ severity: 'danger' as const, message: `${contarEs(zero.length, 'producto')} sin existencia` }] : []),
        ...(dead.length ? [{ severity: 'warning' as const, message: `${contarEs(dead.length, 'producto')} sin movimiento en 90 días` }] : []),
        ...(expiringLots.length ? [{ severity: 'warning' as const, message: `${contarEs(expiringLots.length, 'lote')} ${expiringLots.length === 1 ? 'caduca' : 'caducan'} en 60 días o menos` }] : []),
      ],
    };
  }

  // ── Cycle Counts ──────────────────────────────────────────────────
  private generateCountNumber(companyId: number): Promise<string> {
    return this.folio.next('CYCLE_COUNT', companyId);
  }

  /**
   * Programa un conteo cíclico tomando snapshot del stock actual (expectedQty)
   * para cada producto del almacén (o el subconjunto indicado).
   */
  async scheduleCycleCount(
    dto: { warehouseId: number; scheduledFor: string; productIds?: number[]; notes?: string },
    userId: number,
    companyId?: number | null,
  ) {
    const warehouse = await this.prisma.warehouse.findUnique({ where: { id: dto.warehouseId } });
    assertCompanyAccess(warehouse, companyId ?? null, 'Almacén');
    const tenantId = requireCompanyId(companyId ?? warehouse!.companyId);

    const levels = await this.prisma.stockLevel.findMany({
      where: {
        warehouseId: dto.warehouseId,
        locationId: null,
        ...(dto.productIds?.length ? { productId: { in: dto.productIds } } : {}),
      },
      select: { productId: true, quantity: true },
    });
    if (!levels.length) {
      throw new BadRequestException('El almacén no tiene existencias para programar un conteo');
    }

    const countNumber = await this.generateCountNumber(tenantId);
    return this.prisma.cycleCount.create({
      data: {
        countNumber,
        warehouseId: dto.warehouseId,
        scheduledFor: new Date(dto.scheduledFor),
        notes: dto.notes?.trim() || null,
        companyId: tenantId,
        createdById: userId,
        items: {
          create: levels.map((l) => ({
            productId: l.productId,
            expectedQty: l.quantity,
          })),
        },
      },
      include: { items: { include: { product: { select: { id: true, name: true, sku: true } } } }, warehouse: { select: { id: true, name: true, code: true } } },
    });
  }

  async listCycleCounts(filters?: { warehouseId?: number; status?: string; companyId?: number | null }) {
    const where: any = {};
    if (filters?.warehouseId) where.warehouseId = filters.warehouseId;
    if (filters?.status) where.status = filters.status;
    if (filters?.companyId != null) where.companyId = filters.companyId;
    const conteos = await this.prisma.cycleCount.findMany({
      where,
      include: {
        warehouse: { select: { id: true, name: true, code: true } },
        _count: { select: { items: true } },
      },
      orderBy: { scheduledFor: 'desc' },
    });
    if (!conteos.length) return [];

    // El avance («2 de 3 contados») va en la lista; los renglones solo en el detalle.
    const yaContados = await this.prisma.cycleCountItem.groupBy({
      by: ['cycleCountId'],
      where: { cycleCountId: { in: conteos.map((c) => c.id) }, countedQty: { not: null } },
      _count: { _all: true },
    });
    const porConteo = new Map(yaContados.map((g) => [g.cycleCountId, g._count._all]));
    return conteos.map((c) => ({ ...c, contados: porConteo.get(c.id) ?? 0 }));
  }

  async getCycleCount(id: number, companyId?: number | null) {
    const cc = await this.prisma.cycleCount.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, name: true, code: true, companyId: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        createdBy: { select: { id: true, nombre: true, avatarUrl: true } },
        closedBy: { select: { id: true, nombre: true, avatarUrl: true } },
      },
    });
    if (!cc) throw new NotFoundException('Conteo no encontrado');
    assertCompanyAccess({ companyId: cc.warehouse.companyId }, companyId ?? null, 'Conteo');
    return cc;
  }

  /**
   * Captura el conteo físico de uno o más productos del conteo. Se puede
   * llamar varias veces (captura incremental) mientras el conteo siga abierto.
   *
   * La diferencia se saca contra lo que el sistema dice AL CONTAR, no contra la foto del día en que se
   * programó: si entre medio salió material, esa salida ya está descontada y ajustarla otra vez la restaba doble.
   */
  async recordCycleCountItems(
    cycleCountId: number,
    items: { productId: number; countedQty: number }[],
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const cc = await this.prisma.cycleCount.findFirst({
      where: { id: cycleCountId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(cc, tenantId, 'Conteo cíclico');
    if (cc.status === 'CLOSED' || cc.status === 'CANCELLED') {
      throw new BadRequestException('El conteo ya está cerrado o cancelado');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const countedQty = Number(item.countedQty);
        if (!Number.isFinite(countedQty) || countedQty < 0) {
          throw new BadRequestException(`Cantidad contada inválida para el producto #${item.productId}`);
        }
        const row = await tx.cycleCountItem.findFirst({
          where: { cycleCountId, productId: item.productId },
        });
        if (!row) throw new BadRequestException(`Producto #${item.productId} no forma parte de este conteo`);
        // Volver a mandar la misma captura no la recalcula: entre una y otra pudo haber un movimiento.
        if (row.countedQty != null && Number(row.countedQty) === countedQty) continue;
        const nivel = await tx.stockLevel.findFirst({
          where: { productId: item.productId, warehouseId: cc.warehouseId, locationId: null },
          select: { quantity: true },
        });
        const enSistema = Number(nivel?.quantity ?? 0);
        await tx.cycleCountItem.update({
          where: { id: row.id },
          data: {
            expectedQty: new Prisma.Decimal(enSistema),
            countedQty: new Prisma.Decimal(countedQty),
            varianceQty: new Prisma.Decimal(countedQty).minus(enSistema),
            countedAt: new Date(),
          },
        });
      }
      if (cc.status === 'SCHEDULED') {
        await tx.cycleCount.update({ where: { id: cycleCountId }, data: { status: 'IN_PROGRESS' } });
      }
    });

    return this.getCycleCount(cycleCountId, tenantId);
  }

  /**
   * Cierra el conteo: por cada producto con varianza distinta de cero genera
   * un StockMovement ADJUSTMENT (reutiliza createStockMovement — misma ruta
   * atómica y de WAC que usa el resto del módulo) y marca el conteo CLOSED.
   * Los productos sin captura de conteo se consideran sin varianza (no se ajustan).
   */
  async closeCycleCount(cycleCountId: number, userId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const cc = await this.prisma.cycleCount.findFirst({
      where: { id: cycleCountId, ...companyWhere(tenantId) },
      include: { items: true, warehouse: true },
    });
    assertCompanyAccess(cc, tenantId, 'Conteo cíclico');
    if (cc.status === 'CLOSED') throw new BadRequestException('El conteo ya está cerrado');
    if (cc.status === 'CANCELLED') throw new BadRequestException('El conteo está cancelado');

    // Lo que no se contó se queda como está (así lo dice la pantalla); sin nada contado no hay qué cerrar.
    if (!cc.items.some((i) => i.countedQty !== null)) {
      throw new BadRequestException('Cuenta al menos un artículo antes de cerrar');
    }

    // Si un cierre se cortó a la mitad, el reintento no vuelve a ajustar lo que ya se ajustó.
    const reference = `Conteo cíclico ${cc.countNumber}`;
    const yaAjustados = new Set(
      (
        await this.prisma.stockMovement.findMany({
          where: { reference, type: 'ADJUSTMENT', productId: { in: cc.items.map((i) => i.productId) }, ...companyWhere(tenantId) },
          select: { productId: true },
        })
      ).map((m) => m.productId),
    );

    for (const item of cc.items) {
      const variance = Number(item.varianceQty ?? 0);
      if (variance === 0 || yaAjustados.has(item.productId)) continue;

      const level = await this.prisma.stockLevel.findFirst({
        where: {
          productId: item.productId,
          warehouseId: cc.warehouseId,
          locationId: null,
          ...companyWhere(tenantId),
        },
        select: { unitCost: true },
      });
      const unitCost = level ? Number(level.unitCost) : 0;

      await this.createStockMovement(
        {
          type: 'ADJUSTMENT',
          productId: item.productId,
          ...(variance > 0
            ? { toWarehouseId: cc.warehouseId }
            : { fromWarehouseId: cc.warehouseId }),
          quantity: Math.abs(variance),
          unitCost,
          reference,
          notes: `Ajuste por conteo cíclico: esperado ${item.expectedQty}, contado ${item.countedQty}`,
        },
        userId,
        cc.companyId,
      );
    }

    return this.prisma.cycleCount.update({
      where: { id: cycleCountId },
      data: { status: 'CLOSED', closedAt: new Date(), closedById: userId },
      include: { items: { include: { product: { select: { id: true, name: true, sku: true } } } } },
    });
  }

  async cancelCycleCount(cycleCountId: number, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const cc = await this.prisma.cycleCount.findFirst({
      where: { id: cycleCountId, ...companyWhere(tenantId) },
    });
    assertCompanyAccess(cc, tenantId, 'Conteo cíclico');
    if (cc.status === 'CLOSED') throw new BadRequestException('No se puede cancelar un conteo ya cerrado');
    return this.prisma.cycleCount.update({ where: { id: cycleCountId }, data: { status: 'CANCELLED' } });
  }

  // ── Stock Reservations ────────────────────────────────────────────
  /**
   * Reserva stock (soft — no mueve físico): reduce el disponible mostrado en
   * stock/insights y valida que no se reserve más de lo disponible.
   */
  async createReservation(
    dto: {
      productId: number;
      warehouseId: number;
      quantity: number;
      reason: string;
      referenceType?: string;
      referenceId?: number;
      expiresAt?: string;
    },
    userId: number,
    /** Con ella la reserva entra en una transacción ya abierta: apartar varios artículos es todo o nada. */
    abierta?: Prisma.TransactionClient,
  ) {
    const quantity = Number(dto.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new BadRequestException('La cantidad a reservar debe ser mayor a cero');
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException('La reserva requiere un motivo');
    }

    const reservar = async (tx: Prisma.TransactionClient) => {
      const warehouse = await tx.warehouse.findUnique({ where: { id: dto.warehouseId }, select: { companyId: true } });
      if (!warehouse?.companyId) {
        throw new BadRequestException('Almacén inválido o sin empresa');
      }
      const level = await tx.stockLevel.findFirst({
        where: {
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          locationId: null,
          ...companyWhere(warehouse.companyId),
        },
      });
      const available = level ? Number(level.quantity) - Number(level.reservedQty) : 0;
      if (available < quantity) {
        throw new BadRequestException(`Disponible insuficiente para reservar: disponible ${available}, solicitado ${quantity}`);
      }

      const reservation = await tx.stockReservation.create({
        data: {
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          quantity: new Prisma.Decimal(quantity),
          reason: dto.reason.trim(),
          referenceType: dto.referenceType?.trim() || null,
          referenceId: dto.referenceId ?? null,
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
          companyId: warehouse.companyId,
          createdById: userId,
        },
      });

      // Entre la lectura de `available` y esta escritura cabe otra reserva.
      // Con un `update` simple las dos pasaban y `reservedQty` acababa por
      // encima de `quantity`: la misma pieza reservada dos veces. Postgres
      // reevalúa la condición al aplicar la fila, así que sólo una gana.
      const reservado = await tx.$executeRaw`
        UPDATE stock_levels
           SET "reservedQty" = "reservedQty" + ${new Prisma.Decimal(quantity)}
         WHERE id = ${level!.id}
           AND ("quantity" - "reservedQty") >= ${new Prisma.Decimal(quantity)}
      `;
      if (reservado === 0) {
        throw new BadRequestException(
          'Disponible insuficiente para reservar (otra reserva lo tomó al mismo tiempo)',
        );
      }

      return reservation;
    };
    return abierta ? reservar(abierta) : this.prisma.$transaction(reservar);
  }

  /**
   * Libera una reserva y devuelve el disponible.
   *
   * El orden importa. Antes se leía el estado, se recalculaba `reservedQty` a
   * mano y se escribía el valor absoluto; dos liberaciones simultáneas leían el
   * mismo valor, restaban lo mismo y escribían lo mismo, así que **una de las
   * dos restas se perdía** y esa cantidad quedaba reservada para siempre,
   * bloqueando ventas sin que nada lo señalara.
   *
   * Ahora se reclama primero la reserva con una condición sobre su estado: sólo
   * quien consigue pasarla de ACTIVE a RELEASED puede descontar, y el descuento
   * es relativo, no absoluto.
   */
  async releaseReservation(
    id: number,
    companyId?: number | null,
    { tx: abierta, consumida = false }: { tx?: Prisma.TransactionClient; consumida?: boolean } = {},
  ) {
    const tenantId = requireCompanyId(companyId);
    const liberar = async (tx: Prisma.TransactionClient) => {
      const reservation = await tx.stockReservation.findFirst({
        where: { id, ...companyWhere(tenantId) },
      });
      assertCompanyAccess(reservation, tenantId, 'Reserva');

      const reclamada = await tx.stockReservation.updateMany({
        where: { id, status: 'ACTIVE', ...companyWhere(tenantId) },
        data: { status: consumida ? 'CONSUMED' : 'RELEASED', releasedAt: new Date() },
      });
      if (reclamada.count === 0) {
        throw new BadRequestException('La reserva ya fue liberada o consumida');
      }

      const level = await tx.stockLevel.findFirst({
        where: {
          productId: reservation.productId,
          warehouseId: reservation.warehouseId,
          locationId: null,
          ...companyWhere(tenantId),
        },
      });
      if (level) {
        // GREATEST evita que un descuadre previo deje `reservedQty` negativo.
        await tx.$executeRaw`
          UPDATE stock_levels
             SET "reservedQty" = GREATEST(0, "reservedQty" - ${reservation.quantity})
           WHERE id = ${level.id}
        `;
      }

      return tx.stockReservation.findFirstOrThrow({ where: { id } });
    };
    return abierta ? liberar(abierta) : this.prisma.$transaction(liberar);
  }

  async listReservations(filters?: { productId?: number; warehouseId?: number; status?: string; companyId?: number | null }) {
    const where: any = {};
    if (filters?.productId) where.productId = filters.productId;
    if (filters?.warehouseId) where.warehouseId = filters.warehouseId;
    if (filters?.status) where.status = filters.status;
    else where.status = 'ACTIVE';
    if (filters?.companyId != null) where.companyId = filters.companyId;
    return this.prisma.stockReservation.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, nombre: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
