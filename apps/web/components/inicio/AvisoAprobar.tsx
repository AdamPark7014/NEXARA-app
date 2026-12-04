"use client";

import { useEffect, useRef, useState } from "react";
import { PLAZO_DESHACER_MS } from "@/lib/deshacer-api";
import type { Pendiente } from "./useAprobaciones";
import s from "./inicio.module.css";

/**
 * «Aprobaste X · Deshacer 5»: una barra que se vacía en 5 s (mismo plazo y mismo aspecto que el aviso de
 * Actividades). Pasar el ratón o el foco encima pausa la cuenta. Al vencer, la firma sale; con «Deshacer», no sale.
 */
export default function AvisoAprobar({ pendiente, onDeshacer, onVencer }: { pendiente: Pendiente | null; onDeshacer: () => void; onVencer: () => void }) {
  if (!pendiente) return null;
  return <Tarjeta key={pendiente.id} pendiente={pendiente} onDeshacer={onDeshacer} onVencer={onVencer} />;
}

function Tarjeta({ pendiente, onDeshacer, onVencer }: { pendiente: Pendiente; onDeshacer: () => void; onVencer: () => void }) {
  const [restante, setRestante] = useState(PLAZO_DESHACER_MS);
  const pausado = useRef(false);
  const terminado = useRef(false);

  useEffect(() => {
    const t = window.setInterval(() => {
      if (!pausado.current) setRestante((r) => Math.max(0, r - 100));
    }, 100);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (restante <= 0 && !terminado.current) {
      terminado.current = true;
      onVencer();
    }
  }, [restante, onVencer]);

  const segundos = Math.max(1, Math.ceil(restante / 1000));
  return (
    <div className={s.avisoZona} aria-live="polite">
      <div
        role="status"
        className={s.aviso}
        onMouseEnter={() => (pausado.current = true)}
        onMouseLeave={() => (pausado.current = false)}
        onFocus={() => (pausado.current = true)}
        onBlur={() => (pausado.current = false)}
      >
        <div className={s.avisoTexto}>
          <span className={s.avisoMensaje}>{pendiente.mensaje}</span>
          {pendiente.detalle ? <span className={s.avisoDetalle}>{pendiente.detalle}</span> : null}
        </div>
        <button
          type="button"
          className={s.avisoBoton}
          onClick={() => {
            terminado.current = true;
            onDeshacer();
          }}
          aria-label={`Deshacer (quedan ${segundos} segundos)`}
        >
          Deshacer
          <span className={s.avisoSeg} aria-hidden="true">
            {segundos}
          </span>
        </button>
        <span className={s.avisoBarra} aria-hidden="true" style={{ transform: `scaleX(${restante / PLAZO_DESHACER_MS})` }} />
      </div>
    </div>
  );
}
