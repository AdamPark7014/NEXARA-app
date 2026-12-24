import { BadRequestException } from '@nestjs/common';
import { workDateKey } from '../common/time/workday.js';

export const PRIORIDADES_PEDIDO = ['NORMAL', 'URGENTE'] as const;
export const MAX_RENGLONES = 50;

export type RenglonPedido = { description: string; quantity: number; notes?: string };
export type PedidoCompra = { title: string; description?: string; priority: string; requiredDate?: string; items: RenglonPedido[] };

const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Lo que escribe quien pide, revisado. Sin costos: quien pide no los conoce y los pone quien compra. */
export function leerPedido(body: unknown, hoy: string = workDateKey(new Date())): PedidoCompra {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const title = texto(b.title, 200);
  if (title.length < 3) throw new BadRequestException('Escribe para qué es la compra');
  const crudos = Array.isArray(b.items) ? b.items : [];
  if (!crudos.length) throw new BadRequestException('Agrega al menos un material');
  if (crudos.length > MAX_RENGLONES) throw new BadRequestException(`Pide como máximo ${MAX_RENGLONES} materiales a la vez`);
  const items = crudos.map((r, i) => {
    const fila = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const description = texto(fila.description, 300);
    if (!description) throw new BadRequestException(`Escribe qué material es el renglón ${i + 1}`);
    const quantity = Number(fila.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
      throw new BadRequestException(`Revisa la cantidad de «${description}»`);
    }
    const notes = texto(fila.notes, 500);
    return { description, quantity, ...(notes ? { notes } : {}) };
  });
  const requiredDate = texto(b.requiredDate, 10);
  if (requiredDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requiredDate) || Number.isNaN(Date.parse(requiredDate))) {
      throw new BadRequestException('Revisa la fecha en que lo necesitas');
    }
    if (requiredDate < hoy) throw new BadRequestException('La fecha en que lo necesitas ya pasó');
  }
  const priority = (PRIORIDADES_PEDIDO as readonly string[]).includes(String(b.priority)) ? String(b.priority) : 'NORMAL';
  const description = texto(b.description, 1000);
  return { title, priority, items, ...(description ? { description } : {}), ...(requiredDate ? { requiredDate } : {}) };
}

const ETIQUETA_ESTADO: Record<string, string> = {
  DRAFT: 'Por aprobar',
  SUBMITTED: 'Por aprobar',
  APPROVED: 'Aprobado',
  REJECTED: 'Rechazado',
  ORDERED: 'Comprado',
  CANCELLED: 'Cancelado',
};

type Fila = {
  id: number;
  reqNumber: string;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  requiredDate: Date | null;
  createdAt: Date;
  approvedAt: Date | null;
  rejectionReason: string | null;
  approvedBy?: { nombre: string } | null;
  items: Array<{ id: number; description: string; quantity: unknown; notes: string | null }>;
};

/** Un pedido como lo ve quien lo hizo: sin costos ni proveedor. */
export function pedidoPropio(r: Fila) {
  const porAprobar = r.status === 'SUBMITTED' || r.status === 'DRAFT';
  return {
    id: r.id,
    folio: r.reqNumber,
    titulo: r.title,
    detalle: r.description,
    urgente: r.priority === 'URGENTE',
    estado: r.status,
    estadoTexto: ETIQUETA_ESTADO[r.status] ?? 'En trámite',
    paraCuando: r.requiredDate ? r.requiredDate.toISOString().slice(0, 10) : null,
    pedidoAt: r.createdAt,
    decididoAt: r.approvedAt,
    decidio: r.approvedBy?.nombre ?? null,
    motivoRechazo: r.rejectionReason,
    puedeCancelar: porAprobar,
    materiales: r.items.map((i) => ({ id: i.id, descripcion: i.description, cantidad: Number(i.quantity), notas: i.notes })),
  };
}
