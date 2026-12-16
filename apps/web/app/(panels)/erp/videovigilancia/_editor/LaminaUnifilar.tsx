"use client";

/**
 * Lámina del diagrama unifilar (14-12-2026): cámaras por nivel → switch PoE → grabador → monitor, red
 * y acceso remoto, con el cable y los metros de cada punto. Sin escala, como todo unifilar. Lo que no está
 * colocado en el plano se dibuja punteado con «por colocar». Misma hoja y cajetín que las plantas.
 */
import { useMemo } from "react";
import type { ResumenDiseno } from "@/lib/cctv/editor";
import type { Grabacion } from "@/lib/cctv/infraestructura";
import { unifilarDelSistema, type NodoUnifilar } from "@/lib/cctv/juegoPlanos";
import type { Plano } from "@/lib/cctv/plano";
import { balanceDelSistema, conexionesDelSistema, revisionDelSistema } from "@/lib/cctv/sistema";
import Cajetin, { MarcoZonas, type DatosCajetin } from "./Cajetin";
import { CuerpoLado, SimboloCamara } from "./PlanoTecnico";
import styles from "./planoTecnico.module.css";

const W = 1160;
const H = 1020;
const TINTA = "#14181f";
const GRIS = "#5a6370";
const VERDE = "#0a7f6d";

function Caja({ x, y, w, h, nodo }: { x: number; y: number; w: number; h: number; nodo: NodoUnifilar }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill="#fff" stroke={TINTA} strokeWidth={nodo.porColocar ? 1.1 : 1.5} strokeDasharray={nodo.porColocar ? "6 4" : undefined} />
      <text x={x + 12} y={y + 22} fontSize={13} fontWeight={700} fill={TINTA}>
        {nodo.clave ? `${nodo.clave} · ` : ""}
        {nodo.titulo}
      </text>
      <text x={x + 12} y={y + 40} fontSize={10.5} fill={GRIS}>
        {nodo.detalle.length > 44 ? `${nodo.detalle.slice(0, 43)}…` : nodo.detalle}
      </text>
      {nodo.porColocar ? (
        <text x={x + w - 10} y={y + 22} fontSize={9} fontWeight={700} letterSpacing=".08em" textAnchor="end" fill="#b06a00">
          POR COLOCAR
        </text>
      ) : null}
    </g>
  );
}

