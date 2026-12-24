"use client";

import { useCallback, useState } from "react";

type Retenida<T> = { fila: T; filtro: string; elegida: number | null };

/**
 * La ficha que se ve al lado de una lista: la elegida o, si no hay, la primera.
 *
 * Lo que se acaba de cambiar se queda a la vista. Sin esto, al emitir o contestar la que se abrió sola la lista se
 * reacomodaba y al lado aparecía otra, como si el cambio se le hubiera hecho a ella. Se suelta al elegir otra o al
 * cambiar de filtro.
 *
 * ```tsx
 * const { abierta, retener } = useFilaAbierta({ activo: conDetalle, todas: items, visibles, elegida, filtro: `${estado}|${q}` });
 * <Panel key={abierta.id} fila={abierta} onCambio={() => { retener(abierta); recargar(); }} />
 * ```
 */
export function useFilaAbierta<T extends { id: number }>({
  activo,
  todas,
  visibles,
  elegida,
  filtro,
  siSaleDeLaLista = "sigue",
}: {
  /** `useConDetalle()`: sin lugar para la ficha no se abre ninguna. */
  activo: boolean;
  todas: readonly T[];
  visibles: readonly T[];
  elegida: number | null;
  /** Texto que cambia cuando la persona cambia lo que está viendo. */
  filtro: string;
  /** `suelta`: si ya no viene en `todas` es que se borró. */
  siSaleDeLaLista?: "sigue" | "suelta";
}): { abierta: T | null; retener: (fila: T) => void } {
  const [retenida, setRetenida] = useState<Retenida<T> | null>(null);
  const vale = retenida && retenida.filtro === filtro && retenida.elegida === elegida ? retenida : null;
  const suya = vale ? (todas.find((f) => f.id === vale.fila.id) ?? (siSaleDeLaLista === "sigue" ? vale.fila : null)) : null;
  const abierta = activo ? (suya ?? visibles.find((f) => f.id === elegida) ?? visibles[0] ?? null) : null;
  const retener = useCallback((fila: T) => setRetenida({ fila, filtro, elegida }), [filtro, elegida]);
  return { abierta, retener };
}
