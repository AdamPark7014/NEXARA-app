"use client";

/**
 * Reuniones de este proyecto (10.2, Adam 13-12-2026): las juntas que se marcaron «De un proyecto · este» se ven
 * aquí, con su estado, y se abren en Reuniones. La API solo regresa las que la persona puede ver.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import Section from "@/components/ui/Section";
import { Tag } from "@/components/ui/DataTable";
import { formatApiError } from "@/lib/erp-api";
import { formatMeetingDate, listMeetings, MEETING_STATUS_LABEL, type MeetingRow } from "@/lib/meetings-api";

const VARIANTE: Record<string, "positive" | "neutral" | "accent"> = {
  REALIZADA: "positive",
  CANCELADA: "neutral",
  PROGRAMADA: "accent",
};

const MAXIMO = 6;

export default function ReunionesDelProyecto({ proyectoId, token }: { proyectoId: number; token: string }) {
  const [reuniones, setReuniones] = useState<MeetingRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    listMeetings(token, { proyecto: proyectoId })
      .then((r) => vivo && setReuniones(r))
      .catch((e) => vivo && setError(formatApiError(e, "No se pudieron cargar las reuniones.")));
    return () => {
      vivo = false;
    };
  }, [token, proyectoId]);

  // Sin reuniones ligadas no se ocupa espacio en el Resumen.
  if (!error && (!reuniones || reuniones.length === 0)) return null;

  return (
    <Section title="Reuniones del proyecto" subtitle="Las juntas que se marcaron de este proyecto.">
      {error ? (
        <p style={{ margin: 0, color: "var(--ui-fg-3)" }}>{error}</p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
          {(reuniones ?? []).slice(0, MAXIMO).map((r) => (
            <li key={r.id} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <Link href={`/erp/reuniones?tab=reuniones&reunion=${r.id}`} style={{ minWidth: 0 }}>
                {r.titulo}
              </Link>
              <span style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--ui-fg-3)" }}>
                {formatMeetingDate(r.fecha)}
                <Tag variant={VARIANTE[r.estado] ?? "neutral"}>{MEETING_STATUS_LABEL[r.estado]}</Tag>
              </span>
            </li>
          ))}
          {(reuniones?.length ?? 0) > MAXIMO ? (
            <li>
              <Link href="/erp/reuniones?tab=reuniones">Y {(reuniones?.length ?? 0) - MAXIMO} más en Reuniones</Link>
            </li>
          ) : null}
        </ul>
      )}
    </Section>
  );
}
