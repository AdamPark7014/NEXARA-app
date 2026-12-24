import { Prisma } from '@prisma/client';
import { periodoLargo } from '../recibos/recibo-reglas.js';
import { REGISTRO_VIGENTE } from '../pago-candado.js';

/**
 * Qué días de una persona ya se pagaron (24-12-2026). Se paga por semana, por lista o de cuándo a cuándo: ninguna forma puede
 * volver a pagar un día que otra ya pagó.
 */
export const PERIODO_VIGENTE: Prisma.NominaPagoPeriodoWhereInput = {
  anuladoAt: null,
  OR: [{ employeePaymentId: null }, { employeePayment: { deletedAt: null, status: { not: 'Anulado' } } }],
};

type Db = Pick<Prisma.TransactionClient, 'nominaPagoPeriodo' | 'nominaPagoRegistro' | 'employeePayment'>;
type Rango = { userIds: number[]; desde: string; hasta: string };

export type PeriodoPagado = { id: number; userId: number; desde: string; hasta: string };
export type DiasPagados = { userId: number; tipo: 'periodo' | 'semana' | 'lista'; id: number; desde: string; hasta: string };

/** Los días van como `date`: medianoche UTC. */
export const columna = (f: string) => new Date(`${f}T00:00:00.000Z`);
const clave = (d: Date) => d.toISOString().slice(0, 10);

/** Pagos de periodo vivos que tocan el rango. `salvoPagoId`: el propio pago, que no choca consigo mismo. */
export async function periodosVigentes(db: Pick<Db, 'nominaPagoPeriodo'>, companyId: number, r: Rango, salvoPagoId?: number): Promise<PeriodoPagado[]> {
  if (!r.userIds.length) return [];
  const filas = await db.nominaPagoPeriodo.findMany({
    where: { AND: [PERIODO_VIGENTE], companyId, userId: { in: r.userIds }, desde: { lte: columna(r.hasta) }, hasta: { gte: columna(r.desde) } },
    select: { id: true, userId: true, desde: true, hasta: true, employeePaymentId: true },
    orderBy: { desde: 'asc' },
  });
  return filas
    .filter((f) => salvoPagoId == null || f.employeePaymentId !== salvoPagoId)
    .map((f) => ({ id: f.id, userId: f.userId, desde: clave(f.desde), hasta: clave(f.hasta) }));
}

/** Todo lo ya pagado que toca el rango, sea cual sea la forma en que se pagó. */
export async function diasPagados(db: Db, companyId: number, r: Rango): Promise<DiasPagados[]> {
  if (!r.userIds.length) return [];
  const [periodos, registros, lista] = await Promise.all([
    periodosVigentes(db, companyId, r),
    db.nominaPagoRegistro.findMany({
      where: { ...REGISTRO_VIGENTE, companyId, userId: { in: r.userIds }, semana: { inicio: { lte: columna(r.hasta) }, fin: { gte: columna(r.desde) } } },
      select: { userId: true, semana: { select: { id: true, inicio: true, fin: true } } },
    }),
    db.employeePayment.findMany({
      where: {
        companyId,
        userId: { in: r.userIds },
        deletedAt: null,
        status: 'Pagado',
        periodFrom: { lte: columna(r.hasta) },
        periodTo: { gte: columna(r.desde) },
        nominaPagos: { none: {} },
        nominaPeriodos: { none: {} },
      },
      select: { id: true, userId: true, periodFrom: true, periodTo: true },
    }),
  ]);
  const semanas = new Map(registros.map((x) => [`${x.userId}:${x.semana.id}`, x]));
  return [
    ...periodos.map((p) => ({ ...p, tipo: 'periodo' as const })),
    ...[...semanas.values()].map((x) => ({ userId: x.userId, tipo: 'semana' as const, id: x.semana.id, desde: clave(x.semana.inicio), hasta: clave(x.semana.fin) })),
    ...lista.map((p) => ({ userId: p.userId, tipo: 'lista' as const, id: p.id, desde: clave(p.periodFrom), hasta: clave(p.periodTo) })),
  ];
}

/** «Ya se le pagó del 7 al 13 de diciembre de 2026. Elige otras fechas.» */
export function fraseDePagado(d: { desde: string; hasta: string }): string {
  return `Ya se le pagó del ${periodoLargo(d.desde, d.hasta)}`;
}
