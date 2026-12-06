import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import PublicIcon from "@/app/components/PublicIcon";
import s from "./sitio.module.css";
import e from "./escena.module.css";
import Flecha from "./Flecha";
import FondoNoche from "./FondoNoche";
import { foto } from "./fotos";
import { ruta } from "./rutas";
import { senal, type Senal } from "./senales";

type Cabeza = { id: string; antetitulo: string; titulo: ReactNode; lead?: string; centro?: boolean };

function Encabezado({ id, antetitulo, titulo, lead, centro }: Cabeza) {
  return (
    <header className={`${e.cabeza} ${centro ? e.cabezaCentro : ""}`} data-aparecer>
      <p className={s.antetitulo}>{antetitulo}</p>
      <h2 id={id} className={s.titulo}>
        {titulo}
      </h2>
      {lead ? <p className={e.lead}>{lead}</p> : null}
    </header>
  );
}

type Servicio = { id: Senal["id"]; render: string; texto: string; dato: string; grande?: boolean };

const SERVICIOS: Servicio[] = [
  { id: "cctv", render: "render-cctv", texto: "Cobertura pensada por zona de riesgo y evidencia cuando se necesita.", dato: "Grabación verificada", grande: true },
  { id: "redes", render: "render-redes", texto: "Cableado certificado y Wi‑Fi que aguanta la hora pico.", dato: "Red estable", grande: true },
  { id: "computo", render: "render-computo", texto: "Racks, servidores y respaldos listos para operar.", dato: "Respaldo completado" },
  { id: "soporte", render: "render-soporte", texto: "Mesa de ayuda con SLA, remota y en sitio.", dato: "Sin pendientes" },
  { id: "software", render: "render-software", texto: "Portales, automatización e indicadores, por fases.", dato: "Entregas en aumento" },
];

