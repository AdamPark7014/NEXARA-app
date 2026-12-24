/**
 * «En tiempo y forma» (maqueta aprobada por Adam el 24-12-2026). Cálculo puro: no lee la base.
 *
 * - Una actividad cuenta si se entregó dentro de su día o su límite y con su evidencia completa.
 * - Lo que se cerró solo al terminar la jornada, o que un superior registró, es «No cumplida».
 * - El lugar del ranking sigue saliendo del índice contra lo planeado (`desempeno-reglas.ts`, Adam 12 y 13-12): esto lo
 *   acompaña y explica, no lo reemplaza.
 */
import { etiquetaCausa } from '../activities/incumplimiento.js';
import { sumarDias, type ActividadMedida } from './desempeno-reglas.js';

export type Forma = 'cumplida' | 'observada' | 'no_cumplida';
export type MotivoForma = 'cierre' | 'registrada' | 'tarde' | 'evidencia' | 'devuelta';
export type EvidenciaForma = 'completa' | 'incompleta' | 'no_aplica';

export type FormaActividad = {
  forma: Forma;
  /** Por qué no cuenta. Vacío si cuenta. */
  motivos: MotivoForma[];
  /** Causa que registró un superior o cuánto tarde se entregó. */
  detalle: string | null;
  evidencia: EvidenciaForma;
  /** 1–5 de la última revisión; null sin calificar. */
  estrellas: number | null;
};

export type ActividadConForma = ActividadMedida & { forma: FormaActividad | null };

export type EvidenciaLeida = {
  status?: string | null;
  completedAt?: Date | null;
  reviewStatus?: string | null;
  eficienciaScore?: number | null;
} | null;

function tardanza(min: number): string {
  if (min < 60) return `${Math.max(1, min)} min después`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h después`;
  const d = Math.round(min / (24 * 60));
  return `${d} ${d === 1 ? 'día' : 'días'} después`;
}

export function formaDe(a: {
  noCumplida: boolean;
  incumplimiento?: { origen: string; causa: string } | null;
  limite: Date | null;
  entregadaAt: Date | null;
  evidencia: EvidenciaLeida;
}): FormaActividad {
  const ev = a.evidencia;
  const completa = ev?.status === 'COMPLETED' || ev?.completedAt != null;
  const devuelta = ev?.reviewStatus === 'REJECTED';
  const evidencia: EvidenciaForma = ev == null ? 'no_aplica' : completa && !devuelta ? 'completa' : 'incompleta';
  const nota = Number(ev?.eficienciaScore);
  const estrellas = !a.noCumplida && nota >= 1 && nota <= 5 ? nota : null;

  if (a.noCumplida) {
    const manual = a.incumplimiento?.origen === 'MANUAL';
    return {
      forma: 'no_cumplida',
      motivos: [manual ? 'registrada' : 'cierre'],
      detalle: manual ? etiquetaCausa(a.incumplimiento?.causa) : null,
      evidencia,
      estrellas,
    };
  }
  const motivos: MotivoForma[] = [];
  let detalle: string | null = null;
  if (a.entregadaAt && a.limite && a.entregadaAt.getTime() > a.limite.getTime()) {
    motivos.push('tarde');
    detalle = tardanza(Math.round((a.entregadaAt.getTime() - a.limite.getTime()) / 60_000));
  }
  if (evidencia === 'incompleta') motivos.push(devuelta ? 'devuelta' : 'evidencia');
  return { forma: motivos.length ? 'observada' : 'cumplida', motivos, detalle, evidencia, estrellas };
}

export type ResumenForma = {
  /** Todo lo que se cerró en el periodo, cumplido o no. */
  total: number;
  /** Lo que sí se entregó. */
  hechas: number;
  enForma: number;
  enFormaPct: number | null;
  /** De lo entregado que pide evidencia, cuánto la trae completa. */
  evidenciaPct: number | null;
  /** Promedio con un decimal de lo calificado; null si nadie calificó o si quien mira no debe verlo. */
  estrellas: number | null;
  calificadas: number;
  noCumplidas: number;
};

const pct = (n: number, de: number) => (de ? Math.round((n / de) * 100) : null);

export function resumirForma(acts: ActividadConForma[]): ResumenForma {
  const con = acts.map((a) => a.forma).filter((f): f is FormaActividad => f != null);
  const hechas = con.filter((f) => f.forma !== 'no_cumplida');
  const piden = hechas.filter((f) => f.evidencia !== 'no_aplica');
  const notas = con.map((f) => f.estrellas).filter((n): n is number => n != null);
  const enForma = con.filter((f) => f.forma === 'cumplida').length;
  return {
    total: con.length,
    hechas: hechas.length,
    enForma,
    enFormaPct: pct(enForma, con.length),
    evidenciaPct: pct(piden.filter((f) => f.evidencia === 'completa').length, piden.length),
    estrellas: notas.length ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10 : null,
    calificadas: notas.length,
    noCumplidas: con.length - hechas.length,
  };
}

/** El periodo anterior del mismo tamaño: el mes calendario si es un mes completo; si no, los mismos días atrás. */
export function rangoAnterior(r: { desde: string; hasta: string }): { desde: string; hasta: string } {
  const antes = sumarDias(r.desde, -1);
  if (r.desde.endsWith('-01') && sumarDias(r.hasta, 1).endsWith('-01') && r.desde.slice(0, 7) === r.hasta.slice(0, 7)) {
    return { desde: `${antes.slice(0, 8)}01`, hasta: antes };
  }
  const dias = Math.round((Date.parse(`${r.hasta}T12:00:00Z`) - Date.parse(`${r.desde}T12:00:00Z`)) / 86_400_000);
  return { desde: sumarDias(antes, -dias), hasta: antes };
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const nombreDelDia = (dia: string) => DIAS[new Date(`${dia}T12:00:00Z`).getUTCDay()]!;

/**
 * Una frase para quien va a calificar: dónde se juntó lo que bajó el periodo. Sale de los datos, sin IA.
 * null cuando no hay nada que decir (sin actividades o una sola falla suelta).
 */
export function lecturaDeForma(acts: ActividadConForma[]): string | null {
  const con = acts.filter((a) => a.forma);
  if (!con.length) return null;
  const malas = con.filter((a) => a.forma!.forma !== 'cumplida');
  if (!malas.length) return con.length > 1 ? 'Entregó todo a tiempo y con su evidencia.' : null;
  if (malas.length < 2) return null;
  const ajenas = malas.filter((a) => a.forma!.motivos.includes('registrada'));
  const porDia = new Map<string, number>();
  for (const a of malas) porDia.set(a.dia, (porDia.get(a.dia) ?? 0) + 1);
  const [dia, n] = [...porDia].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]!;
  const pregunta = 'Antes de calificar, vale preguntar qué pasó.';
  if (n >= 2) return `${n} de las ${malas.length} se juntaron el ${nombreDelDia(dia)} ${Number(dia.slice(8))}. ${pregunta}`;
  if (ajenas.length * 2 >= malas.length) return `En ${ajenas.length} de ${malas.length} quedó anotada una causa. Revísala antes de calificar.`;
  return `Fueron ${malas.length} en días distintos. ${pregunta}`;
}
