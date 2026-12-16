/**
 * Reparto del plan por persona (punto 3.5; Adam, 13-12-2026): «que dividan el trabajo entre las 4 personas, pero tú
 * puedas customizarlo a darle a cada quien el trabajo que tú creas apto… ¿cuánto te tiene que hacer cada persona por
 * día? Para que el proyecto se complete en los números de días que tenemos estipulados».
 *
 * El sistema propone el reparto parejo; quien lleva el proyecto lo ajusta por persona. Cálculo puro: no lee la base.
 */
import { diasDeTrabajoEntre, type PartidaPlan } from './proyecto-planeacion.js';

export type PersonaReparto = { userId: number; nombre: string };

/** Como se guarda dentro de `planeacion.reparto`: por partida (su concepto) y por persona (su id), la cantidad. */
export type RepartoGuardado = Record<string, Record<string, number>>;

export type EntradaReparto = { userId: number; concepto: string; cantidad: number };

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Solo se reparte lo que el plan sí cuenta: partidas con cantidad y con rendimiento. */
const vigentes = (partidas: readonly PartidaPlan[]) => partidas.filter((p) => p.cantidad > 0 && p.horasPorUnidad > 0);

/**
 * A todos lo mismo. Una cantidad entera no se parte (lo que sobra se lo llevan los primeros); una con decimales se
 * reparte a dos decimales y suma exacto.
 */
export function repartoParejo(partidas: readonly PartidaPlan[], userIds: readonly number[]): RepartoGuardado {
  const n = userIds.length;
  if (!n) return {};
  const reparto: RepartoGuardado = {};
  for (const p of vigentes(partidas)) {
    const escala = Number.isInteger(p.cantidad) ? 1 : 100;
    const total = Math.round(p.cantidad * escala);
    const base = Math.floor(total / n);
    const sobra = total - base * n;
    reparto[p.concepto] = Object.fromEntries(userIds.map((id, i) => [String(id), (base + (i < sobra ? 1 : 0)) / escala]));
  }
  return reparto;
}

/**
 * El reparto como lo ve la pantalla: por persona, cuánto de cada partida, sus horas y cuánto le toca por día para
 * terminar en los días estipulados; por partida, lo que falta por repartir. Sin ajuste guardado propone el parejo.
 */
export function leerReparto(e: {
  partidas: readonly PartidaPlan[];
  personas: readonly PersonaReparto[];
  guardado?: RepartoGuardado | null;
  /** Días de trabajo estipulados; con cero no se dice cuánto por día. */
  dias: number;
  /** Jornada del proyecto, para avisar si a alguien le toca más de lo que cabe en su día. */
  jornada: number;
}) {
  const partidas = vigentes(e.partidas);
  const dias = Math.max(0, Math.floor(e.dias || 0));
  const ajustado = Boolean(e.guardado && partidas.some((p) => e.guardado![p.concepto] && typeof e.guardado![p.concepto] === 'object'));
  const reparto = ajustado ? e.guardado! : repartoParejo(partidas, e.personas.map((x) => x.userId));
  const cantidadDe = (concepto: string, userId: number) => {
    const n = Number(reparto[concepto]?.[String(userId)] ?? 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const personas = e.personas.map((persona) => {
    const suyas = partidas.map((p) => {
      const cantidad = cantidadDe(p.concepto, persona.userId);
      return { concepto: p.concepto, cantidad, horas: r2(cantidad * p.horasPorUnidad), porDia: dias ? r1(cantidad / dias) : null };
    });
    const horas = r2(suyas.reduce((t, x) => t + x.horas, 0));
    const horasPorDia = dias ? r1(horas / dias) : null;
    return {
      userId: persona.userId,
      nombre: persona.nombre,
      partidas: suyas,
      horas,
      horasPorDia,
      pasaLaJornada: horasPorDia != null && horasPorDia > e.jornada,
    };
  });

  const resumen = partidas.map((p) => {
    const repartido = r2(e.personas.reduce((t, x) => t + cantidadDe(p.concepto, x.userId), 0));
    return { concepto: p.concepto, cantidad: p.cantidad, repartido, falta: r2(p.cantidad - repartido) };
  });

  return {
    origen: (ajustado ? 'AJUSTADO' : 'PAREJO') as 'AJUSTADO' | 'PAREJO',
    dias,
    personas,
    partidas: resumen,
    completo: resumen.every((p) => p.falta === 0),
  };
}

export type RepartoLeido = ReturnType<typeof leerReparto>;

/** Revisa el ajuste del responsable y lo deja como se guarda. No deja repartir más de lo que tiene el plan. */
export function validarReparto(
  partidas: readonly PartidaPlan[],
  userIds: readonly number[],
  entrada: readonly EntradaReparto[],
): { ok: true; reparto: RepartoGuardado } | { ok: false; error: string } {
  const plan = new Map(vigentes(partidas).map((p) => [p.concepto, p.cantidad]));
  const delEquipo = new Set(userIds);
  const reparto: RepartoGuardado = {};
  for (const x of entrada) {
    const concepto = String(x.concepto ?? '').trim();
    const cantidad = Number(x.cantidad);
    if (!plan.has(concepto)) return { ok: false, error: `«${concepto}» no está en el plan de este proyecto.` };
    if (!delEquipo.has(x.userId)) return { ok: false, error: 'Solo se reparte entre la gente de campo del equipo de este proyecto.' };
    if (!Number.isFinite(cantidad) || cantidad < 0) return { ok: false, error: 'Las cantidades del reparto van de cero en adelante.' };
    (reparto[concepto] ??= {})[String(x.userId)] = r2(cantidad);
  }
  for (const [concepto, porPersona] of Object.entries(reparto)) {
    for (const id of Object.keys(porPersona)) if (!(porPersona[id] > 0)) delete porPersona[id];
    const total = r2(Object.values(porPersona).reduce((t, n) => t + n, 0));
    if (total > plan.get(concepto)! + 0.005) {
      return { ok: false, error: `Repartiste ${total} de «${concepto}» y el plan tiene ${plan.get(concepto)}.` };
    }
    if (!Object.keys(porPersona).length) delete reparto[concepto];
  }
  return { ok: true, reparto };
}

/**
 * En cuántos días de trabajo tiene que quedar: los que hay entre el inicio y el fin del proyecto; si no tiene las
 * dos fechas (o están al revés), los que salen del plan con su gente y su jornada.
 */
export function diasEstipulados(e: { inicio: string | null; fin: string | null; diasPorSemana: number; diasDelPlan: number }): number {
  const entreFechas = e.inicio && e.fin && e.fin >= e.inicio ? diasDeTrabajoEntre(e.inicio, e.fin, e.diasPorSemana) : 0;
  return entreFechas || Math.max(0, Math.floor(e.diasDelPlan || 0));
}
