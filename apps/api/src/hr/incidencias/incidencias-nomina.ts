import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { domingoDe, lunesDe } from '../../employee-payments/control-nomina.js';

/**
 * Pasar una incidencia a la nómina. Una falta usa el mismo renglón que «Aceptar» en el control de nómina
 * (`sugerido` + el día): así la sugerencia desaparece y el mismo día no se descuenta dos veces por dos caminos.
 */

const mediodia = (dia: string) => new Date(`${dia}T12:00:00.000Z`);

/** La semana de nómina de ese lunes, reclamada para escribir en ella; `null` si ya está cerrada. */
export async function semanaAbierta(tx: Prisma.TransactionClient, companyId: number, lunes: string): Promise<number | null> {
  const semana = await tx.nominaSemana.upsert({
    where: { companyId_inicio: { companyId, inicio: mediodia(lunes) } },
    create: { companyId, inicio: mediodia(lunes), fin: mediodia(domingoDe(lunes)) },
    update: {},
  });
  // Escritura condicional: bloquea la semana hasta el commit; un cierre simultáneo espera.
  const abierta = await tx.nominaSemana.updateMany({ where: { id: semana.id, companyId, estado: { not: 'CERRADA' } }, data: { fin: semana.fin } });
  return abierta.count === 1 ? semana.id : null;
}

/** La semana en que pasó o, si ya se cerró, la que corre. */
export async function semanaParaDescontar(tx: Prisma.TransactionClient, companyId: number, dia: string, hoy: string): Promise<{ id: number; lunes: string }> {
  for (const lunes of new Set([lunesDe(dia), lunesDe(hoy)])) {
    const id = await semanaAbierta(tx, companyId, lunes);
    if (id) return { id, lunes };
  }
  throw new BadRequestException('La semana de nómina está cerrada; no se puede aplicar.');
}

export async function descontar(
  tx: Prisma.TransactionClient,
  d: { companyId: number; semanaId: number; userId: number; dia: string; esFalta: boolean; concepto: string; monto: number; actorId: number },
): Promise<number> {
  if (d.esFalta) {
    const ya = await tx.nominaDescuento.findFirst({
      where: { companyId: d.companyId, userId: d.userId, sugerido: true, fecha: mediodia(d.dia) },
      select: { id: true },
    });
    if (ya) return ya.id;
  }
  const creado = await tx.nominaDescuento.create({
    data: {
      semanaId: d.semanaId,
      companyId: d.companyId,
      userId: d.userId,
      concepto: d.concepto.slice(0, 200),
      monto: d.monto,
      sugerido: d.esFalta,
      fecha: mediodia(d.dia),
      creadoPorId: d.actorId,
    },
    select: { id: true },
  });
  return creado.id;
}
