import type { NOMBRE_LINEA } from "./visuales";

/**
 * Fotos reales del trabajo de NEXARA, con lo que se ve en cada una. Son las que ya estaban publicadas en el sitio
 * (Adam, 07-12-2026 las de obra): aquí se eligen por línea de servicio. Nunca lleva escenas generadas.
 */
export type FotoReal = { nombre: string; w: number; h: number; alt: string; pie: string; lugar: string; pos?: string };

const F = {
  antena: { nombre: "campo-enlace-antena-ciudad", w: 1600, h: 1200, alt: "Antena de radioenlace en lo alto, con la ciudad al fondo", pie: "Radioenlace entre sedes", lugar: "Enlaces", pos: "20% center" },
  mastil: { nombre: "campo-mastil-antenas", w: 1200, h: 1600, alt: "Mástil con antenas de enlace inalámbrico", pie: "Mástil con antenas de enlace", lugar: "Enlaces" },
  rack: { nombre: "rack-nexara-led", w: 1920, h: 2885, alt: "Rack de servidores y switching con el cableado ordenado", pie: "Rack de servidores en operación", lugar: "Infraestructura" },
  montaje: { nombre: "campo-instalacion-rack", w: 1280, h: 958, alt: "Dos técnicos con casco y chaleco arman un rack", pie: "Montaje de rack", lugar: "Instalación", pos: "center 20%" },
  charola: { nombre: "obra-tlaxcala-1", w: 960, h: 1280, alt: "Charola tipo malla con cable UTP azul peinado sobre el plafón", pie: "Cableado sobre charola", lugar: "Biblioteca, Tlaxcala" },
  canalizacion: { nombre: "obra-tlaxcala-4", w: 1280, h: 960, alt: "Red de charolas y tubería conduit en la losa", pie: "Canalización antes del plafón", lugar: "Biblioteca, Tlaxcala" },
  site: { nombre: "obra-cdmx-site-1", w: 720, h: 1280, alt: "Rack con haces de cable UTP peinados y amarrados", pie: "Cableado peinado en el site", lugar: "Oficina, Ciudad de México" },
  parcheo: { nombre: "obra-cdmx-site-2", w: 720, h: 1280, alt: "Panel de parcheo con los cables etiquetados", pie: "Parcheo etiquetado", lugar: "Oficina, Ciudad de México" },
  grabador: { nombre: "obra-cuautitlan-1", w: 1280, h: 960, alt: "Gabinete de pared con el grabador de video instalado", pie: "Gabinete con su grabador", lugar: "Bodega, Cuautitlán" },
  domo: { nombre: "obra-cuautitlan-2", w: 720, h: 1280, alt: "Cámara domo montada en una esquina con su tubería conduit", pie: "Cámara domo en la nave", lugar: "Bodega, Cuautitlán" },
  muro: { nombre: "muro-video-ancho", w: 1920, h: 1080, alt: "Muro de video de un centro de monitoreo", pie: "Centro de monitoreo", lugar: "Videovigilancia" },
  sala: { nombre: "sala-monitoreo-videowall-nexara", w: 1920, h: 1080, alt: "Sala de monitoreo con muro de video", pie: "Sala de monitoreo", lugar: "Videovigilancia" },
  taller: { nombre: "equipo-taller-ensamble-pc-nexara", w: 1920, h: 2400, alt: "Técnico de NEXARA armando un equipo en el taller", pie: "Armado y prueba en taller", lugar: "Cómputo", pos: "center 30%" },
  chasis: { nombre: "tecnico-ensamble-chasis-pc-taller", w: 1920, h: 2400, alt: "Ensamble de un equipo de cómputo en el taller", pie: "Ensamble de equipo", lugar: "Cómputo" },
  entrega: { nombre: "tecnico-nexara-entrega-equipo-sitio", w: 1920, h: 1280, alt: "Técnico de NEXARA entregando equipo en sitio", pie: "Entrega de equipo en sitio", lugar: "Soporte" },
  colabora: { nombre: "tecnicos-mantenimiento-pc-colaboracion", w: 1920, h: 2400, alt: "Técnicos de NEXARA dando mantenimiento a un equipo", pie: "Mantenimiento de equipo", lugar: "Soporte" },
  equipo: { nombre: "equipo-tecnico-nexara-uniforme", w: 1920, h: 1279, alt: "Tres técnicos de NEXARA con el uniforme de la empresa", pie: "Cuadrilla propia", lugar: "Equipo", pos: "center 30%" },
  patio: { nombre: "campo-levantamiento-patio", w: 1086, h: 808, alt: "Integrante de NEXARA en el levantamiento de un patio de tractocamiones", pie: "Levantamiento en sitio", lugar: "Diagnóstico", pos: "30% center" },
  exterior: { nombre: "obra-cuautitlan-4", w: 960, h: 1280, alt: "Cámara en el exterior de la nave con su canalización", pie: "Cámara en el exterior", lugar: "Bodega, Cuautitlán" },
  conduit: { nombre: "obra-cuautitlan-5", w: 1280, h: 720, alt: "Tubería conduit recorriendo la nave entre columnas", pie: "Tubería conduit en la nave", lugar: "Bodega, Cuautitlán" },
  camioneta: { nombre: "descarga-equipo-camioneta-nexara", w: 1920, h: 1280, alt: "Técnico de NEXARA descargando equipo nuevo en el sitio del cliente", pie: "Equipo nuevo en sitio", lugar: "Entrega" },
  altura: { nombre: "campo-instalacion-ap-altura", w: 1440, h: 2560, alt: "Técnico con arnés instala un equipo en lo alto de un poste", pie: "Instalación en altura", lugar: "Exterior", pos: "center 40%" },
} satisfies Record<string, FotoReal>;

/** El catálogo completo, para las páginas que eligen foto por foto (cobertura-visual.ts). */
export const FOTO_REAL = F;

type Linea = keyof typeof NOMBRE_LINEA;

/** Cinco fotos por línea de servicio; la primera va grande. */
const POR_LINEA: Record<Linea, FotoReal[]> = {
  cctv: [F.muro, F.domo, F.grabador, F.sala, F.montaje],
  redes: [F.antena, F.charola, F.site, F.canalizacion, F.parcheo],
  computo: [F.montaje, F.rack, F.taller, F.chasis, F.parcheo],
  soporte: [F.equipo, F.entrega, F.taller, F.colabora, F.site],
  software: [F.sala, F.rack, F.equipo, F.muro, F.site],
};

export function evidenciaDe(linea: Linea): FotoReal[] {
  return POR_LINEA[linea];
}

/** Mezcla para páginas que hablan de varios servicios: la foto grande es de la primera línea. */
export function evidenciaDeVarias(lineas: Linea[]): FotoReal[] {
  const vistas = new Map<string, FotoReal>();
  for (let n = 0; n < 5; n += 1) for (const l of lineas) vistas.set(POR_LINEA[l][n].nombre, vistas.get(POR_LINEA[l][n].nombre) ?? POR_LINEA[l][n]);
  return [...vistas.values()].slice(0, 5);
}
