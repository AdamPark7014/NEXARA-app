/**
 * Valores con los que abre una cotización nueva: margen, anticipo y vigencia.
 *
 * Los define la API (`GET cotizaciones/valores-por-omision`, `apps/api/src/cotizaciones/cotizacion-valores.ts`); aquí
 * solo se leen. `VALORES_RESPALDO` son los de siempre (20 %, 50 %, 15 días): se usan mientras la API no contesta o si
 * contesta algo ilegible, para que el editor abra igual que antes. Sin dependencias: lo usan el documento y la tabla.
 */
export type ValoresPorOmision = {
  /** Sobre el total ya con IVA: 20 → total × 1.20. */
  marginPercent: number;
  /** Anticipo, entero de 0 a 100. */
  depositPercent: number;
  /** Días de validez desde la emisión. */
  validityDays: number;
};

export const VALORES_RESPALDO: ValoresPorOmision = Object.freeze({ marginPercent: 20, depositPercent: 50, validityDays: 15 });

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
  v.depositPercent === VALORES_RESPALDO.depositPercent &&
  v.validityDays === VALORES_RESPALDO.validityDays;
