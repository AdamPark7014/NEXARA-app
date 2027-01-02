import type { CSSProperties, ReactNode } from "react";
import PublicIcon from "@/app/components/PublicIcon";
import Ampliar from "./Ampliar";
import { foto, sizesCubre } from "./fotos";
import type { Obra } from "./obras";
import s from "./sitio.module.css";
import o from "./obras.module.css";

/**
 * Una obra contada completa: dónde, qué se hizo, cuánto quedó registrado y cinco fotos de la evidencia. La primera foto
 * manda (grande); las otras cuatro la acompañan. Cada foto se abre en grande. La usan Proyectos (las tres) y las guías
 * del blog (la que muestra la guía puesta en práctica).
 */
export default function ObraFicha({ obra, color, pie }: { obra: Obra; color: string; pie?: ReactNode }) {
  return (
    <article className={o.obra} aria-labelledby={`obra-${obra.id}`} style={{ "--c": color } as CSSProperties}>
      <div className={o.texto} data-aparecer>
        <p className={o.lugar}>{obra.lugar}</p>
        <h3 id={`obra-${obra.id}`} className={o.titulo}>
          {obra.titulo}
        </h3>
        <p className={o.descripcion}>{obra.texto}</p>
        <ul className={o.cifras}>
          <li>
            <PublicIcon name="check" size={18} />
            {obra.actividades} actividades
          </li>
          <li>
            <PublicIcon name="camera" size={18} />
            {obra.fotos} fotos
          </li>
          <li>
            <PublicIcon name="clock" size={18} />
            {obra.periodo}
          </li>
        </ul>
        {pie}
      </div>
      <div className={`${o.fotos} ${s.deslizable}`} data-scroll-x="" tabIndex={0} role="group" aria-label={`Fotos de ${obra.titulo}`}>
        {obra.fotosObra.map((f, i) => {
          const img = foto(f.nombre, i === 0 ? sizesCubre(f, { telefono: 4 / 3, escritorio: 0.44 }, 100, 330) : sizesCubre(f, { telefono: 4 / 3, escritorio: 0.44 }, 82, 170));
          return (
            <figure key={f.nombre} className={i === 0 ? o.principal : o.chica} data-aparecer>
              <Ampliar src={img.src} pie={f.alt}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} width={f.w} height={f.h} alt={f.alt} loading="lazy" decoding="async" />
              </Ampliar>
            </figure>
          );
        })}
      </div>
    </article>
  );
}
