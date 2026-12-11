"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

/**
 * La islita de grabación se arrastra a donde estorbe menos y se recuerda dónde quedó (Adam, 11-12-2026).
 */
export type Posicion = { x: number; y: number };

const CLAVE = "nx-barra-grabacion-pos";
const MARGEN = 8;
const PASO_TECLADO = 24;

/** Mantiene la islita completa dentro de la ventana. */
export function dentroDeLaVentana(p: Posicion, caja: { w: number; h: number }, ventana: { w: number; h: number }): Posicion {
  const maxX = Math.max(MARGEN, ventana.w - caja.w - MARGEN);
  const maxY = Math.max(MARGEN, ventana.h - caja.h - MARGEN);
  return {
    x: Math.round(Math.min(Math.max(p.x, MARGEN), maxX)),
    y: Math.round(Math.min(Math.max(p.y, MARGEN), maxY)),
  };
}

export function posicionGuardada(): Posicion | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(CLAVE) ?? "null");
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
  }
}

function guardar(p: Posicion | null) {
  try {
    if (p) window.localStorage.setItem(CLAVE, JSON.stringify(p));
    else window.localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento: vuelve abajo al centro la próxima vez */
  }
}

export function useArrastre<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [pos, setPos] = useState<Posicion | null>(null);
  const inicio = useRef<{ dx: number; dy: number } | null>(null);

  const ajustar = useCallback((p: Posicion) => {
    const el = ref.current;
    const caja = el ? { w: el.offsetWidth, h: el.offsetHeight } : { w: 0, h: 0 };
    return dentroDeLaVentana(p, caja, { w: window.innerWidth, h: window.innerHeight });
  }, []);

  useEffect(() => {
    const g = posicionGuardada();
    if (g) setPos(ajustar(g));
    const alCambiar = () => setPos((p) => (p ? ajustar(p) : p));
    window.addEventListener("resize", alCambiar);
    return () => window.removeEventListener("resize", alCambiar);
  }, [ajustar]);

  const alPresionar = (e: PointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || e.button !== 0) return;
    const r = el.getBoundingClientRect();
    inicio.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const alMover = (e: PointerEvent<HTMLElement>) => {
    if (!inicio.current) return;
    setPos(ajustar({ x: e.clientX - inicio.current.dx, y: e.clientY - inicio.current.dy }));
  };
  const alSoltar = (e: PointerEvent<HTMLElement>) => {
    if (!inicio.current) return;
    inicio.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setPos((p) => {
      guardar(p);
      return p;
    });
  };
  const alTeclear = (e: KeyboardEvent<HTMLElement>) => {
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-PASO_TECLADO, 0],
      ArrowRight: [PASO_TECLADO, 0],
      ArrowUp: [0, -PASO_TECLADO],
      ArrowDown: [0, PASO_TECLADO],
    };
    if (e.key === "Escape" || e.key === "Home") {
      setPos(null);
      guardar(null);
      e.preventDefault();
      return;
    }
    const m = d[e.key];
    const el = ref.current;
    if (!m || !el) return;
    const r = el.getBoundingClientRect();
    const nueva = ajustar({ x: r.left + m[0], y: r.top + m[1] });
    setPos(nueva);
    guardar(nueva);
    e.preventDefault();
  };

  const estilo: CSSProperties | undefined = pos
    ? { left: pos.x, top: pos.y, bottom: "auto", transform: "none" }
    : undefined;

  return {
    ref,
    estilo,
    asa: {
      onPointerDown: alPresionar,
      onPointerMove: alMover,
      onPointerUp: alSoltar,
      onPointerCancel: alSoltar,
      onKeyDown: alTeclear,
    },
  };
}
