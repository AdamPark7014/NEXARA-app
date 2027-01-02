import Link from "next/link";
import PublicIcon from "@/app/components/PublicIcon";
import s from "@/components/sitio/sitio.module.css";
import p from "@/components/sitio/paginas.module.css";
import i from "@/components/sitio/interior.module.css";
import HeroInterior from "@/components/sitio/HeroInterior";
import PasosFoto, { type PasoFoto } from "@/components/sitio/PasosFoto";
import ObraDestacada from "@/components/sitio/ObraDestacada";
import FotoLateral from "@/components/sitio/FotoLateral";
import Certificaciones from "@/components/sitio/Certificaciones";
import Cierre from "@/components/sitio/Cierre";
import Flecha from "@/components/sitio/Flecha";
import { FOTO_REAL as F } from "@/components/sitio/evidencia";
import { OBRAS } from "@/components/sitio/obras";

export const metadata = {
  title: { absolute: "NEXARA Ingenieros: división de campo | NEXARA" },
  description:
    "División de ingeniería en sitio: instalación, integración y mantenimiento de infraestructura tecnológica.",
};

export const dynamic = "force-dynamic";

/** Las tres líneas, cada una con una foto real del trabajo. Ninguna foto se repite en la página. */
const LINEAS: PasoFoto[] = [
  {
    titulo: "Instalación",
    texto: "Cableado estructurado, fibra, racks, energía y enfriamiento, con evidencia y documentación del sitio.",
    foto: F.montaje.nombre,
    alt: F.montaje.alt,
    encuadre: F.montaje.pos,
  },
  {
    titulo: "Integración",
    texto: "Puesta en marcha, configuración, pruebas y capacitación básica: lo instalado queda operando.",
    foto: F.rack.nombre,
    alt: F.rack.alt,
    encuadre: "center 42%",
  },
  {
    titulo: "Mantenimiento",
    texto: "Preventivo y correctivo con SLA: visitas programadas y respuesta cuando el sitio no puede esperar.",
    foto: F.colabora.nombre,
    alt: F.colabora.alt,
    encuadre: "center 32%",
  },
];

const CREDENCIALES = [
  "Personal con DC-3 vigente",
  "Cumplimiento de la NOM-001-SEDE en las instalaciones que aplica",
  "Cableado estructurado con estándares CommScope y Belden",
  "Experiencia en campo con redes Cisco y Fortinet",
];

/** La obra que se cuenta completa aquí: cableado y canalización de un edificio entero. */
const OBRA = OBRAS.find((ob) => ob.id === "tlaxcala");

export default function NexaraIngenierosPage() {
  return (
    <main aria-label="NEXARA Ingenieros">
      <HeroInterior
        id="ingenieros-titulo"
        antetitulo="NEXARA Ingenieros"
        titulo={
          <>
            Ingeniería de campo <span className={s.tenue}>con responsabilidad.</span>
          </>
        }
        lead="La división técnica: diseñamos, instalamos y mantenemos la infraestructura que sostiene tu operación."
        acciones={
          <Link href="/contacto" className={`${s.boton} ${s.botonPrimario}`} data-track-conversion="ingenieros_hero_cta">
            Solicita una visita
            <Flecha />
          </Link>
        }
        fotoFondo={{ nombre: "equipo-tecnico-nexara-uniforme", posicion: "center 22%", corrido: true }}
        tituloChico
      />

      <section className={`${s.seccion} ${s.seccionAlt}`} aria-labelledby="lineas-titulo">
        <div className={s.contenedor}>
          <div data-aparecer>
            <p className={s.antetitulo}>Líneas de trabajo</p>
            <h2 id="lineas-titulo" className={s.titulo}>
              De la obra <span className={s.tenue}>a la operación.</span>
            </h2>
          </div>
          <PasosFoto pasos={LINEAS} etiqueta="Las tres líneas de trabajo" />
        </div>
      </section>

      {OBRA ? (
        <ObraDestacada
          id="obra-ingenieros"
          obra={OBRA}
          titulo={
            <>
              Una obra, <span className={s.tenue}>contada con su evidencia.</span>
            </>
          }
        />
      ) : null}

      <section className={`${s.seccion} ${s.seccionAlt}`} aria-labelledby="credenciales-titulo">
        <div className={`${s.contenedor} ${i.dos}`}>
          <div data-aparecer>
            <p className={s.antetitulo}>Campo</p>
            <h2 id="credenciales-titulo" className={s.titulo}>
              Trabajo certificado, <span className={s.tenue}>entrega formal.</span>
            </h2>
            <p className={s.lead}>Acreditaciones vigentes y estándares aplicables, para que la obra no dependa de la improvisación.</p>
            <FotoLateral nombre={F.altura.nombre} alt={F.altura.alt} posicion="center 45%" telefono />
          </div>
          <div className={i.tarjeta} data-aparecer>
            <span className={i.tarjetaEtiqueta}>
              <PublicIcon name="fileCheck" size={16} /> Credenciales
            </span>
            <ul className={p.lista}>
              {CREDENCIALES.map((c) => (
                <li key={c}>
                  <PublicIcon name="check" size={18} />
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <Certificaciones />

      <Cierre
        titulo={
          <>
            ¿Listo para arrancar? <span className={s.tenue}>Agenda el levantamiento.</span>
          </>
        }
        texto="Levantamiento sin costo: plano, alcance y propuesta económica en días hábiles."
        primario={{ href: "/contacto", label: "Agenda tu levantamiento" }}
        origen="/Nexara-Ingenieros"
      />
    </main>
  );
}
