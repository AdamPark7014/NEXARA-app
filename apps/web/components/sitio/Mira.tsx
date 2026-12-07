"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { esquinasDeMira } from "./geometria";
import s from "./mira.module.css";

/** Lo que se enfoca con Tab o se presiona. */
const CONTROL = 'a[href], button, summary, input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])';
const APAGADO = ':disabled, [aria-disabled="true"]';
/** Un diálogo abierto va por encima de todo: la mira quedaría debajo, asomando por su velo. */
const DIALOGO = 'dialog, [role="dialog"], [aria-modal="true"]';
/** Aire entre el control y las esquinas: suelta al enfocar, apretada al presionar. */
const AIRE = { foco: 7, toque: 3 } as const;
type Modo = keyof typeof AIRE;
/** Cuánto dura apretada después de soltar el cursor, y cuánto dura el toque de un dedo. */
const SOLTAR_CURSOR = 240;
const SOLTAR_DEDO = 420;
/**
 * Cuadros que sigue al control después de fijarse o de moverse la página (unos 0.8 s): lo que tarda en asentarse una
 * sección que aparece al llegar a ella con Tab. Pasado ese rato deja de medir la página hasta el siguiente aviso.
 */
const SEGUIR = 48;

/** El control de la página al que la mira puede fijarse, o nada. */
function controlDe(el: Element | null): HTMLElement | null {
  const control = el?.closest<HTMLElement>(CONTROL) ?? null;
  if (!control || control.matches(APAGADO)) return null;
  return control.closest("header, main, footer") && !control.closest(DIALOGO) ? control : null;
}

/** ¿El navegador pintaría el anillo de foco? Uno que no conoce `:focus-visible` se queda sin mira, no sin página. */
function focoALaVista(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
}

/**
 * La mira de «Señal»: cuatro esquinas de visor de cámara, una sola para toda la página.
 *  - Con el teclado viaja al control enfocado y lo enmarca. Se suma al anillo de foco del sitio; no lo reemplaza.
 *  - Al presionar con el cursor aprieta sobre el control y toma el color de «fijado» mientras dura.
 *  - Con el dedo no hay cursor: fija un instante cuando el toque se completa (empezar a deslizar no es tocar).
 * Es un adorno: no recibe foco ni cursor y no existe para lectores de pantalla.
 */
