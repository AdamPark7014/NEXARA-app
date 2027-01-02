import type { CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { buildStudioPageMetadata } from "@/lib/page-seo";
import { JsonLd, siteBaseUrl } from "@/lib/seo/json-ld";
import { foto } from "@/components/sitio/fotos";
import s from "@/components/sitio/sitio.module.css";
import p from "@/components/sitio/paginas.module.css";
import FondoNoche from "@/components/sitio/FondoNoche";
import FranjaFoto from "@/components/sitio/FranjaFoto";
import ff from "@/components/sitio/franja-foto.module.css";
import HeroPagina from "@/components/sitio/HeroPagina";
import Flecha from "@/components/sitio/Flecha";
import { GenteEscena } from "@/components/sitio/Escenas";
import Cierre from "@/components/sitio/Cierre";
import Certificaciones from "@/components/sitio/Certificaciones";
import { EQUIPO, retrato } from "@/components/sitio/equipo";
import v from "@/components/sitio/vivo.module.css";
import EquipoVivo from "@/components/sitio/EquipoVivo";
import Ampliar from "@/components/sitio/Ampliar";
import { HEXAGONO, SENALES } from "@/components/sitio/senales";
import { ruta } from "@/components/sitio/rutas";
import PublicIcon, { type PublicIconName } from "@/app/components/PublicIcon";

export async function generateMetadata(): Promise<Metadata> {
  return buildStudioPageMetadata("nosotros");
}

export const dynamic = "force-dynamic";

const DATOS: { icono: PublicIconName; etiqueta: string; valor: string }[] = [
  { icono: "mapPin", etiqueta: "Sedes", valor: "Puebla y Ciudad de México, con cobertura nacional" },
  { icono: "shield", etiqueta: "Modelo", valor: "Diseño, instalación y soporte con un solo responsable técnico" },
  { icono: "users", etiqueta: "Equipo propio", valor: "Ingenieros, instaladores y flotilla propios, sin subcontratar la obra" },
  { icono: "layers", etiqueta: "Trayectoria", valor: "Más de 200 sitios implementados en 32 estados del país" },
];

const COMPROMISOS = [
  "Personal con DC-3 vigente y cableado con estándares certificados",
  "Propuesta con alcance cerrado y calendario visible",
  "Instalación documentada: diagramas, etiquetado y evidencia",
  "Soporte con SLA después del arranque",
];

const PRINCIPIOS = [
  {
    titulo: "Claridad",
    texto: "Alcance, tiempos y costos se definen desde el inicio.",
  },
  {
    titulo: "Ingeniería basada en la realidad",
    texto: "Cada solución nace del sitio y se diseña para durar.",
  },
  {
    titulo: "Compromiso continuo",
    texto: "Entregar es el inicio: seguimiento, soporte y mejora.",
  },
];

export default function Nosotros() {
  return (
    <main aria-label="Nosotros">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          url: `${siteBaseUrl()}/nosotros`,
          name: "Nosotros · NEXARA",
          mainEntity: {
            "@type": "Organization",
            name: "NEXARA",
            url: siteBaseUrl(),
            logo: `${siteBaseUrl()}/logo-nexara-lockup.png`,
            description: "Integrador tecnológico en México: CCTV, redes, cómputo y soporte con disciplina de campo.",
          },
        }}
      />
      <HeroPagina id="nosotros-hero" fondo={{ nombre: "equipo-taller-ensamble-pc-nexara", posicion: "center 24%", corrido: true }} pieHero={<EquipoVivo prioridad />}>
        <p className={s.antetitulo}>Nosotros</p>
        <h1 id="nosotros-hero" className={p.heroTitulo}>
          Las personas detrás <span className={s.degradado}>de cada solución.</span>
        </h1>
        <p className={p.heroLead}>Ingeniería, instalación y soporte que mantienen tu operación, desde Puebla y la Ciudad de México.</p>
      </HeroPagina>

      {/* Datos operativos */}
      <section className={`${s.seccion} ${s.seccionAlt}`} aria-label="Cómo operamos" style={{ paddingTop: "clamp(56px, 7vw, 96px)" }}>
        <div className={s.contenedor}>
          <div className={ff.par}>
          <p className={s.declaracion} data-aparecer>
            Un integrador con disciplina de campo. <span className={s.tenue}>Diseñamos, instalamos y sostenemos la tecnología de empresas que no pueden detenerse.</span>
          </p>
          <FranjaFoto nombre="campo-enlace-antena-ciudad" alt="Antena de radioenlace en lo alto, con la ciudad al fondo" pie="Radioenlace entre sedes" posicion="center 40%" telefono />
          </div>
          <ul className={p.datos}>
            {DATOS.map((d, n) => (
              <li key={d.etiqueta} className={p.dato} data-aparecer data-luz="" style={{ "--c": SENALES[n].color } as CSSProperties}>
                <span className={p.datoIcono}>
                  <PublicIcon name={d.icono} size={22} />
                </span>
                <p className={p.datoEtiqueta}>{d.etiqueta}</p>
                <p className={p.datoValor}>{d.valor}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Quiénes somos */}
      <section className={s.seccion} aria-labelledby="quienes-titulo">
        <div className={`${s.contenedor} ${p.dos}`}>
          <figure className={p.dosFoto} data-aparecer data-luz="">
            <span className={v.esquinas} aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img {...foto("equipo-nexara-polos", "(max-width: 734px) 100vw, (max-width: 1068px) 45vw, 720px")} alt="Integrantes del equipo NEXARA" loading="lazy" decoding="async" />
          </figure>
          <div data-aparecer>
            <p className={s.antetitulo}>Quiénes somos</p>
            <h2 id="quienes-titulo" className={s.titulo}>
              Donde la tecnología <span className={s.tenue}>se vuelve resultados.</span>
            </h2>
            <ul className={p.lista}>
              {COMPROMISOS.map((c) => (
                <li key={c}>
                  <PublicIcon name="check" size={18} />
                  {c}
                </li>
              ))}
            </ul>
            <div className={s.acciones}>
              <Link href={ruta("/servicios")} className={`${s.boton} ${s.botonPrimario}`}>
                Ver servicios
                <Flecha />
              </Link>
              <Link href={ruta("/proyectos")} className={`${s.boton} ${s.botonSecundario}`}>
                Ver proyectos
                <Flecha />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Principios */}
      <section className={`${s.noche} ${s.seccion} ${s.seccionNoche}`} data-noche-zona="" aria-labelledby="principios-titulo">
        <FondoNoche hilo="ninguno" imagen="equipo-nexara-polos" />
        <div className={s.contenedor}>
          <header className={s.centro} data-aparecer>
            <p className={s.antetitulo}>Principios</p>
            <h2 id="principios-titulo" className={s.titulo}>
              Cómo nos <span className={s.tenue}>comportamos.</span>
            </h2>
            <p className={s.lead}>Tres compromisos que se notan en cada proyecto, del levantamiento al soporte.</p>
          </header>
          <ol className={p.tres}>
            {PRINCIPIOS.map((pr, i) => (
              <li key={pr.titulo} className={p.tresItem} data-aparecer data-luz="" style={{ "--c": SENALES[i].color } as CSSProperties}>
                <span className={p.tresNumero}>0{i + 1}</span>
                <h3 className={p.tresTitulo}>{pr.titulo}</h3>
                <p className={p.tresTexto}>{pr.texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* En campo: fotos del equipo y escenas de campo sobre la noche */}
      <div className={s.sinTelefono}>
        <GenteEscena />
      </div>

      {/* Equipo */}
      <section id="equipo" className={`${s.seccion} ${s.seccionAlt}`} aria-labelledby="equipo-titulo">
        <div className={s.contenedor}>
          <header className={s.centro} data-aparecer>
            <p className={s.antetitulo}>Equipo</p>
            <h2 id="equipo-titulo" className={s.titulo}>
              Quién hace <span className={s.tenue}>el trabajo.</span>
            </h2>
            <p className={s.lead}>Ingeniería, operación e instalación: las personas detrás de cada entrega.</p>
          </header>
          <ul className={`${p.equipo} ${s.deslizable}`} data-scroll-x="" tabIndex={0} aria-label="Integrantes del equipo">
            {EQUIPO.map((x, i) => (
              <li key={x.clave} className={p.persona} data-aparecer data-inclina="9" style={{ "--c": SENALES[i % 5].color } as CSSProperties}>
                <div className={p.retrato} data-luz="">
                  <svg className={p.retratoHex} viewBox="0 0 52 56" aria-hidden="true">
                    <path d={HEXAGONO} />
                  </svg>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={retrato(x.clave)} alt={`${x.nombre}, ${x.rol.toLowerCase()} de NEXARA`} width={512} height={492} loading="lazy" decoding="async" />
                </div>
                <p className={p.personaNombre}>{x.nombre}</p>
                <p className={p.personaRol}>{x.rol}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Certificaciones />

      <Cierre
        imagen="equipo-taller-ensamble-pc-nexara"
        titulo={
          <>
            ¿Trabajamos juntos? <span className={s.tenue}>Empecemos por tu sitio.</span>
          </>
        }
        texto="Cuéntanos tu alcance y te respondemos con un diagnóstico y una propuesta, sin compromiso."
        origen="/nosotros"
      />
    </main>
  );
}
