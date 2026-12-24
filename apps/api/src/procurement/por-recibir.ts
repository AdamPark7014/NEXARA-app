import { BadRequestException } from '@nestjs/common';
import { workDateKey } from '../common/time/workday.js';

/** Una orden en estos estados todavía espera mercancía. */
export const ESTADOS_POR_RECIBIR = ['CONFIRMED', 'PARTIALLY_RECEIVED'] as const;
/** Hasta cuándo se enseña lo recibido para poder deshacerlo. */
export const DIAS_DE_RECIBIDAS = 30;

const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** Las cantidades se guardan con 4 decimales: así 0.1 + 0.2 no deja «faltan 0.00000000000000004». */
export const redondear = (n: number): number => Math.round(n * 10_000) / 10_000;

export type PartidaRecibida = {
  purchaseOrderItemId: number;
  quantityReceived: number;
  quantityRejected?: number;
  lotNumber?: string;
  notes?: string;
};

type PartidaDeOrden = { id: number; productId?: number | null; description: string; quantity: unknown; receivedQty: unknown };

/**
 * Lo que llegó, revisado contra la orden: cantidades positivas, de esa orden, una vez cada partida y sin pasar de lo
 * que falta. Una cantidad de más o negativa movía existencias y cuenta por pagar sin que nadie lo notara.
 */
export function revisarPartidas(items: PartidaRecibida[] | undefined, orden: PartidaDeOrden[]): PartidaRecibida[] {
  const deLaOrden = new Map(orden.map((p) => [p.id, p]));
  const vistas = new Set<number>();
  const buenas: PartidaRecibida[] = [];
  for (const i of Array.isArray(items) ? items : []) {
    const partida = deLaOrden.get(Number(i?.purchaseOrderItemId));
    if (!partida) throw new BadRequestException(`Partida ${i?.purchaseOrderItemId} no pertenece a la orden de compra`);
    if (vistas.has(partida.id)) throw new BadRequestException(`«${partida.description}» viene dos veces`);
    vistas.add(partida.id);
    const recibida = redondear(Number(i.quantityReceived ?? 0));
    const rechazada = redondear(Number(i.quantityRejected ?? 0));
    if (!Number.isFinite(recibida) || !Number.isFinite(rechazada) || recibida < 0 || rechazada < 0) {
      throw new BadRequestException(`Revisa la cantidad de «${partida.description}»`);
    }
    if (recibida === 0 && rechazada === 0) continue;
    const falta = faltaDe(partida);
    if (recibida > falta) throw new BadRequestException(mensajeDeMas(partida.description, falta));
    buenas.push({ ...i, purchaseOrderItemId: partida.id, quantityReceived: recibida, quantityRejected: rechazada });
  }
  if (!buenas.length) throw new BadRequestException('Indica al menos una cantidad que haya llegado');
  return buenas;
}

export function faltaDe(p: { quantity: unknown; receivedQty: unknown }): number {
  return Math.max(0, redondear(Number(p.quantity) - Number(p.receivedQty)));
}

export function mensajeDeMas(descripcion: string, falta: number): string {
  return falta > 0
    ? `De «${descripcion}» solo faltan ${falta} por recibir. Si llegó de más, regístralo como entrada de almacén.`
    : `«${descripcion}» ya se recibió completo.`;
}

/** Lo que manda quien recibe desde Almacén. Sin costos: esos los captura Compras. */
export function leerRecepcion(body: unknown): { almacenId?: number; nota?: string; partidas: PartidaRecibida[] } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const partidas = (Array.isArray(b.partidas) ? b.partidas : []).map((r) => {
    const f = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    return { purchaseOrderItemId: Number(f.id), quantityReceived: Number(f.cantidad) };
  });
  const almacenId = Number(b.almacenId);
  const nota = texto(b.nota, 1000);
  return {
    partidas,
    ...(Number.isInteger(almacenId) && almacenId > 0 ? { almacenId } : {}),
    ...(nota ? { nota } : {}),
  };
}

type FilaOrden = {
  id: number;
  poNumber: string;
  status: string;
  expectedDate: Date | null;
  supplier: { name: string } | null;
  items: Array<PartidaDeOrden & { product: { sku: string | null; unitName: string | null } | null }>;
};

/** La orden como la ve quien recibe: qué falta por llegar, sin un solo precio. */
export function ordenPorRecibir(o: FilaOrden, hoy: string) {
  const esperada = o.expectedDate ? o.expectedDate.toISOString().slice(0, 10) : null;
  return {
    id: o.id,
    folio: o.poNumber,
    proveedor: o.supplier?.name ?? null,
    esperada,
    atrasada: Boolean(esperada && esperada < hoy),
    enParte: o.status === 'PARTIALLY_RECEIVED',
    partidas: o.items
      .map((p) => ({
        id: p.id,
        descripcion: p.description,
        sku: p.product?.sku ?? null,
        unidad: p.product?.unitName ?? null,
        /** Sin producto del catálogo se da por recibido, pero no suma existencias. */
        enCatalogo: Boolean(p.productId),
        pedido: Number(p.quantity),
        recibido: Number(p.receivedQty),
        falta: faltaDe(p),
      }))
      .filter((p) => p.falta > 0),
  };
}

type FilaRecepcion = {
  id: number;
  receiptNumber: string;
  createdAt: Date;
  receivedBy: { nombre: string | null } | null;
  purchaseOrder: { poNumber: string; supplier: { name: string } | null };
  items: Array<{ quantityReceived: unknown; purchaseOrderItem: { description: string } }>;
};

/** Lo que se recibió hace poco, sin precios: de aquí se deshace una recepción equivocada. */
export function recepcionReciente(r: FilaRecepcion) {
  return {
    id: r.id,
    folio: r.receiptNumber,
    orden: r.purchaseOrder.poNumber,
    proveedor: r.purchaseOrder.supplier?.name ?? null,
    dia: workDateKey(r.createdAt),
    quien: r.receivedBy?.nombre ?? null,
    articulos: r.items
      .map((i) => ({ descripcion: i.purchaseOrderItem.description, cantidad: Number(i.quantityReceived) }))
      .filter((i) => i.cantidad > 0),
  };
}
