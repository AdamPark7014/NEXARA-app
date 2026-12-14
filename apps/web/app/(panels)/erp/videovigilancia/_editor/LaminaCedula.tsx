"use client";

/**
 * Lámina de cédula de cámaras (14-12-2026): una fila por cámara con lo que la cuadrilla necesita para
 * instalarla (nivel, modelo, montaje, altura, hacia dónde mira, lente, PoE y metros de cable) y las notas
 * generales del juego. Con muchas cámaras ocupa varias hojas (`desde`/`hasta`).
 */
import { useMemo } from "react";
import type { Grabacion } from "@/lib/cctv/infraestructura";
import { cedulaDeCamaras, notasGenerales } from "@/lib/cctv/juegoPlanos";
import { listaNiveles } from "@/lib/cctv/niveles";
import type { Plano } from "@/lib/cctv/plano";
import Cajetin, { MarcoZonas, type DatosCajetin } from "./Cajetin";
import styles from "./planoTecnico.module.css";
import propias from "./laminas.module.css";

export default function LaminaCedula({
  raiz,
  grabacion,
  datos,
  clave,
  titulo,
  hoja,
  de,
  desde = 0,
  hasta,
  estado,
}: {
  raiz: Plano;
  grabacion: Grabacion;
  datos: DatosCajetin;
  clave: string;
  titulo: string;
  hoja: number;
  de: number;
  desde?: number;
  hasta?: number;
  estado?: string | null;
}) {
  const todas = useMemo(() => cedulaDeCamaras(raiz, grabacion), [raiz, grabacion]);
  const filas = todas.slice(desde, hasta ?? todas.length);
  const hayGabinete = useMemo(() => listaNiveles(raiz).some((n) => (n.plano.equipos ?? []).some((e) => e.tipo === "gabinete")), [raiz]);
  const notas = notasGenerales(grabacion, hayGabinete);
  const total = (f: (x: (typeof todas)[number]) => number) => todas.reduce((s, x) => s + f(x), 0);
  const ultimaHoja = (hasta ?? todas.length) >= todas.length;

  return (
    <article className={`${styles.hoja} cctv-hoja-plano`} aria-label={titulo}>
      <MarcoZonas />
      <div className={propias.cuerpo}>
        <h2 className={propias.titulo}>
          Cédula de cámaras
          <span>
            {desde + 1}–{desde + filas.length} de {todas.length}
          </span>
        </h2>
        <table className={propias.tabla}>
          <thead>
            <tr>
              <th>Clave</th>
              <th>Nivel</th>
              <th>Tipo</th>
              <th>Modelo</th>
              <th>Montaje</th>
              <th className={propias.n}>Altura</th>
              <th className={propias.c}>Mira</th>
              <th className={propias.n}>Incl.</th>
              <th>Lente</th>
              <th className={propias.n}>MP</th>
              <th className={propias.n}>PoE</th>
              <th className={propias.n}>Mbps</th>
              <th className={propias.n}>Cable</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.clave}>
                <td>
                  <b>{f.clave}</b>
                </td>
                <td>{f.nivel}</td>
                <td>{f.tipo}</td>
                <td className={propias.modelo}>{f.modelo}</td>
                <td>{f.montaje}</td>
                <td className={propias.n}>{f.alturaM.toFixed(2)} m</td>
                <td className={propias.c}>{f.orientacion}</td>
                <td className={propias.n}>{f.inclinacionDeg}°</td>
                <td>{f.lente}</td>
                <td className={propias.n}>{f.mp}</td>
                <td className={propias.n}>{f.watts.toFixed(1)} W</td>
                <td className={propias.n}>{f.mbps.toFixed(1)}</td>
                <td className={propias.n}>{f.cableM != null ? `${f.cableM} m` : "—"}</td>
              </tr>
            ))}
          </tbody>
          {ultimaHoja ? (
            <tfoot>
              <tr>
                <td colSpan={10}>Totales · {todas.length} cámaras</td>
                <td className={propias.n}>{total((x) => x.watts).toFixed(1)} W</td>
                <td className={propias.n}>{total((x) => x.mbps).toFixed(1)}</td>
                <td className={propias.n}>{todas.some((x) => x.cableM != null) ? `${total((x) => x.cableM ?? 0)} m` : "—"}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
        {!ultimaHoja ? <p className={propias.sigue}>Continúa en la hoja siguiente.</p> : null}
      </div>

      <div className={styles.lado}>
        <div className={styles.disciplina}>
          <b>CCTV · Videovigilancia</b>
          <span>Cédula</span>
        </div>
        <section className={styles.bloque}>
          <h3>Notas generales</h3>
          <ol className={styles.notas}>
            {notas.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ol>
        </section>
        <section className={styles.bloque}>
          <h3>Cómo leer la cédula</h3>
          <ol className={styles.notas}>
            <li>Altura: del piso terminado al centro de la cámara.</li>
            <li>Mira: hacia dónde apunta, respecto al norte del plano.</li>
            <li>Incl.: grados hacia abajo desde la horizontal.</li>
            <li>Cable: metros al gabinete con subidas, holgura y reserva.</li>
          </ol>
        </section>
        <Cajetin datos={datos} clave={clave} titulo={titulo} hoja={hoja} de={de} escala="Sin escala" estado={estado} />
      </div>
    </article>
  );
}
