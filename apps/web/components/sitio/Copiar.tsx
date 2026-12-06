"use client";

import { useEffect, useState } from "react";
import p from "./paginas.module.css";

/** Botón pequeño que copia un dato y lo confirma («Copiado») durante un momento. */
export default function Copiar({ valor, etiqueta }: { valor: string; etiqueta: string }) {
  const [hecho, setHecho] = useState(false);

  useEffect(() => {
    if (!hecho) return;
    const id = window.setTimeout(() => setHecho(false), 1600);
    return () => window.clearTimeout(id);
  }, [hecho]);

  return (
    <button
      type="button"
      className={p.copiar}
      data-hecho={hecho ? "true" : undefined}
      aria-label={hecho ? `${etiqueta} copiado` : `Copiar ${etiqueta}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(valor);
          setHecho(true);
        } catch {
          /* sin permiso de portapapeles: el dato sigue visible para copiarlo a mano */
        }
      }}
    >
      <svg className={p.copiarIcono} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {hecho ? <path d="M3.2 8.4l3.1 3.1 6.5-7" /> : <path d="M6 5.6V4a1.4 1.4 0 0 1 1.4-1.4H12A1.4 1.4 0 0 1 13.4 4v4.6A1.4 1.4 0 0 1 12 10h-1.6M4 6h4.6A1.4 1.4 0 0 1 10 7.4V12a1.4 1.4 0 0 1-1.4 1.4H4A1.4 1.4 0 0 1 2.6 12V7.4A1.4 1.4 0 0 1 4 6z" />}
      </svg>
      <span className={p.copiarTexto} aria-live="polite">
        {hecho ? "Copiado" : "Copiar"}
      </span>
    </button>
  );
}
