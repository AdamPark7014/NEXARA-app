"use client";

import { Avatar, Badge, TarjetaFila } from "@/components/base";
import { cuandoFue, type IncidenciaFila } from "@/lib/incidencias-rh";
import s from "./incidencias.module.css";

/** El renglón de la maqueta: quién, qué, cuándo, quién la levantó y en qué va. */
export default function FilaIncidencia({
  i,
  href,
  activa,
  propia,
  onElegir,
}: {
  i: IncidenciaFila;
  href: string;
  activa: boolean;
  propia?: boolean;
  onElegir?: () => void;
}) {
  const detalle = i.conVersion ? "ya escribió su versión" : i.versionPedida && i.situacion.clave === "POR_DECIDIR" ? "por aclarar" : i.levanto;
  return (
    <TarjetaFila href={href} activa={activa} onElegir={onElegir}>
      <span className={s.fila}>
        <Avatar name={i.persona.nombre} url={i.persona.avatarUrl} size={38} />
        <span className={s.texto}>
          <b>{i.titulo}</b>
          <span>{[propia ? null : i.persona.nombre, cuandoFue(i.fecha), propia ? i.levanto : detalle].filter(Boolean).join(" · ")}</span>
        </span>
        <Badge tone={i.situacion.tono} dot>
          {i.situacion.texto}
        </Badge>
      </span>
    </TarjetaFila>
  );
}
