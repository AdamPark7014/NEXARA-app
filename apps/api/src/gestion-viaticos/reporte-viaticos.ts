/**
 * Reporte de viáticos: lo solicitado contra lo aprobado, lo comprobado y lo que falta comprobar o devolver, por mes o
 * por fechas y por persona (Adam, 18-12-2026: «que haga el sistema el versus del total del mes… o dinámico por fechas
 * de solicitados versus los que se comprobaron… y por persona»). Todo con código, sin IA.
 *
 * Cada viático cuenta en el mes de su solicitud (día de México). Lo comprobado sale de los tickets no rechazados (como
 * en «Comprobar con tickets»); un viático sin tickets usa su `montoComprobado` (la comprobación vieja, por foto).
 */
import { avanceComprobacion } from './comprobacion-tickets.js';
import { repetidosDeFilas, type FilaPapel } from './mismo-gasto.js';

const num = (v: unknown): number => {
  if (v && typeof v === 'object' && 'toNumber' in (v as object)) return (v as { toNumber: () => number }).toNumber();
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const c = (v: unknown) => Math.round(num(v) * 100);
const MX = 'America/Mexico_City';
const DIA = /^\d{4}-\d{2}-\d{2}$/;

export type ViaticoParaReporte = {
  id: number;
  usuarioId: number;
  nombre: string | null;
  estatus: string;
  fechaSolicitud: Date | string;
  montoSolicitado: unknown;
  montoAprobado: unknown;
  montoComprobado: unknown;
  tickets: ReadonlyArray<{ estado: string; monto: unknown } & Partial<FilaPapel>>;
};

export type Totales = {
  viaticos: number;
  solicitado: number;
  /** Lo autorizado y entregado (aprobado o pagado). */
  aprobado: number;
  /** Lo que se negó o recortó: solicitado − aprobado de los resueltos, más lo rechazado. */
  noAprobado: number;
  /** Solicitado que todavía espera firma. */
  enTramite: number;
  comprobado: number;
  /** Parte de lo comprobado que espera revisión de la gestora. */
  enRevision: number;
  /** Lo entregado que nadie ha comprobado: se comprueba o se devuelve. */
  porComprobar: number;
  /** Lo gastado de más (comprobado sobre lo entregado). */
  excedente: number;
  /** Comprobado ÷ aprobado, 0–100. */
  porcentaje: number;
};

export type FilaPersona = Totales & { usuarioId: number; nombre: string };
export type FilaMes = Totales & { mes: string };
export type ReporteViaticos = {
  desde: string;
  hasta: string;
  totales: Totales;
  personas: FilaPersona[];
  meses: FilaMes[];
};

type Acum = Omit<Totales, 'porcentaje'>;
const vacio = (): Acum => ({
  viaticos: 0, solicitado: 0, aprobado: 0, noAprobado: 0, enTramite: 0, comprobado: 0, enRevision: 0, porComprobar: 0, excedente: 0,
});

/** Lo que aporta un viático al reporte, en centavos. */
export function cifrasDeViatico(v: ViaticoParaReporte): Acum {
  const estatus = String(v.estatus || '');
  const solicitado = Math.max(0, c(v.montoSolicitado));
  const entregadoRaw = v.montoAprobado ?? v.montoSolicitado;
  const autorizado = estatus === 'Aprobado' || estatus === 'Pagado';
  const aprobado = autorizado ? Math.max(0, c(entregadoRaw)) : 0;
  let comprobado = 0;
  let enRevision = 0;
  if (v.tickets.length) {
    const a = avanceComprobacion(entregadoRaw, v.tickets, repetidosDeFilas(v.tickets, entregadoRaw));
    comprobado = Math.round(a.comprobado * 100);
    enRevision = Math.round((a.comprobado - a.aprobado) * 100);
  } else {
    comprobado = Math.max(0, c(v.montoComprobado));
  }
  return {
    viaticos: 1,
    solicitado,
    aprobado,
    noAprobado: estatus === 'Rechazado' ? solicitado : autorizado ? Math.max(0, solicitado - aprobado) : 0,
    enTramite: !autorizado && estatus !== 'Rechazado' ? solicitado : 0,
    comprobado,
    enRevision,
    porComprobar: autorizado ? Math.max(0, aprobado - comprobado) : 0,
    excedente: autorizado ? Math.max(0, comprobado - aprobado) : 0,
  };
}

const sumar = (a: Acum, b: Acum) => {
  for (const k of Object.keys(a) as (keyof Acum)[]) a[k] += b[k];
};
const cerrar = (a: Acum): Totales => ({
  viaticos: a.viaticos,
  solicitado: a.solicitado / 100,
  aprobado: a.aprobado / 100,
  noAprobado: a.noAprobado / 100,
  enTramite: a.enTramite / 100,
  comprobado: a.comprobado / 100,
  enRevision: a.enRevision / 100,
  porComprobar: a.porComprobar / 100,
  excedente: a.excedente / 100,
  porcentaje: a.aprobado > 0 ? Math.min(100, Math.round((Math.min(a.comprobado, a.aprobado) / a.aprobado) * 100)) : 0,
});

export const mesMexico = (d: Date | string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: MX, year: 'numeric', month: '2-digit' }).format(new Date(d)).slice(0, 7);

