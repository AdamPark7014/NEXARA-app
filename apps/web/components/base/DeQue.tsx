import type { ReactNode } from "react";
import s from "./DeQue.module.css";

/** De qué es algo: siempre va ligado a uno de estos o se queda interno. */
export type QueEs = "PROYECTO" | "SERVICIO" | "CLIENTE" | "TRASLADO" | "INTERNO";

const NOMBRE: Record<QueEs, string> = { PROYECTO: "Proyecto", SERVICIO: "Servicio", CLIENTE: "Cliente final", TRASLADO: "Traslado", INTERNO: "Interno" };
const TRAZO: Record<QueEs, ReactNode> = {
  PROYECTO: <path d="M3 6h6l2 2h10v11H3z" />,
  SERVICIO: <path d="M14.5 6.5a4 4 0 0 0-5.3 5.2L4 17l3 3 5.3-5.2a4 4 0 0 0 5.2-5.3L15 12l-3-3z" />,
  CLIENTE: <path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.8M16 4.2a3 3 0 0 1 0 5.6" />,
  TRASLADO: <path d="M8 18h6a4 4 0 0 0 0-8h-4a3 3 0 0 1 0-6h8M5.5 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  INTERNO: <path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3" />,
};

/** «Proyecto · Bodega Cuautitlán»: la misma etiqueta en todas las listas (maquetas del 24-12-2026). */
export function DeQue({ que, nombre, etiqueta }: { que: QueEs; nombre?: string | null; /** Otra palabra para el tipo («Interna»). */ etiqueta?: string }) {
  return (
    <span className={s.deQue} data-que={que}>
      <span className={s.sello} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {TRAZO[que]}
        </svg>
      </span>
      <span className={s.texto}>
        <b>{etiqueta ?? NOMBRE[que]}</b>
        {nombre ? <span> · {nombre}</span> : null}
      </span>
    </span>
  );
}
