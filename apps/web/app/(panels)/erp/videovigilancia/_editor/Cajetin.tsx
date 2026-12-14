/**
 * Cajetín de lámina (14-12-2026): el mismo en todas las láminas del juego de planos, como en un plano de
 * ingeniería: empresa, proyecto, cliente, contenido, escala, fecha, quién dibujó y revisó, revisión,
 * estado y la clave de la lámina con su número de hoja. Es papel: blanco y tinta negra siempre.
 */
import styles from "./planoTecnico.module.css";

export type DatosCajetin = { proyecto: string; cliente: string | null; elaboro: string | null; fecha: string; version: number };

const fechaCorta = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" });

const ESTADO: Readonly<Record<string, string>> = { borrador: "Para revisión", enviada: "Enviado al cliente", aprobada: "Aprobado" };

export default function Cajetin({
  datos,
  clave,
  titulo,
  hoja,
  de,
  escala,
  estado,
}: {
  datos: DatosCajetin;
  clave: string;
  titulo: string;
  hoja: number;
  de: number;
  escala: string;
  estado?: string | null;
}) {
  return (
    <div className={styles.cajetin}>
      <div className={styles.cajetinMarca}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-nexara.png" alt="NEXARA" />
        <div>
          <b>NEXARA</b>
          <span>Seguridad electrónica, redes y TI</span>
        </div>
      </div>
      <div className={styles.ancho}>
        <small>Proyecto</small>
        {datos.proyecto}
      </div>
      <div className={styles.ancho}>
        <small>Cliente</small>
        {datos.cliente ?? "—"}
      </div>
      <div className={styles.ancho}>
        <small>Contenido</small>
        {titulo}
      </div>
      <div>
        <small>Escala</small>
        {escala}
      </div>
      <div>
        <small>Fecha</small>
        {fechaCorta.format(new Date(datos.fecha))}
      </div>
      <div>
        <small>Dibujó</small>
        {datos.elaboro ?? "—"}
      </div>
      <div>
        <small>Revisó</small>
        &nbsp;
      </div>
      <div>
        <small>Revisión</small>R{datos.version}
      </div>
      <div>
        <small>Estado</small>
        {ESTADO[estado ?? "borrador"] ?? "Para revisión"}
      </div>
      <div className={styles.cajetinClave}>
        <small>Lámina</small>
        <b>{clave}</b>
      </div>
      <div className={styles.cajetinHoja}>
        <small>Hoja</small>
        <b>
          {hoja} <span>de</span> {de}
        </b>
      </div>
    </div>
  );
}

const ANCHO = 1632;
const ALTO = 1056;
const FUERA = 5;
const DENTRO = 18;
const COLUMNAS = 8;
const FILAS = ["A", "B", "C", "D", "E", "F"];

/** Marco doble con marcas de zona (1–8 arriba y abajo, A–F a los lados), para ubicar algo en la lámina. */
export function MarcoZonas() {
  const w = (ANCHO - 2 * FUERA) / COLUMNAS;
  const h = (ALTO - 2 * FUERA) / FILAS.length;
  const medio = (FUERA + DENTRO) / 2 + 3;
  return (
    <svg className={styles.marcoZonas} width={ANCHO} height={ALTO} viewBox={`0 0 ${ANCHO} ${ALTO}`} aria-hidden="true">
      <rect x={FUERA} y={FUERA} width={ANCHO - 2 * FUERA} height={ALTO - 2 * FUERA} fill="none" stroke="#14181f" strokeWidth={1.6} />
      <rect x={DENTRO} y={DENTRO} width={ANCHO - 2 * DENTRO} height={ALTO - 2 * DENTRO} fill="none" stroke="#14181f" strokeWidth={1.3} />
      {Array.from({ length: COLUMNAS }, (_, i) => (
        <g key={`c${i}`} fontSize={8.5} fontWeight={600} fill="#5a6370" textAnchor="middle">
          {i ? (
            <>
              <line x1={FUERA + i * w} y1={FUERA} x2={FUERA + i * w} y2={DENTRO} stroke="#14181f" strokeWidth={0.8} />
              <line x1={FUERA + i * w} y1={ALTO - DENTRO} x2={FUERA + i * w} y2={ALTO - FUERA} stroke="#14181f" strokeWidth={0.8} />
            </>
          ) : null}
          <text x={FUERA + (i + 0.5) * w} y={medio}>
            {i + 1}
          </text>
          <text x={FUERA + (i + 0.5) * w} y={ALTO - medio + 6}>
            {i + 1}
          </text>
        </g>
      ))}
      {FILAS.map((f, i) => (
        <g key={f} fontSize={8.5} fontWeight={600} fill="#5a6370" textAnchor="middle">
          {i ? (
            <>
              <line x1={FUERA} y1={FUERA + i * h} x2={DENTRO} y2={FUERA + i * h} stroke="#14181f" strokeWidth={0.8} />
              <line x1={ANCHO - DENTRO} y1={FUERA + i * h} x2={ANCHO - FUERA} y2={FUERA + i * h} stroke="#14181f" strokeWidth={0.8} />
            </>
          ) : null}
          <text x={(FUERA + DENTRO) / 2} y={FUERA + (i + 0.5) * h + 3}>
            {f}
          </text>
          <text x={ANCHO - (FUERA + DENTRO) / 2} y={FUERA + (i + 0.5) * h + 3}>
            {f}
          </text>
        </g>
      ))}
    </svg>
  );
}
