import type { CSSProperties, ReactNode } from "react";
import s from "./sitio.module.css";
import p from "./paginas.module.css";
import n from "./noche.module.css";
import FondoNoche from "./FondoNoche";
import { foto } from "./fotos";

type Props = {
  /** `id` del `<h1>`: nombra la sección. */
  id: string;
  /** El texto del hero: antetítulo, título, bajada y acciones. */
  children: ReactNode;
  /** Foto, mosaico o mapa: va montado en el corte entre la noche y la página. */
  visual?: ReactNode;
  /** Pieza a todo lo ancho dentro de la noche, debajo del texto (el equipo en Nosotros). */
  pieHero?: ReactNode;
  /** Sin el hilo de color al pie: lo pone la sección que sigue (por ejemplo, un `PuenteNoche`). */
  sinHilo?: boolean;
  /** Escena a sangre detrás del texto (render o foto de public/fotos): el texto pasa a la izquierda, como el hero. */
  fondo?: { nombre: string; posicion?: string; rotulo?: string; /** La foto se recorre a la derecha: el título no tapa a la gente. */ corrido?: boolean };
  /** Pieza al lado del texto (los cinco servicios en Servicios): el texto pasa a la izquierda y la pieza a su derecha. */
  lado?: ReactNode;
  className?: string;
  style?: CSSProperties;
};

/**
 * Con qué abre cada página interior: un escenario de «Noche NEXARA» (el mismo de la portada, sin la entrada) con el
 * texto centrado y, si la hay, la foto de la página a caballo entre la noche y el contenido. La barra de navegación
 * viste de noche mientras tiene detrás una sección con `data-hero-noche` (Encabezado.tsx).
 */
export default function HeroPagina({ id, children, visual, pieHero, sinHilo, fondo, lado, className, style }: Props) {
  const clases = [s.noche, p.hero, n.escena, visual ? n.conVisual : "", fondo ? n.conFondo : "", lado ? n.conLado : "", pieHero ? n.conPie : "", className ?? ""];
  const img = fondo ? foto(fondo.nombre, "100vw") : null;
  return (
    <>
      <section
        className={clases.filter(Boolean).join(" ")}
        aria-labelledby={id}
        data-hero-noche=""
        data-con-lado={lado ? "" : undefined}
        style={style}
      >
        <FondoNoche hilo={visual || sinHilo ? "ninguno" : "abajo"} />
        {img ? (
          <div className={`${n.escenaFondo} ${fondo?.corrido ? n.fondoCorrido : ""}`} aria-hidden="true">
            <img {...img} alt="" fetchPriority="high" decoding="async" style={{ objectPosition: fondo?.posicion }} />
          </div>
        ) : null}
        {fondo?.rotulo ? <span className={n.rotuloEscena}>{fondo.rotulo}</span> : null}
        {lado ? (
          <div className={`${s.contenedor} ${n.dosColumnas}`}>
            <div className={n.textoEscena}>{children}</div>
            <div className={n.lado}>{lado}</div>
          </div>
        ) : (
          <div className={`${s.contenedor} ${fondo ? n.textoEscena : s.centro}`}>{children}</div>
        )}
        {pieHero}
      </section>
      {visual ? (
        <div className={n.puente}>
          <i className={n.puenteZona} data-noche-zona="" aria-hidden="true" />
          <div className={s.contenedor}>{visual}</div>
        </div>
      ) : null}
    </>
  );
}
