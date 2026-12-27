import type { CSSProperties } from "react";
import s from "./sitio.module.css";
import i from "./interior.module.css";
import { foto } from "./fotos";
import { SENALES } from "./senales";

export type PasoFoto = { titulo: string; texto: string; foto: string; alt: string; encuadre?: string };

/** Pasos numerados, cada uno con su foto real; en el teléfono se deslizan de lado. */
export default function PasosFoto({ pasos, etiqueta }: { pasos: PasoFoto[]; etiqueta: string }) {
  return (
    <ol className={`${i.entregables} ${s.deslizable}`} data-scroll-x="" tabIndex={0} aria-label={etiqueta}>
      {pasos.map((paso, n) => (
        <li key={paso.titulo} className={`${i.entregable} ${i.entregableFoto}`} style={{ "--c": SENALES[n % 5].color } as CSSProperties} data-aparecer data-luz="">
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img {...foto(paso.foto, "(max-width: 734px) 100vw, (max-width: 1068px) 50vw, 420px")} alt={paso.alt} loading="lazy" decoding="async" style={{ objectPosition: paso.encuadre }} />
          </figure>
          <p className={i.pasoNumero}>Paso {n + 1}</p>
          <h3 className={i.rutaTitulo}>{paso.titulo}</h3>
          <p className={i.rutaTexto}>{paso.texto}</p>
        </li>
      ))}
    </ol>
  );
}
