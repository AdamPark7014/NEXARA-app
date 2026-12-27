"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import PublicIcon, { type PublicIconName } from "@/app/components/PublicIcon";
import v from "./vivo.module.css";
import Flecha from "./Flecha";
import { foto } from "./fotos";
import { visualIndustria } from "./visuales";
import { SENALES } from "./senales";
import { enCalma } from "./pausa";

export type Industria = {
  slug: string;
  nombre: string;
  icono: PublicIconName;
  riesgo: string;
  texto: string;
  incluye: string[];
};

const CADA_MS = 5200;

/**
 * Las industrias como puertas: la elegida se abre a lo ancho con una escena ilustrativa y lo que se instala; las demás quedan como
 * lomos. Avanza sola mientras está a la vista y se detiene en cuanto la persona elige.
 */
export default function Industrias({ industrias }: { industrias: Industria[] }) {
  const [activa, setActiva] = useState(0);
  const [solo, setSolo] = useState(true);
  const [visible, setVisible] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.45 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const corre = solo && visible;
  useEffect(() => {
    // En el teléfono las puertas se apilan: si avanzara sola, la página brincaría bajo el dedo.
    if (!corre || window.matchMedia("(max-width: 900px)").matches) return;
    const id = window.setTimeout(() => {
      if (!enCalma()) setActiva((a) => (a + 1) % industrias.length);
    }, CADA_MS);
    return () => window.clearTimeout(id);
  }, [corre, activa, industrias.length]);

  const elegir = (i: number) => {
    setSolo(false);
    setActiva(i);
  };

  return (
    <div ref={raiz} className={v.puertas}>
      {industrias.map((ind, i) => {
        const { escena } = visualIndustria(ind.slug);
        const abierta = i === activa;
        return (
          <article
            key={ind.slug}
            className={v.puerta}
            data-abierta={abierta ? "" : undefined}
            style={{ "--c": SENALES[i % 5].color } as CSSProperties}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img {...foto(escena, "(max-width: 900px) 100vw, 900px")} alt="" loading="lazy" decoding="async" />
            <h3>
              <button
                type="button"
                aria-expanded={abierta}
                aria-controls={`puerta-${ind.slug}`}
                onClick={() => elegir(i)}
                onPointerEnter={(e) => e.pointerType === "mouse" && elegir(i)}
              >
                <span className={v.puertaIcono}>
                  <PublicIcon name={ind.icono} size={22} />
                </span>
                <span className={v.puertaNombre}>{ind.nombre}</span>
              </button>
            </h3>
            <div id={`puerta-${ind.slug}`} className={v.puertaCuerpo} inert={!abierta}>
              <div>
                <p className={v.puertaRiesgo}>{ind.riesgo}</p>
                <p className={v.puertaTexto}>{ind.texto}</p>
                <ul className={v.puertaLista}>
                  {ind.incluye.map((item) => (
                    <li key={item}>
                      <PublicIcon name="check" size={16} />
                      {item}
                    </li>
                  ))}
                </ul>
                <Link href={`/soluciones/${ind.slug}`} className={v.puertaEnlace}>
                  {/* El nodo de «Señal» va en el texto: la liga mide 44 px de alto y su subrayado quedaría lejos de la letra. */}
                  <span data-nodo="">Ver la solución para {ind.nombre.toLowerCase()}</span>
                  <Flecha />
                </Link>
              </div>
            </div>
            {abierta ? <span className={v.puertaRotulo}>Escena ilustrativa</span> : null}
            {abierta && solo ? <i className={v.puertaReloj} style={{ animationPlayState: corre ? "running" : "paused" }} aria-hidden="true" /> : null}
          </article>
        );
      })}
    </div>
  );
}
