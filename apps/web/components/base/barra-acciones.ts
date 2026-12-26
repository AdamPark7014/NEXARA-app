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
/** Cuánto sube la burbuja: solo si la barra está ahora mismo en su esquina. En un formulario corto la barra queda a media
    pantalla, y subir «su alto» era justo lo que ponía el orbe encima de «Dar de alta». */
const SUBE = "--nx-barra-acciones-sube";
/** La burbuja mide 56 y se despega 20 del borde. */
const ESQUINA = 80;
/** Con ancho de sobra la burbuja no sube (tapaba el último campo): el pie le aparta su lugar a la derecha. */
const HUECO = "--nx-barra-hueco";
const ANCHO_CON_HUECO = 641;
const barras = new Map<HTMLElement, number>();

/** Lo que hay que subir desde el borde de abajo (`base`) para quedar encima de la barra; 0 si no se cruzan. */
export function subidaPorBarra(base: number, barra: { top: number; bottom: number }): number {
  return barra.top < base && barra.bottom > base - ESQUINA ? Math.round(base - barra.top) : 0;
}

/** Lo que el pie deja libre a su derecha para que sus botones terminen antes de la burbuja; 0 si no la alcanza. */
export function huecoParaBurbuja(ancho: number, derecha: number): number {
  return Math.max(0, Math.round(derecha - (ancho - ESQUINA - 8)));
}

function publicarSubida() {
  const ancho = document.documentElement.clientWidth;
  let sube = 0;
  for (const b of barras.keys()) {
    const caja = b.getBoundingClientRect();
    const cruce = subidaPorBarra(window.innerHeight - (parseFloat(getComputedStyle(b).bottom) || 0), caja);
    if (ancho >= ANCHO_CON_HUECO) b.style.setProperty(HUECO, `${huecoParaBurbuja(ancho, caja.right)}px`);
    else {
      b.style.removeProperty(HUECO);
      sube = Math.max(sube, cruce);
    }
  }
  const raiz = document.documentElement.style;
  if (sube > 0) raiz.setProperty(SUBE, `${sube}px`);
  else raiz.removeProperty(SUBE);
}

function publicar() {
  const alto = Math.max(0, ...barras.values());
  const raiz = document.documentElement.style;
  if (alto > 0) raiz.setProperty(VARIABLE, `${alto}px`);
  else raiz.removeProperty(VARIABLE);
  publicarSubida();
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
    // La página que crece o se desplaza mueve la barra sin cambiarle el alto.
    ro?.observe(document.body);
    window.addEventListener("scroll", publicarSubida, { passive: true, capture: true });
    window.addEventListener("resize", publicarSubida);
    medir();
    return () => {
      ro?.disconnect();
      window.removeEventListener("scroll", publicarSubida, { capture: true });
      window.removeEventListener("resize", publicarSubida);
      barras.delete(barra);
      barra.style.removeProperty(HUECO);
      publicar();
    };
  }, [ref, activa]);
}
