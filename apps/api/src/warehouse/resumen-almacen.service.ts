import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PERMISSIONS } from '../common/permissions.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { workDateKey, workDateRange } from '../common/time/workday.js';
import { puedeVerPrecios, type Actor } from '../common/visibilidad/visibilidad.js';
import { canManageTools } from '../tool-requests/tools-access.js';
import { diaDePrestamo, diasTarde } from '../tool-requests/plazo-prestamo.js';
import { ReabastecimientoService } from './reabastecimiento.service.js';
import {
  claseDeMovimiento,
  filasBajoMinimo,
  skuDeDescripcion,
  textoDeDestino,
  type NivelParaResumen,
  type PedidoAbierto,
} from './resumen-almacen.js';

type Quien = Actor & { email?: string | null; permissions?: readonly string[] | null };

const PERSONA = { select: { id: true, nombre: true, avatarUrl: true } } as const;
const num = (v: unknown) => (v == null ? 0 : Number(v));

/** Cuánto tiempo un pedido ya ordenado sigue avisando «en camino» en el renglón del artículo. */
const DIAS_EN_CAMINO = 45;
const MOVIMIENTOS_A_LA_VISTA = 8;
const PRESTAMOS_A_LA_VISTA = 6;

/**
 * Lo primero que se ve al abrir Almacén: qué frena una obra, qué se movió hoy, qué herramienta anda fuera
 * y qué conteo toca. Una sola llamada, y cada bloque sale solo para quien puede abrirlo.
 */
