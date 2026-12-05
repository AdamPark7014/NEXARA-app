"use client";

import { useEffect, useLayoutEffect, useState } from "react";

// En el servidor `useLayoutEffect` avisa y no hace nada; ahí basta `useEffect`.
const useEfectoAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * ¿La ventana mide menos de `px` de ancho? Sirve para pintar una lista en el teléfono y una tabla en pantallas anchas
 * sin que las dos existan a la vez en el DOM (el capataz y los lectores de pantalla ven lo que de verdad se usa).
 * Antes de montar (y sin `matchMedia`, como en las pruebas) dice que no: sale la versión ancha. La primera lectura se
 * hace ANTES de pintar, así que en el teléfono nunca se llega a ver la tabla de un instante (eso daba un salto de diseño
 * de 0,12 en la lista de Cotizaciones).
 */
export function useAnchoMenorQue(px: number): boolean {
  const [menor, setMenor] = useState(false);
  useEfectoAntesDePintar(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const consulta = window.matchMedia(`(max-width: ${px - 1}px)`);
    const alCambiar = () => setMenor(consulta.matches);
    alCambiar();
    consulta.addEventListener?.("change", alCambiar);
    return () => consulta.removeEventListener?.("change", alCambiar);
  }, [px]);
  return menor;
}
