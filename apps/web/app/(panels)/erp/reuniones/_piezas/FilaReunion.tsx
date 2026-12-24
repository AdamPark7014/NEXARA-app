"use client";

import { Badge, TarjetaFila } from "@/components/base";
import type { AhoraReunion, MeetingRow } from "@/lib/meetings-api";
import { horaCorta, insigniaDeFila, lineaDeFila } from "@/lib/reuniones-tablero";
import { Sello } from "./Comunes";
import s from "./tablero.module.css";

/** Un renglón: a qué hora, qué fue y en qué va su minuta. */
export default function FilaReunion({
  r,
  hoy,
  ahora,
  activa,
  onElegir,
}: {
  r: MeetingRow;
  hoy: string;
  /** Si está pasando, cuántos van dentro. */
  ahora?: AhoraReunion | null;
  activa: boolean;
  onElegir: () => void;
}) {
  const insignia = insigniaDeFila(r, hoy);
  const hora = horaCorta(r.horaInicio);
  return (
    <TarjetaFila href={`/erp/reuniones?id=${r.id}`} activa={activa} atencion={r.minuta === "ERROR" || r.minuta === "SIN_CONCLUIR"} onElegir={onElegir}>
      <span className={s.fila} data-sin-hora={hora ? undefined : ""} data-cancelada={r.estado === "CANCELADA" ? "" : undefined}>
        {hora ? <span className={s.hora}>{hora}</span> : null}
        <Sello medio={r.medio} />
        <span className={s.texto}>
          <span className={s.nombre}>{r.titulo}</span>
          <span className={s.meta}>{lineaDeFila(r, hoy, ahora)}</span>
        </span>
        <span className={s.fin}>
          <Badge tone={insignia.tono} dot>
            {insignia.texto}
          </Badge>
        </span>
      </span>
    </TarjetaFila>
  );
}
