"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import s from "./cotizaciones.module.css";

/**
 * Panel flotante que cuelga de un botón: menú de acciones («⋯» de una fila) o panel de filtros.
 *
 * Va en el `<body>` con posición fija, así la tarjeta con `overflow` de la tabla no lo recorta. Se cierra con
 * Esc (y devuelve el foco al botón), con un clic fuera y al desplazarse o cambiar el tamaño de la ventana.
 * Con `rol="menu"` las flechas ↑ ↓ recorren las opciones.
 */
export function Desplegable({
  boton,
  etiqueta,
  rol = "menu",
  alinear = "fin",
  claseBoton,
  tituloBoton,
  children,
}: {
  /** Lo que lleva el botón (texto, ícono). */
  boton: ReactNode;
  /** Nombre accesible del botón y del panel. */
  etiqueta: string;
  rol?: "menu" | "dialog";
  alinear?: "inicio" | "fin";
  claseBoton?: string;
  tituloBoton?: string;
  /** El contenido, con una función para cerrar el panel. */
  children: (cerrar: () => void) => ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const [posicion, setPosicion] = useState<{ top: number; left: number } | null>(null);
  const botonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const cerrar = useCallback((devolverFoco = false) => {
    setAbierto(false);
    setPosicion(null);
    if (devolverFoco) botonRef.current?.focus();
  }, []);

  // Se coloca al abrir, ya con el tamaño real del panel: bajo el botón, o encima si abajo no cabe.
  useLayoutEffect(() => {
    if (!abierto || !botonRef.current || !panelRef.current) return;
    const b = botonRef.current.getBoundingClientRect();
    const p = panelRef.current.getBoundingClientRect();
    const margen = 8;
    let left = alinear === "fin" ? b.right - p.width : b.left;
    left = Math.max(margen, Math.min(left, window.innerWidth - p.width - margen));
    let top = b.bottom + 6;
    if (top + p.height > window.innerHeight - margen && b.top - p.height - 6 > margen) top = b.top - p.height - 6;
    setPosicion({ top, left });
  }, [abierto, alinear]);

  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || botonRef.current?.contains(t)) return;
      cerrar();
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cerrar(true);
      } else if (rol === "menu" && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
        if (!items.length) return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement as HTMLElement);
        const siguiente = e.key === "ArrowDown" ? (i + 1) % items.length : (i <= 0 ? items.length : i) - 1;
        items[siguiente]!.focus();
      }
    };
    const alMover = () => cerrar();
    document.addEventListener("pointerdown", alPulsar);
    document.addEventListener("keydown", alTeclear);
    window.addEventListener("resize", alMover);
    window.addEventListener("scroll", alMover, true);
    return () => {
      document.removeEventListener("pointerdown", alPulsar);
      document.removeEventListener("keydown", alTeclear);
      window.removeEventListener("resize", alMover);
      window.removeEventListener("scroll", alMover, true);
    };
  }, [abierto, cerrar, rol]);

  // Al abrir un menú, el foco va a la primera opción.
  useEffect(() => {
    if (!abierto || !posicion || rol !== "menu") return;
    panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
    // Solo al aparecer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(posicion)]);

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        className={claseBoton}
        aria-label={etiqueta}
        title={tituloBoton}
        aria-haspopup={rol === "menu" ? "menu" : "dialog"}
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (abierto) cerrar();
          else setAbierto(true);
        }}
      >
        {boton}
      </button>
      {abierto && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              id={id}
              role={rol}
              aria-label={etiqueta}
              className={s.panelFlotante}
              style={{ top: posicion?.top ?? 0, left: posicion?.left ?? 0, visibility: posicion ? "visible" : "hidden" }}
              onClick={(e) => e.stopPropagation()}
            >
              {children(() => cerrar(true))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** Una opción de menú: ícono y texto; `peligro` la pinta como acción destructiva. */
export function OpcionDeMenu({
  onClick,
  href,
  icono,
  peligro = false,
  children,
}: {
  onClick?: () => void;
  href?: string;
  icono?: ReactNode;
  peligro?: boolean;
  children: ReactNode;
}) {
  const clase = [s.opcion, peligro ? s.opcionPeligro : ""].filter(Boolean).join(" ");
  if (href) {
    return (
      // Navegación de Next: el menú se cierra solo al cambiar de página.
      <Link role="menuitem" className={clase} href={href}>
        {icono}
        {children}
      </Link>
    );
  }
  return (
    <button type="button" role="menuitem" className={clase} onClick={onClick}>
      {icono}
      {children}
    </button>
  );
}
