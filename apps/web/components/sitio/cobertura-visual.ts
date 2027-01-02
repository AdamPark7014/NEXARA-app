import { FOTO_REAL as F, evidenciaDe, type FotoReal } from "./evidencia";
import { visualServicio } from "./visuales";

/**
 * Fotos de las páginas «un servicio en una ciudad» (/cobertura/<ciudad>/<servicio>). Cada página lleva portada, arte,
 * mosaico, la foto de las preguntas, las tarjetas de los otros servicios y el cierre: aquí se eligen para que ninguna
 * foto salga dos veces en la misma página (lo comprueba cobertura-visual.spec.ts). Todas son fotos reales del trabajo
 * de NEXARA, nunca escenas generadas.
 *
 * La foto de «Qué incluye» y la primera del mosaico van grandes: tienen que ser de las que alcanzan el doble de su
 * recuadro, o se ven suaves en pantallas retina (también lo comprueba la prueba). Las de obra de 720 a 1280 px van en
 * los recuadros chicos.
 */
export type FotoArte = { nombre: string; alt: string; pos?: string };

export type FotoEncuadrada = { nombre: string; posicion?: string; /** Solo en la portada: la foto se recorre a la derecha para que el título no tape lo que importa. */ corrido?: boolean };

/** La foto a sangre de la portada. */
const PORTADA: Record<string, FotoEncuadrada> = {
  "camaras-cctv": { nombre: "muro-video-ancho", posicion: "center 40%" },
  // Foto vertical: a 40 % el técnico sale completo, de la cabeza a la escalera, en laptop y en monitor.
  "redes-y-conectividad": { nombre: "campo-instalacion-ap-altura", posicion: "center 40%", corrido: true },
  "soporte-ti-pyme": { nombre: "tecnico-nexara-entrega-equipo-sitio", posicion: "center 30%", corrido: true },
  "equipo-de-computo": { nombre: "cableado-interno-pc-guantes-taller", posicion: "center 40%", corrido: true },
  "infraestructura-ti": { nombre: "rack-nexara-led", posicion: "center 42%", corrido: true },
};

/**
 * La foto del bloque «Qué incluye». En estas páginas siempre es una foto real: las mini interfaces del servicio (el
 * diagrama de red, el reporte de soporte) viven en /servicios y en las páginas de solución.
 */
const ARTE: Record<string, FotoArte> = {
  "camaras-cctv": { nombre: "monitoreo-sala-videowall", alt: "Puestos de monitoreo con sus pantallas, frente al muro de video" },
  "redes-y-conectividad": { nombre: F.rack.nombre, alt: F.rack.alt, pos: "center 42%" },
  "soporte-ti-pyme": { nombre: F.colabora.nombre, alt: F.colabora.alt, pos: "center 32%" },
  "equipo-de-computo": { nombre: F.chasis.nombre, alt: F.chasis.alt },
  "infraestructura-ti": { nombre: F.montaje.nombre, alt: F.montaje.alt, pos: F.montaje.pos },
};

/** Cinco fotos del trabajo de ese servicio; la primera va grande. */
const MOSAICO: Record<string, FotoReal[]> = {
  "camaras-cctv": [F.altura, F.domo, F.grabador, F.exterior, F.conduit],
  "redes-y-conectividad": [F.antena, F.charola, F.site, F.canalizacion, F.parcheo],
  "soporte-ti-pyme": [F.equipo, F.camioneta, F.chasis, F.site, F.parcheo],
  "equipo-de-computo": [F.camioneta, F.taller, F.colabora, F.rack, F.site],
  "infraestructura-ti": [{ ...F.entrega, lugar: "Entrega" }, F.site, F.canalizacion, F.parcheo, F.charola],
};

/** Con qué foto se anuncia cada servicio en «Otros servicios» de las demás páginas. */
const TARJETA: Record<string, FotoEncuadrada> = {
  "camaras-cctv": { nombre: "sala-monitoreo-videowall-nexara" },
  "redes-y-conectividad": { nombre: "campo-mastil-antenas", posicion: "center 40%" },
  "soporte-ti-pyme": { nombre: "equipo-tecnico-nexara-uniforme", posicion: "center 30%" },
  "equipo-de-computo": { nombre: "cableado-interno-pc-guantes-taller" },
  "infraestructura-ti": { nombre: "campo-instalacion-rack", posicion: "center 20%" },
};

/** La foto de fondo del cierre: la de siempre, salvo donde ya sale en el mosaico. */
const CIERRE: Record<string, string> = {
  "redes-y-conectividad": "descarga-equipo-camioneta-nexara",
};

/** Quién contesta: acompaña a las preguntas en todas las páginas de este tipo. */
export const FOTO_PREGUNTAS = { nombre: "equipo-nexara-polos", alt: "Integrantes del equipo NEXARA con su uniforme", posicion: "center 30%" } as const;

export const CIERRE_POR_OMISION = "campo-enlace-antena-ciudad";

export function portadaCobertura(slug: string): FotoEncuadrada {
  return PORTADA[slug] ?? { nombre: visualServicio(slug).foto };
}

export function arteCobertura(slug: string): FotoArte {
  const v = visualServicio(slug);
  return ARTE[slug] ?? { nombre: v.fotoBloque ?? v.foto, alt: v.alt };
}

export function mosaicoCobertura(slug: string): FotoReal[] {
  return MOSAICO[slug] ?? evidenciaDe(visualServicio(slug).ancla);
}

export function tarjetaCobertura(slug: string): FotoEncuadrada {
  return TARJETA[slug] ?? { nombre: visualServicio(slug).foto };
}

export function cierreCobertura(slug: string): string {
  return CIERRE[slug] ?? CIERRE_POR_OMISION;
}
