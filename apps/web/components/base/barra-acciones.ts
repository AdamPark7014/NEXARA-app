"use client";

/**
 * Barras de acciones pegadas abajo («Siguiente», «Guardar cambios»): publican su alto en `--nx-barra-acciones-alto`
 * para que lo que flota en la esquina (burbuja del chat, orbe del asistente) suba y no tape sus botones.
 * Mismo trato que `--nx-avisos-alto` (AvisoPermiso) y `--nx-tabbar-alto` (AppShell).
 *
 * Adam, 16-12-2026: «que no se encimen botones». Visto en «Nuevo proyecto»: las dos burbujas quedaban encima de
 * «Siguiente», en escritorio y en teléfono.
 */
import { useEffect, type RefObject } from "react";

const VARIABLE = "--nx-barra-acciones-alto";
const barras = new Map<HTMLElement, number>();

function publicar() {
  const alto = Math.max(0, ...barras.values());
  const raiz = document.documentElement.style;
  if (alto > 0) raiz.setProperty(VARIABLE, `${alto}px`);
  else raiz.removeProperty(VARIABLE);
}

/**
 * Mientras `ref` esté en pantalla, su alto cuenta para lo que flota. Con varias barras manda la más alta.
 * `activa` es para la barra que solo a veces se pega abajo (Mi perfil, solo con cambios por guardar): en su lugar no
 * tapa nada y lo flotante no tiene por qué subir.
 */
export function useAltoDeBarraDeAcciones(ref: RefObject<HTMLElement | null>, activa = true) {
  useEffect(() => {
    const barra = ref.current;
    if (!barra || !activa) return;
    const medir = () => {
      barras.set(barra, barra.offsetHeight);
      publicar();
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    ro?.observe(barra);
    medir();
    return () => {
      ro?.disconnect();
      barras.delete(barra);
      publicar();
    };
  }, [ref, activa]);
}
