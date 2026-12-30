import type { PublicIconName } from "@/app/components/PublicIcon";
import type { GeoCity } from "@/lib/seo/geo-cities";

/**
 * Foto real, ícono y mini interfaz de cada servicio e industria de las páginas de soluciones y cobertura. Las fotos
 * del hero son horizontales y de 1200 px o más, porque se recortan a 21:9.
 */

export type Arte = "red" | "soporte" | "grafica";

type VisualServicio = {
  /** Foto del hero (horizontal). */
  foto: string;
  /** Lo que se ve en `foto` (y en `fotoBloque`, si la hay). */
  alt: string;
  icono: PublicIconName;
  /** Sección de /servicios que le corresponde. */
  ancla: "cctv" | "redes" | "computo" | "soporte" | "software";
  /** Mini interfaz del bloque «Qué entregamos»; sin ella va `fotoBloque`. */
  arte?: Arte;
  fotoBloque?: string;
};

const SERVICIOS: Record<string, VisualServicio> = {
  "erp-industrial": { foto: "sala-monitoreo-videowall-nexara", alt: "Sala de monitoreo con muro de video", icono: "layers", ancla: "software", arte: "grafica" },
  "camaras-cctv": { foto: "muro-video-ancho", alt: "Muro de video de un centro de monitoreo", icono: "camera", ancla: "cctv", fotoBloque: "monitoreo-sala-videowall" },
  "equipo-de-computo": { foto: "cableado-interno-pc-guantes-taller", alt: "Técnicos de NEXARA armando un equipo de cómputo", icono: "monitor", ancla: "computo", fotoBloque: "tecnico-ensamble-chasis-pc-taller" },
  "redes-y-conectividad": { foto: "campo-enlace-antena-ciudad", alt: "Antena de radioenlace en lo alto, con la ciudad al fondo", icono: "wifi", ancla: "redes", arte: "red" },
  "soporte-ti-pyme": { foto: "tecnico-nexara-entrega-equipo-sitio", alt: "Técnico de NEXARA descargando equipo en sitio", icono: "headset", ancla: "soporte", arte: "soporte" },
  "ciberseguridad-empresas": { foto: "control-acceso-torniquetes", alt: "Torniquetes de control de acceso", icono: "lock", ancla: "redes", arte: "red" },
  "infraestructura-ti": { foto: "campo-instalacion-rack", alt: "Dos técnicos con casco y chaleco arman un rack", icono: "server", ancla: "computo", arte: "red" },
  "mesa-de-ayuda-ti": { foto: "equipo-tecnico-nexara-uniforme", alt: "Tres técnicos de NEXARA con el uniforme de la empresa", icono: "headset", ancla: "soporte", arte: "soporte" },
  "automatizacion-de-procesos": { foto: "sala-monitoreo-videowall-nexara", alt: "Sala de monitoreo con muro de video", icono: "code", ancla: "software", arte: "grafica" },
  "servicios-gestionados-ti": { foto: "sala-monitoreo-videowall-nexara", alt: "Sala de monitoreo con muro de video", icono: "refresh", ancla: "soporte", arte: "soporte" },
};

/** Cómo se nombra cada sección de /servicios en el enlace «Ver … en Servicios». */
export const NOMBRE_LINEA: Record<VisualServicio["ancla"], string> = {
  cctv: "videovigilancia",
  redes: "redes y Wi‑Fi",
  computo: "infraestructura y cómputo",
  soporte: "soporte TI",
  software: "plataformas a la medida",
};

export function visualServicio(slug: string): VisualServicio {
  return SERVICIOS[slug] ?? { foto: "campo-instalacion-rack", alt: "Dos técnicos con casco y chaleco arman un rack", icono: "layers", ancla: "cctv", arte: "red" };
}

/** `escena`: lugar ilustrativo de la industria (generado; lleva su rótulo). El trabajo real va en `evidencia.ts`. */
type VisualIndustria = { icono: PublicIconName; escena: string };

const INDUSTRIAS: Record<string, VisualIndustria> = {
  retail: { icono: "store", escena: "escena-retail" },
  manufactura: { icono: "factory", escena: "escena-manufactura" },
  hospitalidad: { icono: "hotel", escena: "escena-hospitalidad" },
  salud: { icono: "hospital", escena: "escena-salud" },
  educacion: { icono: "school", escena: "escena-educacion" },
  gobierno: { icono: "landmark", escena: "escena-gobierno" },
  "seguridad-electronica": { icono: "shield", escena: "escena-seguridad" },
  "pymes-y-startups": { icono: "building", escena: "escena-pymes" },
  logistica: { icono: "network", escena: "escena-logistica" },
  servicios: { icono: "users", escena: "escena-servicios" },
};

export function visualIndustria(slug: string): VisualIndustria {
  return INDUSTRIAS[slug] ?? { icono: "building", escena: "escena-servicios" };
}

/** Cómo se atiende cada ciudad según su distancia a la base (Puebla y CDMX). */
export const MODO_CIUDAD: Record<GeoCity["mode"], { etiqueta: string; enSitio: string; faq: string }> = {
  base: { etiqueta: "Base operativa", enSitio: "Cuadrillas propias desde la base", faq: "con cuadrillas propias" },
  campo: { etiqueta: "Campo cercano", enSitio: "Visitas programadas desde Puebla o CDMX", faq: "con visitas programadas desde Puebla o CDMX" },
  extendida: { etiqueta: "Cobertura extendida", enSitio: "Proyecto por fases con viaje programado", faq: "por fases, con viajes programados" },
};
