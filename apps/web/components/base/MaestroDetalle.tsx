"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import s from "./MaestroDetalle.module.css";

/** Desde este ancho la ficha de lo elegido cabe al lado de la lista; debajo, tocar un renglón abre su pantalla. */
export const ANCHO_CON_DETALLE = 900;

export function useConDetalle(): boolean {
  return !useAnchoMenorQue(ANCHO_CON_DETALLE);
}

/**
 * Lista a la izquierda y, a la derecha, la ficha de lo elegido (maquetas del 24-12-2026). La ficha acompaña al
 * desplazarse; si es más alta que la ventana, se desplaza por dentro.
 *
 * ```tsx
 * const conDetalle = useConDetalle();
 * <MaestroDetalle etiqueta="La cotización elegida" detalle={conDetalle && elegida ? <Panel …/> : null}>
 *   <ListaDeTarjetas>
 *     <TarjetaFila href="/erp/x/1" activa onElegir={conDetalle ? () => elegir(1) : undefined}>…</TarjetaFila>
 *   </ListaDeTarjetas>
 * </MaestroDetalle>
 * ```
 */
export function MaestroDetalle({
  children,
  detalle,
  etiqueta,
  className,
}: {
  children: ReactNode;
  /** Sin él, la lista usa todo el ancho. */
  detalle?: ReactNode;
  /** Qué es el panel, para el lector de pantalla. */
  etiqueta: string;
  className?: string;
}) {
  return (
    <div className={[s.maestro, className].filter(Boolean).join(" ")} data-detalle={detalle ? "" : undefined}>
      <div className={s.lista}>{children}</div>
      {detalle ? (
        <aside className={s.panel} aria-label={etiqueta}>
          {detalle}
        </aside>
      ) : null}
    </div>
  );
}

/** La columna de tarjetas. */
export function ListaDeTarjetas({ children, etiqueta }: { children: ReactNode; etiqueta: string }) {
  return (
    <ul className={s.tarjetas} aria-label={etiqueta}>
      {children}
    </ul>
  );
}

/**
 * Una tarjeta de la lista. Siempre es un enlace a la ficha completa (se puede abrir en otra pestaña); con `onElegir`,
 * un clic normal la elige y la enseña al lado.
 */
export function TarjetaFila({
  href,
  activa = false,
  atencion = false,
  onElegir,
  etiqueta,
  className,
  children,
}: {
  href: string;
  activa?: boolean;
  /** Pide que alguien haga algo: un filo ámbar. */
  atencion?: boolean;
  onElegir?: () => void;
  /** Nombre del enlace; sin él se lee todo el renglón. */
  etiqueta?: string;
  className?: string;
  children: ReactNode;
}) {
  const alTocar = (e: MouseEvent) => {
    if (!onElegir || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onElegir();
  };
  return (
    <li className={s.item}>
      <Link
        href={href}
        className={[s.tarjeta, className].filter(Boolean).join(" ")}
        aria-current={activa ? "true" : undefined}
        aria-label={etiqueta}
        data-atencion={atencion ? "" : undefined}
        onClick={alTocar}
      >
        {children}
      </Link>
    </li>
  );
}
