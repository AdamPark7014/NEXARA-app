/**
 * Choques de agenda al planear (Adam, 16-12-2026): si alguien ya está planeado ese día en otro proyecto, el sistema lo
 * dice. Se puede mover, pero solo lo deciden los responsables de los dos proyectos, y al otro se le avisa.
 *
 * Aquí se decide, sin consultar nada. Un renglón sin proyecto (interno o de un cliente de servicio) no choca: solo se
 * compara un proyecto contra otro.
 */
import type { PlanRenglon } from './plan-renglones.js';

export type ProyectoDelPlan = { id: number; nombre: string; responsableId: number | null };

/** Trabajo que alguien ya tiene ese día: una actividad, o un renglón que otra persona planeó y falta programar. */
export type OcupacionDelDia = {
  personaId: number;
  proyectoId: number;
  titulo: string;
  actividadId: number | null;
  /** Renglón de otro plan, para no compararlo consigo mismo. */
  planId?: number;
};

export type Choque = {
  proyectoId: number;
  proyecto: string;
  titulo: string;
  actividadId: number | null;
  /** Responsables de los dos proyectos: los únicos que lo pueden mover. */
  deciden: Array<{ id: number; nombre: string }>;
  /** Ya lo decidió quien puede (o no hay a quién preguntarle). */
  resuelto: boolean;
  /** Dijeron que no se mueve. */
  negado: boolean;
  /** Quién lo decidió, cuando fue con el botón. */
  decidio: string | null;
};

export type ContextoChoque = {
  planId: number;
  /** Quien hizo el plan: si es responsable de uno de los dos proyectos, al mandarlo ya lo decidió. */
  autorId: number;
  proyectos: ReadonlyMap<number, ProyectoDelPlan>;
  nombres: ReadonlyMap<number, string>;
  ocupaciones: readonly OcupacionDelDia[];
};

export function choqueDe(r: PlanRenglon, ctx: ContextoChoque): Choque | null {
  if (!r.personaId || !r.proyectoId) return null;
  const otra = ctx.ocupaciones.find(
    (o) =>
      o.personaId === r.personaId &&
      o.proyectoId !== r.proyectoId &&
      o.planId !== ctx.planId &&
      (o.actividadId == null || o.actividadId !== r.actividadCreadaId),
  );
  if (!otra) return null;
  const ids = [ctx.proyectos.get(r.proyectoId)?.responsableId, ctx.proyectos.get(otra.proyectoId)?.responsableId];
  const deciden = [...new Set(ids)]
    .filter((id): id is number => id != null && ctx.nombres.has(id))
    .map((id) => ({ id, nombre: ctx.nombres.get(id)! }));
  const dicho = r.mover ?? null;
  const negado = dicho?.si === false;
  return {
    proyectoId: otra.proyectoId,
    proyecto: ctx.proyectos.get(otra.proyectoId)?.nombre ?? 'otro proyecto',
    titulo: otra.titulo,
    actividadId: otra.actividadId,
    deciden,
    resuelto: !negado && (dicho?.si === true || !deciden.length || deciden.some((p) => p.id === ctx.autorId)),
    negado,
    decidio: dicho?.por ?? null,
  };
}

const lista = (nombres: string[]): string => (nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}` : (nombres[0] ?? ''));

/** «el jueves 17 de diciembre» para los avisos. */
export function diaEnPalabras(fechaIso: string): string {
  const d = new Date(`${fechaIso}T12:00:00Z`);
  return new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d).replace(',', '');
}

/** Lo que responde el servidor cuando quien programa no lo puede mover. */
export function porQueNoSeMueve(persona: string, choque: Choque, fechaIso: string): string {
  const quien = persona || 'Esa persona';
  if (choque.negado) return `${choque.decidio ?? 'El responsable'} dijo que ${quien} se queda en «${choque.proyecto}» el ${diaEnPalabras(fechaIso)}. Elige a otra persona.`;
  return `${quien} ya está planeado el ${diaEnPalabras(fechaIso)} en «${choque.proyecto}». Solo lo ${choque.deciden.length > 1 ? 'pueden' : 'puede'} mover ${lista(choque.deciden.map((p) => p.nombre))}.`;
}

/** Primera hora que trae el horario («8:30 a 15:00», «09:00») como `HH:MM`, o null. */
export function horaDe(texto: string | null | undefined): string | null {
  const m = /(\d{1,2}):(\d{2})/.exec(String(texto ?? ''));
  if (!m) return null;
  const [h, min] = [Number(m[1]), Number(m[2])];
  return h > 23 || min > 59 ? null : `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** Minutos entre dos horas del mismo día; null si falta una o quedan al revés. */
export function minutosEntre(desde: string | null, hasta: string | null): number | null {
  if (!desde || !hasta) return null;
  const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const total = min(hasta) - min(desde);
  return total > 0 ? total : null;
}
