/**
 * Lo que la IA propuso contra lo que la persona dejó. Puro y sin IA: aquí se decide el veredicto de cada renglón del
 * registro (`registro-ia.ts`).
 */
import { camposCorregidos, empatar, type ActividadCreada, type PropuestaGuardada } from '../asistente/aprendizaje.js';
import type { Veredicto } from './registro-ia.js';

export type Cierre = { veredicto: Veredicto; corregido?: unknown; cambios?: string[]; entidadId?: number | null };

/**
 * «Asignar con IA»: cada propuesta contra la actividad creada. `usadas` se comparte entre los pedidos de una persona
 * para que dos pedidos no se queden con la misma actividad. `siguientes` son sus pedidos posteriores.
 */
export function cierreDeAsignacion(
  pedido: { dicho: string | null; en: Date; propuestas: PropuestaGuardada[] },
  creadas: ActividadCreada[],
  usadas: Set<number>,
  siguientes: Array<{ dicho: string | null }>,
): Cierre {
  // Contestó una pregunta o completó el pedido: se volvió a interpretar todo, y el que vale es el último.
  const dicho = pedido.dicho?.trim();
  if (dicho && siguientes.some((s) => s.dicho && s.dicho.trim().length > dicho.length && s.dicho.trim().startsWith(`${dicho}\n`))) {
    return { veredicto: 'CONTINUADA' };
  }
  const cambios = new Set<string>();
  const finales: Array<ActividadCreada | null> = [];
  for (const p of pedido.propuestas) {
    const a = empatar(p, pedido.en, creadas, usadas);
    finales.push(a);
    if (!a) {
      cambios.add('actividad quitada');
      continue;
    }
    usadas.add(a.id);
    for (const c of camposCorregidos(p, a)) cambios.add(c);
  }
  const hechas = finales.filter((a): a is ActividadCreada => a !== null);
  if (!hechas.length) return { veredicto: 'DESCARTADA' };
  return { veredicto: cambios.size ? 'CORREGIDA' : 'ACEPTADA', corregido: { actividades: finales }, cambios: [...cambios], entidadId: hechas[0]!.id };
}

export type CotizacionFinal = {
  id: number;
  createdAt: Date;
  salesClientId: number | null;
  clientName: string | null;
  projectName: string | null;
  items: Array<{ name: string; qty: number }>;
};

const plano = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * «Cotizar con IA»: la propuesta contra la cotización que la misma persona guardó después. Tiene que compartir al menos
 * una partida o el cliente: si no, es otra cotización.
 */
export function cierreDeCotizacion(
  pedido: { en: Date; resultado: unknown },
  cotizaciones: CotizacionFinal[],
  usadas: Set<number>,
  ventanaMs: number,
): Cierre {
  const p = (pedido.resultado ?? {}) as { salesClientId?: number | null; cliente?: string; partidas?: Array<{ nombre?: string; cantidad?: number }> };
  const propuestas = Array.isArray(p.partidas) ? p.partidas : [];
  const mismoCliente = (c: CotizacionFinal) =>
    p.salesClientId && c.salesClientId ? p.salesClientId === c.salesClientId : Boolean(plano(p.cliente)) && plano(p.cliente) === plano(c.clientName);
  let mejor: { c: CotizacionFinal; puntos: number } | null = null;
  for (const c of cotizaciones) {
    const dt = c.createdAt.getTime() - pedido.en.getTime();
    if (usadas.has(c.id) || dt < 0 || dt > ventanaMs) continue;
    const nombres = new Set(c.items.map((i) => plano(i.name)));
    const puntos = propuestas.filter((x) => nombres.has(plano(x.nombre))).length + (mismoCliente(c) ? 1 : 0);
    if (puntos && (!mejor || puntos > mejor.puntos)) mejor = { c, puntos };
  }
  if (!mejor) return { veredicto: 'DESCARTADA' };
  const { c } = mejor;
  usadas.add(c.id);
  const cambios: string[] = [];
  if (!mismoCliente(c)) cambios.push('cliente');
  const cantidades = new Map(c.items.map((i) => [plano(i.name), i.qty]));
  const propias = new Set(propuestas.map((x) => plano(x.nombre)));
  if (propuestas.some((x) => !cantidades.has(plano(x.nombre)))) cambios.push('partida quitada o cambiada');
  if (c.items.some((i) => !propias.has(plano(i.name)))) cambios.push('partida agregada');
  if (propuestas.some((x) => cantidades.has(plano(x.nombre)) && Number(cantidades.get(plano(x.nombre))) !== Number(x.cantidad))) cambios.push('cantidad');
  return {
    veredicto: cambios.length ? 'CORREGIDA' : 'ACEPTADA',
    corregido: { salesClientId: c.salesClientId, cliente: c.clientName, proyecto: c.projectName, partidas: c.items.map((i) => ({ nombre: i.name, cantidad: i.qty })) },
    cambios,
    entidadId: c.id,
  };
}

export type AcuerdoFinal = { tipo?: string; descripcion: string; responsableId?: number | null; fechaCompromiso?: string | null; prioridad?: string };

/** Los acuerdos que propuso la minuta contra los que se aprobaron. */
export function cambiosDeAcuerdos(propuestos: unknown[], finales: AcuerdoFinal[]): string[] {
  const cambios = new Set<string>();
  const quedan = finales.filter((a) => (a.tipo ?? 'ACUERDO') === 'ACUERDO');
  const vistos = new Set<AcuerdoFinal>();
  for (const x of propuestos as Array<{ descripcion?: string; responsable?: { id?: number } | null; fechaCompromiso?: string | null; prioridad?: string }>) {
    const f = quedan.find((a) => !vistos.has(a) && plano(a.descripcion) === plano(x?.descripcion));
    if (!f) {
      cambios.add('acuerdos: quitado o reescrito');
      continue;
    }
    vistos.add(f);
    if ((x.responsable?.id ?? null) !== (f.responsableId ?? null)) cambios.add('acuerdos: responsable');
    if ((x.fechaCompromiso ?? null) !== (f.fechaCompromiso ?? null)) cambios.add('acuerdos: fecha');
    if (f.prioridad && x.prioridad && f.prioridad !== x.prioridad) cambios.add('acuerdos: prioridad');
  }
  if (quedan.some((a) => !vistos.has(a))) cambios.add('acuerdos: agregado o reescrito');
  return [...cambios];
}
