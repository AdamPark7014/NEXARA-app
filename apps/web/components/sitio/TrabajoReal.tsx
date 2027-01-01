import Link from "next/link";
import Ampliar from "./Ampliar";
import Flecha from "./Flecha";
import { foto, sizesCubre } from "./fotos";
import type { FotoReal } from "./evidencia";
import s from "./sitio.module.css";
import p from "./paginas.module.css";
import t from "./trabajo-real.module.css";

/**
 * Trabajo de NEXARA en las páginas de detalle: cinco fotos reales, la primera grande. El hero de esas páginas ilustra;
 * aquí se demuestra. No dice que la obra sea de la industria o la ciudad de la página: cada foto lleva lo que es.
 */
export default function TrabajoReal({ id, fotos, alterno }: { id?: string; fotos: FotoReal[]; alterno?: boolean }) {
  return (
    <section id={id} className={`${s.seccion} ${alterno ? s.seccionAlt : ""} ${p.ancla}`} aria-labelledby="trabajo-real">
      <div className={s.contenedor}>
        <div className={s.cabeza} data-aparecer>
          <h2 id="trabajo-real" className={s.titulo}>
            Así trabajamos. <span className={s.tenue}>Fotos reales, sin banco de imágenes.</span>
          </h2>
          <p className={s.lead}>
            <Link href="/proyectos#obras" className={s.enlace}>
              Ver las obras completas
              <Flecha />
            </Link>
          </p>
        </div>
        <ul className={`${t.mosaico} ${s.deslizable}`} data-scroll-x="" tabIndex={0} aria-label="Fotos reales de nuestro trabajo">
          {fotos.map((f, n) => {
            const img = foto(f.nombre, n === 0 ? sizesCubre(f, { telefono: 4 / 3, escritorio: 1.1 }, 100, 600) : sizesCubre(f, { telefono: 4 / 3, escritorio: 1.3 }, 82, 380));
            return (
              <li key={f.nombre} data-aparecer>
                <figure>
                  <Ampliar src={img.src} pie={f.alt}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img {...img} width={f.w} height={f.h} alt={f.alt} loading="lazy" decoding="async" style={{ objectPosition: f.pos }} />
                  </Ampliar>
                  <figcaption>
                    <strong>{f.pie}</strong>
                    <span>{f.lugar}</span>
                  </figcaption>
                </figure>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
