"use client";

import { Fragment } from "react";
import { Badge, Checkbox, ListaDeTarjetas, TarjetaFila, type Tone } from "@/components/base";
import type { CotizacionRow, EstadoCotizacion } from "@/lib/cotizaciones-api";
import { montoSinCentavos, pideAtencion, seguimientoDe, textoDeSuma, tonoDeEstado, type GrupoDeFilas, type TonoChip } from "@/lib/cotizaciones-lista";
import { conRegreso } from "@/lib/regreso";
import { FolioColor, folioEnPalabras } from "./folio";
import { Ico } from "./iconos";
import { MargenChico } from "./Margen";
import { Persona } from "./persona";
import s from "./lista.module.css";

const TONO: Record<TonoChip, Tone> = { ok: "success", warn: "warning", bad: "danger", info: "info", brand: "brand", neutral: "neutral" };
export const tonoDeInsignia = (estado: EstadoCotizacion): Tone => TONO[tonoDeEstado(estado)];

const DONDE: Record<NonNullable<CotizacionRow["mandadaA"]>["tipo"], string> = { PROYECTO: "En el proyecto", SERVICIO: "En el servicio de", OPERATIVO: "En el cliente final" };

export function clienteDe(row: Pick<CotizacionRow, "clienteEmpresa" | "clienteNombre">): string {
  return row.clienteNombre?.trim() || row.clienteEmpresa?.trim() || "Sin cliente";
}

/** Lo que dice el renglón de abajo solo cuando alguien tiene que hacer algo, o dónde quedó la que ya se mandó. */
function pendienteDe(row: CotizacionRow, ahora: Date): { texto: string; aviso: boolean } | null {
  if (pideAtencion(row, ahora)) return { texto: seguimientoDe(row, ahora).texto, aviso: true };
  if (row.necesitaRefolio) return { texto: "Folio viejo, sin nomenclatura", aviso: true };
  if (row.mandadaA) return { texto: `${DONDE[row.mandadaA.tipo]} ${row.mandadaA.nombre}`, aviso: false };
  return row.estado === "ENVIADA" ? { texto: seguimientoDe(row, ahora).texto, aviso: false } : null;
}

function Contenido({ row, meta, minimo, ahora, casilla }: { row: CotizacionRow; meta: number; minimo: number | null; ahora: Date; casilla?: React.ReactNode }) {
  const pendiente = pendienteDe(row, ahora);
  return (
    <span className={s.fila}>
      <span className={s.quien} title={row.elaboro?.nombre ? `La hizo ${row.elaboro.nombre}` : undefined}>
        {casilla ?? <Persona nombre={row.elaboro?.nombre || "Sin autor"} avatarUrl={row.elaboro?.avatarUrl} tam={36} />}
      </span>
      <span className={s.texto}>
        <span className={s.folio} title={folioEnPalabras(row)}>
          <FolioColor folio={row.folio} />
        </span>
        <b className={s.cliente}>{clienteDe(row)}</b>
        <span className={s.concepto}>{row.projectName?.trim() || row.segmentoEtiqueta}</span>
        {pendiente ? (
          <span className={s.pendiente} data-aviso={pendiente.aviso ? "" : undefined}>
            {pendiente.aviso ? <Ico nombre="clock" size={13} /> : null}
            {pendiente.texto}
          </span>
        ) : null}
      </span>
      {row.margenReservado ? <span className={s.margen} /> : <MargenChico porcentaje={row.margen} meta={meta} minimo={minimo} className={s.margen} />}
      <span className={s.monto}>
        {montoSinCentavos(Number(row.total || 0), row.currency ?? "MXN")}
        {row.currency && row.currency.toUpperCase() !== "MXN" ? <small> {row.currency.toUpperCase()}</small> : null}
      </span>
      <span className={s.estado}>
        <Badge tone={tonoDeInsignia(row.estado)} dot>
          {row.estadoEtiqueta}
        </Badge>
      </span>
    </span>
  );
}

/**
 * La lista de cotizaciones en tarjetas (maqueta del 24-12-2026): quién la hizo, cliente y concepto, cuánto deja contra
 * la meta, importe y estado. Tocar una la enseña al lado; en el teléfono abre su pantalla. Marcando varias, la tarjeta
 * es una casilla.
 */
export default function ListaCotizaciones({
  grupos,
  desde,
  agrupada,
  meta,
  minimo,
  ahora,
  elegida,
  onElegir,
  seleccion,
  onAlternar,
  colapsados,
  onColapsar,
}: {
  grupos: GrupoDeFilas[];
  /** La sala desde la que se abren, para regresar a ella. */
  desde?: string;
  agrupada: boolean;
  meta: number;
  minimo: number | null;
  ahora: Date;
  /** La que se ve al lado. */
  elegida: number | null;
  /** Sin él (teléfono), la tarjeta abre la ficha. */
  onElegir?: (id: number) => void;
  /** Con selección, se marcan varias. */
  seleccion: ReadonlySet<number> | null;
  onAlternar: (id: number) => void;
  colapsados: ReadonlySet<string>;
  onColapsar: (clave: string) => void;
}) {
  return (
    <ListaDeTarjetas etiqueta="Cotizaciones">
      {grupos.map((g) => {
        const cerrado = colapsados.has(g.clave);
        return (
          <Fragment key={g.clave}>
            {agrupada ? (
              <li className={s.grupo}>
                <button type="button" aria-expanded={!cerrado} onClick={() => onColapsar(g.clave)}>
                  <Ico nombre="down" size={12} strokeWidth={2.2} />
                  {g.titulo} · {g.filas.length}
                </button>
                <span>{textoDeSuma(g.suma) ?? ""}</span>
              </li>
            ) : null}
            {cerrado
              ? null
              : g.filas.map((row) =>
                  seleccion ? (
                    <li key={row.id}>
                      <label className={s.marcable} data-marcada={seleccion.has(row.id) ? "" : undefined}>
                        <Contenido
                          row={row}
                          meta={meta}
                          minimo={minimo}
                          ahora={ahora}
                          casilla={<Checkbox checked={seleccion.has(row.id)} onChange={() => onAlternar(row.id)} aria-label={`Seleccionar ${row.folio}`} />}
                        />
                      </label>
                    </li>
                  ) : (
                    <TarjetaFila
                      key={row.id}
                      href={conRegreso(`/erp/cotizaciones/${row.id}`, desde)}
                      activa={elegida === row.id}
                      atencion={pideAtencion(row, ahora)}
                      onElegir={onElegir ? () => onElegir(row.id) : undefined}
                    >
                      <Contenido row={row} meta={meta} minimo={minimo} ahora={ahora} />
                    </TarjetaFila>
                  ),
                )}
          </Fragment>
        );
      })}
    </ListaDeTarjetas>
  );
}
