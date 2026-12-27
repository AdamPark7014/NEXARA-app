import Trazas from "./Trazas";
import n from "./noche.module.css";
import { foto } from "./fotos";

type Props = {
  /** Dónde va el hilo de color: abajo cierra un escenario, arriba abre el cierre de la página. */
  hilo?: "arriba" | "abajo" | "ninguno";
  /** La luz va arriba (escenario de página) o detrás del titular (cierre). */
  luz?: "arriba" | "centro";
  /** Foto real a lo ancho, bajo un velo que deja leer el texto. */
  imagen?: string;
};

/** Fondo de las secciones de noche fuera de la portada: luz azul, rejilla hexagonal y pistas de circuito a los lados. */
export default function FondoNoche({ hilo = "abajo", luz = "arriba", imagen }: Props) {
  const clases = [n.fondo, luz === "centro" ? n.fondoCentro : "", hilo === "arriba" ? n.hiloArriba : hilo === "abajo" ? n.hiloAbajo : "", imagen ? n.conFoto : ""];
  return (
    <div className={clases.filter(Boolean).join(" ")} aria-hidden="true">
      {imagen ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={n.fondoFoto} {...foto(imagen, "100vw")} alt="" loading="lazy" decoding="async" />
          <i className={n.velo} />
        </>
      ) : null}
      <i className={n.foco} />
      <Trazas lado="izq" />
      <Trazas lado="der" />
    </div>
  );
}
