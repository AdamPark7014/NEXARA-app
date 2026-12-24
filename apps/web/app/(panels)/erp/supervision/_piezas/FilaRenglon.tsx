"use client";

import type { ReactNode } from "react";
import { Badge, DeQue, type Tone } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { Persona } from "@/components/cotizaciones/persona";
import type { PrioridadRenglon } from "@/lib/supervision-api";
import { deQueEs, horario, type Borrador } from "@/lib/supervision-plan";
import s from "./supervision.module.css";

const PRIORIDAD: Record<PrioridadRenglon, { label: string; tone: Tone }> = {
  alta: { label: "Alta", tone: "danger" },
  media: { label: "Media", tone: "warning" },
  baja: { label: "Baja", tone: "neutral" },
};

/** Un renglón del plan: quién, qué, de qué es, a qué hora y lo que haya que saber de él. */
export default function FilaRenglon({
  r,
  avatarUrl,
  avisos,
  acciones,
}: {
  r: Borrador;
  avatarUrl?: string | null;
  /** Lo que impide o conviene saber: va debajo, a todo lo ancho. */
  avisos?: ReactNode;
  acciones?: ReactNode;
}) {
  const que = deQueEs(r);
  const prioridad = PRIORIDAD[r.prioridad] ?? PRIORIDAD.media;
  const cuando = horario(r);
  return (
    <li className={s.renglon} data-atencion={avisos ? "" : undefined}>
      <div className={s.rejilla}>
        <span className={s.quien}>
          {r.personaNombre ? <Persona nombre={r.personaNombre} avatarUrl={avatarUrl} tam={32} /> : <span className={s.sinCara} aria-hidden="true">?</span>}
          <b>{r.personaNombre || "Sin persona"}</b>
        </span>
        <span className={s.que}>
          <span>{r.actividad || "Sin actividad"}</span>
          {que ? <DeQue que={que} nombre={r.proyectoNombre || r.clienteNombre || null} etiqueta={que === "INTERNO" ? "Interna" : undefined} /> : null}
          {r.como ? <span className={s.pista}>{r.como}</span> : null}
        </span>
        <span className={s.hora}>
          <span>{cuando || "Sin hora"}</span>
          {r.actividadCreadaId ? (
            <Badge tone="success" size="sm" dot>
              Programado
            </Badge>
          ) : null}
        </span>
        <span className={s.prioridad}>
          <Badge tone={prioridad.tone} dot size="sm">
            {prioridad.label}
          </Badge>
        </span>
        <span className={s.accionesFila}>{acciones}</span>
      </div>
      {avisos ? <div className={s.avisosFila}>{avisos}</div> : null}
    </li>
  );
}

/** Los rótulos de las columnas; solo donde caben. */
export function Rotulos() {
  return (
    <div className={s.rotulos} aria-hidden="true">
      <span>Persona</span>
      <span>Actividad</span>
      <span>Horario</span>
      <span>Prioridad</span>
      <span />
    </div>
  );
}

export function Aviso({ children, tono = "atencion", acciones }: { children: ReactNode; tono?: "atencion" | "nota"; acciones?: ReactNode }) {
  return (
    <div className={s.aviso} data-tono={tono}>
      {tono === "atencion" ? <Ico nombre="alert" size={14} /> : <Ico nombre="check" size={14} />}
      <span>{children}</span>
      {acciones ? <span className={s.avisoAcciones}>{acciones}</span> : null}
    </div>
  );
}
