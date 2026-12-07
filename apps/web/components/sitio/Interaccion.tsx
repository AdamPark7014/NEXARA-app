"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { marcarEntrada } from "./geometria";
import { aplicarPausa, leerPausa } from "./pausa";

/** Cuánto dura la marca de un toque: lo que tarda el trazo en cerrarse en el control, y un poco más en su tarjeta. */
const TOQUE_CONTROL = 420;
const TOQUE_TARJETA = 900;

/**
 * Lo que responde al cursor y al dedo en todo el sitio, con un solo juego de oyentes en el documento:
 *  - «Señal»: al entrar a un control o a una tarjeta queda escrito por dónde entró el cursor (`--trazo-desde`,
 *    `--nodo-dir`; ver geometria.ts) y de ahí salen su trazo y su subrayado.
 *  - `data-inclina`: la pieza se inclina hacia el cursor (`--rx`, `--ry`).
 *  - las zonas de noche (`data-hero-noche`, `data-noche-zona`) llevan una luz que sigue al cursor (`--mx`, `--my`).
 * Con el dedo no hay cursor: el toque mismo enlaza (el control y su tarjeta llevan `data-toque` un instante) y, sin
 * tocar nada, se enciende la tarjeta que va a media pantalla (`data-encendida`).
 */
export default function Interaccion() {
  const camino = usePathname();

  useEffect(() => {
    if (leerPausa()) aplicarPausa(true);
  }, []);

  useEffect(() => {
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const limpiar: Array<() => void> = [];

    // El toque. Se escucha siempre: una laptop con pantalla táctil tiene cursor y dedo.
    let tipo = "mouse";
    const marcas = new Map<Element, number>();
    const marcar = (el: Element, ms: number) => {
      window.clearTimeout(marcas.get(el));
      el.setAttribute("data-toque", "");
      marcas.set(
        el,
        window.setTimeout(() => {
          el.removeAttribute("data-toque");
          marcas.delete(el);
        }, ms),
      );
    };
    const alPresionar = (ev: PointerEvent) => {
      tipo = ev.pointerType || "mouse";
      // El trazo de «presionado» nace bajo el dedo. Fijar espera al toque completo: empezar a deslizar no es tocar.
      if (tipo === "touch" && ev.target instanceof Element) marcarEntrada(ev.target, null, ev.clientX, ev.clientY);
    };
    const alTocar = (ev: MouseEvent) => {
      if (tipo !== "touch" || !(ev.target instanceof Element)) return;
      const control = ev.target.closest("a, button");
      if (control?.closest("[data-sitio]")) marcar(control, TOQUE_CONTROL);
      const tarjeta = ev.target.closest("[data-sitio] [data-luz]");
      if (tarjeta) marcar(tarjeta, TOQUE_TARJETA);
    };
    document.addEventListener("pointerdown", alPresionar, { passive: true });
    document.addEventListener("click", alTocar, true);
    limpiar.push(() => {
      document.removeEventListener("pointerdown", alPresionar);
      document.removeEventListener("click", alTocar, true);
      marcas.forEach((reloj, el) => {
        window.clearTimeout(reloj);
        el.removeAttribute("data-toque");
      });
      marcas.clear();
    });

    if (window.matchMedia("(hover: none)").matches) {
      const obs = new IntersectionObserver(
        (entradas) => entradas.forEach((e) => e.target.toggleAttribute("data-encendida", e.isIntersecting)),
        { rootMargin: "-38% 0px -38% 0px" },
      );
      document.querySelectorAll("[data-sitio] [data-luz]").forEach((el) => obs.observe(el));
      limpiar.push(() => obs.disconnect());
      return () => limpiar.forEach((hacer) => hacer());
    }

    let cuadro = 0;
    let inclinada: HTMLElement | null = null;
    let ultimo: PointerEvent | null = null;

    const soltar = () => {
      inclinada?.style.removeProperty("--rx");
      inclinada?.style.removeProperty("--ry");
      inclinada = null;
    };

    const pintar = () => {
      cuadro = 0;
      const destino = ultimo?.target;
      if (!ultimo || !(destino instanceof Element)) return;
      const { clientX, clientY } = ultimo;
      const zona = destino.closest<HTMLElement>("[data-hero-noche], [data-noche-zona]");
      if (zona) {
        const r = zona.getBoundingClientRect();
        zona.style.setProperty("--mx", `${(clientX - r.left).toFixed(0)}px`);
        zona.style.setProperty("--my", `${(clientY - r.top).toFixed(0)}px`);
      }
      if (quieto) return;
      const inc = destino.closest<HTMLElement>("[data-inclina]");
      if (inc !== inclinada) soltar();
      if (inc) {
        inclinada = inc;
        const r = inc.getBoundingClientRect();
        const grados = Number(inc.dataset.inclina) || 5;
        inc.style.setProperty("--ry", `${(((clientX - r.left) / r.width - 0.5) * 2 * grados).toFixed(2)}deg`);
        inc.style.setProperty("--rx", `${((0.5 - (clientY - r.top) / r.height) * 2 * grados).toFixed(2)}deg`);
      }
    };

    const alMover = (ev: PointerEvent) => {
      if (ev.pointerType === "touch") return;
      ultimo = ev;
      if (!cuadro) cuadro = requestAnimationFrame(pintar);
    };
    const alEntrar = (ev: PointerEvent) => {
      if (ev.pointerType === "touch" || !(ev.target instanceof Element)) return;
      marcarEntrada(ev.target, ev.relatedTarget instanceof Element ? ev.relatedTarget : null, ev.clientX, ev.clientY);
    };
    document.addEventListener("pointermove", alMover, { passive: true });
    document.addEventListener("pointerover", alEntrar, { passive: true });
    document.documentElement.addEventListener("pointerleave", soltar);
    limpiar.push(() => {
      document.removeEventListener("pointermove", alMover);
      document.removeEventListener("pointerover", alEntrar);
      document.documentElement.removeEventListener("pointerleave", soltar);
      cancelAnimationFrame(cuadro);
      soltar();
    });
    return () => limpiar.forEach((hacer) => hacer());
  }, [camino]);

  return null;
}
