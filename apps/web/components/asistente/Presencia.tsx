import { useId, type CSSProperties } from "react";
import { DEGRADADOS, EMBLEMA_ALTO, EMBLEMA_ANCHO, PIEZAS } from "@/components/sitio/emblema-datos";
import p from "./presencia.module.css";

/**
 * Cómo está el asistente, para que se le note:
 *  - `reposo`: respira despacio.
 *  - `atento`: la persona está escribiendo; se acerca un poco.
 *  - `pensando`: busca la respuesta; una luz le da la vuelta.
 *  - `hablando`: acaba de contestar; suelta dos ondas.
 */
export type EstadoPresencia = "reposo" | "atento" | "pensando" | "hablando";

type Props = {
  /** Diámetro en px. Todo lo demás (halo, emblema, desenfoques) sale de esta medida. */
  talla: number;
  estado?: EstadoPresencia;
  /** Sin movimiento: para donde hay muchas a la vez (cada respuesta suya en un canal). */
  quieta?: boolean;
  className?: string;
};

/**
 * La presencia del Asistente NEXARA: una esfera con el emblema de la marca en el centro y sus colores dando la
 * vuelta, que respira. No es una cara ni una persona; es lo que hace que se sienta que hay alguien del otro lado,
 * como el orbe de una llamada de voz. Es decorativa: quien la usa pone el nombre accesible y el estado en texto.
 *
 * El movimiento vive en la hoja de estilos y se apaga si la persona pidió menos movimiento o puso el sitio en pausa.
 */
export default function Presencia({ talla, estado = "reposo", quieta = false, className }: Props) {
  // `useId` trae «:»; en un `url(#…)` es más seguro sin ellos.
  const uid = `pres${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <span
      className={[p.orbe, className].filter(Boolean).join(" ")}
      data-presencia=""
      data-estado={estado}
      data-quieta={quieta ? "" : undefined}
      aria-hidden="true"
      style={{ "--talla": `${talla}px` } as CSSProperties}
    >
      <span className={p.esfera}>
        <span className={p.luz} />
        <span className={p.luz2} />
        <span className={p.giro} />
        <span className={p.nucleo} />
        <span className={p.brillo} />
      </span>
      <svg className={p.marca} viewBox={`0 0 ${EMBLEMA_ANCHO} ${EMBLEMA_ALTO}`} focusable="false">
        <defs>
          {DEGRADADOS.map((g) => (
            <linearGradient key={g.id} id={`${uid}-${g.id}`} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>
              <stop offset="0" stopColor={g.c[0]} />
              <stop offset=".5" stopColor={g.c[1]} />
              <stop offset="1" stopColor={g.c[2]} />
            </linearGradient>
          ))}
        </defs>
        {PIEZAS.map((pieza, i) => (
          <path key={i} d={pieza.d} fill={pieza.grad ? `url(#${uid}-${pieza.grad})` : pieza.color} />
        ))}
      </svg>
    </span>
  );
}