export function armarReporte(viaticos: ReadonlyArray<ViaticoParaReporte>, desde: string, hasta: string): ReporteViaticos {
  const total = vacio();
  const porPersona = new Map<number, { nombre: string; a: Acum }>();
  const porMes = new Map<string, Acum>();
  for (const v of viaticos) {
    const x = cifrasDeViatico(v);
    sumar(total, x);
    const p = porPersona.get(v.usuarioId) ?? { nombre: v.nombre?.trim() || `Persona ${v.usuarioId}`, a: vacio() };
    sumar(p.a, x);
    porPersona.set(v.usuarioId, p);
    const mes = mesMexico(v.fechaSolicitud);
    const m = porMes.get(mes) ?? vacio();
    sumar(m, x);
    porMes.set(mes, m);
  }
  const personas = [...porPersona.entries()]
    .map(([usuarioId, p]) => ({ usuarioId, nombre: p.nombre, ...cerrar(p.a) }))
    // Primero a quien más le falta comprobar; luego por lo aprobado.
    .sort((a, b) => b.porComprobar - a.porComprobar || b.aprobado - a.aprobado || a.nombre.localeCompare(b.nombre, 'es'));
  const meses = [...porMes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([mes, a]) => ({ mes, ...cerrar(a) }));
  return { desde, hasta, totales: cerrar(total), personas, meses };
}

/**
 * Rango del reporte en días de México. Sin fechas: el mes en curso. Solo `mes` (AAAA-MM): ese mes. Máximo 2 años.
 * Devuelve también los instantes UTC para consultar (`hasta` incluido: hasta el inicio del día siguiente).
 */
export function rangoReporte(q: { desde?: string; hasta?: string; mes?: string }, hoy = new Date()) {
  const diaHoy = new Intl.DateTimeFormat('en-CA', { timeZone: MX }).format(hoy);
  let desde: string;
  let hasta: string;
  if (q.mes && /^\d{4}-\d{2}$/.test(q.mes)) {
    desde = `${q.mes}-01`;
    const [y, m] = q.mes.split('-').map(Number);
    hasta = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  } else {
    desde = q.desde && DIA.test(q.desde) ? q.desde : `${diaHoy.slice(0, 7)}-01`;
    hasta = q.hasta && DIA.test(q.hasta) ? q.hasta : diaHoy;
  }
  if (hasta < desde) [desde, hasta] = [hasta, desde];
  // México no cambia de horario desde 2022: el día empieza a las 06:00 UTC.
  const inicio = new Date(`${desde}T06:00:00.000Z`);
  const fin = new Date(`${hasta}T06:00:00.000Z`);
  fin.setUTCDate(fin.getUTCDate() + 1);
  if (fin.getTime() - inicio.getTime() > 731 * 86_400_000) {
    throw new RangeError('Elige un rango de hasta 2 años.');
  }
  return { desde, hasta, inicio, fin };
}
