/** Reglas puras de asignar herramienta sin solicitud y de comprobar su uso (Adam, 25-12-2026). */
import { BadRequestException } from '@nestjs/common';
import { MAX_FOTOS_EVIDENCIA, normalizarFotosEvidencia, type FotoEvidencia } from './evidencia-prestamo.js';

/** Cuántas piezas caben en una asignación: más que eso es un kit, no un préstamo. */
export const MAX_PIEZAS_POR_ASIGNACION = 20;

/** Las piezas elegidas, sin repetir. Acepta `inventoryItemIds` o una sola en `inventoryItemId`. */
export function piezasElegidas(d: { inventoryItemIds?: unknown; inventoryItemId?: unknown }): number[] {
  const lista = Array.isArray(d.inventoryItemIds) ? d.inventoryItemIds : [d.inventoryItemId];
  const ids = [...new Set(lista.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw new BadRequestException('Elige al menos una herramienta');
  if (ids.length > MAX_PIEZAS_POR_ASIGNACION) {
    throw new BadRequestException(`Asigna hasta ${MAX_PIEZAS_POR_ASIGNACION} herramientas a la vez`);
  }
  return ids;
}

/** «Taladro», «Taladro y Escalera», «Taladro, Escalera y 3 más». */
export function nombresDePiezas(nombres: readonly string[]): string {
  if (nombres.length <= 2) return nombres.join(' y ');
  const [a, b, ...resto] = nombres;
  return resto.length === 1 ? `${a}, ${b} y ${resto[0]}` : `${a}, ${b} y ${resto.length} más`;
}

export const NOTA_DE_USO_MAX = 500;

/** Lo que queda guardado al comprobar: las fotos nuevas se suman a las que ya había, hasta el tope. */
export function comprobacionDeUso(
  antes: { fotos: unknown; nota: string | null },
  llega: { fotos: unknown; nota?: unknown },
): { fotos: FotoEvidencia[]; nota: string | null } {
  const nuevas = normalizarFotosEvidencia(llega.fotos);
  if (!nuevas.length) throw new BadRequestException('Toma al menos una foto de la herramienta en uso');
  const previas = normalizarFotosEvidencia(antes.fotos);
  if (previas.length + nuevas.length > MAX_FOTOS_EVIDENCIA) {
    throw new BadRequestException(`Caben ${MAX_FOTOS_EVIDENCIA} fotos en total y ya hay ${previas.length}`);
  }
  const nota = String(llega.nota ?? '').trim().slice(0, NOTA_DE_USO_MAX) || antes.nota;
  return { fotos: [...previas, ...nuevas], nota };
}