export default function Mira() {
  const raiz = useRef<HTMLDivElement>(null);
  const revisar = useRef<() => void>(() => {});
  const camino = usePathname();

  useEffect(() => {
    const mira = raiz.current;
    if (!mira) return;
    const puntas = Array.from(mira.children) as HTMLElement[];
    let fijado: HTMLElement | null = null;
    let modo: Modo = "foco";
    let puntero = "mouse";
    let reloj = 0;
    let cuadro = 0;
    let quedan = 0;
    let puesta = "";

    /** Dónde van las esquinas ahora mismo, como texto para comparar con dónde están puestas. */
    const destino = (el: HTMLElement) =>
      esquinasDeMira(el.getBoundingClientRect(), AIRE[modo]).map((p) => `translate(${p.x}px, ${p.y}px)`);
    const colocar = (donde: string[]) => {
      donde.forEach((transform, i) => {
        puntas[i].style.transform = transform;
      });
      puesta = donde.join();
    };
    /** Coloca sin viaje: al aparecer (no llega volando desde el último control) y al seguir a un control que se mueve. */
    const colocarYa = (donde: string[]) => {
      mira.setAttribute("data-quieta", "");
      colocar(donde);
      void mira.offsetWidth;
      mira.removeAttribute("data-quieta");
    };
    const soltar = () => {
      window.clearTimeout(reloj);
      cancelAnimationFrame(cuadro);
      cuadro = 0;
      fijado = null;
      mira.removeAttribute("data-fija");
    };
    const seguir = () => {
      cuadro = 0;
      if (!fijado) return;
      if (!fijado.isConnected) return soltar();
      const donde = destino(fijado);
      if (donde.join() !== puesta) colocarYa(donde);
      quedan -= 1;
      if (quedan > 0) cuadro = requestAnimationFrame(seguir);
    };
    /** Vuelve a mirar dónde está el control durante los próximos cuadros. */
    const vigilar = () => {
      quedan = SEGUIR;
      if (!cuadro) cuadro = requestAnimationFrame(seguir);
    };
    const fijar = (el: HTMLElement, como: Modo) => {
      window.clearTimeout(reloj);
      const aparece = !mira.hasAttribute("data-fija");
      fijado = el;
      modo = como;
      // El color es el de la zona donde está el control (claro, oscuro o noche), no uno fijo.
      const tono = getComputedStyle(el).getPropertyValue(como === "toque" ? "--fijado" : "--accent").trim();
      if (tono) mira.style.setProperty("--mira-tono", tono);
      else mira.style.removeProperty("--mira-tono");
      if (aparece) colocarYa(destino(el));
      else colocar(destino(el));
      mira.setAttribute("data-fija", como);
      vigilar();
    };
    const presionando = () => fijado !== null && modo === "toque";
    const conFocoDeTeclado = () => {
      const el = document.activeElement;
      return el && controlDe(el) === el && focoALaVista(el) ? (el as HTMLElement) : null;
    };
    /** Después de presionar: vuelve al control que tenga el foco del teclado, o se apaga. */
    const aflojar = (ms: number) => {
      window.clearTimeout(reloj);
      reloj = window.setTimeout(() => {
        const el = conFocoDeTeclado();
        if (el) fijar(el, "foco");
        else soltar();
      }, ms);
    };

    const alEnfocar = (ev: FocusEvent) => {
      const el = ev.target instanceof Element && controlDe(ev.target) === ev.target ? (ev.target as HTMLElement) : null;
      if (el && focoALaVista(el)) fijar(el, "foco");
      else if (!presionando()) soltar();
    };
    const alDesenfocar = (ev: FocusEvent) => {
      // Si el foco pasa a otro control lo dirá su `focusin`; aquí solo cuando se va de la página.
      if (!ev.relatedTarget && !presionando()) soltar();
    };
    const alPresionar = (ev: PointerEvent) => {
      puntero = ev.pointerType || "mouse";
      if (puntero === "touch") return;
      const el = ev.target instanceof Element ? controlDe(ev.target) : null;
      if (el) fijar(el, "toque");
      else soltar();
    };
    const alSoltar = () => {
      if (puntero !== "touch" && presionando()) aflojar(SOLTAR_CURSOR);
    };
    const alTocar = (ev: MouseEvent) => {
      if (puntero !== "touch") return;
      const el = ev.target instanceof Element ? controlDe(ev.target) : null;
      if (!el) return;
      fijar(el, "toque");
      aflojar(SOLTAR_DEDO);
    };
    const alMoverLaPagina = () => {
      if (fijado) vigilar();
    };
    revisar.current = () => {
      if (fijado && !fijado.isConnected) soltar();
    };

    document.addEventListener("focusin", alEnfocar);
    document.addEventListener("focusout", alDesenfocar);
    document.addEventListener("pointerdown", alPresionar, { passive: true });
    document.addEventListener("pointerup", alSoltar, { passive: true });
    document.addEventListener("pointercancel", alSoltar, { passive: true });
    document.addEventListener("click", alTocar, true);
    window.addEventListener("scroll", alMoverLaPagina, { passive: true, capture: true });
    window.addEventListener("resize", alMoverLaPagina, { passive: true });
    return () => {
      document.removeEventListener("focusin", alEnfocar);
      document.removeEventListener("focusout", alDesenfocar);
      document.removeEventListener("pointerdown", alPresionar);
      document.removeEventListener("pointerup", alSoltar);
      document.removeEventListener("pointercancel", alSoltar);
      document.removeEventListener("click", alTocar, true);
      window.removeEventListener("scroll", alMoverLaPagina, true);
      window.removeEventListener("resize", alMoverLaPagina);
      window.clearTimeout(reloj);
      cancelAnimationFrame(cuadro);
      revisar.current = () => {};
    };
  }, []);

  // Al cambiar de página el control fijado ya no existe: la mira no se queda enmarcando el aire.
  useEffect(() => {
    revisar.current();
  }, [camino]);

  return (
    <div ref={raiz} className={s.mira} aria-hidden="true" data-mira>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
