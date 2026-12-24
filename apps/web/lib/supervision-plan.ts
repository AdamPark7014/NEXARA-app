import type { QueEs } from '@/components/base';
import { nuevoRenglonLocal, type PersonaCierre, type PlanRenglon } from './supervision-api';

/** Un renglón que todavía no se manda. `interna`: ya se dijo que no es de ningún proyecto ni cliente. */
export type Borrador = PlanRenglon & { interna?: boolean };

export function borradorDe(r: PlanRenglon, yaRevisado = false): Borrador {
  const { id, personaId, personaNombre, actividad, como, porque, clienteId, clienteNombre, proyectoId, proyectoNombre, actividadId, horarioEstimado, horarioFin, prioridad, actividadCreadaId } = r;
  return {
    ...nuevoRenglonLocal({
      id, personaId, personaNombre, actividad, como, porque, clienteId, clienteNombre, proyectoId, proyectoNombre, actividadId, prioridad, actividadCreadaId,
      horarioEstimado: horaDe(horarioEstimado) ?? horarioEstimado ?? '',
      horarioFin: horarioFin ?? '',
    }),
    // Lo ya guardado sin proyecto ni cliente es interno; lo que propone la IA se pregunta.
    interna: yaRevisado && !proyectoId && !clienteId && !proyectoNombre && !clienteNombre,
  };
}

/** Lo que se manda al servidor: sin las marcas de esta pantalla. */
export function paraMandar({ interna: _interna, ...r }: Borrador): PlanRenglon {
  void _interna;
  return r;
}

export function deQueEs(r: Borrador): QueEs | null {
  if (r.proyectoId) return 'PROYECTO';
  if (r.clienteId) return 'SERVICIO';
  return r.interna ? 'INTERNO' : null;
}

/** Lo que le falta a un renglón para poder mandarlo, en palabras; null si está completo. */
export function faltaEn(r: Borrador): string | null {
  const faltas = [!r.personaId && 'la persona', r.actividad.trim().length < 3 && 'qué va a hacer', !deQueEs(r) && 'de qué es'].filter(Boolean) as string[];
  if (!faltas.length) return null;
  return `Falta ${faltas.length > 1 ? `${faltas.slice(0, -1).join(', ')} y ${faltas[faltas.length - 1]}` : faltas[0]}`;
}

/** Primera hora que trae un texto, «HH:MM»; null si no trae. */
export function horaDe(texto: string | null | undefined): string | null {
  const m = /(\d{1,2}):(\d{2})/.exec(String(texto ?? ''));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]!.padStart(2, '0')}:${m[2]}`;
}

const sinCero = (h: string) => h.replace(/^0/, '');

/** «8:30 a 15:00», «desde las 8:30» o lo que hayan escrito. */
export function horario(r: Pick<PlanRenglon, 'horarioEstimado' | 'horarioFin'>): string {
  const desde = horaDe(r.horarioEstimado);
  const hasta = horaDe(r.horarioFin);
  if (desde && hasta) return `${sinCero(desde)} a ${sinCero(hasta)}`;
  if (desde && /^\s*\d{1,2}:\d{2}\s*$/.test(r.horarioEstimado)) return sinCero(desde);
  return r.horarioEstimado || '';
}

/** «17:00» → «5:00 p.m.» */
export function enDoce(hhmm: string | null | undefined): string {
  const h = horaDe(hhmm);
  if (!h) return '';
  const n = Number(h.slice(0, 2));
  return `${n % 12 || 12}:${h.slice(3)} ${n < 12 ? 'a.m.' : 'p.m.'}`;
}

/** La hora de México de un momento: «4:52 p.m.» */
export function horaDelDia(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return enDoce(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' }).format(d));
}

/** «jueves 17», o «jueves 17 de diciembre» con el mes. */
export function diaDe(fechaIso: string, conMes = false): string {
  const d = new Date(`${fechaIso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return fechaIso;
  return new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', ...(conMes ? { month: 'long' } : {}), timeZone: 'UTC' }).format(d).replace(',', '');
}

/**
 * Las tres cifras del cierre. «Hecho» cuenta lo entregado aunque falte revisarlo: quien lo hizo ya cumplió, y la
 * revisión es de su encargado.
 */
export function cifrasDelDia(totales: Record<string, number>): { planeado: number; hecho: number; fuera: number; enRevision: number } {
  const n = (k: string) => Number(totales?.[k] ?? 0);
  return {
    planeado: Math.max(0, n('programadas') - n('fuera_de_plan')),
    hecho: n('terminadas') + n('en_revision'),
    fuera: n('fuera_de_plan'),
    enRevision: n('en_revision'),
  };
}

export function hechasDe(p: PersonaCierre): number {
  return p.terminadas + p.en_revision;
}

/** Lo que conviene saber de alguien en una línea: asistencia y lo que no salió. */
export function notaDe(p: PersonaCierre): string {
  return [
    p.justificado ? 'Permiso o falta justificada' : p.falta ? 'Faltó' : p.retardo ? (p.minutosTarde ? `Llegó ${p.minutosTarde} min tarde` : 'Llegó tarde') : '',
    p.no_cumplidas ? (p.no_cumplidas === 1 ? '1 no cumplida' : `${p.no_cumplidas} no cumplidas`) : '',
    p.en_curso ? `${p.en_curso} en curso` : '',
    p.sin_empezar ? `${p.sin_empezar} sin empezar` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Primero quien no salió como debía, luego quien sigue, al final quien ya terminó. Los que no tenían nada van aparte. */
export function enOrdenDelCierre(personas: readonly PersonaCierre[]): { con: PersonaCierre[]; sin: PersonaCierre[] } {
  const peso = (p: PersonaCierre) => {
    if (p.no_cumplidas) return 0;
    if (p.falta && !p.justificado) return 1;
    return hechasDe(p) >= p.programadas ? 3 : 2;
  };
  const en = (a: PersonaCierre, b: PersonaCierre) => peso(a) - peso(b) || a.nombre.localeCompare(b.nombre, 'es');
  return { con: personas.filter((p) => p.programadas > 0).sort(en), sin: personas.filter((p) => !p.programadas).sort(en) };
}

const clave = (usuario: number, fecha: string) => `nexara.plan:${usuario}:${fecha}`;

/** Lo que se estaba armando sigue ahí al recargar o al volver más tarde. */
export function leerBorrador(usuario: number, fecha: string): Borrador[] {
  try {
    const filas = JSON.parse(window.localStorage.getItem(clave(usuario, fecha)) ?? '[]') as Borrador[];
    return Array.isArray(filas) ? filas.filter((r) => r && typeof r.id === 'string').map((r) => ({ ...nuevoRenglonLocal(), ...r })) : [];
  } catch {
    return [];
  }
}

export function guardarBorrador(usuario: number, fecha: string, filas: Borrador[]): void {
  try {
    if (filas.length) window.localStorage.setItem(clave(usuario, fecha), JSON.stringify(filas));
    else window.localStorage.removeItem(clave(usuario, fecha));
    // Los de días que ya pasaron no se vuelven a usar.
    const hoy = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    for (const k of Object.keys(window.localStorage)) if (k.startsWith('nexara.plan:') && k.slice(-10) < hoy) window.localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento: el plan vive mientras la pantalla esté abierta */
  }
}
