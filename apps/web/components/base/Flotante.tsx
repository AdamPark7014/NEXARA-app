"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import s from "./selector.module.css";

const MARGEN = 8;
const SEPARACION = 4;

/**
 * Panel que se abre pegado a su control: abajo si cabe y si no arriba, siempre dentro de la ventana. En el teléfono sube
 * como hoja desde abajo. Se cierra al tocar fuera; el teclado lo lleva quien lo usa.
 */
export function Flotante({
  ancla,
  onCerrar,
  ancho,
  completa,
  children,
}: {
  ancla: RefObject<HTMLElement | null>;
  onCerrar: () => void;
  /** Ancho fijo; sin él, el del control (mínimo 200 px). */
  ancho?: number;
  /** En el teléfono ocupa toda la pantalla: lo que lleva buscador, para que el teclado no lo tape. */
  completa?: boolean;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [estilo, setEstilo] = useState<CSSProperties>({ visibility: "hidden" });
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useLayoutEffect(() => {
    const ubicar = () => {
      const a = ancla.current?.getBoundingClientRect();
      if (!a) return;
      if (window.innerWidth <= 640) {
        setEstilo({});
        return;
      }
      const w = Math.min(ancho ?? Math.max(a.width, 200), window.innerWidth - MARGEN * 2);
      const alto = panel.current?.scrollHeight ?? 0;
      const abajo = window.innerHeight - a.bottom - SEPARACION - MARGEN;
      const arriba = a.top - SEPARACION - MARGEN;
      const subir = abajo < Math.min(alto, 320) && arriba > abajo;
      setEstilo({
        left: Math.max(MARGEN, Math.min(a.left, window.innerWidth - w - MARGEN)),
        width: w,
        maxHeight: Math.max(120, Math.min(subir ? arriba : abajo, 360)),
        ...(subir ? { bottom: window.innerHeight - a.top + SEPARACION } : { top: a.bottom + SEPARACION }),
      });
    };
    ubicar();
    window.addEventListener("resize", ubicar);
    window.addEventListener("scroll", ubicar, true);
    return () => {
      window.removeEventListener("resize", ubicar);
      window.removeEventListener("scroll", ubicar, true);
    };
  }, [ancla, ancho]);

  useEffect(() => {
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !ancla.current?.contains(t)) cerrar.current();
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [ancla]);

  // Dentro del marco de la plataforma, para heredar tema y tokens; fuera de él (cajones, portal, pruebas), en el documento:
  // el marco aísla sus capas y la lista de un cajón quedaría detrás.
  const marco = ancla.current?.closest(".nx-app-shell") ?? document.body;
  return createPortal(
    <>
      <div className={s.velo} aria-hidden="true" onClick={() => cerrar.current()} />
      {/* Los clics de aquí no son del formulario ni del renglón que abrió el panel. */}
      <div ref={panel} className={completa ? `${s.flotante} ${s.completa}` : s.flotante} style={estilo} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </>,
    marco,
  );
}
