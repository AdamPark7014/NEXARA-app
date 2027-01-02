import ObraFicha from "./ObraFicha";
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
            <ObraFicha key={obra.id} obra={obra} color={SENALES[[0, 0, 2][n]].color} />
          ))}
        </div>
      </div>
    </section>
  );
}
