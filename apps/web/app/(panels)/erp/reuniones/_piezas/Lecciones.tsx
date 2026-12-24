"use client";

import { useEffect, useState } from "react";
import { Alert, Badge, EmptyState, SearchInput, SkeletonRows } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { listLessons, type Agreement } from "@/lib/meetings-api";
import { claveDia, diaCorto } from "@/lib/reuniones-tablero";
import s from "./tablero.module.css";

/** Lo aprendido en las reuniones, para buscarlo antes de volver a tropezar. */
export default function Lecciones({ token, onCerrar, onAbrirReunion }: { token: string; onCerrar: () => void; onAbrirReunion: (id: number) => void }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<Agreement[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    const t = window.setTimeout(
      () => {
        listLessons(token, q)
          .then((l) => vivo && (setLista(l), setError(null)))
          .catch((e) => vivo && (setLista([]), setError(formatApiError(e, "No se pudieron cargar las lecciones."))));
      },
      q ? 300 : 0,
    );
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
  }, [token, q]);

  return (
    <Modal open onClose={onCerrar} size="lg" title="Lecciones aprendidas" description="Lo que se dijo en una reunión para no repetirlo.">
      <div className={s.campos}>
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar lecciones" aria-label="Buscar lecciones" />
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {!lista ? (
          <SkeletonRows rows={4} label="Cargando las lecciones" />
        ) : lista.length ? (
          <ul className={s.acuerdos}>
            {lista.map((a) => (
              <li key={a.id} className={s.acuerdo}>
                <div className={s.texto}>
                  <p className={s.que2}>{a.descripcion}</p>
                  {a.meeting ? (
                    <div className={s.quien}>
                      <button type="button" className={s.liga2} onClick={() => onAbrirReunion(a.meetingId)}>
                        {a.meeting.titulo}, {diaCorto(claveDia(a.meeting.fecha))}
                      </button>
                    </div>
                  ) : null}
                </div>
                {a.tipo === "RIESGO" ? <Badge tone="warning">Riesgo</Badge> : null}
              </li>
            ))}
          </ul>
        ) : error ? null : (
          <EmptyState
            titleAs="h3"
            tone="neutral"
            title={q ? "Ninguna coincide" : "Aún no hay lecciones"}
            description={q ? "Prueba con otra palabra." : "Al aprobar una minuta puedes guardar las que NEXARA encontró."}
          />
        )}
      </div>
    </Modal>
  );
}
