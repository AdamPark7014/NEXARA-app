/**
 * Lo que la pantalla de Cotizaciones dice de cada una sin abrirla (maqueta aprobada por Adam el 24-12-2026): cuánto
 * margen deja contra la meta, qué grupo la jala hacia abajo y las cuatro cifras de arriba.
 *
 * Módulo puro (sin Nest ni Prisma). El margen se mide igual que para enviarla (`cuentasDeMargen`): sobre el costo y
 * sin IVA. Lo que no se puede medir va en `null`; aquí no se supone un costo.
 */
import { cuentasDeMargen, type PartidaParaMargen } from '../workflow/approval-thresholds.js';
import { VALORES_POR_OMISION_COTIZACION } from './cotizacion-valores.js';
import { ETIQUETA_GRUPO, GRUPOS, grupoDePartida, type PartidaAgrupable } from './partidas-grupos.js';

/** La meta: el margen con el que abre una cotización nueva. */
export const META_MARGEN: number = VALORES_POR_OMISION_COTIZACION.marginPercent;

/** Un borrador que lleva más de esto sin moverse es «viejo». */
export const DIAS_BORRADOR_VIEJO = 15;

/** Cuál lista: todo lo vivo, lo que sigue sin destino, lo que ya se mandó al suyo o lo vencido. */
export type ListaDeCotizaciones = 'todas' | 'trabajo' | 'mandadas' | 'archivo';

type Partida = PartidaParaMargen & PartidaAgrupable;

export type MargenDePantalla = {
  porcentaje: number | null;
  meta: number;
  /** Debajo de este la autoriza dirección. `null` = la empresa lo apagó. */
  minimo: number | null;
  /** Lo que falta vender (sin IVA) para llegar a la meta. `null` si ya llegó o no se puede medir. */
  falta: number | null;
  /** Partidas sin costo ni margen: por ellas no se puede medir. */
  sinCosto: number;
  /** El grupo que menos deja, si es el que la tiene debajo de la meta. */
  flojo: { grupo: string; etiqueta: string; porcentaje: number } | null;
};

const vacio = (v: unknown) => v == null || v === '';
const centavos = (n: number) => Math.round(n * 100) / 100;

export function margenParaPantalla(partidas: readonly Partida[], general: unknown, minimo: number | null | undefined): MargenDePantalla {
  const { porcentaje, venta, costo } = cuentasDeMargen(partidas, general);
  const base = { porcentaje, meta: META_MARGEN, minimo: minimo ?? null };
  if (porcentaje == null || venta == null || costo == null) {
    const sinCosto = vacio(general) ? partidas.filter((p) => vacio(p.unitCost) && vacio(p.marginPercent)).length : 0;
    return { ...base, falta: null, sinCosto, flojo: null };
  }
  const falta = centavos(costo * (1 + META_MARGEN / 100) - venta);
  if (falta <= 0) return { ...base, falta: null, sinCosto: 0, flojo: null };
  const porGrupo = GRUPOS.flatMap((grupo) => {
    const propias = partidas.filter((p) => grupoDePartida(p) === grupo);
    const suyo = propias.length ? cuentasDeMargen(propias, general).porcentaje : null;
    return suyo == null ? [] : [{ grupo: grupo as string, etiqueta: ETIQUETA_GRUPO[grupo], porcentaje: suyo }];
  }).sort((a, b) => a.porcentaje - b.porcentaje);
  // Con un solo grupo, o si todos dejan casi lo mismo, señalar uno no dice nada.
  const flojo = porGrupo.length > 1 && porGrupo.at(-1)!.porcentaje - porGrupo[0]!.porcentaje >= 3 ? porGrupo[0]! : null;
  return { ...base, falta, sinCosto: 0, flojo };
}

/** El margen de varias juntas: todo lo que se gana entre todo lo que cuesta. Las que no se pueden medir no cuentan. */
export function margenMedio(cotizaciones: ReadonlyArray<{ items: readonly PartidaParaMargen[]; marginPercent?: unknown }>): number | null {
  let venta = 0;
  let costo = 0;
  for (const c of cotizaciones) {
    const suyo = cuentasDeMargen(c.items, c.marginPercent);
    if (suyo.venta == null || suyo.costo == null) continue;
    venta += suyo.venta;
    costo += suyo.costo;
  }
  return costo > 0 ? Math.round(((venta - costo) / costo) * 1000) / 10 : null;
}

/** Cuánto suma cada moneda, la mayor primero. Pesos y dólares no se suman entre sí. */
export function montosPorMoneda(filas: ReadonlyArray<{ total: unknown; currency?: string | null }>): Array<{ moneda: string; total: number }> {
  const suma = new Map<string, number>();
  for (const f of filas) {
    const moneda = (f.currency || 'MXN').toUpperCase();
    suma.set(moneda, (suma.get(moneda) ?? 0) + (Number(f.total) || 0));
  }
  return [...suma].map(([moneda, total]) => ({ moneda, total: centavos(total) })).sort((a, b) => b.total - a.total);
}

/** Quiénes entran a esta cotización por su nombre: quien la hizo, quien la tiene y quienes intervinieron. Sin repetir. */
export function personasQueLaVen(c: {
  elaboro?: { id: number; nombre: string; avatarUrl?: string | null } | null;
  asignadoA?: { id: number; nombre: string; avatarUrl?: string | null } | null;
  participantes?: ReadonlyArray<{ userId: number; nombre: string; avatarUrl?: string | null }>;
}): Array<{ id: number; nombre: string; avatarUrl: string | null }> {
  const todas = [
    ...(c.elaboro ? [c.elaboro] : []),
    ...(c.asignadoA ? [c.asignadoA] : []),
    ...(c.participantes ?? []).map((p) => ({ id: p.userId, nombre: p.nombre, avatarUrl: p.avatarUrl })),
  ];
  const vistas = new Set<number>();
  return todas.flatMap((p) => {
    if (!p.nombre || vistas.has(p.id)) return [];
    vistas.add(p.id);
    return [{ id: p.id, nombre: p.nombre, avatarUrl: p.avatarUrl ?? null }];
  });
}
