/**
 * Topes de viáticos (decisión 6 del 18-12-2026, tomada con el aval de Adam): comida $80 por día y hotel $600 por
 * noche. Pasarse no bloquea la solicitud: la marca «fuera de política» para que pase por la aprobación formal en vez
 * de la automática. Las demás categorías (gasolina, casetas, transporte) no tienen tope fijo.
 */
export const TOPE_POR_CATEGORIA: Readonly<Record<string, number>> = {
  ALIMENTACION: 80,
  HOSPEDAJE: 600,
};

/** Días (comida) o noches (hotel) que cubre la solicitud; 1 si no se dice o no es un número válido. */
function unidades(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 && n <= 60 ? n : 1;
}

export function topeDeViatico(categoria: string | null | undefined, dias?: unknown): number | null {
  const tope = TOPE_POR_CATEGORIA[String(categoria ?? '').toUpperCase()];
  return tope == null ? null : tope * unidades(dias);
}

export function fueraDePolitica(categoria: string | null | undefined, monto: unknown, dias?: unknown): boolean {
  const tope = topeDeViatico(categoria, dias);
  const m = Number(monto);
  return tope != null && Number.isFinite(m) && m > tope;
}

/**
 * Los importes salen como número JSON, nunca como texto. Prisma manda los `Decimal` como texto («1000») y la app de
 * iPhone los lee como número: con texto enseñaba $0.00 (Adam, 18-12-2026: «en la app no se ven reflejados»).
 */
export function montosEnNumero<T extends Record<string, any>>(row: T): T {
  if (!row) return row;
  const n = (v: unknown) => (v == null ? v : Number(v));
  const out: any = { ...row };
  for (const k of ['montoSolicitado', 'montoAprobado', 'montoComprobado']) if (k in out) out[k] = n(out[k]);
  if (Array.isArray(out.repartos)) out.repartos = out.repartos.map((r: any) => ({ ...r, monto: n(r.monto) }));
  return out;
}
