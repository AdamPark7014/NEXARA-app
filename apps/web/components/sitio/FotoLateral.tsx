import s from "./sitio.module.css";
import { foto } from "./fotos";

type Props = { nombre: string; alt: string; posicion?: string };

/** Foto real que acompaña la columna del título (preguntas frecuentes): enseña quién contesta. */
export default function FotoLateral({ nombre, alt, posicion }: Props) {
  return (
    <figure className={s.fotoLateral}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...foto(nombre, "(max-width: 834px) 100vw, 640px")} alt={alt} loading="lazy" decoding="async" style={{ objectPosition: posicion }} />
    </figure>
  );
}
