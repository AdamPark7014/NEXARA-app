/**
 * La hora a la que de verdad se citó a cada quien, día por día.
 *
 * Una sola lectura para todo lo que mide puntualidad (tablero, asistencia, RH, supervisión, recordatorios, nómina):
 * el horario puesto para ese día (`HorarioDia`) y los permisos por horas ya aprobados. Antes cada módulo leía solo el
 * horario de siempre y a quien se citó a las 6:00 se le medía contra las 10:00.
 */
import type { PrismaService } from '../../prisma/prisma.service.js';
import { companyWhere } from '../../common/tenant/tenant-scope.js';
import { parseWorkDate, workDateColumn } from '../../common/time/workday.js';
import { HORARIO_DEFAULT, hmAMinutos, horaValida } from './horario-de.js';

export type PermisoHoras = { desde: string; hasta: string; /** Con goce: esas horas se pagan. */ conGoce?: boolean };

export type Citado = {
  /** Hora de entrada y salida puestas para ese día; null = las de siempre. */
  entrada: string | null;
  salida: string | null;
  graciaMin: number | null;
  /** Alguien puso ese día a mano: se le espera aunque sea su descanso. */
  programado: boolean;
  /** Permisos por horas aprobados ese día. */
  permisos: PermisoHoras[];
};

export type Citados = Map<string, Citado>;

export const claveCitado = (userId: number, fecha: string) => `${userId}:${fecha}`;

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * El horario ya con sus permisos: uno que cubre la entrada la recorre; uno que cubre la salida la adelanta. Un hueco a
 * media jornada no mueve ninguna de las dos. Un permiso que cubre todo el turno lo deja sin cambios (es día completo).
 */
export function conPermisos(entrada: string, salida: string, permisos: readonly PermisoHoras[]): { entrada: string; salida: string } {
  let e = hmAMinutos(entrada);
  let s = hmAMinutos(salida);
  if (e < 0 || s < 0 || s <= e) return { entrada, salida };
  const orden = permisos
    .map((p) => ({ d: hmAMinutos(p.desde), h: hmAMinutos(p.hasta) }))
    .filter((p) => p.d >= 0 && p.h > p.d)
    .sort((a, b) => a.d - b.d);
  for (const p of orden) if (p.d <= e && p.h > e && p.h < s) e = p.h;
  for (const p of [...orden].reverse()) if (p.h >= s && p.d < s && p.d > e) s = p.d;
  return { entrada: hhmm(e), salida: hhmm(s) };
}

/** Horario de un día: el puesto (o el de siempre) con sus permisos por horas encima. */
export function horarioCitado(
  base: { entrada: string | null; salida: string | null },
  citado: Citado | null | undefined,
): { entrada: string | null; salida: string | null } {
  const entrada = horaValida(citado?.entrada) ?? base.entrada;
  const salida = horaValida(citado?.salida) ?? base.salida;
  if (!entrada || !citado?.permisos.length) return { entrada, salida };
  const r = conPermisos(entrada, salida ?? HORARIO_DEFAULT.salida, citado.permisos);
  return { entrada: r.entrada, salida: salida ? r.salida : r.salida === HORARIO_DEFAULT.salida ? null : r.salida };
}

/**
 * Minutos de permiso que caen fuera de lo que sí trabajó (dentro del rango normal): los que se le reconocen para que
 * salir antes con permiso no le baje el sueldo.
 */
export function minutosDePermiso(
  permisos: readonly PermisoHoras[],
  trabajado: { entrada: string | null; salida: string | null },
  rango: { inicio: string; fin: string } = { inicio: HORARIO_DEFAULT.entrada, fin: HORARIO_DEFAULT.salida },
): number {
  const ri = hmAMinutos(rango.inicio);
  const rf = hmAMinutos(rango.fin);
  const e = trabajado.entrada ? hmAMinutos(trabajado.entrada) : -1;
  const s = trabajado.salida ? hmAMinutos(trabajado.salida) : -1;
  const cubiertos = new Set<number>();
  for (const p of permisos) {
    const d = Math.max(hmAMinutos(p.desde), ri);
    const h = Math.min(hmAMinutos(p.hasta), rf);
    for (let m = d; m < h; m++) if (!(e >= 0 && s > e && m >= e && m < s)) cubiertos.add(m);
  }
  return cubiertos.size;
}

type Cliente = Pick<PrismaService, 'horarioDia' | 'leaveRequest'>;

/** Lee los días puestos a mano y los permisos por horas aprobados. Sin las tablas (pruebas con mock), un mapa vacío. */
export async function leerCitados(
  prisma: unknown,
  /** `'todas'` solo para las tareas del sistema que ya recorren a cada persona de cada empresa. */
  companyId: number | null | 'todas',
  userIds: readonly number[],
  desde: string,
  hasta: string,
): Promise<Citados> {
  const out: Citados = new Map();
  const db = prisma as Partial<Cliente>;
  if (!userIds.length) return out;
  const rango = { gte: workDateColumn(parseWorkDate(desde)), lte: workDateColumn(parseWorkDate(hasta)) };
  const empresa = companyId === 'todas' ? {} : companyWhere(companyId);
  const ids = { in: [...userIds] };
  const de = (userId: number, fecha: Date): Citado => {
    const k = claveCitado(userId, fecha.toISOString().slice(0, 10));
    const c = out.get(k) ?? { entrada: null, salida: null, graciaMin: null, programado: false, permisos: [] };
    out.set(k, c);
    return c;
  };
  const [dias, permisos] = await Promise.all([
    Promise.resolve()
      .then(() => db.horarioDia?.findMany({ where: { ...empresa, userId: ids, fecha: rango } }))
      .catch(() => []),
    Promise.resolve()
      .then(() =>
        db.leaveRequest?.findMany({
          where: { ...empresa, userId: ids, status: 'APPROVED', horaDesde: { not: null }, startDate: rango },
          select: { userId: true, startDate: true, horaDesde: true, horaHasta: true, type: true },
        }),
      )
      .catch(() => []),
  ]);
  for (const d of dias ?? []) {
    const c = de(d.userId, d.fecha);
    c.entrada = horaValida(d.horaEntrada);
    c.salida = horaValida(d.horaSalida);
    c.graciaMin = d.graciaMin ?? null;
    c.programado = true;
  }
  for (const p of permisos ?? []) {
    if (horaValida(p.horaDesde) && horaValida(p.horaHasta)) de(p.userId, p.startDate).permisos.push({ desde: p.horaDesde!, hasta: p.horaHasta!, conGoce: p.type !== 'UNPAID' });
  }
  return out;
}
