import type { CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { buildStudioPageMetadata } from "@/lib/page-seo";
import { JsonLd, siteBaseUrl } from "@/lib/seo/json-ld";
import { foto, type Foto } from "@/components/sitio/fotos";
import s from "@/components/sitio/sitio.module.css";
import p from "@/components/sitio/paginas.module.css";
import FondoNoche from "@/components/sitio/FondoNoche";
import FranjaFoto from "@/components/sitio/FranjaFoto";
import HeroPagina from "@/components/sitio/HeroPagina";
import Flecha from "@/components/sitio/Flecha";
import { PasosEscena } from "@/components/sitio/Escenas";
import Cierre from "@/components/sitio/Cierre";
import MapaMexico from "@/components/sitio/MapaMexico";
import ListaCiudades from "@/components/sitio/ListaCiudades";
import Ampliar from "@/components/sitio/Ampliar";
import ObrasReales from "@/components/sitio/ObrasReales";
import { SENALES } from "@/components/sitio/senales";
import Sincronia from "@/components/sitio/Sincronia";
import { ruta } from "@/components/sitio/rutas";
import PublicIcon, { type PublicIconName } from "@/app/components/PublicIcon";
import { buildApiUrl, getApiAssetOrigin } from "@/lib/api-base";

export async function generateMetadata(): Promise<Metadata> {
  return buildStudioPageMetadata("proyectos");
}

export const dynamic = "force-dynamic";

/** Página de solución de cada industria de los casos. */
const SOLUCION_DE: Record<string, string> = {
  Retail: "retail",
  Manufactura: "manufactura",
  Hospitalidad: "hospitalidad",
  Salud: "salud",
  Educación: "educacion",
  Gobierno: "gobierno",
};

/** Referencias por industria, sin nombrar al cliente. Adam confirmó el 26-12-2026 que las cifras son reales. */
const CASOS: { sector: string; icono: PublicIconName; titulo: string; texto: string; metrica: string; servicios: string[] }[] = [
  { sector: "Retail", icono: "store", titulo: "Modernización multisede", texto: "Videovigilancia, redes y soporte con un mismo estándar por sucursal.", metrica: "60 sedes", servicios: ["CCTV", "Redes", "Soporte"] },
  { sector: "Manufactura", icono: "factory", titulo: "Continuidad de planta", texto: "Redes de piso, perímetro y monitoreo para reducir paros.", metrica: "Menos paros", servicios: ["Redes", "CCTV", "Infraestructura"] },
  { sector: "Hospitalidad", icono: "hotel", titulo: "Wi‑Fi de alta densidad", texto: "Cobertura y cableado para habitaciones y áreas públicas.", metrica: "480 hab.", servicios: ["Wi‑Fi", "Cableado", "Soporte"] },
  { sector: "Salud", icono: "hospital", titulo: "Infraestructura clínica", texto: "Segmentación, respaldos y soporte prioritario.", metrica: "12 sitios", servicios: ["Redes", "Infraestructura", "Soporte"] },
  { sector: "Educación", icono: "school", titulo: "Campus conectado", texto: "Wi‑Fi, videovigilancia y mesa de ayuda para aulas y oficinas.", metrica: "3 campus", servicios: ["Wi‑Fi", "CCTV", "Mesa de ayuda"] },
  { sector: "Gobierno", icono: "landmark", titulo: "Modernización por fases", texto: "Infraestructura documentada y entregables auditables.", metrica: "Por fases", servicios: ["Infraestructura", "Redes", "Documentación"] },
];

/** Mosaico del hero: cuatro obras distintas (la primera, alta; las demás, en rejilla). No se repiten en la galería. */
const MOSAICO: (Foto & { alt: string; tema: string; posicion: string })[] = [
  { ...foto("rack-nexara-led", "(max-width: 734px) 100vw, 560px"), alt: "Rack de servidores y switching con iluminación", tema: "Infraestructura", posicion: "center 45%" },
  { ...foto("campo-enlace-antena-ciudad", "(max-width: 734px) 100vw, 780px"), alt: "Antena de radioenlace sobre la ciudad", tema: "Enlaces entre sedes", posicion: "center 62%" },
  { ...foto("control-acceso-torniquetes", "(max-width: 734px) 50vw, 560px"), alt: "Torniquetes de control de acceso", tema: "Control de acceso", posicion: "center 55%" },
  { ...foto("campo-instalacion-ap-altura", "(max-width: 734px) 50vw, 800px"), alt: "Técnico de NEXARA instalando un punto de acceso en altura", tema: "Wi‑Fi", posicion: "center 30%" },
];

/** Galería de campo: instalaciones reales, sin tomas de taller repetidas ni las del mosaico del hero. */
const GALERIA: (Foto & { w: number; h: number; alt: string; tema: string; pie: string })[] = [
  { ...foto("campo-mastil-antenas", "(max-width: 734px) 100vw, (max-width: 1068px) 50vw, 400px"), w: 1200, h: 1600, alt: "Mástil con antenas de enlace inalámbrico", tema: "Redes", pie: "Mástil con antenas de enlace." },
  { ...foto("muro-video-ancho", "(max-width: 734px) 100vw, (max-width: 1068px) 50vw, 400px"), w: 1920, h: 1080, alt: "Muro de video de un centro de monitoreo", tema: "CCTV", pie: "Centro de monitoreo con muro de video." },
  { ...foto("control-acceso-terminal-facial", "(max-width: 734px) 100vw, (max-width: 1068px) 50vw, 400px"), w: 1066, h: 1600, alt: "Terminal de reconocimiento facial", tema: "Control de acceso", pie: "Terminal facial en acceso de oficinas." },
  { ...foto("campo-instalacion-rack", "(max-width: 734px) 100vw, (max-width: 1068px) 50vw, 400px"), w: 1280, h: 958, alt: "Técnicos instalando un rack", tema: "Instalación", pie: "Montaje de rack de telecomunicaciones." },
  { src: "/fotos/tecnico-nexara-entrega-equipo-sitio-1200.webp", w: 1200, h: 800, alt: "Técnico de NEXARA entregando equipo en sitio", tema: "Logística", pie: "Entrega de equipo en sitio." },
];

type CasoStudio = { id: number; titulo: string; sector: string; resumen: string; imagen: string | null };

/** Casos publicados en Studio; hoy la API devuelve una lista vacía y la sección no se pinta. */
async function casosStudio(): Promise<CasoStudio[]> {
  try {
    const res = await fetch(buildApiUrl("case-studies/public?limit=12"), { cache: "no-store" });
    if (!res.ok) return [];
    const carga = (await res.json()) as unknown;
    const filas = (Array.isArray(carga) ? carga : (carga as { data?: unknown[] })?.data) ?? [];
    const origen = getApiAssetOrigin();
    return (filas as Record<string, any>[]).map((c) => {
      const img: string | null = c.imageUrl || c.cover || null;
      return {
        id: c.id,
        titulo: c.titulo,
        sector: c.vertical || "Proyecto",
        resumen: c.descripcion || c.impacto || "",
        imagen: !img ? null : /^https?:/.test(img) ? img : img.startsWith("/") ? `${origen}${img}` : `${origen}/case-studies/image/${img}`,
      };
    });
  } catch {
    return [];
  }
}

export default async function PropuestaProyectos() {
  const publicados = await casosStudio();

  return (
    <main aria-label="Proyectos">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Proyectos | NEXARA",
          url: `${siteBaseUrl()}/proyectos`,
          description: "Casos y proyectos de CCTV, redes y soporte ejecutados por NEXARA.",
          mainEntity: {
            "@type": "ItemList",
            itemListElement: CASOS.map((c, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: `${c.sector}: ${c.titulo}`,
              description: c.texto,
            })),
          },
        }}
      />
      <HeroPagina
        id="proyectos-hero"
        fondo={{ nombre: "muro-video-ancho", posicion: "center 40%" }}
        visual={
          // Cuatro obras en vez de un solo recorte: la amplitud del trabajo se ve antes de bajar.
          <div className={p.heroMosaico}>
            {MOSAICO.map((m, i) => (
              <figure key={m.tema} className={p.heroPieza}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...m} alt={m.alt} fetchPriority={i === 0 ? "high" : undefined} decoding="async" style={{ objectPosition: m.posicion }} />
                <figcaption>{m.tema}</figcaption>
              </figure>
            ))}
          </div>
        }
      >
        <p className={s.antetitulo}>Proyectos</p>
        <h1 id="proyectos-hero" className={p.heroTitulo}>
          Instalaciones <span className={s.degradado}>que operan hoy.</span>
        </h1>
        <p className={p.heroLead}>Videovigilancia, redes, cómputo y soporte en sitios reales, con evidencia de cada entrega.</p>
        <div className={s.acciones}>
          <Link href={ruta("/contacto")} className={`${s.boton} ${s.botonPrimario}`} data-track-conversion="proyectos_hero_cta">
            Cotiza tu proyecto
            <Flecha />
          </Link>
          <a href="#obras" className={`${s.boton} ${s.botonSecundario}`}>
            Ver tres obras
            <Flecha />
          </a>
        </div>
      </HeroPagina>

      <ObrasReales />

      <section className={`${s.noche} ${s.seccion} ${s.seccionNoche}`} data-noche-zona="" aria-label="Proyectos por industria">
        <FondoNoche hilo="ninguno" imagen="sala-monitoreo-videowall-nexara" />
        <div className={s.contenedor}>
          <div className={s.cabeza} data-aparecer>
            <div>
              <p className={s.antetitulo}>Por industria</p>
              <h2 className={s.titulo}>
                Referencias <span className={s.tenue}>que se repiten.</span>
              </h2>
            </div>
            <p className={s.lead}>Proyectos representativos por industria, sin nombrar a los clientes.</p>
          </div>
          <ul className={`${p.casos} ${s.deslizable}`} data-scroll-x="" tabIndex={0} aria-label="Referencias por industria">
            {CASOS.map((c, i) => (
              <li key={c.sector} className={p.caso} data-aparecer data-luz="" data-inclina="4" style={{ "--c": SENALES[i % 5].color } as CSSProperties}>
                <div className={p.casoCabeza}>
                  <span className={p.casoSector}>
                    <PublicIcon name={c.icono} size={18} /> {c.sector}
                  </span>
                  <span className={p.casoMetrica}>{c.metrica}</span>
                </div>
                <h3 className={p.casoTitulo}>{c.titulo}</h3>
                <p className={p.casoTexto}>{c.texto}</p>
                <div className={p.chips}>
                  {c.servicios.map((sv) => (
                    <span key={sv}>{sv}</span>
                  ))}
                </div>
                {SOLUCION_DE[c.sector] ? (
                  <Link href={`/soluciones/${SOLUCION_DE[c.sector]}`} className={s.enlace} style={{ marginTop: 12, minHeight: 44 }}>
                    Ver la solución para {c.sector.toLowerCase()}
                    <Flecha />
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {publicados.length ? (
        <section className={s.seccion} aria-labelledby="publicados-titulo">
          <div className={s.contenedor}>
            <header data-aparecer>
              <p className={s.antetitulo}>Casos publicados</p>
              <h2 id="publicados-titulo" className={s.titulo}>
                Casos <span className={s.tenue}>de campo.</span>
              </h2>
            </header>
            <ul className={p.casos}>
              {publicados.map((c) => (
                <li key={c.id} className={p.caso} data-aparecer>
                  {c.imagen ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.imagen} alt="" loading="lazy" decoding="async" style={{ width: "100%", aspectRatio: "16 / 10", objectFit: "cover", borderRadius: 14 }} />
                  ) : null}
                  <span className={p.casoSector} style={{ marginTop: 20 }}>
                    {c.sector}
                  </span>
                  <h3 className={p.casoTitulo} style={{ marginTop: 8 }}>
                    {c.titulo}
                  </h3>
                  <p className={p.casoTexto}>{c.resumen}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <div className={p.galeria}>
        <section id="galeria" className={`${s.seccion} ${p.ancla}`} aria-labelledby="galeria-titulo">
          <div className={s.contenedor}>
            <div className={s.cabeza} data-aparecer>
              <div>
                <p className={s.antetitulo}>Galería</p>
                <h2 id="galeria-titulo" className={s.titulo}>
                  Trabajo real, <span className={s.tenue}>sin banco de imágenes.</span>
                </h2>
              </div>
              <p className={s.lead}>Fotografía de instalaciones de NEXARA en operación.</p>
            </div>
            <div className={`${p.mosaico} ${s.deslizable}`} data-scroll-x="" tabIndex={0} role="group" aria-label="Galería de trabajo real">
              {GALERIA.map((g) => (
                <figure key={g.src} data-aparecer>
                  <Ampliar src={g.src} pie={g.pie}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={g.src} srcSet={g.srcSet} sizes={g.sizes} width={g.w} height={g.h} alt={g.alt} loading="lazy" decoding="async" />
                  </Ampliar>
                  <figcaption>
                    <b>{g.tema}</b>
                    {g.pie}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* En el teléfono no se pinta: «Qué sigue» de Contacto cuenta lo mismo. */}
      <div className={s.sinTelefono}>
        {/* Del diagnóstico al soporte, con foto de cada paso */}
        <PasosEscena />
      </div>

      <section id="cobertura" className={`${s.seccion} ${p.ancla}`} aria-labelledby="cobertura-proyectos">
        <Sincronia className={`${s.contenedor} ${s.cobertura}`}>
          <div data-aparecer>
            <p className={s.antetitulo}>Cobertura</p>
            <h2 id="cobertura-proyectos" className={s.titulo}>
              Donde <span className={s.tenue}>trabajamos.</span>
            </h2>
            <p className={s.lead}>En todo México.</p>
            {/* En el teléfono el mapa ya las nombra. */}
            <div className={s.sinTelefono}>
              <ListaCiudades />
            </div>
            <FranjaFoto nombre="equipo-tecnico-nexara-uniforme" alt="Tres técnicos de NEXARA con el uniforme de la empresa" pie="El equipo que llega a tu sitio" posicion="center 30%" telefono />
          </div>
          <div data-aparecer>
            <MapaMexico />
          </div>
        </Sincronia>
      </section>

      <Cierre
        imagen="campo-instalacion-rack"
        titulo={
          <>
            ¿Tu sitio es el siguiente? <span className={s.tenue}>Cuéntanos qué necesitas.</span>
          </>
        }
        texto="Diagnóstico en sitio en el centro del país y propuesta con alcance cerrado."
        origen="/proyectos"
      />
    </main>
  );
}
