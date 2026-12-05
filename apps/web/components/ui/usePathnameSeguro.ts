"use client";

import { usePathname } from "next/navigation";

/**
 * La ruta actual, o `null` si no hay router (una prueba que simula `next/navigation` sin `usePathname`, una vista
 * previa suelta). El encabezado de cada módulo la usa solo para escoger el mosaico y la tinta de su módulo: sin ruta
 * no pinta ninguno, y nunca debe tumbar la pantalla por eso.
 */
export function usePathnameSeguro(): string | null {
  try {
    return usePathname() ?? null;
  } catch {
    return null;
  }
}
