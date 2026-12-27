/**
 * Reglas del material de almacén para una persona (Adam, 25-12-2026): se pide y se aprueba, o se asigna ya apartado; se
 * entrega, se comprueba en qué se usó y lo que sobra regresa. Puro: no toca la base.
 */
import { BadRequestException } from '@nestjs/common';

export const ESTATUS_MATERIAL = ['PENDIENTE', 'APARTADO', 'ENTREGADO', 'POR_DEVOLVER', 'CERRADO', 'RECHAZADO', 'CANCELADO'] as const;
export type EstatusMaterial = (typeof ESTATUS_MATERIAL)[number];
/** Lo que todavía espera algo de alguien. */
export const MATERIAL_ABIERTO: EstatusMaterial[] = ['PENDIENTE', 'APARTADO', 'ENTREGADO', 'POR_DEVOLVER'];

export const MAX_RENGLONES = 30;
export const MAX_FOTOS_MATERIAL = 6;
const TEXTO_MAX = 500;

const redondear = (n: number) => Math.round(n * 100) / 100;
/** «3», «12.5»: sin ceros de más. */
export const cantidad = (v: unknown) => String(redondear(Number(v) || 0));

export type Renglon = { productId: number; cantidad: number };

/** Lo que se pide: sin renglones vacíos y con los repetidos sumados. */
export function renglones(entrada: unknown): Renglon[] {
  const suma = new Map<number, number>();
  for (const x of Array.isArray(entrada) ? entrada : []) {
    const productId = Number((x as { productId?: unknown })?.productId);
    const n = redondear(Number((x as { cantidad?: unknown })?.cantidad));
    if (!Number.isInteger(productId) || productId <= 0) throw new BadRequestException('Uno de los artículos no es válido');
    if (!Number.isFinite(n) || n <= 0) throw new BadRequestException('Escribe cuánto necesitas de cada artículo');
    suma.set(productId, redondear((suma.get(productId) ?? 0) + n));
  }
  if (!suma.size) throw new BadRequestException('Agrega al menos un artículo');
  if (suma.size > MAX_RENGLONES) throw new BadRequestException(`Caben hasta ${MAX_RENGLONES} artículos por solicitud`);
  return [...suma].map(([productId, n]) => ({ productId, cantidad: n }));
}

type ConUnidad = { tipoArticulo?: string | null; unitName?: string | null };
/** El catálogo dice «metro», «Metros», «MTR» o «pieza» según quién lo dio de alta: aquí se dice de una sola forma. */
export function unidadDe(p: ConUnidad): string {
  if (p.tipoArticulo) return p.tipoArticulo === 'MEDIDA' ? 'm' : 'pz';
  const u = p.unitName?.trim().toLowerCase() ?? '';
  if (/^(m|mts?|mtr|metros?)\.?$/.test(u)) return 'm';
  return !u || /^(pz|pza|pzas|pieza|piezas|h87|unidad|unidades)\.?$/.test(u) ? 'pz' : u;
}

/** Solo lo que se mide en metros admite fracciones. */
export function exigirEnteros(filas: Renglon[], productos: ReadonlyArray<{ id: number; name: string } & ConUnidad>): void {
  for (const f of filas) {
    const p = productos.find((x) => x.id === f.productId);
    if (p && unidadDe(p) !== 'm' && !Number.isInteger(f.cantidad)) throw new BadRequestException(`${p.name} va por pieza completa`);
  }
}

/** De un multipart llega como texto JSON; de las apps y la web, ya como lista. */
export function listaDe(valor: unknown): unknown[] {
  if (Array.isArray(valor)) return valor;
  if (typeof valor !== 'string' || !valor.trim()) return [];
  try {
    const x = JSON.parse(valor);
    return Array.isArray(x) ? x : [];
  } catch {
    throw new BadRequestException('Las cantidades no se entienden: actualiza la pantalla e inténtalo otra vez');
  }
}

/** Cantidades por renglón (`[{ id, cantidad }]`); lo que no viene se queda en `null`. */
export function cantidadesPorRenglon(entrada: unknown): Map<number, number> {
  const r = new Map<number, number>();
  for (const x of listaDe(entrada)) {
    const id = Number((x as { id?: unknown })?.id);
    const n = redondear(Number((x as { cantidad?: unknown })?.cantidad));
    if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(n) || n < 0) throw new BadRequestException('Revisa las cantidades');
    r.set(id, n);
  }
  return r;
}

type NivelDeAlmacen = { warehouseId: number; quantity: unknown; reservedQty: unknown };
const libre = (n: NivelDeAlmacen) => redondear(Number(n.quantity) - Number(n.reservedQty));
export const disponibleEn = (niveles: readonly NivelDeAlmacen[]) => redondear(niveles.reduce((s, n) => s + Math.max(0, libre(n)), 0));

/** De qué almacén sale: el que más tiene y alcanza solo. `null` si ninguno alcanza. */
export function almacenQueAlcanza(niveles: readonly NivelDeAlmacen[], piden: number): number | null {
  const mejor = [...niveles].sort((a, b) => libre(b) - libre(a))[0];
  return mejor && libre(mejor) >= piden ? mejor.warehouseId : null;
}

export type Entregado = { id: number; apartada: unknown; nombre: string };

/** Lo usado de cada renglón y si sobró algo. Lo que no se dice cuenta como usado completo. */
export function usoDe(items: readonly Entregado[], dicho: Map<number, number>): { filas: Array<{ id: number; usada: number; sobra: number }>; sobra: boolean } {
  const filas = items
    .filter((i) => Number(i.apartada) > 0)
    .map((i) => {
      const entregada = Number(i.apartada);
      const usada = dicho.get(i.id) ?? entregada;
      if (usada > entregada) throw new BadRequestException(`${i.nombre}: te entregaron ${cantidad(entregada)}, no puedes haber usado ${cantidad(usada)}`);
      return { id: i.id, usada, sobra: redondear(entregada - usada) };
    });
  return { filas, sobra: filas.some((f) => f.sobra > 0) };
}

/** «pz», «m» y las demás abreviaturas van igual; «Caja» o «Rollo» se escriben en minúscula y en plural. */
function unidadDicha(n: number, unidad?: string): string {
  const u = String(unidad ?? '').trim() || 'pz';
  if (u.length <= 3) return u;
  const bajo = u.toLowerCase();
  if (n === 1) return bajo;
  return /[aeiou]$/.test(bajo) ? `${bajo}s` : `${bajo}es`;
}

/** «80 m de Cable UTP», «20 pz de Conector RJ45»: un renglón de material con su unidad. */
export const renglonDicho = (cuanto: unknown, nombre: string, unidad?: string) => `${cantidad(cuanto)} ${unidadDicha(Number(cuanto), unidad)} de ${nombre}`;

/** Siempre con su unidad: «80 Cable UTP» parecían 80 rollos y «20 Conector RJ45» no concuerda.
 * «80 m de Cable UTP y 20 pz de Conector RJ45», «20 pz de Conector RJ45, 1 pz de Bobina UTP y 3 más». */
export function enUnaFrase(items: ReadonlyArray<{ cantidad: unknown; nombre: string; unidad?: string }>): string {
  const t = items.map((i) => renglonDicho(i.cantidad, i.nombre, i.unidad));
  if (t.length <= 2) return t.join(' y ');
  return t.length === 3 ? `${t[0]}, ${t[1]} y ${t[2]}` : `${t[0]}, ${t[1]} y ${t.length - 2} más`;
}

export const textoCorto = (v: unknown) => String(v ?? '').trim().slice(0, TEXTO_MAX) || null;
