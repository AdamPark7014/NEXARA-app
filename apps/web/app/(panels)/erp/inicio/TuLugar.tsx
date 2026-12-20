"use client";

import Link from "next/link";
import { ShellIcon } from "@/components/app-shell/ShellIcons";
import { DESEMPENO_PATH, etiquetaPeriodo, type Periodo } from "@/lib/desempeno-ranking";
import { lecturaDeLugar, type MiLugar } from "@/lib/inicio-lugar";
import styles from "./inicio.module.css";

const PERIODOS: ReadonlyArray<{ id: Periodo; etiqueta: string }> = [
  { id: "semana", etiqueta: "Semana" },
  { id: "mes", etiqueta: "Mes" },
];

/**
 * «Tu lugar» (Adam, 20-12-2026): en qué posición estás de cuántos en tu rango (campo y soporte entre sí; administración
 * y mandos entre sí), con tu índice, el promedio y cómo vas contra el periodo anterior. Para quien no se mide
 * (dirección, RH, la gestora) la API no manda lugar y la tarjeta no sale.
 */
export default function TuLugar({ lugar, onPeriodo }: { lugar: MiLugar; onPeriodo: (p: Periodo) => void }) {
  const l = lecturaDeLugar(lugar);
  if (!l) return null;
  return (
    <section className={styles.lugar} aria-labelledby="tu-lugar-titulo" data-nivel={l.conLugar ? (lugar.nivel ?? undefined) : undefined} data-sin={l.conLugar ? undefined : ""}>
      <div className={styles.lugarCabeza}>
        <span className={styles.lugarIcono} aria-hidden="true">
          <ShellIcon name="trend" size={18} />
        </span>
        <div className={styles.lugarTitulo}>
          <h2 id="tu-lugar-titulo">Tu lugar</h2>
          <p>
            {lugar.tituloGrupo} · {etiquetaPeriodo(lugar.periodo, lugar.desde, lugar.hasta)}
          </p>
        </div>
      </div>

      <div className={styles.lugarCuerpo}>
        <p className={styles.lugarPuesto}>
          <strong>{l.principal}</strong>
          {l.tendencia ? (
            <span className={styles.lugarTendencia} data-sentido={l.tendencia.sentido}>
              <span aria-hidden="true">{l.tendencia.texto}</span>
              <span className={styles.lugarOculto}>{l.tendencia.lectura}</span>
            </span>
          ) : null}
        </p>

        {l.conLugar ? (
          <>
            <dl className={styles.lugarCifras}>
              {l.cifras.map((c) => (
                <div key={c.etiqueta} data-destaca={c.destaca ? "" : undefined}>
                  <dt>{c.etiqueta}</dt>
                  <dd>{c.valor}</dd>
                </div>
              ))}
            </dl>
            {l.barra ? (
              <div className={styles.lugarBarra} aria-hidden="true">
                <span className={styles.lugarRelleno} style={{ inlineSize: `${l.barra.indice}%` }} />
                {l.barra.promedio != null ? <span className={styles.lugarMarca} style={{ insetInlineStart: `${l.barra.promedio}%` }} /> : null}
              </div>
            ) : null}
            {l.mensaje ? <p className={styles.lugarMensaje}>{l.mensaje}</p> : null}
          </>
        ) : (
          <p className={styles.lugarMensaje}>{l.motivo}</p>
        )}
      </div>

      <div className={styles.lugarAcciones}>
        <div className={styles.lugarPeriodo} role="group" aria-label="Periodo de «Tu lugar»">
          {PERIODOS.map((p) => (
            <button key={p.id} type="button" aria-pressed={lugar.periodo === p.id} onClick={() => lugar.periodo !== p.id && onPeriodo(p.id)}>
              {p.etiqueta}
            </button>
          ))}
        </div>
        <Link href={DESEMPENO_PATH} className={styles.lugarEnlace}>
          <span>Ver mi desempeño</span>
          <ShellIcon name="right" size={16} />
        </Link>
      </div>
    </section>
  );
}
