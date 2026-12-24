import { useSyncExternalStore } from "react";
import type { ClaveVertiente } from "@/lib/inicio-cuadros";

/**
 * En qué área y sección está la persona («Comercial / Clientes finales»). La franja de la vertiente lo anuncia y la barra de
 * arriba lo escribe: la dirección no siempre lo dice (Operativo y Comercial comparten módulo y cambian de sección sin
 * cambiar de página).
 */
export type AreaActiva = { clave: ClaveVertiente; nombre: string; seccion: string };

let actual: AreaActiva | null = null;
const oyentes = new Set<() => void>();

export function anunciarArea(area: AreaActiva | null): void {
  if (actual?.clave === area?.clave && actual?.seccion === area?.seccion) return;
  actual = area;
  oyentes.forEach((f) => f());
}

export function useAreaActiva(): AreaActiva | null {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => actual,
    () => null,
  );
}
