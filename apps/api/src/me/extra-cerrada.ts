import type { PrismaService } from '../prisma/prisma.service.js';

/** Por qué el tiempo extra de ese día (`AAAA-MM-DD`) ya no se mueve; `null` si se puede. */
export async function extraYaCerrada(prisma: PrismaService, userId: number, dia: string, companyId: number): Promise<string | null> {
  const d = new Date(`${dia}T00:00:00.000Z`);
  const [pago, periodo, semana] = await Promise.all([
    prisma.employeePayment.findFirst({
      where: { companyId, userId, status: 'Pagado', deletedAt: null, periodFrom: { lte: d }, periodTo: { gte: d } },
      select: { id: true },
    }),
    prisma.nominaPagoPeriodo.findFirst({ where: { companyId, userId, anuladoAt: null, desde: { lte: d }, hasta: { gte: d } }, select: { id: true } }),
    prisma.nominaSemana.findFirst({ where: { companyId, estado: 'CERRADA', inicio: { lte: d }, fin: { gte: d } }, select: { id: true } }),
  ]);
  if (pago || periodo) return 'ya se pagó';
  return semana ? 'su semana de nómina está cerrada' : null;
}
