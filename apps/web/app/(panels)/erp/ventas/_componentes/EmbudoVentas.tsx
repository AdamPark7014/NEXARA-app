"use client";

import { Select } from "@/components/base";
import { pesos } from "@/lib/operativo-api";
import { DESTINOS_DE_ETAPA, textoCierre, type Embudo, type OportunidadTarjeta } from "@/lib/ventas-api";
import s from "../ventas.module.css";

/**
 * El embudo: cinco etapas con cuánto suma cada una. La oportunidad se mueve con un selector (sirve igual con
 * el dedo que con el teclado); ganarla o perderla la saca del embudo.
 */
export default function EmbudoVentas({
  embudo,
  ocupada,
  onMover,
}: {
  embudo: Embudo;
  /** La oportunidad que está guardando su cambio de etapa. */
  ocupada: number | null;
  onMover: (o: OportunidadTarjeta, etapa: string) => void;
}) {
  const { abierto } = embudo;
  return (
    <div className={s.embudo}>
      <p className={s.suma}>
        <span>
          {abierto.cuantas === 1 ? "1 oportunidad abierta" : `${abierto.cuantas} oportunidades abiertas`}
        </span>
        <span>En juego {pesos(abierto.total)}</span>
        <span title="Cada oportunidad cuenta según la etapa en la que va.">Esperado {pesos(abierto.esperado)}</span>
      </p>
      <div className={s.columnas}>
        {embudo.columnas.map((c) => (
          <section key={c.etapa} className={s.columna} aria-label={c.etiqueta}>
            <header className={s.columnaCabeza}>
              <h2 className={s.columnaTitulo}>{c.etiqueta}</h2>
              <span className={s.columnaSuma}>{c.cuantas ? `${c.cuantas} · ${pesos(c.total)}` : "0"}</span>
            </header>
            {c.oportunidades.length ? (
              <ul className={s.tarjetas}>
                {c.oportunidades.map((o) => {
                  const cierre = textoCierre(o.cierre);
                  return (
                    <li key={o.id} className={s.tarjeta}>
                      <span className={s.titulo}>{o.titulo}</span>
                      <span className={s.secundario}>{o.quien}</span>
                      <span className={s.tarjetaValor}>{pesos(o.valor)}</span>
                      <span className={`${s.secundario} ${s.cierre}`} data-vencida={cierre.vencida || undefined}>
                        {cierre.texto}
                      </span>
                      {!o.mia && o.lleva ? <span className={s.secundario}>La lleva {o.lleva.nombre}</span> : null}
                      <Select
                        wrapperClassName={s.mover}
                        aria-label={`Mover ${o.titulo} a`}
                        value={c.etapa}
                        disabled={ocupada === o.id}
                        onChange={(e) => {
                          if (e.target.value !== c.etapa) onMover(o, e.target.value);
                        }}
                      >
                        {DESTINOS_DE_ETAPA.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.etiqueta}
                          </option>
                        ))}
                      </Select>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={s.sinTarjetas}>Nada en esta etapa.</p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
