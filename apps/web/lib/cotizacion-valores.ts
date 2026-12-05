/**
 * Valores con los que abre una cotización nueva: margen, anticipo y vigencia.
 *
 * Los define la API (`GET cotizaciones/valores-por-omision`, `apps/api/src/cotizaciones/cotizacion-valores.ts`); aquí
 * solo se leen. `VALORES_RESPALDO` son los de siempre (20 %, 50 %, 15 días): se usan mientras la API no contesta o si
 * contesta algo ilegible, para que el editor abra igual que antes. Sin dependencias: lo usan el documento y la tabla.
 */
/**
 * Dónde se aplica el margen general de la cotización (`Cotizacion.marginMode` de la API, decisión de Adam del 05-12-2026).
 * - `ANTES_IVA`: el margen sube el subtotal y el IVA se calcula sobre eso.
 * - `DESPUES_IVA`: la forma de siempre; subtotal e IVA van sin margen y el margen se suma al final.
 * El total es el mismo en los dos: cambia cómo se reparte.
 */
export type MargenModo = "ANTES_IVA" | "DESPUES_IVA";

/** Con lo que nace una cotización nueva. */
export const MARGEN_MODO_NUEVA: MargenModo = "ANTES_IVA";

/** Lo que se asume de una cotización guardada que no trae el campo: la forma de siempre. */
export const MARGEN_MODO_HEREDADA: MargenModo = "DESPUES_IVA";

/** Lo que no sea exactamente `ANTES_IVA` es la forma de siempre (igual que `margenModoGuardado` de la API). */
export const margenModoGuardado = (valor: unknown): MargenModo => (valor === "ANTES_IVA" ? "ANTES_IVA" : MARGEN_MODO_HEREDADA);

export type ValoresPorOmision = {
  /** 20 → el total × 1.20; si va antes o después del IVA lo dice `marginMode`. */
  marginPercent: number;
  /** Dónde se aplica el margen. Una API que no lo dice (o una vieja) deja el de las cotizaciones nuevas. */
  marginMode: MargenModo;
  /** Anticipo, entero de 0 a 100. */
  depositPercent: number;
  /** Días de validez desde la emisión. */
  validityDays: number;
};

export const VALORES_RESPALDO: ValoresPorOmision = Object.freeze({
  marginPercent: 20,
  marginMode: MARGEN_MODO_NUEVA,
  depositPercent: 50,
  validityDays: 15,
});

let vigentes: ValoresPorOmision = VALORES_RESPALDO;

/** Los valores que rigen ahora (los de la API si ya se leyeron; si no, los de siempre). */
export const valoresVigentes = (): ValoresPorOmision => vigentes;

/** Solo para pruebas: vuelve a los de siempre. */
export const reiniciarValoresVigentes = (): void => {
  vigentes = VALORES_RESPALDO;
};

const dentro = (valor: unknown, min: number, max: number): number | null => {
  const n = typeof valor === "number" ? valor : typeof valor === "string" && valor.trim() !== "" ? Number(valor) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/**
 * Lo que dijo la API → valores válidos. Cada campo ilegible o fuera de rango se queda con el de siempre; el anticipo y la
 * vigencia son enteros (el anticipo de 0 a 100; la vigencia de 1 a 365 días, como el panel «Personalizar»).
 */
export function leerValores(crudo: unknown): ValoresPorOmision {
  const o = (crudo && typeof crudo === "object" ? crudo : {}) as Record<string, unknown>;
  const margen = dentro(o.marginPercent, -100, 1000);
  const anticipo = dentro(o.depositPercent, 0, 100);
  const vigencia = dentro(o.validityDays, 1, 365);
  return {
    marginPercent: margen ?? VALORES_RESPALDO.marginPercent,
    // Solo los dos valores que la API conoce; cualquier otra cosa (o nada) deja el de las cotizaciones nuevas.
    marginMode: o.marginMode === "ANTES_IVA" || o.marginMode === "DESPUES_IVA" ? o.marginMode : VALORES_RESPALDO.marginMode,
    depositPercent: anticipo != null ? Math.round(anticipo) : VALORES_RESPALDO.depositPercent,
    validityDays: vigencia != null ? Math.round(vigencia) : VALORES_RESPALDO.validityDays,
  };
}

/** Hace vigentes los valores leídos de la API y los devuelve. */
export function adoptarValores(crudo: unknown): ValoresPorOmision {
  vigentes = Object.freeze(leerValores(crudo));
  return vigentes;
}

export const sonLosDeSiempre = (v: ValoresPorOmision): boolean =>
  v.marginPercent === VALORES_RESPALDO.marginPercent &&
  v.marginMode === VALORES_RESPALDO.marginMode &&
  v.depositPercent === VALORES_RESPALDO.depositPercent &&
  v.validityDays === VALORES_RESPALDO.validityDays;
