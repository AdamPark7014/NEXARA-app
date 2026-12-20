"use client";

import { useEffect, useState } from "react";
import { erpFetch } from "@/lib/erp-api";
import styles from "./asistencias.module.css";

export type EventoBitacora = {
  tipo: "registrada" | "hora" | "salida_deshecha" | "entrada_quitada" | string;
  at: string;
  por: string | null;
  texto: string;
  motivo: string | null;
};

/**
 * Lo que se corrigió en el día de una persona (horas cambiadas, checadas que puso otra persona, salidas deshechas y
 * entradas quitadas), con quién y por qué. Lo arma la API (`attendance/correccion/bitacora`).
 */
export default function BitacoraDia({
  token,
  userId,
  fecha,
  version = 0,
}: {
  token: string;
  userId: number;
  fecha: string;
  /** Cambia tras una corrección para volver a leer. */
  version?: number;
}) {
  const [eventos, setEventos] = useState<EventoBitacora[]>([]);

  useEffect(() => {
    let vigente = true;
    erpFetch<EventoBitacora[]>(`attendance/correccion/bitacora?userId=${userId}&fecha=${fecha}`, token)
      .then((r) => {
        if (vigente) setEventos(Array.isArray(r) ? r : []);
      })
      .catch(() => {
        if (vigente) setEventos([]);
      });
    return () => {
      vigente = false;
    };
  }, [token, userId, fecha, version]);

  if (!eventos.length) return null;
  return (
    <section className={styles.bitacora} aria-label="Cambios de este día">
      <span className={styles.etiqueta}>Cambios de este día</span>
      <ul className={styles.bitacoraLista}>
        {eventos.map((e, i) => (
          <li key={`${e.tipo}-${e.at}-${i}`}>
            <strong>{e.texto}</strong>
            <span>
              {e.por ?? "Sistema"}
              {e.motivo ? ` · «${e.motivo}»` : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
