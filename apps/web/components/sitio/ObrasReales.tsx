import type { CSSProperties } from "react";
import Ampliar from "./Ampliar";
import { foto, sizesCubre } from "./fotos";
import { OBRAS } from "./obras";
import { SENALES } from "./senales";
import s from "./sitio.module.css";
import o from "./obras.module.css";

/**
 * Tres obras contadas completas: dónde, qué se hizo, cuánto quedó registrado y cinco fotos de la evidencia. La primera
 * foto manda (grande); las otras cuatro la acompañan. Cada foto se abre en grande.
 */
export default function ObrasReales() {
  return (
    <section id="obras" className={`${s.seccion} ${o.seccion}`} aria-labelledby="obras-titulo">
      <div className={s.contenedor}>
        <div className={s.cabeza} data-aparecer>
          <div>
            <p className={s.antetitulo}>Obras</p>
            <h2 id="obras-titulo" className={s.titulo}>
              Tres obras, <span className={s.tenue}>contadas con su evidencia.</span>
            </h2>
          </div>
          <p className={s.lead}>Las fotos son las que el equipo sube a nuestra plataforma en cada visita. Sin nombres de clientes.</p>
        </div>
        <div className={o.lista}>
          {OBRAS.map((obra, n) => (
            <article key={obra.id} className={o.obra} aria-labelledby={`obra-${obra.id}`} style={{ "--c": SENALES[[0, 0, 2][n]].color } as CSSProperties}>
              <div className={o.texto} data-aparecer>
                <p className={o.lugar}>{obra.lugar}</p>
                <h3 id={`obra-${obra.id}`} className={o.titulo}>
                  {obra.titulo}
                </h3>
                <p className={o.descripcion}>{obra.texto}</p>
                <dl className={o.cifras}>
                  <div>
                    <dt>Registro</dt>
                    <dd>{obra.actividades} actividades</dd>
                  </div>
                  <div>
                    <dt>Evidencia</dt>
                    <dd>{obra.fotos} fotos de evidencia</dd>
                  </div>
                  <div>
                    <dt>Cuándo</dt>
                    <dd>{obra.periodo}</dd>
                  </div>
                </dl>
                <ul className={o.chips} aria-label="Servicios">
                  {obra.servicios.map((sv) => (
                    <li key={sv}>{sv}</li>
                  ))}
                </ul>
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
          ))}
        </div>
      </div>
    </section>
  );
}
