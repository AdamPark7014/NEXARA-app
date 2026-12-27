import type { CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { buildStudioPageMetadata } from "@/lib/page-seo";
import { JsonLd, siteBaseUrl } from "@/lib/seo/json-ld";
import { foto } from "@/components/sitio/fotos";
import { visualIndustria } from "@/components/sitio/visuales";
import s from "@/components/sitio/sitio.module.css";
import p from "@/components/sitio/paginas.module.css";
import ip from "@/components/sitio/interior.module.css";
import Problemas, { type Problema } from "@/components/sitio/Problemas";
import { SENALES, senal, type Senal } from "@/components/sitio/senales";
import TarjetasRuta from "@/components/sitio/TarjetasRuta";
import SimuladorCobertura from "@/components/sitio/SimuladorCobertura";
import { GUIAS } from "@/lib/guias";
import es from "@/components/sitio/escena.module.css";
import FondoNoche from "@/components/sitio/FondoNoche";
import HeroPagina from "@/components/sitio/HeroPagina";
import Flecha from "@/components/sitio/Flecha";
import SubNav from "@/components/sitio/SubNav";
import DirectorioServicios from "@/components/sitio/DirectorioServicios";
import Cierre from "@/components/sitio/Cierre";
import PasosFoto, { type PasoFoto } from "@/components/sitio/PasosFoto";
import { ruta } from "@/components/sitio/rutas";
import PublicIcon, { type PublicIconName } from "@/app/components/PublicIcon";
import { buildWhatsAppLeadUrl } from "@/lib/seo/money-pages";

export async function generateMetadata(): Promise<Metadata> {
  return buildStudioPageMetadata("servicios");
}

export const dynamic = "force-dynamic";

/** Lo que vemos en casi todos los sitios y cómo lo resolvemos. */
const PROBLEMAS: Problema[] = [
  {
    titulo: "Cámaras que no sirven cuando se necesitan",
    texto: "La grabación falla justo el día del incidente.",
    solucion: "Cobertura diseñada por zona de riesgo y grabación verificada.",
    imagen: "escena-falla-camara",
  },
  {
    titulo: "Wi‑Fi que se cae en horas pico",
    texto: "Sin diseño de cobertura ni redes separadas.",
    solucion: "Diseño de cobertura, segmentación y switching administrable.",
    imagen: "escena-falla-wifi",
  },
  {
    titulo: "Racks y cableado sin estándar",
    texto: "Nadie sabe qué va a dónde; cada cambio es una apuesta.",
    solucion: "Cableado certificado, etiquetado y una memoria técnica.",
    imagen: "escena-falla-rack",
  },
  {
    titulo: "Soporte sin tiempos ni historial",
    texto: "Llamadas sin registro y fallas que regresan.",
    solucion: "Mesa de ayuda con SLA y cada incidencia documentada.",
    imagen: "escena-falla-soporte",
  },
];

type Servicio = {
  id: Senal["id"];
  icono: PublicIconName;
  nav: string;
  titulo: string;
  texto: string;
  puntos: string[];
  arte: React.ReactNode;
  /** Render del servicio (public/fotos) que llena el marco. */
  render: string;
  /** Servicio de las soluciones por industria (`/soluciones/<industria>/<servicio>`). */
  solucion: string;
};

/** Industrias con página propia y soluciones por servicio. */
const INDUSTRIAS_SOLUCION = [
  { slug: "retail", nombre: "Retail" },
  { slug: "manufactura", nombre: "Manufactura" },
  { slug: "salud", nombre: "Salud" },
  { slug: "gobierno", nombre: "Gobierno" },
];

/** Lo que se entrega al cerrar cualquier proyecto. */
const ENTREGABLES: { foto: string; pos?: string; titulo: string; texto: string }[] = [
  { foto: "obra-cdmx-site-2", titulo: "Memoria técnica", texto: "Planos y etiquetado que coinciden con lo instalado." },
  { foto: "obra-tlaxcala-1", titulo: "Evidencia fotográfica", texto: "El antes y el después de cada punto." },
  { foto: "rack-nexara-led", pos: "center 30%", titulo: "Configuraciones respaldadas", texto: "Copias listas para restaurar." },
  { foto: "obra-cuautitlan-1", titulo: "Pruebas documentadas", texto: "Cableado certificado y grabación verificada." },
  { foto: "tecnicos-mantenimiento-pc-colaboracion", pos: "center 70%", titulo: "Capacitación", texto: "Tu equipo opera lo básico sin depender de nadie." },
  { foto: "descarga-equipo-camioneta-nexara", titulo: "Garantía y RMA", texto: "El trámite de reemplazo corre por nuestra cuenta." },
];

/** Dos formas de trabajar con NEXARA. */
const MODALIDADES: { foto: string; alt: string; pos: string; titulo: string; texto: string; puntos: string[] }[] = [
  {
    foto: "campo-instalacion-rack",
    alt: "Dos técnicos con casco y chaleco arman un rack",
    pos: "center 28%",
    titulo: "Proyecto llave en mano",
    texto: "Alcance cerrado y precio por fases antes de empezar.",
    puntos: ["Diagnóstico en sitio", "Propuesta por fases", "Instalación con evidencia", "Entrega documentada"],
  },
  {
    foto: "tecnicos-mantenimiento-pc-colaboracion",
    alt: "Técnicos de NEXARA dando mantenimiento a un equipo",
    pos: "center 40%",
    titulo: "Soporte continuo",
    texto: "Mesa de ayuda con SLA y mantenimiento programado.",
    puntos: ["Atención remota y en sitio", "Tiempos por prioridad", "Mantenimiento preventivo", "Reporte mensual"],
  },
];

const SERVICIOS: Servicio[] = [
  {
    id: "cctv",
    icono: "camera",
    nav: "Videovigilancia",
    titulo: "Videovigilancia inteligente",
    texto:
      "Cobertura por zona de riesgo, grabación confiable y acceso remoto seguro.",
    puntos: [
      "Diseño estratégico de cobertura",
      "Cámaras IP y sistemas NVR/VMS",
      "Monitoreo y acceso remoto seguro",
      "Mantenimiento preventivo y correctivo",
    ],
    render: "render-cctv",
    arte: (
      <span className={s.chip} style={{ top: 20, left: 20 }}>
        <i /> CAM 12 · Acceso
      </span>
    ),
    solucion: "camaras-cctv",
  },
  {
    id: "redes",
    icono: "wifi",
    nav: "Redes y Wi‑Fi",
    titulo: "Redes empresariales y Wi‑Fi",
    texto:
      "Redes estables, segmentadas y documentadas, listas para crecer.",
    puntos: [
      "Cableado estructurado certificado",
      "Switching administrable y segmentación por VLAN",
      "Redes Wi‑Fi empresariales",
      "Enlaces entre sedes y radioenlaces",
    ],
    render: "render-redes",
    arte: (
      <span className={`${s.chip} ${s.chipOk}`} style={{ left: 20, bottom: 20 }}>
        <i /> Switch central en línea
      </span>
    ),
    solucion: "redes-y-conectividad",
  },
  {
    id: "computo",
    icono: "server",
    nav: "Infraestructura",
    titulo: "Infraestructura y cómputo",
    texto:
      "Equipo estandarizado y respaldado, listo desde el primer día.",
    puntos: [
      "Estaciones de trabajo y servidores",
      "Instalación y organización de racks",
      "Sistemas de respaldo y recuperación",
      "Configuración estandarizada de equipos",
    ],
    render: "render-computo",
    arte: (
      <span className={`${s.chip} ${s.chipOk}`} style={{ left: 20, bottom: 20 }}>
        <i /> Respaldo nocturno completado
      </span>
    ),
    solucion: "infraestructura-ti",
  },
  {
    id: "soporte",
    icono: "headset",
    nav: "Soporte TI",
    titulo: "Soporte y gestión TI",
    texto:
      "Cuando algo falla hay una persona, un plan y un tiempo comprometido.",
    puntos: [
      "Mesa de ayuda especializada",
      "Soporte remoto y asistencia en sitio",
      "Atención bajo SLA",
      "Seguimiento de cada incidencia",
    ],
    render: "render-soporte",
    arte: (
      <span className={`${s.chip} ${s.chipOk}`} style={{ left: 20, bottom: 20 }}>
        <i /> Técnico en sitio
      </span>
    ),
    solucion: "soporte-ti-pyme",
  },
  {
    id: "software",
    icono: "code",
    nav: "Plataformas",
    titulo: "Plataformas a la medida",
    texto:
      "Construidas por fases, con objetivos medibles.",
    puntos: [
      "Portales empresariales",
      "Automatización de procesos",
      "Integración entre plataformas",
      "Tableros e indicadores",
    ],
    render: "render-software",
    arte: (
      <span className={`${s.chip} ${s.chipOk}`} style={{ left: 20, bottom: 20 }}>
        <i /> Tablero al día
      </span>
    ),
    solucion: "automatizacion-de-procesos",
  },
];

const PASOS: PasoFoto[] = [
  { titulo: "Diagnóstico", texto: "Recorremos el sitio y priorizamos riesgos.", foto: "campo-enlace-antena-ciudad", alt: "Antena de radioenlace en lo alto, con la ciudad al fondo" },
  { titulo: "Implementación", texto: "Calendario visible y evidencia fotográfica.", foto: "campo-instalacion-rack", alt: "Técnicos de NEXARA instalando un rack", encuadre: "center 8%" },
  { titulo: "Operación", texto: "Soporte y mejoras después de la entrega.", foto: "sala-monitoreo-videowall-nexara", alt: "Sala de monitoreo con muro de video" },
];


/** Índice de industrias (el «Industrias» de las migas apunta aquí): cada una con su riesgo típico en una línea. */
const INDUSTRIAS: { slug: string; nombre: string; icono: PublicIconName; riesgo: string }[] = [
  { slug: "retail", nombre: "Retail", icono: "store", riesgo: "Muchas sucursales con un mismo estándar de cámaras, red y soporte." },
  { slug: "manufactura", nombre: "Manufactura", icono: "factory", riesgo: "Redes de planta y perímetro para cuando una caída cuesta un turno." },
  { slug: "hospitalidad", nombre: "Hospitalidad", icono: "hotel", riesgo: "Wi‑Fi para muchos huéspedes a la vez y vigilancia discreta." },
  { slug: "salud", nombre: "Salud", icono: "hospital", riesgo: "Red segmentada y respaldos para que la atención no se detenga." },
  { slug: "educacion", nombre: "Educación", icono: "school", riesgo: "Campus conectados y seguros, con mesa de ayuda para docentes." },
  { slug: "gobierno", nombre: "Gobierno", icono: "landmark", riesgo: "Modernización por fases con entregables que se pueden auditar." },
];

export default function PropuestaServicios() {
  const whatsapp = buildWhatsAppLeadUrl({ industryName: "mi empresa", serviceName: "CCTV, redes o soporte", path: "/servicios" });

  return (
    <main aria-label="Servicios de NEXARA">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Servicios NEXARA",
          url: `${siteBaseUrl()}/servicios`,
          description: "Videovigilancia, redes Wi‑Fi, cómputo, infraestructura y soporte TI bajo el mismo contrato.",
          mainEntity: {
            "@type": "ItemList",
            itemListElement: SERVICIOS.map((sv, i) => ({
              "@type": "ListItem",
              position: i + 1,
              item: { "@type": "Service", name: sv.titulo, description: sv.texto, url: `${siteBaseUrl()}/servicios#${sv.id}` },
            })),
          },
        }}
      />
      <HeroPagina id="servicios-hero" fondo={{ nombre: "rack-nexara-led", posicion: "center 42%" }} lado={<DirectorioServicios />}>
        <p className={s.antetitulo}>Servicios</p>
        <h1 id="servicios-hero" className={p.heroTitulo}>
          Tecnología que opera <span className={s.degradado}>desde el primer día.</span>
        </h1>
        <p className={p.heroLead}>Diseñamos, instalamos, documentamos y damos soporte, para que todo funcione a la primera.</p>
        <div className={s.acciones}>
          <Link href={ruta("/contacto")} className={`${s.boton} ${s.botonPrimario}`} data-track-conversion="servicios_hero_cta">
            Cotiza tu proyecto
            <Flecha />
          </Link>
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={`${s.boton} ${s.botonSecundario}`}>
            Habla con un especialista
            <Flecha />
          </a>
        </div>
      </HeroPagina>

      <SubNav titulo="Servicios" secciones={SERVICIOS.map((sv) => ({ id: sv.id, label: sv.nav }))} cta={{ href: "/contacto", label: "Cotizar" }} />

      {/* Lo que suele fallar */}
      <section className={`${s.seccion} ${s.seccionAlt}`} aria-labelledby="fallas-titulo">
        <div className={s.contenedor}>
          <div className={s.cabeza} data-aparecer>
            <div>
              <p className={s.antetitulo}>Antes de empezar</p>
              <h2 id="fallas-titulo" className={s.titulo}>
                Lo que vemos <span className={s.tenue}>en casi todos los sitios.</span>
              </h2>
            </div>
            <p className={s.lead}>Y cómo lo dejamos resuelto.</p>
          </div>
          <Problemas problemas={PROBLEMAS} />
        </div>
      </section>

      {/* Los cinco servicios */}
      <section className={`${s.noche} ${s.seccion} ${es.detalle}`} data-noche-zona="" aria-label="Servicios en detalle">
        <FondoNoche hilo="ninguno" />
        <div className={s.contenedor}>
          <div className={`${p.serviciosTira} ${s.deslizable}`} data-scroll-x="">
          {SERVICIOS.map((sv, i) => (
            <article key={sv.id} id={sv.id} className={`${p.servicio} ${p.ancla} ${i % 2 ? p.servicioInverso : ""}`} data-aparecer style={{ "--c": senal(sv.id).color } as CSSProperties}>
              <div>
                <div className={p.servicioCabeza}>
                  <span className={p.servicioIcono}>
                    <PublicIcon name={sv.icono} size={22} />
                  </span>
                  <p className={s.antetitulo}>{sv.nav}</p>
                </div>
                <h2 className={p.servicioTitulo}>{sv.titulo}</h2>
                <p className={p.servicioTexto}>{sv.texto}</p>
                <ul className={p.lista}>
                  {sv.puntos.map((pt) => (
                    <li key={pt}>
                      <PublicIcon name="check" size={18} />
                      {pt}
                    </li>
                  ))}
                </ul>
                <p className={p.servicioEnlace}>
                  <Link href={ruta(`/contacto?servicio=${sv.id}`)} className={s.enlace} data-track-conversion={`servicios_${sv.id}_cta`}>
                    {/* Solo la inicial en minúscula: «Wi‑Fi» y «TI» conservan sus mayúsculas. */}
                    Cotiza {sv.nav.charAt(0).toLowerCase() + sv.nav.slice(1)}
                    <Flecha />
                  </Link>
                </p>
                <p className={ip.porIndustria}>
                  Por industria:{" "}
                  {INDUSTRIAS_SOLUCION.map((ind, n) => (
                    <span key={ind.slug}>
                      {n ? " · " : ""}
                      <Link href={`/soluciones/${ind.slug}/${sv.solucion}`}>{ind.nombre}</Link>
                    </span>
                  ))}
                </p>
              </div>
              <div className={`${p.servicioArte} ${es.arteEscena}`} data-luz="" data-inclina="5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...foto(sv.render, "(max-width: 1068px) 100vw, 640px")} alt="" loading="lazy" decoding="async" />
                {sv.arte}
              </div>
            </article>
          ))}
          </div>
        </div>
      </section>

      {/* Simulador de cobertura */}
      <section className={`${s.seccion} ${s.seccionAlt}`} aria-labelledby="simulador-titulo">
        <div className={s.contenedor}>
          <div className={s.cabeza} data-aparecer>
            <div>
              <p className={s.antetitulo}>Pruébalo</p>
              <h2 id="simulador-titulo" className={s.titulo}>
                Diseña la cobertura <span className={s.tenue}>de una tienda.</span>
              </h2>
            </div>
            <p className={s.lead}>Mueve y gira las cámaras: primero las zonas de riesgo, después cuántas.</p>
          </div>
          <SimuladorCobertura />
        </div>
      </section>

      {/* Lo que se entrega */}
      <section className={`${s.noche} ${s.seccion} ${s.seccionNoche}`} data-noche-zona="" aria-labelledby="entregas-titulo">
        <FondoNoche hilo="ninguno" />
        <div className={s.contenedor}>
          <div className={s.cabeza} data-aparecer>
            <div>
              <p className={s.antetitulo}>Al entregar</p>
              <h2 id="entregas-titulo" className={s.titulo}>
                Lo que recibes <span className={s.tenue}>en cada proyecto.</span>
              </h2>
            </div>
            <p className={s.lead}>
              Seis entregables por escrito.{" "}
              <Link href="/blog/que-debe-incluir-memoria-tecnica" className={s.enlace}>
                Qué debe traer una memoria técnica
                <Flecha />
              </Link>
            </p>
          </div>
          <ul className={`${ip.entregables} ${s.deslizable}`} data-scroll-x="" tabIndex={0} aria-label="Lo que recibes en cada proyecto">
            {ENTREGABLES.map((e, i) => (
              <li key={e.titulo} className={`${ip.entregable} ${ip.entregableFoto}`} style={{ "--c": SENALES[i % 5].color } as CSSProperties} data-aparecer data-luz="">
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img {...foto(e.foto, "(max-width: 734px) 100vw, (max-width: 1068px) 50vw, 400px")} alt="" loading="lazy" decoding="async" style={{ objectPosition: e.pos }} />
                </figure>
                <h3 className={ip.rutaTitulo}>{e.titulo}</h3>
                <p className={ip.rutaTexto}>{e.texto}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Método */}
      <section className={`${s.seccion} ${s.seccionAlt}`} aria-labelledby="metodo-titulo">
        <div className={s.contenedor}>
          <div className={s.cabeza} data-aparecer>
            <div>
              <p className={s.antetitulo}>Método</p>
              <h2 id="metodo-titulo" className={s.titulo}>
                Del diagnóstico <span className={s.tenue}>a la operación.</span>
              </h2>
            </div>
            <p className={s.lead}>Evidencia, no promesas.</p>
          </div>
          <PasosFoto pasos={PASOS} etiqueta="Los tres pasos del método" />
        </div>
      </section>

      {/* Cómo se contrata */}
      <section className={s.seccion} aria-labelledby="modalidades-titulo">
        <div className={s.contenedor}>
          <div className={s.centro} data-aparecer>
            <p className={s.antetitulo}>Cómo trabajamos contigo</p>
            <h2 id="modalidades-titulo" className={s.titulo}>
              Un proyecto, <span className={s.tenue}>o soporte que sigue.</span>
            </h2>
          </div>
          <div className={`${ip.modalidades} ${s.deslizable}`} data-scroll-x="" tabIndex={0} role="group" aria-label="Formas de contratar">
            {MODALIDADES.map((m) => (
              <article key={m.titulo} className={ip.tarjeta} data-aparecer data-luz="" data-inclina="3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className={ip.modalidadFoto} {...foto(m.foto, "(max-width: 734px) 100vw, 490px")} alt={m.alt} loading="lazy" decoding="async" style={{ objectPosition: m.pos }} />
                <h3 className={ip.tarjetaTitulo}>{m.titulo}</h3>
                <p className={ip.rutaTexto}>{m.texto}</p>
                <ul className={p.lista}>
                  {m.puntos.map((pt) => (
                    <li key={pt}>
                      <PublicIcon name="check" size={18} />
                      {pt}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Industrias */}
      <section id="industrias" className={`${s.seccion} ${p.ancla}`} aria-labelledby="industrias-servicios">
        <div className={s.contenedor}>
          <header className={s.centro} data-aparecer>
            <p className={s.antetitulo}>Industrias</p>
            <h2 id="industrias-servicios" className={s.titulo}>
              El mismo estándar, <span className={s.tenue}>en tu industria.</span>
            </h2>
            <p className={s.lead}>Con el riesgo típico de cada una resuelto.</p>
          </header>
          <TarjetasRuta
            ir="Ver la industria"
            rutas={INDUSTRIAS.map((ind) => ({
              href: `/soluciones/${ind.slug}`,
              titulo: ind.nombre,
              texto: ind.riesgo,
              imagen: visualIndustria(ind.slug).escena,
            }))}
          />
        </div>
      </section>

      {/* Guías del blog */}
      <section className={`${s.seccion} ${s.seccionAlt}`} aria-labelledby="guias-servicios">
        <div className={s.contenedor}>
          <div className={s.cabeza} data-aparecer>
            <div>
              <p className={s.antetitulo}>Guías</p>
              <h2 id="guias-servicios" className={s.titulo}>
                Antes de cotizar, <span className={s.tenue}>lo que conviene saber.</span>
              </h2>
            </div>
            <p className={s.lead}>
              <Link href="/blog" className={s.enlace}>
                Todas las guías
                <Flecha />
              </Link>
            </p>
          </div>
          <TarjetasRuta
            ir="Leer la guía"
            rutas={GUIAS.filter((g) => g.slug !== "que-debe-incluir-memoria-tecnica").map((g) => ({
              href: `/blog/${g.slug}`,
              etiqueta: `${g.tema} · ${g.lectura} min`,
              titulo: g.titulo,
              imagen: g.foto,
            }))}
          />
        </div>
      </section>

      <Cierre
        imagen="rack-nexara-led"
        titulo={
          <>
            Cotiza videovigilancia, <span className={s.tenue}>redes o soporte.</span>
          </>
        }
        texto="Diagnóstico corto en Puebla o CDMX. Te decimos qué instalar, qué posponer y qué presupuesto tiene sentido."
        origen="/servicios"
      />
    </main>
  );
}
