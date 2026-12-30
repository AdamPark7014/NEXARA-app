import s from "./sitio.module.css";
import { foto } from "./fotos";

type Props = { nombre: string; alt: string; posicion?: string; /** También en el teléfono, como franja baja (en lo demás ahí se guarda). */ telefono?: boolean };

/** Foto real que acompaña la columna del título (preguntas frecuentes): enseña quién contesta. */
export default function FotoLateral({ nombre, alt, posicion, telefono }: Props) {
  return (
    <figure className={`${s.fotoLateral} ${telefono ? s.fotoLateralTelefono : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...foto(nombre, "(max-width: 1068px) 100vw, 640px")} alt={alt} loading="lazy" decoding="async" style={{ objectPosition: posicion }} />
    </figure>
  );
}
