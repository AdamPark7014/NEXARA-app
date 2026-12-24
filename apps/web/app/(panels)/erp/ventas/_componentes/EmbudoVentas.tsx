"use client";

import { useState, type DragEvent } from "react";
import MoreHorizRoundedIcon from "@mui/icons-material/MoreHorizRounded";
import { Avatar, Badge, Button, LinkButton } from "@/components/base";
import { montoCorto } from "@/lib/direccion-api";
import { pesos } from "@/lib/operativo-api";
import {
  COLUMNAS_TABLERO,
  DESTINOS_DE_ETAPA,
  partesDeQuien,
  textoCierre,
  textoSeguimiento,
  type ColumnaTablero,
  type Embudo,
  type OportunidadTarjeta,
  type ProspectoTarjeta,
  type Seguimiento,
  type Vendedor,
} from "@/lib/ventas-api";
import s from "../ventas.module.css";

/** Lo que se está arrastrando: una oportunidad, o un prospecto que al soltarlo se vuelve oportunidad. */
type EnMano = { que: "oportunidad"; o: OportunidadTarjeta; etapa: string } | { que: "prospecto"; p: ProspectoTarjeta };

export type DeSeguimiento = { quien: string; seguimiento: Seguimiento | null } & ({ prospectoId: number } | { oportunidadId: number });

/** Un prospecto entra al embudo en cualquier etapa abierta; ganarse o perderse, ya como oportunidad. */
const ETAPAS_PARA_PROSPECTO = DESTINOS_DE_ETAPA.filter((d) => d.id !== "WON" && d.id !== "LOST");

const mesDeHoy = () => new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "America/Mexico_City" }).format(new Date()).replace(".", "");

/**
 * El embudo de la maqueta aprobada (24-12-2026): cinco columnas, de «Nuevo» (los prospectos que todavía no son oportunidad) a
 * lo ganado este mes. Con el ratón la tarjeta se arrastra; con el dedo o el teclado se mueve desde su «···», que además
 * tiene «Por cerrar» y «Perdida».
 */
