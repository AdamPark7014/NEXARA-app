"use client";

import { useState } from "react";
import styles from "./chat-v2.module.css";
import { crearActividadPropuesta, type PropuestaChat } from "@/lib/asistente-chat-api";

type Creacion =
  | { estado: "creando" }
  | { estado: "creada"; id: number; anNumber?: string }
  | { estado: "error"; error: string }
  | { estado: "descartada" };

/**
 * Las actividades que el asistente propone con «asígnale a…». Ninguna se crea sola: cada una espera su «Crear»
 * (con `POST /activities` y los permisos de siempre) o su «Descartar». Si le falta un dato, manda a completarla.
 */
export default function AsistentePropuestas({ propuestas, token }: { propuestas: PropuestaChat[]; token: string }) {
  const [creaciones, setCreaciones] = useState<Record<number, Creacion>>({});

  const crear = async (i: number, p: PropuestaChat) => {
    setCreaciones((c) => ({ ...c, [i]: { estado: "creando" } }));
    try {
      const r = await crearActividadPropuesta(token, p.payload);
      setCreaciones((c) => ({ ...c, [i]: { estado: "creada", id: r.id, anNumber: r.anNumber } }));
    } catch (e) {
      setCreaciones((c) => ({ ...c, [i]: { estado: "error", error: e instanceof Error ? e.message : "No se pudo crear." } }));
    }
  };

  return (
    <>
      {propuestas.map((p, i) => {
        const c = creaciones[i];
        if (c?.estado === "descartada") return null;
        return (
          <div key={i} className={styles.asistPropuesta}>
            <div className={styles.asistPropTitulo}>{p.titulo}</div>
            <div className={styles.asistPropMeta}>
              {p.responsable ? <span>Para {p.responsable}</span> : <span>Sin responsable</span>}
              {p.cuando ? <span>{p.cuando}</span> : null}
            </div>
            {p.faltantes.length ? (
              <div className={styles.asistPropFalta}>
                Falta: {p.faltantes.join(", ")}. Complétala en <a href="/erp/pizarra?vista=equipo">Mi equipo › Asignar</a>.
              </div>
            ) : null}
            {p.avisos.map((a) => (
              <div key={a} className={styles.asistPropAviso}>
                {a}
              </div>
            ))}
            <div className={styles.asistPropAcciones}>
              {c?.estado === "creada" ? (
                <a className={styles.ecardOpen} href={`/erp/actividades/${c.id}`}>
                  Creada {c.anNumber ?? ""} · Abrir
                </a>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.asistCrear}
                    disabled={c?.estado === "creando" || p.faltantes.length > 0}
                    onClick={() => void crear(i, p)}
                  >
                    {c?.estado === "creando" ? "Creando…" : "Crear"}
                  </button>
                  <button type="button" className={styles.asistDescartar} onClick={() => setCreaciones((x) => ({ ...x, [i]: { estado: "descartada" } }))}>
                    Descartar
                  </button>
                </>
              )}
              {c?.estado === "error" ? <span className={styles.asistPropFalta}>{c.error}</span> : null}
            </div>
          </div>
        );
      })}
    </>
  );
}
