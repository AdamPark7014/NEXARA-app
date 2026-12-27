"use client";

import { useId, useState, type ReactNode } from "react";
import s from "./pie.module.css";

/**
 * Una columna del pie. Con ancho de sobra es un título y su lista; en el teléfono el título es un botón que la
 * despliega, para que el pie no mida pantalla y media. Las ligas están siempre en la página.
 */
export default function PieColumna({ titulo, abierta = false, children }: { titulo: string; abierta?: boolean; children: ReactNode }) {
  const [vista, setVista] = useState(abierta);
  const id = useId();
  return (
    <nav aria-label={titulo} className={s.columna} data-abierta={vista ? "" : undefined}>
      <h2 className={s.columnaTitulo}>
        <span>{titulo}</span>
        <button type="button" aria-expanded={vista} aria-controls={id} onClick={() => setVista((x) => !x)}>
          {titulo}
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>
      </h2>
      <div id={id} className={s.columnaLista}>
        {children}
      </div>
    </nav>
  );
}
