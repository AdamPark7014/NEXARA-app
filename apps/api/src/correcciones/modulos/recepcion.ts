import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AccountingService } from '../../accounting/accounting.service.js';
import { FolioService } from '../../common/folio/folio.service.js';
import { PERMISSIONS } from '../../common/permissions.js';
import { ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL } from '../../common/platform-accounts.js';
import { ROLES, type RoleKey } from '../../common/rbac/roles.v2.js';
import { checkUrlAccess } from '../../common/rbac/url-matrix.js';
import { esDireccion } from '../../me/equipo-alcance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DIAS_DE_RECIBIDAS, redondear } from '../../procurement/por-recibir.js';
import { canManageAlmacen } from '../../warehouse/almacen-access.js';
import { dentroDeLaVentana, esReciente, type ActorCorreccion, type AplicarCorreccion, type ModuloCorregible } from '../correcciones-reglas.js';
import { PersonasCorreccionService } from '../personas.service.js';

const CLAVE = 'deshacer-recepcion';
type Tx = Prisma.TransactionClient;

/** Los mismos que reciben en «Por recibir»: quien solo consulta el almacén no deshace. */
export function puedeRecibir(actor: ActorCorreccion): boolean {
  if (esDireccion(actor)) return true;
  if (!actor.permissions?.includes(PERMISSIONS.STOCK_MANAGE)) return false;
  if (canManageAlmacen(actor.email)) return true;
  const rol = String(actor.roleKey ?? '');
  return (Object.values(ROLES) as string[]).includes(rol) && checkUrlAccess(rol as RoleKey, '/api/stock/por-recibir/1', 'POST').allowed;
}

/**
 * Una recepción de mercancía equivocada (`registro` = su id): se quita con todo lo que movió. Las piezas salen del almacén con
 * un ajuste, la orden vuelve a esperarlas, la cuenta por pagar que creó se quita y su póliza se revierte. Si las piezas ya
 * salieron, o la factura ya llegó o se pagó, no se deshace y se dice por qué.
 */
@Injectable()
export class RecepcionCorregible implements ModuloCorregible {
  readonly modulo = 'recepcion';
  private readonly logger = new Logger(RecepcionCorregible.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly personas: PersonasCorreccionService,
    private readonly folio: FolioService,
    private readonly contabilidad: AccountingService,
  ) {}

  async leer(registro: string, actor: ActorCorreccion, companyId: number) {
    const r = puedeRecibir(actor) ? await this.recepcion(this.prisma, registro, companyId) : null;
    if (!r) throw new NotFoundException('Esa recepción no existe');
    const base = { titulo: `${r.receiptNumber} de ${r.purchaseOrder.poNumber}`, personaId: r.receivedById };
    const ahora = new Date();
    if (!esReciente(r.createdAt, ahora, DIAS_DE_RECIBIDAS)) return { ...base, opciones: [] };
    const no = await this.porQueNo(this.prisma, r, companyId);
    if (no) return { ...base, titulo: `${base.titulo}: ${no}`, opciones: [] };

    const opcion = {
      clave: CLAVE,
      titulo: 'Se recibió mal',
      detalle: 'Las piezas salen del almacén y la orden vuelve a esperarlas, para que la recibas otra vez.',
      boton: 'Deshacer recepción',
      destructiva: true,
    };
    const suya = r.receivedById === actor.id;
    if (!suya || esDireccion(actor)) return { ...base, opciones: [this.personas.directa(opcion)] };
    if (dentroDeLaVentana(r.createdAt, ahora)) return { ...base, opciones: [this.personas.directa({ ...opcion, pideMotivo: false })] };
    const gente = await this.personas.activas(companyId);
    return {
      ...base,
      opciones: [
        this.personas.pedida(
          {
            ...opcion,
            tituloParaQuienDecide: `Deshacer la recepción ${base.titulo}`,
            decidenIds: this.personas.conCorreo([ENCARGADO_HERRAMIENTAS_ALMACEN_EMAIL], gente, actor.id),
          },
          gente,
        ),
      ],
    };
  }

