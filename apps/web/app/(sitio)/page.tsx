import type { CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { buildStudioPageMetadata } from "@/lib/page-seo";
import { JsonLd, siteBaseUrl } from "@/lib/seo/json-ld";
import s from "@/components/sitio/sitio.module.css";
import { ruta } from "@/components/sitio/rutas";
import Cierre from "@/components/sitio/Cierre";
import FranjaFoto from "@/components/sitio/FranjaFoto";
import ff from "@/components/sitio/franja-foto.module.css";
import HeroEnsamble from "@/components/sitio/HeroEnsamble";
import HeroTienda from "@/components/sitio/tienda/HeroTienda";
import { esPortadaAnterior } from "@/components/sitio/tienda/interruptor";
import en from "@/components/sitio/ensamble.module.css";
import Tablero from "@/components/sitio/Tablero";
import Marcas from "@/components/sitio/Marcas";
import Cifra from "@/components/sitio/Cifra";
import Industrias, { type Industria } from "@/components/sitio/Industrias";
import MapaInteractivo from "@/components/sitio/MapaInteractivo";
import FotoLateral from "@/components/sitio/FotoLateral";
import Preguntas, { type Pregunta } from "@/components/sitio/Preguntas";
import pn from "@/components/sitio/portada.module.css";
import { SENALES } from "@/components/sitio/senales";
import EquipoVivo from "@/components/sitio/EquipoVivo";
import FondoNoche from "@/components/sitio/FondoNoche";
import Flecha from "@/components/sitio/Flecha";
import { GenteEscena, PasosEscena, ServiciosEscena } from "@/components/sitio/Escenas";
import v from "@/components/sitio/vivo.module.css";
import { fetchPageSection, DEFAULT_CTA, type CtaContent } from "@/lib/page-content-api";
import { buildWhatsAppLeadUrl } from "@/lib/seo/money-pages";

type Props = { searchParams: Promise<{ portada?: string | string[] }> };

/** La portada anterior se abre solo con `/?portada=anterior` (tienda/interruptor.ts): esa dirección no se indexa. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const meta = await buildStudioPageMetadata("home");
  return esPortadaAnterior((await searchParams).portada) ? { ...meta, robots: { index: false, follow: true } } : meta;
}

export const dynamic = "force-dynamic";

/** Servicios para los datos estructurados de la portada (anclas de /servicios). */
const SERVICIOS_SEO: [string, string][] = [
  ["cctv", "Videovigilancia inteligente"],
  ["redes", "Redes y Wi‑Fi empresarial"],
  ["computo", "Infraestructura y cómputo"],
  ["soporte", "Soporte y gestión TI"],
  ["software", "Plataformas a la medida"],
];

const CIFRAS = [
  { valor: "10+", texto: "años instalando y sosteniendo tecnología" },
  { valor: "200+", texto: "sitios implementados en el país" },
  { valor: "32", texto: "estados con proyectos" },
  { valor: "1", texto: "día hábil para la primera respuesta" },
];

const INDUSTRIAS: Industria[] = [
  {
    slug: "retail",
    nombre: "Retail",
    icono: "store",
    riesgo: "Muchas sucursales, un mismo estándar",
    texto: "Cada apertura sale con la misma videovigilancia, red y soporte.",
    incluye: ["Videovigilancia por sucursal con acceso remoto", "Wi‑Fi de clientes separado del de caja", "Soporte al punto de venta", "Un mismo estándar en cada apertura"],
  },
  {
    slug: "manufactura",
    nombre: "Manufactura",
    icono: "factory",
    riesgo: "Cuando una caída cuesta un turno",
    texto: "Redes industriales, perímetro y continuidad en los equipos que no pueden parar.",
    incluye: ["Redes industriales y enlaces entre naves", "Perímetro y control de acceso", "Respaldo eléctrico y de datos", "Soporte prioritario por turno"],
  },
  {
    slug: "hospitalidad",
    nombre: "Hospitalidad",
    icono: "hotel",
    riesgo: "La experiencia del huésped",
    texto: "Wi‑Fi para muchas personas a la vez, vigilancia discreta y una operación unificada por propiedad.",
    incluye: ["Wi‑Fi de alta densidad", "Videovigilancia de áreas comunes", "Control de acceso a áreas de servicio", "Operación unificada por propiedad"],
  },
  {
    slug: "salud",
    nombre: "Salud",
    icono: "hospital",
    riesgo: "Continuidad clínica",
    texto: "Segmentación, respaldos y soporte prioritario para que la red nunca detenga la atención.",
    incluye: ["Red segmentada para equipo clínico", "Respaldos y continuidad", "Videovigilancia y control de acceso", "Mesa de ayuda prioritaria"],
  },
  {
    slug: "educacion",
    nombre: "Educación",
    icono: "school",
    riesgo: "Campus seguros y conectados",
    texto: "Wi‑Fi, videovigilancia y mesa de ayuda pensados para aulas, laboratorios y oficinas.",
    incluye: ["Wi‑Fi para aulas y laboratorios", "Videovigilancia de accesos y patios", "Control de acceso al campus", "Mesa de ayuda para docentes"],
  },
  {
    slug: "gobierno",
    nombre: "Gobierno",
    icono: "landmark",
    riesgo: "Entregables que se pueden auditar",
    texto: "Modernización por fases, con la documentación de cada etapa lista para revisión.",
    incluye: ["Modernización por fases", "Memoria técnica de cada entrega", "Videovigilancia y monitoreo", "Entregables auditables"],
  },
];

/** Respuestas tomadas de lo que el sitio ya promete (servicios, contacto y cobertura). */
const PREGUNTAS: Pregunta[] = [
  {
    p: "¿Hacen el diagnóstico en sitio?",
    r: "Sí, antes de cotizar. En Puebla, la Ciudad de México y el centro del país vamos en persona; en el resto del país lo programamos como primera fase del proyecto.",
  },
  {
    p: "¿Atienden fuera de Puebla y la Ciudad de México?",
    r: "Sí. Hacemos proyectos multisede en toda la República; el diagnóstico en sitio es en el centro del país y el resto se coordina proyecto por proyecto.",
  },
  {
    p: "¿Qué recibo al terminar la instalación?",
    r: "Una propuesta con alcance cerrado desde el inicio y, al entregar, la memoria técnica de lo instalado con la evidencia de cada etapa.",
  },
  {
    p: "¿Siguen dando soporte después del arranque?",
    r: "Sí. Tenemos mesa de ayuda con SLA, atención remota y en sitio, monitoreo y mejoras para cuando el proyecto ya está operando.",
  },
  {
    p: "¿Cuánto cuesta un proyecto?",
    r: "Depende del sitio y del alcance. Después del diagnóstico te damos una propuesta por fases, con el precio de cada una por escrito: sin alcance abierto ni costos escondidos.",
  },
  {
    p: "¿Con qué marcas trabajan?",
    r: "Integramos tecnología de fabricantes líderes como Hikvision, Ubiquiti, Cisco, TP‑Link, Dell, HP y Lenovo, entre otros. Elegimos el equipo según tu riesgo y tu presupuesto.",
  },
];

/**
 * Portada: «del plano a la operación» (HeroTienda), el recorrido que arma una tienda capa por capa, y debajo marcas,
 * equipo, cifras, cobertura, industrias, gente, pasos, preguntas y cierre. El recorrido ya enseña los cinco servicios y
 * un tablero de ejemplo, así que debajo no van ni el puente con el tablero ni las baldosas de servicio.
 *
 * Con `/?portada=anterior` abre la portada anterior (el hero «Ensamble», el tablero como puente y las baldosas), que
 * se conserva un tiempo para compararlas.
 */
export default async function Inicio({ searchParams }: Props) {
  const nueva = !esPortadaAnterior((await searchParams).portada);
  const cta = (await fetchPageSection<CtaContent>("home_cta")) ?? DEFAULT_CTA;
  const whatsapp = buildWhatsAppLeadUrl({ industryName: "tu empresa", serviceName: "CCTV, redes o soporte TI", path: "/" });
  const hero = {
    titulo: ["Todo conectado.", "Un solo responsable."] as [string, string],
    texto: "Diseñamos, instalamos y mantenemos la seguridad, las redes y el cómputo de tu empresa con un mismo equipo, del diagnóstico al soporte.",
    whatsapp,
  };

  return (
    <main aria-label="NEXARA, inicio">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "NEXARA | CCTV, redes y soporte TI en México",
          url: siteBaseUrl(),
          description: "Integramos CCTV, redes Wi‑Fi, cómputo y soporte TI para empresas en Puebla, CDMX y cobertura nacional.",
          isPartOf: { "@type": "WebSite", name: "NEXARA", url: siteBaseUrl() },
          mainEntity: {
            "@type": "ItemList",
            itemListElement: SERVICIOS_SEO.map((nombre, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: nombre[1],
              url: `${siteBaseUrl()}/servicios#${nombre[0]}`,
            })),
          },
        }}
      />

      {nueva ? (
        <HeroTienda {...hero} />
      ) : (
        <>
          <HeroEnsamble {...hero} />

          <section className={en.puente} aria-labelledby="tablero-titulo">
            <i className={en.puenteZona} data-noche-zona="" aria-hidden="true" />
            <div className={s.contenedor}>
              <p id="tablero-titulo" className={en.puenteTitulo}>
                Así se ve tu operación cuando todo reporta al mismo lugar.
              </p>
              <Tablero />
            </div>
          </section>
        </>
      )}

      <Marcas />

      {nueva ? null : <ServiciosEscena />}

      <section className={`${s.noche} ${v.equipo}`} aria-labelledby="equipo-inicio" data-noche-zona="">
        <FondoNoche hilo="arriba" imagen="campo-enlace-antena-ciudad" />
        <div className={`${s.contenedor} ${v.cabeza}`} data-aparecer>
          <h2 id="equipo-inicio" className={s.titulo}>
            Un solo equipo. <span className={s.degradado}>Con nombre y cara.</span>
          </h2>
          <p className={s.lead} style={{ marginInline: "auto" }}>Las mismas personas diseñan, instalan y te atienden después.</p>
        </div>
        <EquipoVivo />
        <div className={v.acciones}>
          <Link href={ruta("/nosotros#equipo")} className={`${s.boton} ${s.botonPrimario}`}>
            Conoce al equipo
            <Flecha />
          </Link>
        </div>
      </section>

      <section className={`${s.seccion} ${pn.seccionCifras}`} aria-label="NEXARA en cifras">
        <div className={`${s.contenedor} ${ff.par}`}>
          <FranjaFoto nombre="campo-instalacion-ap-altura" alt="Técnico con arnés instala un equipo en lo alto de un poste" pie="Instalación de Wi‑Fi en exterior" posicion="center 40%" />
          <ul className={`${pn.cifras} ${ff.dosPorDos}`}>
            {CIFRAS.map((c, i) => (
              <li key={c.texto} data-aparecer style={{ "--c": SENALES[i].color } as CSSProperties}>
                <Cifra valor={c.valor} className={pn.cifra} />
                <p className={pn.cifraTexto}>{c.texto}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={`${s.noche} ${s.seccion} ${pn.cobertura}`} aria-labelledby="cobertura-titulo" data-noche-zona="">
        <FondoNoche hilo="ninguno" />
        <div className={s.contenedor}>
          <header className={s.centro} data-aparecer>
            <h2 id="cobertura-titulo" className={s.titulo}>
              Base en Puebla y CDMX. <span className={s.degradado}>Alcance nacional.</span>
            </h2>
            <p className={s.lead}>Elige tu estado y te decimos cómo lo atendemos.</p>
          </header>
          <div data-aparecer>
            <MapaInteractivo />
          </div>
        </div>
      </section>

      <section className={s.seccion} aria-labelledby="industrias-titulo">
        <div className={s.contenedor}>
          <header className={s.centro} data-aparecer>
            <h2 id="industrias-titulo" className={s.titulo}>
              Hecho a la medida <span className={s.tenue}>de tu industria.</span>
            </h2>
          </header>
          <div data-aparecer>
            <Industrias industrias={INDUSTRIAS} />
          </div>
        </div>
      </section>

      <GenteEscena />

      <PasosEscena />

      <section className={s.seccion} aria-labelledby="faq-titulo">
        <div className={`${s.contenedor} ${s.faq}`}>
          <div data-aparecer>
            <h2 id="faq-titulo" className={s.titulo}>
              Lo que todos <span className={s.tenue}>nos preguntan.</span>
            </h2>
            <p className={s.lead}>¿Tienes otra duda? Escríbenos y te contesta una persona del equipo.</p>
            <FotoLateral nombre="tecnico-nexara-entrega-equipo-sitio" alt="Técnico de NEXARA entregando equipo en sitio" />
          </div>
          <div data-aparecer>
            <Preguntas preguntas={PREGUNTAS} />
          </div>
        </div>
      </section>

      <Cierre
        titulo={
          <>
            {cta.title} {cta.titleAccent}.
          </>
        }
        texto={cta.text}
        primario={{ href: cta.primaryHref, label: cta.primaryLabel }}
        origen="/"
        whatsapp={whatsapp}
        medicion={{ primario: "home_cta_primary", whatsapp: "home_cta_whatsapp" }}
      />
    </main>
  );
}
