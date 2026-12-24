"use client";

import AddRoundedIcon from "@mui/icons-material/AddRounded";
import RemoveRoundedIcon from "@mui/icons-material/RemoveRounded";
import { Badge, ListaDeTarjetas, TarjetaFila } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { conRegreso } from "@/lib/regreso";
import type { TicketFila } from "@/lib/servicios-api";
import { ESTADO_EN_TARJETA, plazoDeTicket } from "@/lib/servicios-tickets";
import s from "./ficha.module.css";

/** Una tarjeta por ticket: quién lo atiende, en qué va, qué pasa y cuándo vence. */
export function ListaDeTickets({
  tickets,
  elegido,
  onElegir,
  ahora,
  sinCliente = false,
  regreso = "/erp/servicios",
}: {
  tickets: TicketFila[];
  elegido: number | null;
  onElegir?: (id: number) => void;
  ahora: Date;
  /** En la ficha del cliente no se repite su nombre. */
  sinCliente?: boolean;
  regreso?: string;
}) {
  return (
    <div className={s.lista}>
      <ListaDeTarjetas etiqueta="Tickets">
        {tickets.map((t) => {
          const plazo = plazoDeTicket(t, ahora);
          return (
            <TarjetaFila
              key={t.id}
              href={conRegreso(`/erp/servicios/tickets/${t.id}`, regreso)}
              activa={t.id === elegido}
              onElegir={onElegir ? () => onElegir(t.id) : undefined}
              className={s.fila}
            >
              {t.atiende ? (
                <Persona nombre={t.atiende.nombre} avatarUrl={t.atiende.avatarUrl} tam={40} />
              ) : (
                <span className={s.nadie} aria-hidden="true">
                  {t.estado === "ABIERTO" ? <AddRoundedIcon /> : <RemoveRoundedIcon />}
                </span>
              )}
              <span className={s.texto}>
                <span className={s.rotulo}>
                  {t.folio} · {ESTADO_EN_TARJETA[t.estado]}
                  {t.prioridad === "URGENTE" ? <b> · urgente</b> : null}
                </span>
                <span className={s.que}>{t.titulo}</span>
                <span className={s.donde}>
                  {sinCliente ? (t.sucursal?.nombre ?? "Sin sucursal") : [t.cliente.nombre, t.sucursal?.nombre].filter(Boolean).join(" · ")}
                  <span className="ui-sr-only">{t.atiende ? `. Lo atiende ${t.atiende.nombre}` : ". Nadie lo atiende"}</span>
                </span>
              </span>
              <Badge tone={plazo.tono} dot>
                {plazo.texto}
              </Badge>
            </TarjetaFila>
          );
        })}
      </ListaDeTarjetas>
    </div>
  );
}