  async aplicar({ registro, clave, datos, actor, companyId }: AplicarCorreccion): Promise<string> {
    if (clave !== CLAVE) throw new BadRequestException('Esa corrección no existe');
    if (!puedeRecibir(actor)) throw new BadRequestException('Solo quien mueve el almacén deshace una recepción');
    const previa = await this.recepcion(this.prisma, registro, companyId);
    if (!previa) throw new ConflictException('Esa recepción ya no existe: actualiza la pantalla');
    if (previa.journalEntry?.status === 'POSTED') {
      try {
        await this.contabilidad.exigirPeriodoAbierto(previa.journalEntry.date, companyId);
      } catch {
        throw new ConflictException('El mes contable de esa recepción ya está cerrado: pídelo a contabilidad');
      }
    }

    const poliza = await this.prisma.$transaction(async (tx) => {
      const r = await this.recepcion(tx, registro, companyId);
      if (!r) throw new ConflictException('Esa recepción ya no existe: actualiza la pantalla');
      const no = await this.porQueNo(tx, r, companyId);
      if (no) throw new ConflictException(`No se puede deshacer: ${no}`);

      // Las facturas primero: se quitan solo si nadie las pagó mientras tanto.
      const facturas = r.invoices;
      if (facturas.length) {
        const q = await tx.invoice.updateMany({
          where: { id: { in: facturas.map((f) => f.id) }, companyId, paidAmount: 0, cfdiUuid: null, payments: { none: {} }, vinculos: { none: {} } },
          data: { deletedAt: new Date() },
        });
        if (q.count !== facturas.length) throw new ConflictException('Su cuenta por pagar acaba de cambiar: actualiza la pantalla');
      }
      // Quien borra la recepción se queda con ella: un segundo toque ya no la encuentra ni saca las piezas otra vez.
      const borrada = await tx.goodsReceipt.deleteMany({ where: { id: r.id, companyId } });
      if (!borrada.count) throw new ConflictException('Alguien ya la deshizo: actualiza la pantalla');

      const movimientos = await this.movimientos(tx, r, companyId);
      for (const m of movimientos) await this.sacar(tx, m, r.receiptNumber, actor.id, companyId);

      for (const i of r.items) {
        if (Number(i.quantityReceived) <= 0) continue;
        const q = await tx.purchaseOrderItem.updateMany({
          where: { id: i.purchaseOrderItemId, receivedQty: { gte: i.quantityReceived } },
          data: { receivedQty: { decrement: i.quantityReceived } },
        });
        if (!q.count) throw new ConflictException('Lo recibido de la orden no cuadra con esta recepción: avisa a soporte');
      }
      const quedan = await tx.purchaseOrderItem.count({ where: { purchaseOrderId: r.purchaseOrderId, receivedQty: { gt: 0 } } });
      await tx.purchaseOrder.updateMany({
        where: { id: r.purchaseOrderId, status: { in: ['RECEIVED', 'PARTIALLY_RECEIVED'] } },
        data: { status: quedan ? 'PARTIALLY_RECEIVED' : 'CONFIRMED' },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'GoodsReceipt',
          entityId: r.id,
          action: 'recepcion_deshecha',
          previousData: JSON.parse(JSON.stringify({ recepcion: r, movimientos })),
          changes: { motivo: datos.motivo || 'La deshizo quien la recibió, al momento', orden: r.purchaseOrder.poNumber },
          userId: actor.id,
          companyId,
          source: 'correccion',
        },
      });
      return r.journalEntry?.status === 'POSTED' ? r.journalEntry : null;
    });

