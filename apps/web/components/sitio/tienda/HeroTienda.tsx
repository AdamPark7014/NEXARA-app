import { Fragment, type CSSProperties } from "react";
import Link from "next/link";
import s from "../sitio.module.css";
import Emblema from "../Emblema";
import { GUION_ENTRADA } from "../entrada-guion";
import Flecha from "../Flecha";
import { ruta } from "../rutas";
import { SENALES, senal } from "../senales";
import Lienzo from "./Lienzo";
import Paginador, { type Tarjeta } from "./Paginador";
import PlanoSvg, { PlanoPiezas } from "./PlanoSvg";
import { GUION_TIENDA, MARCA_NOCHE, SERVICIOS_TIENDA } from "./servicios";
import t from "./tienda.module.css";

type Props = {
  /** Renglones del titular. */
  titulo: [string, string];
  texto: string;
  whatsapp: string;
};

const color = (c: string) => ({ "--c": c }) as CSSProperties;
const TIRA = "tira-servicios";
/** Tarjetas de la tira: el paso de las cinco piezas y uno por servicio. */
const TARJETAS: Tarjeta[] = [{ nombre: "Cinco servicios" }, ...SENALES.map((sn) => ({ nombre: sn.nombre, color: sn.color }))];

/**
 * Portada «del plano a la operación». El servidor pinta todo el texto: el titular con sus acciones y un paso por
 * servicio, cada uno con su liga y, para quien no tiene 3D, el plano de la tienda con su capa encendida. `Lienzo`
 * monta encima la escena (el emblema que se arma, se abre en cinco piezas y enciende la tienda capa por capa) cuando
 * el navegador puede con ella; la disposición de cada caso vive en tienda.module.css.
 *
 * Contrato con la escena (Lienzo.tsx): el escenario es el padre del lienzo y dentro lleva una tira (`data-tienda-tira`),
 * siete cajas de texto (`data-tienda-caja`: la portada y los seis pasos) y cinco piezas (`data-tienda-pieza`).
 *
 * Con la escena, en teléfono y pantallas de pie los seis pasos son una tira que se desliza de lado; `Paginador` le pone
 * los botones de anterior y siguiente y lee las mismas anclas que la escena (`anclasDeTira`), así que un toque deja a
 * las dos en el mismo paso. Sin escena no hay recorrido: los servicios van en lista y la leyenda de las cinco piezas no
 * se pinta. La tira lleva `data-scroll-x`: es la marca con que el capataz distingue un carrusel hecho a propósito de
 * un desborde. Lo que hay que poder tocar (las acciones y el paginador) lleva `data-cede-aviso`: el aviso de cookies se
 * aparta mientras lo taparía.
 *
 * La marca `MARCA_NOCHE` no se queda aquí: React la sube al `<head>`, y con ella el documento nace marino desde el primer
 * pintado, antes de que llegue este contenido (servicios.ts y sitio-documento.css).
 */
export default function HeroTienda({ titulo, texto, whatsapp }: Props) {
  return (
    <>
      <meta name={MARCA_NOCHE.name} content={MARCA_NOCHE.content} />
      <script dangerouslySetInnerHTML={{ __html: GUION_ENTRADA }} />
      <script dangerouslySetInnerHTML={{ __html: GUION_TIENDA }} />
      <section className={`${s.noche} ${t.escenario}`} aria-labelledby="hero-titulo" data-hero-noche="" data-paso="0">
        <PlanoPiezas />
        <Lienzo />

        {/* La antesala solo pesa en teléfono con 3D: ahí mide lo que la tira deja libre y la portada va pegada dentro
            de ella, así que las tarjetas la empujan al llegar. En las demás disposiciones no existe para la hoja de
            estilos (`display: contents`). */}
        <div className={t.antesala}>
          <div className={t.portada}>
            <div className={t.portadaTexto} data-tienda-caja="">
              <h1 id="hero-titulo" className={t.titulo}>
                {/* El espacio entre renglones no se ve (cada uno es un bloque), pero separa las frases para quien lee
                    el texto sin estilos: buscadores, vistas previas y lectores. */}
                {titulo.map((renglon, i) => (
                  <Fragment key={renglon}>
                    {i ? " " : null}
                    <span>{renglon}</span>
                  </Fragment>
                ))}
              </h1>
              <p className={t.bajada}>{texto}</p>
              <div className={t.acciones} data-cede-aviso="">
                <Link href={ruta("/contacto")} className={`${s.boton} ${s.botonPrimario}`} data-track-conversion="home_hero_cta">
                  Agenda tu diagnóstico
                  <Flecha />
                </Link>
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${s.boton} ${s.botonSecundario}`}
                  data-track-conversion="home_hero_whatsapp"
                >
                  Habla con un especialista
                  <Flecha />
                </a>
              </div>
            </div>
            {/* Teléfono acostado: ahí no corre la película, así que se ve su cuadro del emblema armado. Con `lazy` y oculta
                en lo demás, ningún otro aparato la descarga. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={t.emblemaFoto} src="/portada/emblema-fijo.webp" width={1600} height={900} alt="" loading="lazy" decoding="async" />
            <div className={t.emblemaPlano}>
              <Emblema uid="tienda" />
            </div>
            <span className={t.desliza} aria-hidden="true">
              Baja para ver cómo se arma una tienda
            </span>
          </div>
        </div>

        {/* Antes de la tira en el documento: quien llega con teclado o lector encuentra los botones y luego las tarjetas. */}
        <Paginador tira={TIRA} nombre="Servicios" tarjetas={TARJETAS} />
        <div id={TIRA} className={t.recorrido} data-tienda-tira="" data-scroll-x="">
          <section className={t.paso} aria-labelledby="paso-piezas">
            <div className={t.pasoCaja} data-tienda-caja="">
              <h2 id="paso-piezas" className={t.pasoTitulo}>
                <span>Cinco servicios.</span> <span>Un solo responsable.</span>
              </h2>
              <p className={t.pasoTexto}>Cada pieza se diseña, se instala y se sostiene con el mismo equipo, del diagnóstico al soporte.</p>
              <ul className={t.capas}>
                {SENALES.map((sn) => (
                  <li key={sn.id}>
                    <a href={`#paso-${sn.id}`} style={color(sn.color)} data-tienda-pieza="">
                      {sn.nombre}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {SERVICIOS_TIENDA.map((sv) => {
            const sn = senal(sv.id);
            return (
              <section key={sv.id} className={t.paso} aria-labelledby={`paso-${sv.id}-titulo`} style={color(sn.color)}>
                {/* A dónde llegan las ligas de las cinco piezas. Va aparte de la sección: así la hoja de estilos dice, en
                    cada disposición, en qué punto de la pantalla debe quedar el paso al llegar (`.ancla`). */}
                <span id={`paso-${sv.id}`} className={t.ancla} />
                <div className={t.pasoCaja} data-tienda-caja="" data-luz="">
                  <PlanoSvg capa={sv.id} />
                  <span className={t.etiqueta} aria-hidden="true" />
                  <h3 id={`paso-${sv.id}-titulo`} className={t.pasoTitulo}>
                    {sn.nombre}
                  </h3>
                  <p className={t.pasoTexto}>{sv.texto}</p>
                  <Link href={ruta(`/servicios#${sv.id}`)} className={t.enlace} data-track-conversion={`home_hero_nodo_${sv.id}`}>
                    <span data-nodo="">{sv.enlace}</span>
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      </section>
    </>
  );
}
