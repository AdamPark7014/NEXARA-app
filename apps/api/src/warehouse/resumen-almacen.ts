/**
 * Reglas del Resumen de Almacén (maqueta aprobada el 24-12-2026): qué está bajo el mínimo, cómo se
 * lee un movimiento y qué préstamo va tarde. Puro: no toca la base, para poder probarlo solo.
 */
import { diaDePrestamo } from '../tool-requests/plazo-prestamo.js';

/** Existencia de un artículo en un almacén, con el mínimo capturado a mano. */
export type NivelParaResumen = {
  stockLevelId: number;
  productId: number;
  sku: string;
  producto: string;
  unidad: string;
  almacen: string;
  ubicacion: string | null;
  existencia: number;
  minimoCapturado: number;
  maximoCapturado: number;
};

/** Lo que el reabastecimiento calculó para ese mismo renglón, si es material circulante. */
export type CalculoParaResumen = { stockLevelId: number; min: number; reponer: boolean; sugerido: number };

export type PedidoAbierto = { folio: string; estado: 'PEDIDO' | 'APROBADO' | 'EN_CAMINO'; el: string };

export type FilaBajoMinimo = {
  stockLevelId: number;
  productId: number;
  sku: string;
  producto: string;
  unidad: string;
  lugar: string;
  existencia: number;
  minimo: number;
  /** Cuánto pedir: lo que calculó el reabastecimiento o, sin cálculo, hasta el máximo capturado. */
  sugerido: number;
  agotado: boolean;
  pedido: PedidoAbierto | null;
};

const redondear = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * Bajo el mínimo: tocó el punto capturado a mano o el que calculó el reabastecimiento. Manda el más alto
 * de los dos (misma regla que las alertas). Primero lo agotado, luego lo que menos tiene de su mínimo.
 */
export function filasBajoMinimo(
  niveles: readonly NivelParaResumen[],
  calculos: readonly CalculoParaResumen[],
  pedidos: ReadonlyMap<number, PedidoAbierto> = new Map(),
): FilaBajoMinimo[] {
  const porNivel = new Map(calculos.map((c) => [c.stockLevelId, c]));
  const filas: FilaBajoMinimo[] = [];
  for (const n of niveles) {
    const calculo = porNivel.get(n.stockLevelId);
    const tocoCapturado = n.minimoCapturado > 0 && n.existencia <= n.minimoCapturado;
    const tocoCalculado = Boolean(calculo?.reponer);
    if (!tocoCapturado && !tocoCalculado) continue;
    const minimo = redondear(Math.max(n.minimoCapturado, tocoCalculado ? (calculo?.min ?? 0) : 0));
    // Sin cálculo: hasta el máximo capturado; sin máximo, el doble del mínimo. Nunca menos de una pieza.
    const objetivo = n.maximoCapturado > minimo ? n.maximoCapturado : minimo * 2;
    const sugerido = calculo && calculo.sugerido > 0 ? calculo.sugerido : Math.max(1, Math.ceil(objetivo - n.existencia));
    filas.push({
      stockLevelId: n.stockLevelId,
      productId: n.productId,
      sku: n.sku,
      producto: n.producto,
      unidad: n.unidad,
      lugar: [n.almacen, n.ubicacion].filter(Boolean).join(' · '),
      existencia: redondear(n.existencia),
      minimo,
      sugerido: redondear(sugerido),
      agotado: n.existencia <= 0,
      pedido: pedidos.get(n.productId) ?? null,
    });
  }
  const falta = (f: FilaBajoMinimo) => (f.minimo > 0 ? f.existencia / f.minimo : 1);
  return filas.sort((a, b) => falta(a) - falta(b) || a.producto.localeCompare(b.producto, 'es'));
}

/** Cómo se llama cada movimiento en la lista del día. */
export type ClaseMovimiento = 'SALIDA' | 'ENTRADA' | 'REGRESO' | 'TRASPASO' | 'AJUSTE' | 'MERMA';

const CLASE: Record<string, ClaseMovimiento> = {
  DISPATCH: 'SALIDA',
  PRODUCTION_OUT: 'SALIDA',
  RECEIPT: 'ENTRADA',
  PRODUCTION_IN: 'ENTRADA',
  RETURN: 'REGRESO',
  TRANSFER: 'TRASPASO',
  ADJUSTMENT: 'AJUSTE',
  SCRAP: 'MERMA',
};

export function claseDeMovimiento(tipo: string): ClaseMovimiento {
  return CLASE[tipo] ?? 'AJUSTE';
}

type MovimientoParaTexto = {
  type: string;
  reference?: string | null;
  notes?: string | null;
  project?: { title: string } | null;
  activity?: { anNumber: string | null; titulo: string | null; project?: { title: string } | null } | null;
  purchaseOrder?: { poNumber: string } | null;
  fromWarehouse?: { name: string } | null;
  toWarehouse?: { name: string } | null;
};

const limpio = (t: string | null | undefined) => String(t ?? '').trim();

/** A dónde fue o de dónde vino: el proyecto, la actividad o la compra. Sin nada, lo que se escribió. */
export function textoDeDestino(m: MovimientoParaTexto): string {
  const clase = claseDeMovimiento(m.type);
  const actividad = m.activity ? [limpio(m.activity.anNumber), limpio(m.activity.titulo)].filter(Boolean).join(' · ') : '';
  const proyecto = limpio(m.project?.title) || limpio(m.activity?.project?.title);
  const escrito = limpio(m.reference) || limpio(m.notes);
  if (clase === 'TRASPASO') {
    const de = limpio(m.fromWarehouse?.name);
    const a = limpio(m.toWarehouse?.name);
    return de && a ? `De ${de} a ${a}` : escrito || 'Entre almacenes';
  }
  if (clase === 'SALIDA') {
    if (proyecto) return `A proyecto ${proyecto}`;
    if (actividad) return `A ${actividad}`;
    return escrito || 'Sin destino escrito';
  }
  if (clase === 'ENTRADA') {
    if (m.purchaseOrder) return `Compra ${m.purchaseOrder.poNumber}`;
    return escrito || (limpio(m.toWarehouse?.name) ? `A ${limpio(m.toWarehouse?.name)}` : 'Sin compra ligada');
  }
  if (clase === 'REGRESO') return proyecto || actividad ? `De ${proyecto || actividad}` : escrito || 'Sobrante';
  return escrito || (clase === 'MERMA' ? 'Sin motivo escrito' : 'Ajuste de existencia');
}

/** Días completos de atraso de un préstamo: el día pactado todavía cuenta como a tiempo. */
export function diasTarde(devolucion: unknown, hoy: string): number {
  const dia = diaDePrestamo(devolucion);
  if (!dia || dia >= hoy) return 0;
  return Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000);
}

/** «Conector RJ45 (CON-RJ45)»: así se escribe un artículo en el pedido, y así se reconoce después. */
export function skuDeDescripcion(descripcion: string | null | undefined): string | null {
  const m = /\(([^()]+)\)\s*$/.exec(String(descripcion ?? ''));
  return m ? m[1].trim() : null;
}
