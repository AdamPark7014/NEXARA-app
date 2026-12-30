"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useMemo, useState } from "react";
import { Avatar, Button, RecordSection, StatusBadge, type Tone } from "@/components/base";
import { cronologiaPorDia, ventanaDeDias, type ActividadDelDia, type EstadoDelDia } from "@/lib/proyecto-cronologia-dia";
import type { SeccionProps } from "./tipos";
import styles from "./cronologia-dia.module.css";

const ESTADO: Record<EstadoDelDia, { etiqueta: string; tono: Tone }> = {
  hecho: { etiqueta: "Hecho", tono: "success" },
  en_curso: { etiqueta: "En curso", tono: "info" },
  programado: { etiqueta: "Programado", tono: "neutral" },
  atrasado: { etiqueta: "Atrasado", tono: "danger" },
  por_aprobar: { etiqueta: "Por aprobar", tono: "warning" },
};

/** Más de esto y la barra deja de ir en segmentos: se vuelve una sola barra. */
const MAX_SEGMENTOS = 12;

/** Días que se ven sin abrir la lista completa. */
const DIAS_A_LA_VISTA = 6;

/**
 * «Cronología por día» de la maqueta del proyecto (tanda 2, aprobada el 16-12-2026): un renglón
 * por día de obra con lo que se hace, cuánto va cerrado, quién lo lleva y si va al día.
 */
export default function CronologiaPorDia({
  actividades,
  hoy,
  proyecto,
  irA,
}: {
  actividades: readonly ActividadDelDia[];
  hoy: string;
  /** Nombre del proyecto: se quita del título de cada actividad, porque ya está en la cabecera. */
  proyecto?: string | null;
  irA?: SeccionProps["irA"];
}) {
  const c = useMemo(() => cronologiaPorDia(actividades, hoy, { proyecto }), [actividades, hoy, proyecto]);
  const [todos, setTodos] = useState(false);
  const hayMas = c.dias.length > DIAS_A_LA_VISTA;
  const dias = todos || !hayMas ? c.dias : ventanaDeDias(c.dias, hoy, DIAS_A_LA_VISTA);
  const { hechas, porAprobar, total, porcentaje } = c.avance;

  return (
    <RecordSection
      title="Cronología por día"
      end={
        total ? (
          <span className={styles.avance}>
            Avance real: {hechas} de {total} actividad{total === 1 ? "" : "es"} · {porcentaje} %{porAprobar ? ` · ${porAprobar} por aprobar` : ""}
          </span>
        ) : null
      }
    >
      {c.dias.length ? (
        <ol className={styles.dias}>
          {dias.map((d) => {
            const estado = ESTADO[d.estado];
            const segmentos = d.total <= MAX_SEGMENTOS;
            return (
              <li key={d.fecha} className={styles.dia} data-estado={d.estado}>
                <div className={styles.cuando}>
                  <strong>Día {d.numero}</strong>
                  <span>{d.cuando}</span>
                </div>
                <div className={styles.que}>
                  <div className={styles.queFila}>
                    <span className={styles.titulos} title={d.titulos}>
                      {d.titulos}
                    </span>
                    <span className={styles.cuenta}>
                      {d.hechas} de {d.total}
                    </span>
                  </div>
                  {segmentos ? (
                    <span className={styles.segmentos} aria-hidden="true">
                      {Array.from({ length: d.total }, (_, i) => (
                        <span key={i} data-lleno={i < d.hechas ? "" : undefined} />
                      ))}
                    </span>
                  ) : (
                    <span className={styles.barra} aria-hidden="true">
                      <span style={{ width: `${Math.round((d.hechas / d.total) * 100)}%` }} />
                    </span>
                  )}
                </div>
                <span className={styles.personas}>
                  {d.personas.slice(0, 3).map((p) => (
                    <PersonaTocable key={p.id} foto="sola" id={p.id} nombre={p.nombre} avatarUrl={p.avatarUrl}><Avatar name={p.nombre} avatarUrl={p.avatarUrl} size={28} title={p.nombre} className={styles.cara} /></PersonaTocable>
                  ))}
                  {d.personas.length > 3 ? <span className={styles.mas}>+{d.personas.length - 3}</span> : null}
                </span>
                <StatusBadge size="sm" label={estado.etiqueta} tone={estado.tono} className={styles.estado} />
              </li>
            );
          })}
        </ol>
      ) : (
        <div className={styles.vacio}>
          <p>Todavía no hay actividades con día. Cada día de obra sale de las actividades que programes.</p>
          {irA ? (
            <Button variant="secondary" onClick={() => irA("actividades")}>
              Programar actividades
            </Button>
          ) : null}
        </div>
      )}
      {hayMas ? (
        <Button variant="ghost" size="sm" className={styles.verTodos} onClick={() => setTodos((v) => !v)}>
          {todos ? "Ver menos" : `Ver los ${c.dias.length} días`}
        </Button>
      ) : null}
      {c.sinFecha ? (
        <p className={styles.nota}>
          {c.sinFecha} actividad{c.sinFecha === 1 ? "" : "es"} sin fecha no aparece{c.sinFecha === 1 ? "" : "n"} aquí.
        </p>
      ) : null}
    </RecordSection>
  );
}