@Injectable()
export class ResumenAlmacenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reabastecimiento: ReabastecimientoService,
  ) {}

  async resumen(actor: Quien, companyId?: number | null, ahora: Date = new Date()) {
    const tenantId = requireCompanyId(companyId);
    const hoy = workDateKey(ahora);
    const verHerramientas = this.puede(actor, PERMISSIONS.TOOLS_INVENTORY) || this.puede(actor, PERMISSIONS.TOOLS_MANAGE);

    const [existencias, calculos, pedidos, movimientos, herramientas, conteo] = await Promise.all([
      this.existencias(tenantId),
      this.reabastecimiento.listar(tenantId),
      this.pedidosAbiertos(tenantId, ahora),
      this.movimientosDeHoy(tenantId, hoy),
      verHerramientas ? this.herramientasPrestadas(tenantId, hoy) : Promise.resolve(null),
      this.conteo(tenantId, hoy),
    ]);

    const bajoMinimo = filasBajoMinimo(existencias.niveles, calculos, pedidos(existencias.niveles));
    return {
      hoy,
      articulos: existencias.articulos,
      bajoMinimo,
      /** Los renglones de «Reabastecimiento» (solo material circulante): la cuenta de su pestaña. */
      porReponer: calculos.length,
      movimientosDeHoy: movimientos,
      herramientas,
      conteo,
      // El dinero, solo para quien ve precios; los demás ven piezas.
      valor: puedeVerPrecios(actor) ? { total: existencias.valor, sinCosto: existencias.sinCosto } : null,
      puede: {
        mover: this.puede(actor, PERMISSIONS.STOCK_MANAGE),
        /** Entregar y recibir: solo quien administra herramientas, que es lo que el servidor acepta. */
        recibirHerramientas: verHerramientas && canManageTools(actor.email),
      },
    };
  }

  private puede(actor: Quien, permiso: string): boolean {
    return Boolean(actor.isSuperAdmin) || Boolean(actor.permissions?.includes(permiso));
  }

  private async existencias(tenantId: number) {
    const filas = await this.prisma.stockLevel.findMany({
      where: { warehouse: { ...companyWhere(tenantId), isActive: true } },
      select: {
        id: true,
        productId: true,
        quantity: true,
        unitCost: true,
        reorderPoint: true,
        minStock: true,
        maxStock: true,
        product: { select: { sku: true, name: true, unitName: true } },
        warehouse: { select: { name: true } },
        location: { select: { code: true } },
      },
    });
    const niveles: NivelParaResumen[] = filas.map((f) => ({
      stockLevelId: f.id,
      productId: f.productId,
      sku: f.product.sku,
      producto: f.product.name,
      unidad: f.product.unitName?.trim() || 'pz',
      almacen: f.warehouse.name,
      ubicacion: f.location?.code ?? null,
      existencia: num(f.quantity),
      minimoCapturado: num(f.reorderPoint) || num(f.minStock),
      maximoCapturado: num(f.maxStock),
    }));
    const conPiezas = filas.filter((f) => num(f.quantity) > 0);
    return {
      niveles,
      articulos: new Set(filas.map((f) => f.productId)).size,
      valor: Math.round(conPiezas.reduce((t, f) => t + num(f.quantity) * num(f.unitCost), 0) * 100) / 100,
      sinCosto: conPiezas.filter((f) => num(f.unitCost) <= 0).length,
    };
  }

  /** Lo que ya se le pidió a Compras y no ha llegado, para no pedirlo dos veces. */
  private async pedidosAbiertos(tenantId: number, ahora: Date) {
    const renglones = await this.prisma.purchaseRequisitionItem.findMany({
      where: {
        requisition: {
          ...companyWhere(tenantId),
          OR: [
            { status: { in: ['SUBMITTED', 'APPROVED'] } },
            { status: 'ORDERED', updatedAt: { gte: new Date(ahora.getTime() - DIAS_EN_CAMINO * 86_400_000) } },
          ],
        },
      },
      select: {
        productId: true,
        description: true,
        requisition: { select: { reqNumber: true, status: true, createdAt: true } },
      },
      orderBy: { id: 'desc' },
      take: 500,
    });
    return (niveles: readonly NivelParaResumen[]): Map<number, PedidoAbierto> => {
      const porSku = new Map(niveles.map((n) => [n.sku.toLowerCase(), n.productId]));
      const mapa = new Map<number, PedidoAbierto>();
      for (const r of renglones) {
        const id = r.productId ?? porSku.get(skuDeDescripcion(r.description)?.toLowerCase() ?? '');
        if (!id || mapa.has(id)) continue;
        const estado = r.requisition.status === 'ORDERED' ? 'EN_CAMINO' : r.requisition.status === 'APPROVED' ? 'APROBADO' : 'PEDIDO';
        mapa.set(id, { folio: r.requisition.reqNumber, estado, el: r.requisition.createdAt.toISOString() });
      }
      return mapa;
    };
  }

  private async movimientosDeHoy(tenantId: number, hoy: string) {
    const where = { ...companyWhere(tenantId), createdAt: workDateRange(hoy, hoy) };
    const [total, filas] = await Promise.all([
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.findMany({
        where,
        select: {
          id: true,
          type: true,
          quantity: true,
          reference: true,
          notes: true,
          createdAt: true,
          product: { select: { name: true, unitName: true } },
          project: { select: { title: true } },
          activity: { select: { anNumber: true, titulo: true, project: { select: { title: true } } } },
          purchaseOrder: { select: { poNumber: true } },
          fromWarehouse: { select: { name: true } },
          toWarehouse: { select: { name: true } },
          recibidoPor: PERSONA,
          createdBy: PERSONA,
        },
        orderBy: { createdAt: 'desc' },
        take: MOVIMIENTOS_A_LA_VISTA,
      }),
    ]);
    return {
      total,
      filas: filas.map((m) => ({
        id: m.id,
        clase: claseDeMovimiento(m.type),
        producto: m.product.name,
        cantidad: num(m.quantity),
        unidad: m.product.unitName?.trim() || 'pz',
        destino: textoDeDestino(m),
        // En una salida importa quién se la llevó; en lo demás, quién lo registró.
        persona: m.recibidoPor ?? m.createdBy ?? null,
        hora: m.createdAt.toISOString(),
      })),
    };
  }

  private async herramientasPrestadas(tenantId: number, hoy: string) {
    const [total, prestamos, porAprobar] = await Promise.all([
      this.prisma.toolInventoryItem.count({ where: { ...companyWhere(tenantId), status: { not: 'RETIRED' } } }),
      this.prisma.toolRequest.findMany({
        where: { ...companyWhere(tenantId), status: 'IN_USE' },
        select: {
          id: true,
          toolName: true,
          model: true,
          serialNumber: true,
          deliveryDate: true,
          startDate: true,
          expectedReturnDate: true,
          deliveryPhotos: true,
          usuario: PERSONA,
          proyecto: { select: { title: true } },
          servicioCliente: { select: { nombre: true } },
          activity: { select: { anNumber: true, titulo: true } },
        },
        orderBy: { expectedReturnDate: 'asc' },
      }),
      this.prisma.toolRequest.count({ where: { ...companyWhere(tenantId), status: 'PENDING' } }),
    ]);
    const filas = prestamos.map((p) => ({
      id: p.id,
      herramienta: p.toolName,
      modelo: p.model,
      serie: p.serialNumber,
      persona: p.usuario,
      desde: diaDePrestamo(p.deliveryDate ?? p.startDate),
      vuelve: diaDePrestamo(p.expectedReturnDate),
      tarde: diasTarde(p.expectedReturnDate, hoy),
      para: p.proyecto?.title ?? p.servicioCliente?.nombre ?? p.activity?.titulo ?? null,
      fotosEntrega: fotos(p.deliveryPhotos),
      entregadaEl: p.deliveryDate ? p.deliveryDate.toISOString() : null,
    }));
    return {
      total,
      prestadas: filas.length,
      tarde: filas.filter((f) => f.tarde > 0).length,
      porAprobar,
      filas: filas.slice(0, PRESTAMOS_A_LA_VISTA),
    };
  }

  /** El conteo que toca (el que ya se empezó o el más próximo) y cuándo se cerró el último de ese almacén. */
  private async conteo(tenantId: number, hoy: string) {
    const abiertos = await this.prisma.cycleCount.findMany({
      where: { ...companyWhere(tenantId), status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
      select: {
        id: true,
        countNumber: true,
        status: true,
        scheduledFor: true,
        warehouseId: true,
        warehouse: { select: { name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { scheduledFor: 'asc' },
      take: 50,
    });
    const toca = abiertos.find((c) => c.status === 'IN_PROGRESS') ?? abiertos[0] ?? null;
    const ultimo = await this.prisma.cycleCount.findFirst({
      where: { ...companyWhere(tenantId), status: 'CLOSED', ...(toca ? { warehouseId: toca.warehouseId } : {}) },
      select: { closedAt: true },
      orderBy: { closedAt: 'desc' },
    });
    const ultimoEl = ultimo?.closedAt ? workDateKey(ultimo.closedAt) : null;
    return {
      abiertos: abiertos.length,
      diasDesdeElUltimo: ultimoEl ? Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${ultimoEl}T00:00:00Z`)) / 86_400_000) : null,
      toca: toca
        ? {
            id: toca.id,
            folio: toca.countNumber,
            almacen: toca.warehouse.name,
            // `scheduledFor` es una columna de día: se lee tal cual, sin pasarla a hora de México.
            para: toca.scheduledFor.toISOString().slice(0, 10),
            articulos: toca._count.items,
            empezado: toca.status === 'IN_PROGRESS',
          }
        : null,
    };
  }
}

function fotos(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.map((f) => (typeof f === 'string' ? f : String((f as { url?: unknown } | null)?.url ?? ''))).filter(Boolean);
}
