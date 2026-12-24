/**
 * Lo que la nómina ya le devolvió a la persona de un viático que nadie había depositado (24-12-2026). Sus tickets
 * aprobados entran a la semana; si después alguien marcaba «Pagado» el viático completo, cobraba dos veces lo mismo.
 */
import { PERIODO_VIGENTE } from '../employee-payments/periodos/dias-pagados.js';
import type { TrailEntry } from '../common/rbac/hierarchical-approval.js';

export type TicketEnNomina = { id: number; monto: number };

/** Los que dejan un reembolso en la semana (`control-nomina.service.ts`). */
const ESTADOS = ['APROBADO', 'FACTURADO', 'NO_FACTURABLE'];
const PREFIJO = 'Reembolso ·';
const centavos = (x: unknown) => Math.round((Number(x) || 0) * 100);

type FilaCerrada = { pagoId: number | null; snapshot: unknown; semana: { estado: string } };

/** Los tickets devueltos que trae una foto de nómina (la fila de una semana o el detalle de un periodo). */
function reembolsosDe(foto: unknown): Map<number, number> {
  const r = new Map<number, number>();
  const detalle = (foto as { viaticosDetalle?: unknown } | null)?.viaticosDetalle;
  for (const d of Array.isArray(detalle) ? (detalle as Array<{ id?: unknown; concepto?: unknown; monto?: unknown }>) : []) {
    if (!String(d?.concepto ?? '').startsWith(PREFIJO) || centavos(d?.monto) <= 0) continue;
    r.set(Number(d.id), centavos(d.monto) / 100);
  }
  return r;
}

/**
 * Los reembolsos que de verdad se pagaron (o ya están en un pago): los de una semana cerrada con su pago vivo, y los de una
 * reabierta cuyo pago ya salió. Los de una semana en borrador todavía se recalculan.
 */
export function reembolsosCerrados(filas: readonly FilaCerrada[], estatusDePago: ReadonlyMap<number, string>): Map<number, number> {
  const r = new Map<number, number>();
  for (const f of filas) {
    const pago = f.pagoId == null ? undefined : estatusDePago.get(f.pagoId);
    if (!pago || pago === 'Anulado' || (f.semana.estado !== 'CERRADA' && pago !== 'Pagado')) continue;
    reembolsosDe(f.snapshot).forEach((monto, id) => r.set(id, monto));
  }
  return r;
}

export async function pagadoPorNomina(prisma: any, companyId: number, viaticoIds: readonly number[]): Promise<Map<number, TicketEnNomina[]>> {
  const r = new Map<number, TicketEnNomina[]>();
  if (!viaticoIds.length) return r;
  const tickets: Array<{ id: number; viaticoId: number; usuarioId: number }> = await prisma.viaticoTicket.findMany({
    where: { companyId, viaticoId: { in: [...viaticoIds] }, estado: { in: ESTADOS } },
    select: { id: true, viaticoId: true, usuarioId: true },
  });
  if (!tickets.length) return r;
  const filas: FilaCerrada[] = await prisma.nominaSemanaFila.findMany({
    where: { companyId, userId: { in: [...new Set(tickets.map((t) => t.usuarioId))] }, pagoId: { not: null } },
    select: { pagoId: true, snapshot: true, semana: { select: { estado: true } } },
  });
  const periodos: Array<{ detalle: unknown }> = await prisma.nominaPagoPeriodo.findMany({
    where: { AND: [PERIODO_VIGENTE], companyId, userId: { in: [...new Set(tickets.map((t) => t.usuarioId))] } },
    select: { detalle: true },
  });
  if (!filas.length && !periodos.length) return r;
  const pagos: Array<{ id: number; status: string }> = await prisma.employeePayment.findMany({
    where: { companyId, id: { in: filas.map((f) => f.pagoId) }, deletedAt: null },
    select: { id: true, status: true },
  });
  const pagados = reembolsosCerrados(filas, new Map(pagos.map((p) => [p.id, p.status])));
  // Un pago de periodo congela sus tickets y no se recalcula: mientras esté vivo, ya se devolvieron.
  for (const p of periodos) reembolsosDe(p.detalle).forEach((monto, id) => pagados.set(id, monto));
  for (const t of tickets) {
    const monto = pagados.get(t.id);
    if (monto) r.set(t.viaticoId, [...(r.get(t.viaticoId) ?? []), { id: t.id, monto }]);
  }
  return r;
}

export const sumaPorNomina = (t: readonly TicketEnNomina[] | undefined): number => (t ?? []).reduce((s, x) => s + centavos(x.monto), 0) / 100;

/** Lo que falta por depositar: lo autorizado menos lo que ya salió por nómina, nunca negativo. */
export const porDepositar = (autorizado: unknown, porNomina: number): number => Math.max(0, centavos(autorizado) - centavos(porNomina)) / 100;

/** Lo que se le añade a un viático por pagar cuando la nómina ya le devolvió algo; vacío si no. */
export const faltaDepositar = (v: { montoAprobado?: unknown; montoSolicitado?: unknown }, yaPagado: number) =>
  yaPagado > 0 ? { pagadoPorNomina: yaPagado, porDepositar: porDepositar(v.montoAprobado ?? v.montoSolicitado, yaPagado) } : {};

/** El depósito que se hizo descontando la nómina, si lo hubo, desde la última vez que se reabrió el pago. */
export function depositoConNomina(rastro: unknown): { monto: number; porNomina: TicketEnNomina[] } | null {
  const lista = Array.isArray(rastro) ? (rastro as TrailEntry[]) : [];
  const d = lista.slice(lista.map((e) => e?.action).lastIndexOf('revert') + 1).reverse().find((e) => e?.action === 'deposito');
  return d ? { monto: Number(d.monto) || 0, porNomina: d.porNomina ?? [] } : null;
}