/** Los cinco servicios sobre la noche del hero: un render por servicio con su señal. */
export function ServiciosEscena() {
  return (
    <section className={`${s.noche} ${e.seccion}`} aria-labelledby="servicios-inicio" data-noche-zona="">
      <FondoNoche hilo="ninguno" />
      <div className={s.contenedor}>
        <Encabezado
          id="servicios-inicio"
          centro
          antetitulo="Lo que hacemos"
          titulo={
            <>
              Cinco servicios. <span className={s.tenue}>Un solo responsable.</span>
            </>
          }
          lead="Cada pieza se diseña, se instala y se sostiene con el mismo equipo, del diagnóstico al soporte."
        />
        <ul className={e.rejilla}>
          {SERVICIOS.map((sv) => {
            const sn = senal(sv.id);
            // En tablet el quinto servicio ocupa las dos columnas: pide el ancho completo.
            const img = foto(sv.render, sv.grande ? "(max-width: 734px) 100vw, (max-width: 1100px) 50vw, 620px" : sv.id === "software" ? "(max-width: 1100px) 100vw, 410px" : "(max-width: 734px) 100vw, (max-width: 1100px) 50vw, 410px");
            return (
              <li key={sv.id} className={sv.grande ? e.grande : undefined} data-aparecer>
                <Link href={ruta(`/servicios#${sv.id}`)} className={e.tarjeta} style={{ "--c": sn.color } as CSSProperties}>
                  <div className={e.foto}>
                    <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" loading="lazy" decoding="async" />
                  </div>
                  <span className={e.dato}>{sv.dato}</span>
                  <div className={e.texto}>
                    <span className={e.icono} aria-hidden="true">
                      <PublicIcon name={sn.icono} size={22} />
                    </span>
                    <h3 className={e.nombre}>{sn.nombre}</h3>
                    <p className={e.descripcion}>{sv.texto}</p>
                    <span className={e.mas}>
                      Ver el servicio
                      <Flecha />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

const PIEZAS = [
  { clase: e.p1, nombre: "equipo-tecnico-nexara-uniforme", alt: "Tres técnicos de NEXARA con el uniforme de la empresa", titulo: "Cuadrilla propia", pie: "Uniforme, credencial y nombre.", pos: "center 30%" },
  { clase: e.p2, nombre: "campo-camara-domo-nexara", alt: "Técnico de NEXARA instalando una cámara domo en una fachada", titulo: "Instalación en sitio", pie: "Videovigilancia exterior.", pos: "72% center" },
  { clase: e.p3, nombre: "tecnico-nexara-entrega-equipo-sitio", alt: "Técnico de NEXARA entregando equipo en sitio", titulo: "Logística", pie: "El equipo llega listo para instalar.", pos: "40% center" },
  { clase: e.p4, nombre: "equipo-taller-ensamble-pc-nexara", alt: "Ensamble de equipo en el taller de NEXARA", titulo: "Taller propio", pie: "Se arma y se prueba antes de salir.", pos: "center 30%" },
  { clase: e.p5, nombre: "campo-tecnico-site-nexara", alt: "Técnico con la playera de NEXARA frente a racks de servidores", titulo: "Infraestructura", pie: "Racks peinados y etiquetados.", pos: "center 30%" },
];

/** El trabajo en sitio: fotos del equipo y escenas de campo, sobre la noche. */
export function GenteEscena() {
  return (
    <section className={`${s.noche} ${e.seccion}`} aria-labelledby="gente-titulo" data-noche-zona="">
      <FondoNoche hilo="arriba" />
      <div className={s.contenedor}>
        <Encabezado
          id="gente-titulo"
          antetitulo="En campo"
          titulo={
            <>
              Trabajo en sitio. <span className={s.tenue}>Del rack a la fachada.</span>
            </>
          }
          lead="Cuadrillas propias que instalan, prueban y documentan cada punto antes de entregar."
        />
        <ul className={e.mosaico}>
          {PIEZAS.map((p) => {
            const img = foto(p.nombre, "(max-width: 734px) 100vw, 720px");
            return (
              <li key={p.nombre} className={p.clase} data-aparecer>
                <figure className={e.pieza} style={{ height: "100%" }}>
                  <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt={p.alt} loading="lazy" decoding="async" style={{ objectPosition: p.pos }} />
                  <figcaption>
                    <strong>{p.titulo}</strong>
                    {p.pie}
                  </figcaption>
                </figure>
              </li>
            );
          })}
        </ul>
        <div className={e.accionesCentro}>
          <Link href={ruta("/proyectos")} className={`${s.boton} ${s.botonPrimario}`}>
            Ver proyectos
            <Flecha />
          </Link>
          <Link href={ruta("/contacto")} className={`${s.boton} ${s.botonSecundario}`}>
            Agenda tu diagnóstico
            <Flecha />
          </Link>
        </div>
      </div>
    </section>
  );
}

const PASOS = [
  { id: "cctv" as const, nombre: "campo-levantamiento-nexara", etiqueta: "Diagnóstico", titulo: "Vemos tu sitio", texto: "Levantamiento en campo y propuesta por escrito, con alcance y precio cerrados.", pos: "60% 30%" },
  { id: "redes" as const, nombre: "campo-wifi-oficina-nexara", etiqueta: "Instalación", titulo: "Lo dejamos operando", texto: "Cuadrilla propia, cableado certificado y pruebas antes de irnos.", pos: "55% center" },
  { id: "computo" as const, nombre: "descarga-equipo-camioneta-nexara", etiqueta: "Entrega", titulo: "Todo documentado", texto: "Planos, accesos y evidencia de cada etapa en un solo expediente.", pos: "45% center" },
  { id: "soporte" as const, nombre: "campo-monitoreo-nexara", etiqueta: "Soporte", titulo: "Respondemos", texto: "Mesa de ayuda con tiempos medidos, remota y en sitio.", pos: "55% 30%" },
];

/** Cómo trabajamos: cuatro pasos con foto, del diagnóstico al soporte. */
export function PasosEscena() {
  return (
    <section className={`${s.noche} ${e.seccion}`} aria-labelledby="pasos-titulo" data-noche-zona="">
      <FondoNoche hilo="arriba" />
      <div className={s.contenedor}>
        <Encabezado
          id="pasos-titulo"
          antetitulo="Cómo trabajamos"
          titulo={
            <>
              Cuatro pasos. <span className={s.tenue}>Ninguna sorpresa.</span>
            </>
          }
        />
        <ol className={e.pasos}>
          {PASOS.map((p) => {
            const img = foto(p.nombre, "(max-width: 734px) 240px, (max-width: 1100px) 50vw, 400px");
            return (
              <li key={p.etiqueta} className={e.paso} style={{ "--c": senal(p.id).color } as CSSProperties} data-aparecer>
                <div className={e.foto}>
                  <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" loading="lazy" decoding="async" style={{ objectPosition: p.pos }} />
                </div>
                <div className={e.texto}>
                  <span className={e.numero}>{p.etiqueta}</span>
                  <h3 className={e.pasoTitulo}>{p.titulo}</h3>
                  <p className={e.pasoTexto}>{p.texto}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
