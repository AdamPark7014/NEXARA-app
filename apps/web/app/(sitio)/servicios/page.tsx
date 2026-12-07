import type { CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { buildStudioPageMetadata } from "@/lib/page-seo";
import { JsonLd, siteBaseUrl } from "@/lib/seo/json-ld";
import { foto } from "@/components/sitio/fotos";
import s from "@/components/sitio/sitio.module.css";
import p from "@/components/sitio/paginas.module.css";
import ip from "@/components/sitio/interior.module.css";
import Problemas from "@/components/sitio/Problemas";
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
import Certificaciones from "@/components/sitio/Certificaciones";
import Metodo, { type PasoMetodo } from "@/components/sitio/Metodo";
import { GraficaEntregas, TicketSoporte, TopologiaRed } from "@/components/sitio/MiniInterfaces";
import { ruta } from "@/components/sitio/rutas";
import PublicIcon, { type PublicIconName } from "@/app/components/PublicIcon";
import { buildWhatsAppLeadUrl } from "@/lib/seo/money-pages";

export async function generateMetadata(): Promise<Metadata> {
  return buildStudioPageMetadata("servicios");
}

export const dynamic = "force-dynamic";

/** Lo que vemos en casi todos los sitios y cómo lo resolvemos. */
const PROBLEMAS: { titulo: string; texto: string; solucion: string }[] = [
  {
    titulo: "Cámaras que no sirven cuando se necesitan",
    texto: "Mal ubicadas, sin cubrir el riesgo, con grabación que falla justo el día del incidente.",
    solucion: "Cobertura diseñada por zona de riesgo y grabación verificada.",
  },
  {
    titulo: "Wi‑Fi que se cae en horas pico",
    texto: "Instalado por «mejor esfuerzo», sin diseño de cobertura ni redes separadas.",
    solucion: "Diseño de cobertura, segmentación y switching administrable.",
  },
  {
    titulo: "Racks y cableado sin estándar",
    texto: "Nadie sabe qué va a dónde; cada cambio es una apuesta.",
    solucion: "Cableado certificado, etiquetado y una memoria técnica.",
  },
  {
    titulo: "Soporte sin tiempos ni historial",
    texto: "Llamadas que nadie registra y fallas que vuelven a pasar.",
    solucion: "Mesa de ayuda con SLA y cada incidencia documentada.",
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
  /** La mini interfaz va flotando sobre el render en vez de llenar el marco. */
  flota?: boolean;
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
const ENTREGABLES: { icono: PublicIconName; titulo: string; texto: string }[] = [
  { icono: "fileCheck", titulo: "Memoria técnica", texto: "Planos, diagramas de red y etiquetado que coincide con lo instalado." },
  { icono: "camera", titulo: "Evidencia fotográfica", texto: "El antes y el después de cada punto, por si hace falta demostrarlo." },
  { icono: "server", titulo: "Configuraciones respaldadas", texto: "Copia de switches, grabadores y equipos de red, lista para restaurar." },
  { icono: "check", titulo: "Pruebas documentadas", texto: "Certificación del cableado y verificación de grabación y respaldos." },
  { icono: "users", titulo: "Capacitación", texto: "Tu equipo aprende a operar lo básico sin depender de nadie." },
  { icono: "shield", titulo: "Garantía y RMA", texto: "Garantía del fabricante con el trámite de reemplazo a nuestro cargo." },
];

/** Dos formas de trabajar con NEXARA. */
const MODALIDADES: { icono: PublicIconName; titulo: string; texto: string; puntos: string[] }[] = [
  {
    icono: "clipboard",
    titulo: "Proyecto llave en mano",
    texto: "Para instalar o renovar: alcance cerrado y precio por fases antes de empezar.",
    puntos: ["Diagnóstico en sitio", "Propuesta por fases", "Instalación con evidencia", "Entrega documentada"],
  },
  {
    icono: "refresh",
    titulo: "Soporte continuo",
    texto: "Para lo que ya opera: mesa de ayuda con SLA y mantenimiento programado.",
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
      "CCTV diseñado para tu riesgo real: cobertura pensada por zona, grabación confiable y acceso remoto seguro. Evidencia cuando se necesita, no sorpresas.",
    puntos: [
      "Diseño estratégico de cobertura",
      "Cámaras IP y sistemas NVR/VMS",
      "Monitoreo y acceso remoto seguro",
      "Mantenimiento preventivo y correctivo",
      "Evidencia técnica y documentación del servicio",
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
      "Cableado estructurado certificado, switching administrable y Wi‑Fi de alta densidad. Redes estables, segmentadas y documentadas para operar y crecer.",
    puntos: [
      "Cableado estructurado certificado",
      "Switching administrable y segmentación por VLAN",
      "Redes Wi‑Fi empresariales",
      "Enlaces entre sedes y radioenlaces",
      "Documentación y optimización de la red",
    ],
    render: "render-redes",
    flota: true,
    arte: <TopologiaRed />,
    solucion: "redes-y-conectividad",
  },
  {
    id: "computo",
    icono: "server",
    nav: "Infraestructura",
    titulo: "Infraestructura y cómputo",
    texto:
      "Racks, servidores, respaldos y estaciones de trabajo estandarizadas. Hardware y software alineados a cómo trabaja tu equipo, listos desde el primer día.",
    puntos: [
      "Estaciones de trabajo y servidores",
      "Instalación y organización de racks",
      "Sistemas de respaldo y recuperación",
      "Configuración estandarizada de equipos",
      "Administración y optimización de recursos",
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
      "Mesa de ayuda con acuerdos de nivel de servicio, atención remota y visitas en sitio. Cuando algo falla hay una persona, un plan y un tiempo comprometido.",
    puntos: [
      "Mesa de ayuda especializada",
      "Soporte remoto y asistencia en sitio",
      "Mantenimiento preventivo y correctivo",
      "Atención bajo SLA",
      "Seguimiento y documentación de incidencias",
    ],
    render: "render-soporte",
    flota: true,
    arte: <TicketSoporte />,
    solucion: "soporte-ti-pyme",
  },
  {
    id: "software",
    icono: "code",
    nav: "Plataformas",
    titulo: "Plataformas a la medida",
    texto:
      "Portales, automatización e indicadores construidos por fases, con objetivos medibles y sin depender de terceros para cada cambio.",
    puntos: [
      "Portales empresariales",
      "Automatización de procesos",
      "Integración entre plataformas",
      "Tableros e indicadores",
      "Implementación por fases con objetivos definidos",
    ],
    render: "render-software",
    flota: true,
    arte: <GraficaEntregas />,
    solucion: "automatizacion-de-procesos",
  },
];

const PASOS: PasoMetodo[] = [
  {
    num: "01",
    titulo: "Diagnóstico",
    texto: "Recorremos el sitio, levantamos riesgos y priorizamos lo que mueve la operación.",
    foto: { ...foto("campo-enlace-antena-ciudad", "(max-width: 1068px) 100vw, 680px"), alt: "Técnico de NEXARA revisando un enlace en azotea" },
  },
  {
    num: "02",
    titulo: "Implementación",
    texto: "Alcance cerrado, calendario visible e instalación con evidencia fotográfica.",
    // El recorte 16:10 centrado le cortaba el casco al técnico de la izquierda: el encuadre sube.
    foto: { ...foto("campo-instalacion-rack", "(max-width: 1068px) 100vw, 680px"), alt: "Técnicos de NEXARA instalando un rack", encuadre: "center 8%" },
  },
  {
    num: "03",
    titulo: "Operación",
    texto: "Soporte, monitoreo y mejoras. Seguimos cuando el proyecto ya está en producción.",
    foto: {
      src: "/fotos/sala-monitoreo-videowall-nexara-1200.webp",
      srcSet: "/fotos/sala-monitoreo-videowall-nexara-1200.webp 1200w, /fotos/sala-monitoreo-videowall-nexara-1920.webp 1920w",
      alt: "Sala de monitoreo con muro de video instalada por NEXARA",
    },
  },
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
      <HeroPagina id="servicios-hero" lado={<DirectorioServicios />}>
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
            <p className={s.lead}>Y cómo lo dejamos resuelto, con un responsable y por escrito.</p>
          </div>
          <Problemas problemas={PROBLEMAS} />
        </div>
      </section>

      {/* Los cinco servicios */}
      <section className={`${s.noche} ${s.seccion} ${es.detalle}`} data-noche-zona="" aria-label="Servicios en detalle">
        <FondoNoche hilo="ninguno" />
        <div className={s.contenedor}>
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
                {sv.flota ? (
                  <>
                    {/* Render decorativo de fondo, corrido a la derecha para que la mini interfaz no tape el objeto. */}
                    <div
                      className={es.fondoRender}
                      role="img"
                      aria-label={`Ilustración de ${sv.nav.toLowerCase()}`}
                      style={{ backgroundImage: `image-set(url(/fotos/${sv.render}-1200.webp) 1x, url(/fotos/${sv.render}-1920.webp) 2x)` }}
                    />
                    <div className={es.arteFlota}>{sv.arte}</div>
                  </>
                ) : (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img {...foto(sv.render, "(max-width: 1068px) 100vw, 640px")} alt="" loading="lazy" decoding="async" />
                    {sv.arte}
                  </>
                )}
              </div>
            </article>
          ))}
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
            <p className={s.lead}>Mueve y gira las cámaras. Así pensamos cada proyecto: primero las zonas de riesgo, después cuántas cámaras.</p>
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
              Seis entregables, por escrito en la propuesta.{" "}
              <Link href="/blog/que-debe-incluir-memoria-tecnica" className={s.enlace}>
                Qué debe traer una memoria técnica
                <Flecha />
              </Link>
            </p>
          </div>
          <ul className={ip.entregables}>
            {ENTREGABLES.map((e, i) => (
              <li key={e.titulo} className={ip.entregable} style={{ "--c": SENALES[i % 5].color } as CSSProperties} data-aparecer data-luz="">
                <span className={ip.rutaIcono}>
                  <PublicIcon name={e.icono} size={20} />
                </span>
                <h3 className={ip.rutaTitulo}>{e.titulo}</h3>
                <p className={ip.rutaTexto}>{e.texto}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Método */}
      <section className={`${s.seccion} ${s.seccionAlt}`} aria-label="Método">
        <div className={s.contenedor}>
          <Metodo
            antetitulo="Método"
            titulo={
              <>
                Del diagnóstico <span className={s.tenue}>a la operación.</span>
              </>
            }
            lead="Instalación documentada y operable: evidencia, no promesas."
            pasos={PASOS}
          />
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
          <div className={ip.modalidades}>
            {MODALIDADES.map((m) => (
              <article key={m.titulo} className={ip.tarjeta} data-aparecer data-luz="" data-inclina="3">
                <span className={ip.rutaIcono}>
                  <PublicIcon name={m.icono} size={20} />
                </span>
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

      <Certificaciones gris />

      {/* Industrias */}
      <section id="industrias" className={`${s.seccion} ${p.ancla}`} aria-labelledby="industrias-servicios">
        <div className={s.contenedor}>
          <header className={s.centro} data-aparecer>
            <p className={s.antetitulo}>Industrias</p>
            <h2 id="industrias-servicios" className={s.titulo}>
              El mismo estándar, <span className={s.tenue}>en tu industria.</span>
            </h2>
            <p className={s.lead}>Soluciones armadas por industria, con su riesgo típico resuelto.</p>
          </header>
          <TarjetasRuta
            ir="Ver la industria"
            rutas={INDUSTRIAS.map((ind) => ({
              href: `/soluciones/${ind.slug}`,
              titulo: ind.nombre,
              texto: ind.riesgo,
              icono: ind.icono,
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
            }))}
          />
        </div>
      </section>

      <Cierre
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
