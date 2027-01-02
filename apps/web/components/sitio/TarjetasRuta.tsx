import type { CSSProperties } from "react";
import Link from "next/link";
import PublicIcon, { type PublicIconName } from "@/app/components/PublicIcon";
import s from "./sitio.module.css";
import i from "./interior.module.css";
import { SENALES } from "./senales";
import Flecha from "./Flecha";
import { foto } from "./fotos";

export type Ruta = {
  href: string;
  titulo: string;
  texto?: string;
  etiqueta?: string;
  icono?: PublicIconName;
  /** Imagen de public/fotos que abre la tarjeta (sin ella, la tarjeta va con su ícono). */
  imagen?: string;
  /** Qué parte de la foto se queda al recortarla a 16:10 (`object-position`); por omisión, el centro. */
  encuadre?: string;
};

type Props = {
  rutas: Ruta[];
  ir?: string;
  columnas?: 3 | 4;
  /** Nivel del título de cada tarjeta: 3 bajo el `h2` de una sección; 2 cuando cuelgan directo del `h1` (el 404). */
  nivel?: 2 | 3;
};

/** Rejilla de tarjetas que llevan a otra página (soluciones, servicios por ciudad, industrias). */
export default function Rutas({ rutas, ir = "Ver detalle", columnas = 3, nivel = 3 }: Props) {
  const Titulo = nivel === 2 ? "h2" : "h3";
  // Con foto y tres o más, en el teléfono se desliza de lado.
  const desliza = rutas.length > 2 && rutas.some((r) => r.imagen);
  return (
    <ul className={`${i.rutas} ${columnas === 4 ? i.rutasCuatro : ""} ${desliza ? s.deslizable : ""}`} data-scroll-x={desliza ? "" : undefined}>
      {rutas.map((r, n) => (
        <li key={r.href} data-aparecer style={{ "--c": SENALES[n % 5].color } as CSSProperties}>
          <Link href={r.href} className={`${i.ruta} ${r.imagen ? i.rutaConImagen : ""}`} data-flecha data-luz="">
            {r.imagen ? (
              <span className={i.rutaImagen}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...foto(r.imagen, "(max-width: 734px) 100vw, (max-width: 1068px) 94vw, 400px")} alt="" loading="lazy" decoding="async" style={r.encuadre ? { objectPosition: r.encuadre } : undefined} />
                {r.imagen.startsWith("escena-") ? <span className={i.rutaRotulo}>Escena ilustrativa</span> : null}
              </span>
            ) : null}
            {r.icono ? (
              <span className={i.rutaIcono}>
                <PublicIcon name={r.icono} size={20} />
              </span>
            ) : null}
            {r.etiqueta ? <span className={i.rutaEtiqueta}>{r.etiqueta}</span> : null}
            <Titulo className={i.rutaTitulo}>{r.titulo}</Titulo>
            {r.texto ? <p className={i.rutaTexto}>{r.texto}</p> : null}
            <span className={i.rutaIr}>
              {ir}
              <Flecha />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
