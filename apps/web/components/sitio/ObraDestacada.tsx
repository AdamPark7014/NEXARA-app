import type { ReactNode } from "react";
import Link from "next/link";
import Flecha from "./Flecha";
import ObraFicha from "./ObraFicha";
import type { Obra } from "./obras";
import { SENALES } from "./senales";
import s from "./sitio.module.css";
import o from "./obras.module.css";

/**
 * Una sola obra de Proyectos, con su título de sección y la liga a las demás. La llevan las páginas que hablan del
 * trabajo sin ser Proyectos (las guías del blog, NEXARA Ingenieros): enseña que lo dicho ya se hizo en un sitio real.
 */
export default function ObraDestacada({ id, obra, titulo }: { id: string; obra: Obra; titulo: ReactNode }) {
  return (
    <section className={s.seccion} aria-labelledby={id}>
      <div className={s.contenedor}>
        <div className={s.cabeza} data-aparecer>
          <div>
            <p className={s.antetitulo}>Obra real</p>
            <h2 id={id} className={s.titulo}>
              {titulo}
            </h2>
          </div>
          <p className={s.lead}>
            <Link href="/proyectos#obras" className={s.enlace}>
              Ver las obras completas
              <Flecha />
            </Link>
          </p>
        </div>
        <div className={`${o.lista} ${o.destacada}`}>
          <ObraFicha obra={obra} color={SENALES[0].color} />
        </div>
      </div>
    </section>
  );
}
