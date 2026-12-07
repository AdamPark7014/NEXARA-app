/**
 * Fotos del sitio en webp por tamaño (las genera `scripts/fotos-sitio.py` en public/fotos/v). El navegador
 * baja la variante que necesita en vez del JPG original de 1–1.6 MP.
 */

/** Ancho real de cada JPG original: las variantes nunca son más grandes que él. */
const ORIGINAL: Record<string, number> = {
  "campo-enlace-antena-ciudad": 1600,
  "campo-instalacion-ap-altura": 720,
  "campo-instalacion-rack": 1280,
  "campo-levantamiento-patio": 1086,
  "campo-mastil-antenas": 1200,
  "control-acceso-terminal-facial": 1066,
  "control-acceso-torniquetes": 1600,
  "equipo-nexara-espalda": 1600,
  "equipo-nexara-polos": 1554,
  "monitoreo-pantallas-cctv": 1600,
  // Tres obras reales, de las evidencias de la plataforma (Adam, 07-12-2026): components/sitio/obras.ts.
  "obra-tlaxcala-1": 960,
  "obra-tlaxcala-2": 964,
  "obra-tlaxcala-3": 960,
  "obra-tlaxcala-4": 1280,
  "obra-tlaxcala-5": 964,
  "obra-cuautitlan-1": 1280,
  "obra-cuautitlan-2": 720,
  "obra-cuautitlan-3": 720,
  "obra-cuautitlan-4": 960,
  "obra-cuautitlan-5": 1280,
  "obra-cdmx-site-1": 720,
  "obra-cdmx-site-2": 720,
  "obra-cdmx-site-3": 1280,
  "obra-cdmx-site-4": 960,
  "obra-cdmx-site-5": 577,
  "monitoreo-sala-videowall": 1066,
  "monitoreo-videowall": 1200,
  "rack-servidores-led": 1023,
};

const ANCHOS = [480, 960, 1440];

/**
 * Fotos en webp en dos anchos (`<nombre>-1200.webp` y `-1920.webp`): las del taller y del equipo que ya llegaron
 * así, y las reescaladas con Real-ESRGAN (`muro-video-nexara` vertical, `muro-video-ancho` su recorte 16:9 para
 * heros y secciones, `rack-nexara-led`).
 */
const PARES = new Set([
  "cableado-interno-pc-guantes-taller",
  "descarga-equipo-camioneta-nexara",
  "equipo-taller-ensamble-pc-nexara",
  "equipo-tecnico-nexara-uniforme",
  "muro-video-ancho",
  "muro-video-nexara",
  "rack-nexara-led",
  "sala-monitoreo-videowall-nexara",
  "tecnico-ensamble-chasis-pc-taller",
  "tecnico-nexara-entrega-equipo-sitio",
  "tecnicos-mantenimiento-pc-colaboracion",
  // Renders de servicio (modelo local, lenguaje del hero) y escenas de campo hechas en Higgsfield (12-2026).
  // Origen y cómo rehacerlas: C:\dev\datos\proyectos-claude\nexara\web-renders\LEEME.md
  "render-cctv",
  "render-redes",
  "render-computo",
  "render-soporte",
  "render-software",
  "render-sala-monitoreo",
  // Las seis escenas de campo que siguen son generadas y, desde el 06-12-2026, ninguna página las usa: donde el
  // sitio habla de trabajo real solo van fotos reales (imagen-real.spec.tsx). Se quedan en el catálogo hasta que
  // la regla de imagen cubra todo el sitio y se puedan borrar junto con sus archivos.
  "campo-camara-domo-nexara",
  "campo-rack-patch-nexara",
  "campo-wifi-oficina-nexara",
  // Escenas de campo hechas en la laptop (Z-Image) con el logo real puesto en la playera (pon_logo.py), 04-12-2026.
  "campo-tecnico-site-nexara",
  "campo-levantamiento-nexara",
  "campo-monitoreo-nexara",
]);

/** De estas también hay una de 640: son las que la portada carga en el teléfono. */
const CON_640 = new Set(["muro-video-ancho", "rack-nexara-led"]);

export type Foto = { src: string; srcSet?: string; sizes?: string };

/** De estas fotos en webp también hay un JPG de 1600 para las vistas previas que no leen webp. */
const CON_JPG = new Set(["muro-video-ancho"]);

/** Versión para Open Graph y datos estructurados: JPG original o, en las fotos que solo existen en webp, la de 1200. */
export function fotoOg(nombre: string): string {
  return PARES.has(nombre) && !CON_JPG.has(nombre) ? `/fotos/${nombre}-1200.webp` : `/fotos/${nombre}.jpg`;
}

/** `src` + `srcSet` + `sizes` de una foto de public/fotos (por su nombre sin extensión). */
export function foto(nombre: string, sizes = "(max-width: 734px) 100vw, 50vw"): Foto {
  if (PARES.has(nombre)) {
    return {
      src: `/fotos/${nombre}-1200.webp`,
      srcSet: `${CON_640.has(nombre) ? `/fotos/${nombre}-640.webp 640w, ` : ""}/fotos/${nombre}-1200.webp 1200w, /fotos/${nombre}-1920.webp 1920w`,
      sizes,
    };
  }
  const original = ORIGINAL[nombre];
  if (!original) return { src: `/fotos/${nombre}.jpg`, sizes };
  const variantes = ANCHOS.map((w) => ({ archivo: w, real: Math.min(w, original) })).filter(
    (v, i, todas) => todas.findIndex((o) => o.real === v.real) === i,
  );
  return {
    src: `/fotos/v/${nombre}-${variantes[Math.min(1, variantes.length - 1)].archivo}.webp`,
    srcSet: variantes.map((v) => `/fotos/v/${nombre}-${v.archivo}.webp ${v.real}w`).join(", "),
    sizes,
  };
}