export default function LaminaUnifilar({
  raiz,
  resumen,
  grabacion,
  datos,
  clave,
  hoja,
  de,
  estado,
}: {
  raiz: Plano;
  resumen: ResumenDiseno | null;
  grabacion: Grabacion;
  datos: DatosCajetin;
  clave: string;
  hoja: number;
  de: number;
  estado?: string | null;
}) {
  const u = useMemo(() => unifilarDelSistema(raiz, grabacion), [raiz, grabacion]);
  const balance = useMemo(() => balanceDelSistema(raiz, resumen, conexionesDelSistema(raiz)), [raiz, resumen]);
  const revision = useMemo(() => revisionDelSistema(raiz, resumen, grabacion), [raiz, resumen, grabacion]);

  // Renglones: un rótulo por nivel y una cámara por renglón; se aprietan para caber en la hoja.
  const renglones = u.ramas.flatMap((r) => [{ nivel: r.nivel }, ...r.camaras.map((c) => ({ camara: c }))]);
  const arriba = 70;
  const abajo = H - 140;
  const alto = Math.max(14, Math.min(34, (abajo - arriba) / Math.max(renglones.length, 1)));
  const letra = alto >= 26 ? 12 : alto >= 20 ? 10.5 : 9;
  let y = arriba;
  const filas = renglones.map((r) => {
    const fila = { ...r, y };
    y += alto;
    return fila;
  });
  const camaras = filas.filter((f) => "camara" in f) as Array<{ camara: { clave: string; detalle: string; cableM: number | null }; y: number }>;
  const primero = camaras[0]?.y ?? arriba;
  const ultimo = camaras[camaras.length - 1]?.y ?? arriba;
  const centro = (primero + ultimo) / 2 + alto / 2;
  const bus = 440;
  const sw = { x: 520, y: centro - 30, w: 260, h: 60 };
  const nvr = { x: 850, y: centro - 30, w: 260, h: 60 };
  // Las salidas del grabador van en columna debajo de él; si no caben, arriba.
  const caben = nvr.y + nvr.h + 40 + 2 * 70 + 52 <= abajo;
  const salidas = u.salidas.map((nodo, i) => ({ nodo, x: nvr.x + 50, w: 210, h: 52, y: caben ? nvr.y + nvr.h + 40 + i * 70 : nvr.y - 40 - 52 - (2 - i) * 70 }));

  return (
    <article className={`${styles.hoja} cctv-hoja-plano`} aria-label="Diagrama unifilar del sistema">
      <MarcoZonas />
      <svg className={styles.dibujo} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Unifilar: cámaras, switch PoE, grabador y salidas">
        <text x={60} y={46} fontSize={10} fontWeight={700} letterSpacing=".14em" fill={GRIS}>
          CÁMARAS
        </text>
        <text x={sw.x} y={46} fontSize={10} fontWeight={700} letterSpacing=".14em" fill={GRIS}>
          DISTRIBUCIÓN
        </text>
        <text x={nvr.x} y={46} fontSize={10} fontWeight={700} letterSpacing=".14em" fill={GRIS}>
          GRABACIÓN Y OPERACIÓN
        </text>

        {filas.map((f, i) =>
          "nivel" in f ? (
            <text key={`n${i}`} x={60} y={f.y + alto * 0.7} fontSize={letra} fontWeight={700} letterSpacing=".06em" fill={TINTA}>
              {f.nivel.toUpperCase()}
            </text>
          ) : (
            <g key={f.camara.clave}>
              <g transform={`translate(${74} ${f.y + alto / 2}) scale(${Math.min(1, alto / 30)})`}>
                <SimboloCamara tipo="domo" />
              </g>
              <text x={94} y={f.y + alto / 2 + letra * 0.36} fontSize={letra} fontWeight={700} fill={TINTA}>
                {f.camara.clave}
              </text>
              <text x={156} y={f.y + alto / 2 + letra * 0.36} fontSize={letra - 1} fill={GRIS}>
                {f.camara.detalle}
              </text>
              <line x1={330} y1={f.y + alto / 2} x2={bus} y2={f.y + alto / 2} stroke={VERDE} strokeWidth={1.2} />
              <text x={400} y={f.y + alto / 2 - 3} fontSize={Math.max(8, letra - 2)} textAnchor="middle" fill={GRIS}>
                {f.camara.cableM != null ? `${f.camara.cableM} m` : "Cat6"}
              </text>
            </g>
          ),
        )}
        {camaras.length ? <line x1={bus} y1={primero + alto / 2} x2={bus} y2={ultimo + alto / 2} stroke={VERDE} strokeWidth={2.2} /> : null}
        <line x1={bus} y1={centro} x2={sw.x} y2={centro} stroke={VERDE} strokeWidth={2.2} />
        <text x={bus + 7} y={centro + 14} fontSize={9.5} fill={GRIS}>
          {camaras.length} × Cat6 PoE
        </text>
        <Caja {...sw} nodo={u.switchPoe} />
        <line x1={sw.x + sw.w} y1={centro} x2={nvr.x} y2={centro} stroke="#3b5bd9" strokeWidth={2} />
        <text x={(sw.x + sw.w + nvr.x) / 2} y={centro - 6} fontSize={9.5} textAnchor="middle" fill={GRIS}>
          Cat6 · 1 Gb
        </text>
        <Caja {...nvr} nodo={u.grabador} />
        {salidas.length ? (
          <line x1={nvr.x + 20} y1={caben ? nvr.y + nvr.h : nvr.y} x2={nvr.x + 20} y2={(caben ? salidas[salidas.length - 1] : salidas[0]).y + 26} stroke="#3b5bd9" strokeWidth={1.4} />
        ) : null}
        {salidas.map((s) => (
          <g key={s.nodo.titulo}>
            <line x1={nvr.x + 20} y1={s.y + s.h / 2} x2={s.x} y2={s.y + s.h / 2} stroke="#3b5bd9" strokeWidth={1.4} />
            <Caja x={s.x} y={s.y} w={s.w} h={s.h} nodo={s.nodo} />
          </g>
        ))}

        <text x={30} y={H - 76} fontSize={18} fontWeight={700} letterSpacing=".05em" fill={TINTA}>
          DIAGRAMA UNIFILAR
        </text>
        <text x={30} y={H - 58} fontSize={11.5} fill={GRIS}>
          Conexión de cada cámara al grabador · sin escala
        </text>
      </svg>

      <div className={styles.lado}>
        <div className={styles.disciplina}>
          <b>CCTV · Videovigilancia</b>
          <span>Sistema</span>
        </div>
        <CuerpoLado>
          <section className={styles.bloque}>
            <h3>Simbología</h3>
            <div className={styles.simbolos}>
              <span>
                <svg width={30} height={30} viewBox="-15 -15 30 30" aria-hidden="true">
                  <SimboloCamara tipo="domo" escala={0.92} />
                </svg>
                Cámara IP
              </span>
              <span>
                <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                  <line x1={0} y1={7} x2={30} y2={7} stroke={VERDE} strokeWidth={2} />
                </svg>
                Cat6 con PoE
              </span>
              <span>
                <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                  <line x1={0} y1={7} x2={30} y2={7} stroke="#3b5bd9" strokeWidth={2} />
                </svg>
                Red y video
              </span>
              <span>
                <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                  <rect x={1} y={1} width={28} height={12} fill="none" stroke={TINTA} strokeDasharray="4 3" />
                </svg>
                Por colocar
              </span>
            </div>
          </section>
          <section className={styles.bloque}>
            <h3>Balance del sistema</h3>
            <table>
              <tbody>
                <tr>
                  <td>Cámaras</td>
                  <td className={styles.n}>{balance.camaras}</td>
                </tr>
                <tr>
                  <td>Consumo PoE</td>
                  <td className={styles.n}>
                    {balance.poeW.toFixed(1)} W{balance.poeDisponibleW != null ? ` de ${balance.poeDisponibleW} W` : ""}
                  </td>
                </tr>
                <tr>
                  <td>Ancho de banda al grabador</td>
                  <td className={styles.n}>{Math.round(balance.mbps)} Mbps</td>
                </tr>
                <tr>
                  <td>Almacenamiento a {grabacion.retencionDias} días</td>
                  <td className={styles.n}>{balance.tb.toFixed(1)} TB</td>
                </tr>
                <tr>
                  <td>Cable UTP Cat6</td>
                  <td className={styles.n}>{balance.cableM ? `${Math.round(balance.cableM)} m · ${balance.bobinas} bobina${balance.bobinas === 1 ? "" : "s"}` : "Al colocar el gabinete"}</td>
                </tr>
              </tbody>
            </table>
          </section>
          <section className={styles.bloque}>
            <h3>Revisión del sistema</h3>
            {revision.map((r) => (
              <div key={r.titulo} className={styles.revision}>
                <span className={r.ok ? styles.bien : styles.alerta} aria-label={r.ok ? "Bien" : "Por revisar"}>
                  {r.ok ? "✓" : "!"}
                </span>
                <span>
                  <b>{r.titulo}</b>
                  <br />
                  <span className={styles.tenue}>{r.detalle}</span>
                </span>
              </div>
            ))}
          </section>
        </CuerpoLado>
        <Cajetin datos={datos} clave={clave} titulo="Diagrama unifilar del sistema de videovigilancia" hoja={hoja} de={de} escala="Sin escala" estado={estado} />
      </div>
    </article>
  );
}