    if (poliza) {
      try {
        await this.contabilidad.reverseJournalEntry(poliza.id, actor.id, companyId);
      } catch (e) {
        this.logger.error(`Recepción ${registro} deshecha, pero su póliza ${poliza.entryNumber} no se revirtió: ${String(e)}`);
        return `Recepción deshecha. Falta revertir la póliza ${poliza.entryNumber}: avisa a contabilidad.`;
      }
    }
    return 'Recepción deshecha: la orden vuelve a esperar esa mercancía';
  }

  private async recepcion(tx: Tx | PrismaService, registro: string, companyId: number) {
    const id = Number(registro);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    return tx.goodsReceipt.findFirst({
      where: { id, companyId },
      include: {
        items: true,
        purchaseOrder: { select: { poNumber: true, status: true } },
        journalEntry: { select: { id: true, entryNumber: true, status: true, date: true } },
        invoices: {
          where: { deletedAt: null, isCancelled: false },
          select: { id: true, invoiceNumber: true, totalAmount: true, paidAmount: true, cfdiUuid: true, _count: { select: { payments: true, vinculos: true } } },
        },
      },
    });
  }

  /** Lo que esa recepción metió al almacén, según el kardex. */
  private movimientos(tx: Tx | PrismaService, r: Recepcion, companyId: number) {
    return tx.stockMovement.findMany({
      where: { companyId, type: 'RECEIPT', reference: r.receiptNumber, purchaseOrderId: r.purchaseOrderId, toWarehouseId: { not: null } },
      select: { id: true, productId: true, toWarehouseId: true, quantity: true, unitCost: true, product: { select: { name: true } } },
      orderBy: { id: 'asc' },
    });
  }

  private async porQueNo(tx: Tx | PrismaService, r: Recepcion, companyId: number): Promise<string | null> {
    if (r.invoices.some((f) => Number(f.paidAmount) > 0 || f._count.payments > 0)) return 'ya se pagó al proveedor';
    const ligada = await tx.movimientoVinculo.count({ where: { companyId, origen: 'RECEPCION', origenId: r.id } });
    if (ligada || r.invoices.some((f) => f.cfdiUuid || f._count.vinculos > 0)) return 'ya tiene la factura del proveedor';
    if (r.purchaseOrder.status === 'INVOICED') return 'la orden ya se facturó';

    const salen = new Map<string, { productId: number; warehouseId: number; nombre: string; cantidad: number }>();
    for (const m of await this.movimientos(tx, r, companyId)) {
      const llave = `${m.productId}:${m.toWarehouseId}`;
      const antes = salen.get(llave)?.cantidad ?? 0;
      salen.set(llave, { productId: m.productId, warehouseId: m.toWarehouseId!, nombre: m.product.name, cantidad: redondear(antes + Number(m.quantity)) });
    }
    for (const s of salen.values()) {
      const nivel = await tx.stockLevel.findFirst({
        where: { companyId, productId: s.productId, warehouseId: s.warehouseId, locationId: null },
        select: { quantity: true, reservedQty: true },
      });
      const hay = nivel ? redondear(Number(nivel.quantity) - Number(nivel.reservedQty)) : 0;
      if (hay < s.cantidad) return `de «${s.nombre}» llegaron ${s.cantidad} y solo quedan ${Math.max(0, hay)} libres en el almacén`;
    }
    return null;
  }

  /** Saca del almacén lo que entró y deja el costo promedio como estaba antes de esa entrada. */
  private async sacar(tx: Tx, m: Movimiento, folioRecepcion: string, actorId: number, companyId: number) {
    const nivel = await tx.stockLevel.findFirst({
      where: { companyId, productId: m.productId, warehouseId: m.toWarehouseId!, locationId: null },
      select: { id: true, quantity: true, reservedQty: true, unitCost: true },
    });
    const cantidad = new Prisma.Decimal(m.quantity);
    const cambio = () => new ConflictException('Las existencias acaban de cambiar: actualiza la pantalla');
    if (!nivel || nivel.quantity.minus(nivel.reservedQty).lt(cantidad)) throw cambio();
    const queda = nivel.quantity.minus(cantidad);
    const valor = nivel.quantity.times(nivel.unitCost).minus(cantidad.times(m.unitCost));
    const costo = queda.gt(0) && valor.gt(0) && Number(m.unitCost) > 0 ? valor.div(queda) : nivel.unitCost;
    const r = await tx.stockLevel.updateMany({
      where: { id: nivel.id, quantity: nivel.quantity, reservedQty: nivel.reservedQty },
      data: { quantity: queda, unitCost: costo },
    });
    if (!r.count) throw cambio();
    await tx.stockMovement.create({
      data: {
        movementNumber: await this.folio.next('STOCK_MOVEMENT', companyId),
        type: 'ADJUSTMENT',
        productId: m.productId,
        fromWarehouseId: m.toWarehouseId,
        quantity: cantidad,
        fromQtyBefore: nivel.quantity,
        fromQtyAfter: queda,
        unitCost: m.unitCost,
        totalCost: cantidad.times(m.unitCost),
        reference: folioRecepcion,
        notes: `Se deshizo la recepción ${folioRecepcion}`,
        createdById: actorId,
        companyId,
      },
    });
  }
}

type Recepcion = NonNullable<Awaited<ReturnType<RecepcionCorregible['recepcion']>>>;
type Movimiento = Awaited<ReturnType<RecepcionCorregible['movimientos']>>[number];
