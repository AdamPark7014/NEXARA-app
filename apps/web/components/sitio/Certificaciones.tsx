import type { CSSProperties } from "react";
import FranjaFoto from "./FranjaFoto";
import v from "./vivo.module.css";
import s from "./sitio.module.css";

/**
 * Certificaciones y alianzas reales, a una tinta (`/public/certificaciones/mono`, sacadas de los originales de la
 * misma carpeta). `alto` marca los logos más altos que anchos, que necesitan más altura para pesar lo mismo.
 */
const CERTIFICACIONES = [
  { clave: "hikvision", w: 639, h: 83, alt: "Hikvision" },
  { clave: "dell", w: 640, h: 128, alt: "Dell Technologies Authorized Partner" },
  { clave: "lenovo-dispositivos", w: 491, h: 220, alt: "Lenovo 360 Intelligent Devices, 2025 Silver", alto: true },
  { clave: "sophos", w: 320, h: 220, alt: "Sophos", alto: true },
  { clave: "linksys", w: 636, h: 181, alt: "Linksys" },
  { clave: "belden", w: 617, h: 178, alt: "Belden" },
  { clave: "intellinet", w: 640, h: 116, alt: "Intellinet" },
  { clave: "grandstream", w: 349, h: 220, alt: "Grandstream", alto: true },
  { clave: "mimosa", w: 640, h: 139, alt: "Mimosa" },
  { clave: "lenovo-infraestructura", w: 491, h: 220, alt: "Lenovo 360 Infrastructure Solutions, 2025 Authorized", alto: true },
];

export default function Certificaciones({ gris = false }: { gris?: boolean }) {
  return (
    <section className={`${s.seccion} ${gris ? s.seccionAlt : ""}`} aria-labelledby="certificaciones-titulo">
      <div className={s.contenedor}>
        <header className={s.centro} data-aparecer>
          <p className={s.antetitulo}>Respaldo técnico</p>
          <h2 id="certificaciones-titulo" className={s.titulo}>
            Certificaciones <span className={s.tenue}>y alianzas.</span>
          </h2>
        </header>
        {/* En el teléfono van primero los logos (lo que nombra el título) y la foto cierra la sección. */}
        <div className={v.panalGrupo}>
          <div className={v.panalFoto} data-aparecer>
            <FranjaFoto nombre="descarga-equipo-camioneta-nexara" alt="Técnico de NEXARA descargando equipo nuevo en el sitio del cliente" pie="Entrega de equipo en sitio" posicion="center 45%" telefono />
          </div>
          <ul className={`${v.panal} ${v.panalDiez}`} data-aparecer>
            {CERTIFICACIONES.map((c, i) => (
              <li key={c.clave} style={{ "--i": i } as CSSProperties}>
                <span className={`${v.celda} ${v.celdaMono}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/certificaciones/mono/${c.clave}.png`} alt={c.alt} width={c.w} height={c.h} loading="lazy" decoding="async" data-blanco-negro="" data-alto={c.alto ? "" : undefined} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
