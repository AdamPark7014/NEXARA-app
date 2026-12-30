/**
 * Cuántos minutos tarde entró cada quien HOY, para la lista de Asistencia (30-12-2026: «Entrada 10:47» no decía que iba tarde).
 *
 * No trae regla propia: la hora citada es la de `leerCitados` + `horarioDePersona`, a quién se le espera lo dice
 * `seLeEsperaHoy` (el del recordatorio) y el retardo lo mide `retardoDeEntrada` (el de los KPI). En fin de semana solo se
 * mide a quien alguien puso a mano ese día.
 */
import type { PrismaService } from '../prisma/prisma.service.js';
import { companyWhere } from '../common/tenant/tenant-scope.js';
import { workDateKey } from '../common/time/workday.js';
import { resolveAccessScheduleKey } from '../integra/access-schedule-defaults.js';
import { horarioDePersona, retardoDeEntrada } from '../me/kpis-equipo.js';
import { leerFestivos } from '../festivos/festivos-datos.js';
import { comoLeToca } from '../festivos/festivos-reglas.js';
import { claveCitado, horarioCitado, leerCitados } from './horario/citados.js';
import { seLeEsperaHoy } from './recordatorio-entrada.js';

export type PersonaDelDia = {
  id: number;
  roleKey?: string | null;
  tipoContrato?: string | null;
  role?: { orgRoleKey?: string | null } | null;
  /** Su primera entrada del día; sin ella no hay qué medir. */
  entrada: Date | null;
};

export async function retardosDelDia(
  prisma: PrismaService,
  companyId: number,
  fecha: string,
  personas: readonly PersonaDelDia[],
  jornadaEmpresa: Parameters<typeof horarioDePersona>[2],
): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  // La de quien entró anoche y sigue dentro no es de hoy: contra las 10:00 saldría doce horas tarde.
  const conEntrada = personas.filter((p) => p.entrada && workDateKey(p.entrada) === fecha);
  if (!conEntrada.length) return out;
  const ids = conEntrada.map((p) => p.id);
  const [propios, citados, festivos] = await Promise.all([
    prisma.workSchedule.findMany({
      where: { userId: { in: ids }, ...companyWhere(companyId) },
      select: { userId: true, horaEntrada: true, horaSalida: true, dias: true, graciaMin: true },
    }),
    leerCitados(prisma, companyId, ids, fecha, fecha),
    leerFestivos(prisma, companyId, fecha, fecha),
  ]);
  const propioDe = new Map(propios.map((h) => [h.userId, h]));
  for (const p of conEntrada) {
    const plantilla = resolveAccessScheduleKey({
      isActive: true,
      roleKey: p.roleKey ?? null,
      orgRoleKey: p.role?.orgRoleKey ?? null,
      tipoContrato: p.tipoContrato ?? null,
    });
    let horario = horarioDePersona(plantilla, propioDe.get(p.id) ?? null, jornadaEmpresa);
    const deHoy = citados.get(claveCitado(p.id, fecha));
    if (deHoy) {
      const h = horarioCitado(horario, deHoy);
      horario = { ...horario, entrada: h.entrada, salida: h.salida, graciaMin: deHoy.graciaMin ?? horario.graciaMin };
    }
    const programado = deHoy?.programado ?? false;
    const festivo = festivos[0] ? comoLeToca(festivos[0], { userId: p.id, conGuardia: false }) : null;
    if (!seLeEsperaHoy({ fecha, horario, conGuardia: false, programado, justificada: false, conPermiso: false, festivo })) continue;
    // Lo que alguien puso para ese día manda sobre el horario del festivo.
    const entrada = (programado ? null : festivo?.horario?.entrada) ?? horario.entrada;
    const { minutosTarde } = retardoDeEntrada(p.entrada!, { ...horario, entrada });
    if (minutosTarde > 0) out.set(p.id, minutosTarde);
  }
  return out;
}