export default function EmbudoVentas({
  embudo,
  ocupada,
  soloLectura,
  onMover,
  onTomar,
  onConvertir,
  onSeguimiento,
  onVerProspectos,
}: {
  embudo: Embudo;
  /** La tarjeta que está guardando un cambio (`o70`, `p5`): sus controles esperan. */
  ocupada: string | null;
  /** Dirección mira el embudo del equipo: puede mover, no prospecta. */
  soloLectura?: boolean;
  onMover: (o: OportunidadTarjeta, etapa: string) => void;
  onTomar: (p: ProspectoTarjeta) => void;
  /** Un prospecto que se soltó en otra columna, o que se pasó desde su «···». */
  onConvertir: (p: ProspectoTarjeta, etapa: string) => void;
  onSeguimiento: (de: DeSeguimiento) => void;
  onVerProspectos: () => void;
}) {
  const [enMano, setEnMano] = useState<EnMano | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);

  const nuevos = embudo.nuevos ?? { cuantos: 0, prospectos: [] };
  const ganadas = embudo.ganadas ?? { cuantas: 0, total: 0, oportunidades: [] };

  const deColumna = (c: ColumnaTablero) => {
    if (c.id === "ganado") return { cuantas: ganadas.cuantas, total: ganadas.total, filas: ganadas.oportunidades.map((o) => ({ o, etapa: "WON" })) };
    const suyas = embudo.columnas.filter((x) => c.etapas.includes(x.etapa));
    return {
      cuantas: suyas.reduce((n, x) => n + x.cuantas, 0) + (c.id === "nuevo" ? nuevos.cuantos : 0),
      total: suyas.reduce((n, x) => n + x.total, 0),
      filas: suyas.flatMap((x) => x.oportunidades.map((o) => ({ o, etapa: x.etapa }))),
    };
  };

  /** Una columna recibe lo que no es ya suyo. Un prospecto sin dueño primero se toma. */
  const recibe = (c: ColumnaTablero): boolean => {
    if (!enMano) return false;
    if (enMano.que === "prospecto") return c.id !== "nuevo" && c.id !== "ganado";
    return !c.etapas.includes(enMano.etapa);
  };
  const soltar = (c: ColumnaTablero) => {
    if (enMano && recibe(c)) {
      if (enMano.que === "oportunidad") onMover(enMano.o, c.destino);
      else onConvertir(enMano.p, c.destino);
    }
    setEnMano(null);
    setSobre(null);
  };
  const arrastra = (e: DragEvent, que: EnMano) => {
    e.dataTransfer.effectAllowed = "move";
    // Firefox no arrastra sin datos.
    e.dataTransfer.setData("text/plain", que.que === "oportunidad" ? que.o.titulo : que.p.quien);
    setEnMano(que);
  };
  const termina = () => {
    setEnMano(null);
    setSobre(null);
  };

  return (
    <div className={s.tablero}>
      {COLUMNAS_TABLERO.map((c) => {
        const d = deColumna(c);
        const titulo = c.id === "ganado" ? `${c.titulo} ${mesDeHoy()}` : c.titulo;
        const vacia = d.filas.length === 0 && (c.id !== "nuevo" || nuevos.prospectos.length === 0);
        return (
          <section
            key={c.id}
            className={s.columna}
            aria-label={c.titulo}
            data-recibe={recibe(c) || undefined}
            data-sobre={(sobre === c.id && recibe(c)) || undefined}
            onDragOver={(e) => {
              if (!recibe(c)) return;
              e.preventDefault();
              setSobre(c.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre((x) => (x === c.id ? null : x));
            }}
            onDrop={(e) => {
              e.preventDefault();
              soltar(c);
            }}
          >
            <header className={s.columnaCabeza}>
              <h2 className={s.columnaTitulo}>
                {titulo} <span className={s.columnaCuenta}>{d.cuantas}</span>
              </h2>
              {d.total ? (
                <span className={s.columnaSuma} title={pesos(d.total)}>
                  {montoCorto(d.total)}
                </span>
              ) : null}
            </header>
            {vacia ? (
              <p className={s.sinTarjetas}>{c.id === "ganado" ? "Nada ganado todavía este mes." : "Nada en esta etapa."}</p>
            ) : (
              <ul className={s.tarjetas}>
                {c.id === "nuevo"
                  ? nuevos.prospectos.map((p) => {
                      const { empresa, persona } = partesDeQuien(p.quien);
                      const espera = ocupada === `p${p.id}`;
                      return (
                        <li
                          key={`p${p.id}`}
                          className={s.tarjeta}
                          data-en-mano={(enMano?.que === "prospecto" && enMano.p.id === p.id) || undefined}
                          draggable={Boolean(p.lleva) && !espera}
                          onDragStart={(e) => arrastra(e, { que: "prospecto", p })}
                          onDragEnd={termina}
                        >
                          <span className={s.tarjetaTitulo} title={p.quien}>
                            {empresa}
                          </span>
                          <span className={s.tarjetaSub}>{p.mensaje || persona || "Sin mensaje"}</span>
                          <PieDeTarjeta
                            lleva={p.lleva}
                            etiqueta={p.lleva ? null : { texto: "Sin dueño", tono: "warning" }}
                            seguimiento={p.seguimiento}
                            onSeguimiento={p.lleva ? () => onSeguimiento({ prospectoId: p.id, quien: p.quien, seguimiento: p.seguimiento }) : undefined}
                          />
                          {p.lleva ? (
                            <span className={s.mover} data-espera={espera || undefined}>
                              <MoreHorizRoundedIcon aria-hidden fontSize="inherit" />
                              <select aria-label={`Pasar a oportunidad a ${p.quien}`} value="" disabled={espera} onChange={(e) => onConvertir(p, e.target.value)}>
                                <option value="" disabled>
                                  Pasar a oportunidad en…
                                </option>
                                {ETAPAS_PARA_PROSPECTO.map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {x.etiqueta}
                                  </option>
                                ))}
                              </select>
                            </span>
                          ) : soloLectura ? null : (
                            <Button size="sm" loading={espera} disabled={espera} onClick={() => onTomar(p)}>
                              Tomar prospecto
                            </Button>
                          )}
                        </li>
                      );
                    })
                  : null}
                {d.filas.map(({ o, etapa }) => {
                  const { empresa } = partesDeQuien(o.quien);
                  const espera = ocupada === `o${o.id}`;
                  const ganada = etapa === "WON";
                  const cierre = textoCierre(o.cierre);
                  const etiqueta = ganada
                    ? { texto: "Ganada", tono: "success" as const }
                    : etapa === "CLOSING"
                      ? { texto: "Por cerrar", tono: "success" as const }
                      : null;
                  return (
                    <li
                      key={o.id}
                      className={s.tarjeta}
                      data-en-mano={(enMano?.que === "oportunidad" && enMano.o.id === o.id) || undefined}
                      draggable={!ganada && !espera}
                      onDragStart={(e) => arrastra(e, { que: "oportunidad", o, etapa })}
                      onDragEnd={termina}
                    >
                      <span className={s.tarjetaTitulo} title={o.quien}>
                        {empresa}
                      </span>
                      <span className={s.tarjetaSub}>{o.titulo}</span>
                      {o.valor ? <span className={s.tarjetaValor}>{pesos(o.valor)}</span> : null}
                      <PieDeTarjeta
                        lleva={o.lleva}
                        etiqueta={etiqueta}
                        seguimiento={ganada ? null : (o.seguimiento ?? null)}
                        onSeguimiento={ganada ? undefined : () => onSeguimiento({ oportunidadId: o.id, quien: o.quien, seguimiento: o.seguimiento ?? null })}
                      />
                      {!ganada && o.cierre && (cierre.vencida || !o.seguimiento) ? (
                        <span className={s.cierre} data-vencida={cierre.vencida || undefined}>
                          {cierre.texto}
                        </span>
                      ) : null}
                      {ganada ? null : (
                        <span className={s.mover} data-espera={espera || undefined}>
                          <MoreHorizRoundedIcon aria-hidden fontSize="inherit" />
                          <select aria-label={`Mover ${o.titulo} a`} value={etapa} disabled={espera} onChange={(e) => (e.target.value === etapa ? undefined : onMover(o, e.target.value))}>
                            {DESTINOS_DE_ETAPA.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.etiqueta}
                              </option>
                            ))}
                          </select>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {c.id === "nuevo" && nuevos.cuantos > nuevos.prospectos.length ? (
              <LinkButton onClick={onVerProspectos}>Ver los {nuevos.cuantos} prospectos</LinkButton>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function PieDeTarjeta({
  lleva,
  etiqueta,
  seguimiento,
  onSeguimiento,
}: {
  lleva: Vendedor | null;
  etiqueta: { texto: string; tono: "success" | "warning" } | null;
  seguimiento: Seguimiento | null;
  onSeguimiento?: () => void;
}) {
  const t = seguimiento ? textoSeguimiento(seguimiento) : null;
  return (
    <span className={s.tarjetaPie}>
      {lleva ? <Avatar name={lleva.nombre} avatarUrl={lleva.avatarUrl} size={24} title={lleva.nombre} /> : <span className={s.sinDueno} aria-hidden="true" />}
      {etiqueta ? (
        <Badge tone={etiqueta.tono} size="sm" dot>
          {etiqueta.texto}
        </Badge>
      ) : null}
      {onSeguimiento ? (
        <button type="button" className={s.agendar} onClick={onSeguimiento} title={seguimiento?.nota ?? undefined}>
          {t ? (
            <Badge tone={t.tono} size="sm" dot>
              {t.texto}
            </Badge>
          ) : (
            <span className={s.agendarVacio}>Agendar</span>
          )}
        </button>
      ) : null}
    </span>
  );
}
