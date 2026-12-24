"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { Button, SearchInput } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import {
  detalleDeCandidato,
  filtrarCandidatos,
  horas,
  ordenarCandidatos,
  quienLaTrabajo,
  type Candidato,
  type FilaLigada,
  type FilaPorLigar,
  type TipoLiga,
} from "@/lib/costos";
import s from "./horas.module.css";

export type Destino = { tipo: TipoLiga; id: number | null; nombre: string };

/** Cuántos se enseñan sin buscar: el sugerido, los de su cliente y lo más reciente. */
const SIN_BUSCAR = 8;

/**
 * «¿A dónde va esta actividad?»: un proyecto, una cotización o la oficina. Va al lado de la lista en la computadora y en
 * un panel en el teléfono (`suelto`, que ya trae su título). Lo sugerido llega marcado; ligar siempre es un clic aparte.
 */
export default function ElegirDestino({
  f,
  candidatos,
  guardando,
  suelto = false,
  puedeCrearProyecto,
  onLigar,
}: {
  f: FilaPorLigar | FilaLigada;
  candidatos: readonly Candidato[];
  guardando: boolean;
  suelto?: boolean;
  puedeCrearProyecto: boolean;
  onLigar: (d: Destino) => void;
}) {
  const id = useId();
  const actual = "liga" in f ? f.liga : null;
  const propuesta = actual ?? ("sugerencia" in f ? f.sugerencia : null);
  const [texto, setTexto] = useState("");
  const [elegido, setElegido] = useState<string | null>(propuesta && propuesta.tipo !== "INTERNA" ? `${propuesta.tipo}:${propuesta.id}` : null);
  const ordenados = useMemo(() => ordenarCandidatos(candidatos, propuesta, f.cliente), [candidatos, propuesta, f.cliente]);
  const lista = filtrarCandidatos(ordenados, texto, texto.trim() ? 40 : SIN_BUSCAR);
  const destino = candidatos.find((c) => `${c.tipo}:${c.id}` === elegido);
  const yaEsta = (tipo: TipoLiga, cual: number | null) => actual?.tipo === tipo && (actual.id ?? null) === cual;
  const internaPropuesta = propuesta?.tipo === "INTERNA" && !actual;

  return (
    <div className={s.panel} data-suelto={suelto ? "" : undefined}>
      <div>
        {suelto ? null : <h2 className={s.titulo}>{actual ? "¿A dónde la cambias?" : "¿A dónde va esta actividad?"}</h2>}
        <p className={s.de}>
          {f.titulo} · {horas(f.horas)} de {quienLaTrabajo(f)}. <Link href={`/erp/actividades/${f.activityId}`}>Ver la actividad</Link>
        </p>
      </div>
      <SearchInput
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        className={s.busca}
        placeholder="Proyecto, cotización o cliente"
        aria-label="Buscar proyecto, cotización o cliente"
      />
      {lista.length ? (
        <fieldset className={s.opciones} aria-label="A dónde va">
          {lista.map((o) => {
            const clave = `${o.tipo}:${o.id}`;
            return (
              <label key={clave} className={s.opcion}>
                <input type="radio" name={id} value={clave} checked={elegido === clave} onChange={() => setElegido(clave)} />
                <span className={s.icono} data-tipo={o.tipo} aria-hidden>
                  <Ico nombre={o.tipo === "PROYECTO" ? "folder" : "file"} size={16} />
                </span>
                <span>
                  <b>{o.nombre}</b>
                  <small>{detalleDeCandidato(o)}</small>
                </span>
                {elegido === clave ? <Ico nombre="check" size={18} /> : null}
              </label>
            );
          })}
        </fieldset>
      ) : (
        <p className={s.vacio}>{texto.trim() ? "No hay ninguno con ese nombre." : "Todavía no hay proyectos a dónde ligarla."}</p>
      )}
      {!texto.trim() && candidatos.length > lista.length ? <p className={s.de}>Hay {candidatos.length - lista.length} más: búscalos por su nombre o su cliente.</p> : null}
      <div className={s.botones}>
        <Button
          variant={internaPropuesta && !elegido ? "primary" : "secondary"}
          disabled={guardando || yaEsta("INTERNA", null)}
          onClick={() => onLigar({ tipo: "INTERNA", id: null, nombre: "Trabajo interno" })}
        >
          Es trabajo interno
        </Button>
        <Button
          variant={internaPropuesta && !elegido ? "secondary" : "primary"}
          loading={guardando}
          disabled={!destino || yaEsta(destino.tipo, destino.id)}
          onClick={() => destino && onLigar(destino)}
        >
          Ligar
        </Button>
      </div>
      <p className={s.de}>
        Ligar aquí no cambia la actividad. Si es un trabajo nuevo, primero se crea su proyecto.{" "}
        {puedeCrearProyecto ? <Link href="/erp/proyectos/nuevo">Crear proyecto</Link> : null}
      </p>
    </div>
  );
}
