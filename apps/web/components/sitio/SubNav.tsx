"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import p from "./paginas.module.css";
import { ruta } from "./rutas";

type Props = {
  titulo: string;
  secciones: { id: string; label: string }[];
  cta?: { href: string; label: string };
};

/** Altura de la línea de lectura, en % de la pantalla desde arriba: la sección que la cruza es la que se marca. */
const LINEA = 40;

/**
 * Sub-barra fija bajo el encabezado (como en las páginas de producto): el nombre de la página, sus
 * secciones y un botón. Marca la sección que está a la vista.
 */
export default function SubNav({ titulo, secciones, cta }: Props) {
  const [activa, setActiva] = useState<string | undefined>();
  const fila = useRef<HTMLDivElement>(null);

  // La sección activa se decide por geometría cada vez que el observador avisa, no por el aviso mismo: con un salto
  // largo el observador se brinca secciones y la marca se quedaba en una que ya no está a la vista. Entre dos
  // secciones sigue marcada la anterior; antes de la primera y pasada la última no hay ninguna.
  useEffect(() => {
    const destinos = secciones.map(({ id }) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    if (!destinos.length) return;
    const decidir = () => {
      const linea = (window.innerHeight * LINEA) / 100;
      const pasadas = destinos.filter((el) => el.getBoundingClientRect().top <= linea);
      const dentro = pasadas.length > 0 && destinos[destinos.length - 1].getBoundingClientRect().bottom > linea;
      // En el teléfono los servicios van en tira: varios comparten altura y manda el que está pegado a la orilla.
      const tope = pasadas.length ? pasadas[pasadas.length - 1].getBoundingClientRect().top : 0;
      const alineadas = pasadas.filter((el) => Math.abs(el.getBoundingClientRect().top - tope) < 8);
      const orilla = (el: HTMLElement) => Math.abs(el.getBoundingClientRect().left);
      const elegida = alineadas.length > 1 ? alineadas.reduce((a, b) => (orilla(b) < orilla(a) ? b : a)) : pasadas[pasadas.length - 1];
      setActiva(dentro ? elegida.id : undefined);
    };
    const obs = new IntersectionObserver(decidir, { rootMargin: `-${LINEA}% 0px -${99 - LINEA}% 0px` });
    destinos.forEach((el) => obs.observe(el));
    decidir();
    return () => obs.disconnect();
  }, [secciones]);

  // En el teléfono la fila no cabe y se desliza: las orillas se desvanecen hacia donde hay más (paginas.module.css).
  useEffect(() => {
    const caja = fila.current;
    if (!caja) return;
    const medir = () => {
      const resto = caja.scrollWidth - caja.clientWidth;
      const hayAntes = caja.scrollLeft > 4;
      const hayDespues = caja.scrollLeft < resto - 4;
      caja.dataset.orilla = resto <= 4 ? "" : hayAntes && hayDespues ? "ambas" : hayDespues ? "fin" : "inicio";
    };
    medir();
    caja.addEventListener("scroll", medir, { passive: true });
    const tamano = new ResizeObserver(medir);
    tamano.observe(caja);
    return () => {
      caja.removeEventListener("scroll", medir);
      tamano.disconnect();
    };
  }, []);

  // …y la píldora de la sección activa se trae al centro de la fila, sin mover la página.
  useEffect(() => {
    const caja = fila.current;
    const enlace = caja?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!caja || caja.scrollWidth <= caja.clientWidth) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let destino = 0;
    if (enlace) {
      const izquierda = enlace.getBoundingClientRect().left - caja.getBoundingClientRect().left + caja.scrollLeft;
      destino = Math.max(0, izquierda - (caja.clientWidth - enlace.offsetWidth) / 2);
    }
    caja.scrollTo({ left: destino, behavior: quieto ? "auto" : "smooth" });
  }, [activa]);

  return (
    <nav className={p.subnav} aria-label={`Secciones de ${titulo}`}>
      <div className={p.subnavFila}>
        <span className={p.subnavTitulo}>{titulo}</span>
        <div ref={fila} className={p.subnavEnlaces} data-scroll-x="">
          {secciones.map((sec) => (
            <a key={sec.id} href={`#${sec.id}`} className={p.subnavEnlace} aria-current={activa === sec.id ? "true" : undefined}>
              {sec.label}
            </a>
          ))}
        </div>
        {cta ? (
          <Link href={ruta(cta.href)} className={p.subnavCta} data-trazo="">
            {cta.label}
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
