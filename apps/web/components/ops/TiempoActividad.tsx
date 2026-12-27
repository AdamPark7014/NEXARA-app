"use client";

/**
 * Detalle de actividad · tarjeta «Tiempo» (28-10, propuesta UI/UX aprobada): lo trabajado contra
 * lo planeado y el tope, con un anillo que da la vuelta en el plan. Las cuentas son de
 * `medidorDeTiempo` (`lib/actividad-tiempos.ts`).
 */
import type { ReactNode } from "react";
import { formatoMinutos, medidorDeTiempo } from "@/lib/actividad-tiempos";
import s from "./TiempoActividad.module.css";

const R = 34;
const C = 2 * Math.PI * R;

export default function TiempoActividad({
  minutosPlan,
  minutosReales,
  tiempoMaximoMin,
  minutosEstandar,
  enCurso = false,
  children,
}: {
  minutosPlan?: number | null;
  minutosReales?: number | null;
  tiempoMaximoMin?: number | null;
  /** Tiempo estándar (tabla + título): la analítica de cuánto debía tardar contra lo real. */
  minutosEstandar?: number | null;
  enCurso?: boolean;
  /** Lo que dijo quien la ejecutó (`TiempoDicho`). */
  children?: ReactNode;
}) {
  const m = medidorDeTiempo({ minutosPlan, minutosReales, tiempoMaximoMin });
  if (m.estado === "sin_plan" && m.real === 0) return null;
  const vuelta = Math.min(1, m.avance ?? 0);
  const etiqueta = m.plan != null ? `${formatoMinutos(m.real) ?? "0 min"} de ${formatoMinutos(m.plan)} planeadas: ${m.texto}` : m.texto;
  return (
    <section className={s.tarjeta} data-estado={m.estado} aria-label="Tiempo de la actividad">
      <h2 className={s.titulo}>Tiempo{enCurso ? <span className={s.vivo}>en curso</span> : null}</h2>
      <div className={s.cuerpo}>
        {m.plan != null ? (
          <svg className={s.anillo} width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={etiqueta}>
            <circle cx="42" cy="42" r={R} fill="none" className={s.pistaAnillo} strokeWidth="9" />
            <circle
              cx="42"
              cy="42"
              r={R}
              fill="none"
              className={s.avance}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={`${(vuelta * C).toFixed(1)} ${C.toFixed(1)}`}
              transform="rotate(-90 42 42)"
            />
          </svg>
        ) : null}
        <div className={s.cifras}>
          <span className={s.real}>{formatoMinutos(m.real) ?? "0 min"}</span>
          <span className={s.contra}>{m.plan != null ? `de ${formatoMinutos(m.plan)} planeadas` : "trabajadas"}</span>
          {/* Sin empezar no hay nada que calificar. */}
          {m.real > 0 ? <span className={s.estado}>{m.texto}</span> : null}
        </div>
      </div>
      {/* Igual al plan ya está dicho arriba. */}
      {minutosEstandar && minutosEstandar > 0 && Math.round(minutosEstandar) !== m.plan ? (
        <p className={s.pie}>
          Estándar: {formatoMinutos(minutosEstandar)}
          {m.real > 0 ? ` · lleva el ${Math.round((m.real / minutosEstandar) * 100)} % del estándar` : ""}
        </p>
      ) : null}
      {m.tope != null && (m.real > 0 || tiempoMaximoMin) ? <p className={s.pie}>Tope: {formatoMinutos(m.tope)}{tiempoMaximoMin ? "" : " (plan + 25 %)"}</p> : null}
      {children}
    </section>
  );
}
