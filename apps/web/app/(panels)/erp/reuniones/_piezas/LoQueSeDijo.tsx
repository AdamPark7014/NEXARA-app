"use client";

import { useState, type CSSProperties } from "react";
import { LinkButton } from "@/components/base";
import type { Minuta } from "@/lib/grabacion-api";
import { asuntosDe, mismoAsunto } from "@/lib/reuniones-tablero";
import { Puntos } from "./MinutaCompleta";
import s from "./tablero.module.css";

/** Tintas de los asuntos, en orden: se distinguen en claro y en oscuro. */
const PUNTOS = ["#8b7fe0", "#2f93c8", "#c2703a", "#3f9d7a", "#c05a86", "#8a94a3"];
const MAX_PUNTOS = 6;

/** Lo más importante de la minuta; con varios asuntos, cada uno se ve por separado al tocarlo. */
export default function LoQueSeDijo({
  m,
  asunto,
  onAsunto,
  onVerCompleta,
  onPdf,
}: {
  m: Minuta;
  asunto: string | null;
  onAsunto: (a: string | null) => void;
  onVerCompleta: () => void;
  onPdf: (asunto?: string) => void;
}) {
  const asuntos = asuntosDe(m);
  const elegido = asuntos.find((a) => mismoAsunto(a.nombre, asunto)) ?? null;
  const todos = elegido
    ? [
        elegido.resumen,
        ...m.temas.filter((t) => mismoAsunto(t.asunto, elegido.nombre)).map((t) => (t.conclusion ? `${t.titulo}: ${t.conclusion}` : t.titulo)),
      ].filter(Boolean)
    : m.loMasImportante.length
      ? m.loMasImportante
      : [m.resumenEjecutivo].filter(Boolean);
  const [todas, setTodas] = useState(false);
  const puntos = todas ? todos : todos.slice(0, MAX_PUNTOS);

  return (
    <>
      {asuntos.length > 1 ? (
        <div className={s.asuntos} role="group" aria-label="Asuntos de la reunión">
          {asuntos.map((a, i) => {
            const activo = elegido?.nombre === a.nombre;
            return (
              <button
                key={a.nombre}
                type="button"
                className={s.asunto}
                aria-pressed={activo}
                style={{ "--punto": PUNTOS[i % PUNTOS.length] } as CSSProperties}
                onClick={() => onAsunto(activo ? null : a.nombre)}
              >
                {a.nombre}
                {a.minutos ? <small>{a.minutos} min</small> : null}
              </button>
            );
          })}
        </div>
      ) : null}
      <Puntos items={puntos} />
      <div className={s.junto} style={{ gap: "6px 16px" }}>
        {todos.length > puntos.length ? <LinkButton onClick={() => setTodas(true)}>Ver {todos.length - puntos.length} más</LinkButton> : null}
        <LinkButton onClick={onVerCompleta}>Ver la minuta completa</LinkButton>
        {elegido ? <LinkButton onClick={() => onPdf(elegido.nombre)}>PDF solo de {elegido.nombre}</LinkButton> : null}
      </div>
    </>
  );
}
