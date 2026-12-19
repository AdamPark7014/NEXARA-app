"use client";

import { useRouter } from "next/navigation";
import { Badge, DataTable, PersonCell, StatusBadge, type Column } from "@/components/base";
import {
  CATEGORIA_ETIQUETA,
  ESTADO_ETIQUETA,
  ESTADO_TONO,
  PRIORIDAD_ETIQUETA,
  PRIORIDAD_TONO,
  cuando,
  type TicketFila,
} from "@/lib/servicios-api";
import s from "./servicios.module.css";

/** Tabla única de tickets: la usan el panel, la ficha del cliente y «Mis tickets». */
export function TablaTickets({
  filas,
  loading,
  sinCliente = false,
  vacio,
  vacioDescripcion,
  vacioAccion,
}: {
  filas: TicketFila[];
  loading?: boolean;
  /** En la ficha del cliente no se repite su nombre. */
  sinCliente?: boolean;
  vacio: string;
  vacioDescripcion?: string;
  vacioAccion?: React.ReactNode;
}) {
  const router = useRouter();
  const columnas: Column<TicketFila>[] = [
    { key: "folio", label: "Folio", width: 112, render: (t) => <span className={s.folio}>{t.folio}</span> },
    {
      key: "titulo",
      label: "Qué pasa",
      render: (t) => (
        <div className={s.bloque} style={{ gap: 2 }}>
          <span className={s.titulo}>{t.titulo}</span>
          <span className={s.tenue}>{CATEGORIA_ETIQUETA[t.categoria] ?? t.categoria}</span>
        </div>
      ),
    },
    {
      key: "sucursal",
      label: sinCliente ? "Sucursal" : "Cliente y sucursal",
      render: (t) => (
        <div className={s.bloque} style={{ gap: 2 }}>
          {!sinCliente ? <span>{t.cliente.nombre}</span> : null}
          <span className={sinCliente ? undefined : s.tenue}>{t.sucursal ? t.sucursal.nombre : "Sin sucursal"}</span>
        </div>
      ),
    },
    {
      key: "prioridad",
      label: "Prioridad",
      width: 110,
      render: (t) => <Badge tone={PRIORIDAD_TONO[t.prioridad]}>{PRIORIDAD_ETIQUETA[t.prioridad]}</Badge>,
    },
    {
      key: "estado",
      label: "Estado",
      width: 120,
      render: (t) =>
        t.vencido ? (
          <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
            <StatusBadge tone={ESTADO_TONO[t.estado]} label={ESTADO_ETIQUETA[t.estado]} />
            <Badge tone="danger">Va tarde</Badge>
          </span>
        ) : (
          <StatusBadge tone={ESTADO_TONO[t.estado]} label={ESTADO_ETIQUETA[t.estado]} />
        ),
    },
    {
      key: "atiende",
      label: "Atiende",
      render: (t) => (t.atiende ? <PersonCell name={t.atiende.nombre} /> : <span className={s.tenue}>Nadie todavía</span>),
    },
    { key: "creado", label: "Levantado", width: 120, render: (t) => <span className={s.tenue}>{cuando(t.creado)}</span> },
  ];
  return (
    <DataTable
      columns={columnas}
      rows={filas}
      rowKey={(t) => t.id}
      onRowClick={(t) => router.push(`/erp/servicios/tickets/${t.id}`)}
      loading={loading}
      emptyTitle={vacio}
      emptyDescription={vacioDescripcion ?? ""}
      emptyAction={vacioAccion}
      ariaLabel="Tickets de servicio"
      flush
    />
  );
}
