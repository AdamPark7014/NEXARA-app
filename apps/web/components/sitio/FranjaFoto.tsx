import { foto } from "./fotos";
import f from "./franja-foto.module.css";

type Props = { nombre: string; alt: string; pie: string; posicion?: string; /** También en el teléfono, más baja y sin pie (en lo demás ahí se guarda). */ telefono?: boolean };

/** Foto real con su pie, en columna, para las secciones que solo traían texto, cifras o un mapa. */
export default function FranjaFoto({ nombre, alt, pie, posicion, telefono }: Props) {
  return (
    <figure className={`${f.franja} ${telefono ? f.enTelefono : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...foto(nombre, "(max-width: 834px) 160vw, 760px")} alt={alt} loading="lazy" decoding="async" style={{ objectPosition: posicion }} />
      <figcaption>{pie}</figcaption>
    </figure>
  );
}
