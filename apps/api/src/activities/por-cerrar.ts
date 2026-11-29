/**
 * «Lo que quedaría No cumplida si esta persona checara su salida ahora».
 *
 * Un solo sitio para la consulta: la usan el freno de salida (`attendance.service.ts`, una persona) y el aviso antes
 * del cierre (`recordatorio-cierre.service.ts`, varias a la vez). Si las dos preguntaran distinto, el aviso prometería
 * una cosa y la salida haría otra.
 *
 * Cuenta una actividad para una persona si: sigue abierta (Pendiente, Asignada, En Proceso o Rechazada), su límite de
 * entrega cae hoy o antes (y después de la fecha desde la que rige «No cumplida»), la persona es de quienes la
 * ejecutan y todavía no entregó su parte.
 */
import { companyWhere } from '../common/tenant/tenant-scope.js';
import { workDayEnd } from '../common/time/workday.js';
import { ACTIVITY_STATUS, statusVariants } from './activity-status.js';
import { NO_CUMPLIDA_VIGENTE_DESDE } from './incumplimiento.js';
import { ejecutoresDeActividad, yaEntrego } from './recordatorios-jornada.js';
import { limiteDeEntrega } from './semaforo-actividad.js';

export type ActividadPorCerrar = { id: number; folio: string; titulo: string };

/** Tope de actividades leídas por consulta (el mismo que tenía el freno de salida). */
export const POR_CERRAR_TOPE = 50;

export async function buscarPorCerrar(
  prisma: { activity: { findMany(args: any): Promise<any[]> } },
  entrada: { userIds: readonly number[]; companyId?: number | null; ahora: Date; tope?: number },
): Promise<Map<number, ActividadPorCerrar[]>> {
  const ids = [...new Set(entrada.userIds)].filter((id) => Number.isInteger(id) && id > 0);
  const salida = new Map<number, ActividadPorCerrar[]>();
  if (ids.length === 0) return salida;
  const finDelDia = workDayEnd(entrada.ahora);
  const quien = ids.length === 1 ? ids[0] : { in: ids };
  const abiertas = await prisma.activity.findMany({
    where: {
      ...(entrada.companyId == null ? {} : companyWhere(entrada.companyId)),
      deletedAt: null,
      estatus: {
        in: [
          ACTIVITY_STATUS.PENDIENTE,
          ACTIVITY_STATUS.ASIGNADA,
          ACTIVITY_STATUS.EN_PROCESO,
          ACTIVITY_STATUS.RECHAZADA,
        ].flatMap((s) => statusVariants(s)),
      },
      OR: [{ responsableId: quien }, { assignees: { some: { userId: quien, retiradoAt: null } } }],
      AND: [
        {
          OR: [
            { periodoFin: { lte: finDelDia } },
            { periodoFin: null, fechaMaxima: { lte: finDelDia } },
            { periodoFin: null, fechaEntregaEsperada: { lte: finDelDia } },
          ],
        },
      ],
    },
    select: {
      id: true,
      anNumber: true,
      titulo: true,
      responsableId: true,
      assignmentCharge: true,
      fechaInicio: true,
      fechaMaxima: true,
      fechaEntregaEsperada: true,
      periodoInicio: true,
      periodoFin: true,
      assignees: {
        where: { retiradoAt: null },
        select: { userId: true, rol: true, asignadoAt: true, finRealAt: true },
      },
      activityEvidences: { select: { userId: true, status: true } },
    },
    // Sin orden, el corte por `take` dependía del orden físico de la tabla (casi siempre lo más viejo, que se descarta
    // abajo por ser anterior a NO_CUMPLIDA_VIGENTE_DESDE). Con `id desc` el corte se queda con lo más reciente y es el
    // mismo en cada corrida. El `where` y el descarte en memoria no cambian: de ellos cuelga el freno de salida.
    orderBy: { id: 'desc' },
    take: entrada.tope ?? POR_CERRAR_TOPE,
  });

  const pedidos = new Set(ids);
  for (const a of abiertas as any[]) {
    const limite = limiteDeEntrega(a);
    if (!limite || limite.getTime() < NO_CUMPLIDA_VIGENTE_DESDE.getTime()) continue;
    if (limite.getTime() > finDelDia.getTime()) continue;
    const ejecutores = ejecutoresDeActividad({
      ...a,
      assignees: (a.assignees ?? []).map((m: any) => ({ ...m, rol: String(m.rol) })),
    });
    for (const userId of ejecutores) {
      if (!pedidos.has(userId) || yaEntrego(userId, a)) continue;
      const lista = salida.get(userId) ?? [];
      lista.push({ id: Number(a?.id ?? 0), folio: String(a?.anNumber ?? ''), titulo: String(a?.titulo ?? '') });
      salida.set(userId, lista);
    }
  }
  return salida;
}
