import type { PublicIconName } from "@/app/components/PublicIcon";
import { FOTO_REAL as F, type FotoReal } from "./evidencia";

/**
 * Lo que se ve en cada guía del blog además de su texto (lib/guias.ts): la foto de portada, el ícono de cada capítulo,
 * las fotos que van dentro de la lectura, la obra real que la acompaña y las fotos del siguiente paso y del cierre.
 * Todo es trabajo real de NEXARA, y ninguna foto sale dos veces en la misma guía, contando las tarjetas de «Más guías»
 * (lo comprueba guias-visual.spec.ts).
 */
export type FotoGuia = { nombre: string; w: number; h: number; alt: string; pos?: string };

export type FiguraGuia = {
  /** Capítulo (desde 1) que la lleva al final. */
  capitulo: number;
  /** Una foto, o dos lado a lado. */
  fotos: FotoGuia[];
  pie: string;
  /** En pantallas anchas se sale de la columna de lectura hacia la derecha. Solo con fotos de 1920 px o en pareja. */
  ancha?: boolean;
};

export type VisualGuia = {
  /** `corrido` recorre la foto a la derecha: el título no tapa a la gente. */
  portada: { posicion?: string; corrido?: boolean };
  /** Un ícono por capítulo, en orden. */
  iconos: PublicIconName[];
  figuras: FiguraGuia[];
  /** Obra de Proyectos (id de obras.ts) que muestra la guía puesta en práctica… */
  obra?: string;
  /** …o, donde ninguna obra la cuenta, cinco fotos del equipo trabajando. */
  equipo?: FotoReal[];
  /** Foto del bloque «Siguiente paso» y servicio cuyos entregables enlista (las guías sin simulador). */
  paso?: { servicio: string; nombre: string; alt: string; pos?: string };
  /** Foto de fondo del cierre. */
  cierre: string;
};

/** Recuadros (ancho × alto, en px) en que sale cada tipo de figura en su tamaño mayor; los usan los `sizes` y la prueba. */
export const CAJA_FIGURA = { columna: { w: 720, h: 480 }, ancha: { w: 1034, h: 517 }, par: { w: 511, h: 511 } } as const;

const sinPie = ({ nombre, w, h, alt, pos }: FotoReal): FotoGuia => ({ nombre, w, h, alt, pos });

const TORNIQUETES: FotoGuia = { nombre: "control-acceso-torniquetes", w: 1600, h: 1066, alt: "Torniquetes con terminal de reconocimiento en un acceso peatonal" };
const SALA: FotoGuia = { nombre: "sala-monitoreo-videowall-nexara", w: 1920, h: 1080, alt: "Sala de monitoreo con muro de video y puestos de trabajo" };
const RACK: FotoGuia = { ...sinPie(F.rack), pos: "center 42%" };
const GUANTES: FotoReal = { nombre: "cableado-interno-pc-guantes-taller", w: 1920, h: 1280, alt: "Manos con guantes ordenando el cableado interno de un equipo", pie: "Cableado interno", lugar: "Taller" };

const POR_GUIA: Record<string, VisualGuia> = {
  "como-elegir-videovigilancia-empresa": {
    portada: { posicion: "center 40%" },
    iconos: ["target", "clock", "lock", "refresh"],
    figuras: [
      { capitulo: 1, fotos: [TORNIQUETES], pie: "En un acceso, la cámara tiene una tarea: reconocer a quien entra." },
      { capitulo: 4, fotos: [SALA], pie: "Una sala de monitoreo: el mantenimiento cuida que cada cámara se siga viendo y grabando.", ancha: true },
    ],
    obra: "cuautitlan",
    cierre: "rack-nexara-led",
  },
  "wifi-empresarial-horas-pico": {
    portada: { posicion: "center 45%" },
    iconos: ["wifi", "users", "network", "layers"],
    figuras: [
      { capitulo: 2, fotos: [sinPie(F.altura), sinPie(F.mastil)], pie: "Cada equipo va donde el diseño lo pide: una instalación en altura y un mástil con antenas de enlace.", ancha: true },
      { capitulo: 3, fotos: [RACK], pie: "En el rack se decide qué equipo entra a qué red." },
    ],
    obra: "tlaxcala",
    paso: { servicio: "redes-y-conectividad", nombre: F.camioneta.nombre, alt: F.camioneta.alt },
    cierre: "equipo-tecnico-nexara-uniforme",
  },
  "que-debe-incluir-memoria-tecnica": {
    portada: { posicion: "center 20%", corrido: true },
    iconos: ["search", "clipboard", "lock", "refresh"],
    figuras: [{ capitulo: 1, fotos: [RACK], pie: "Con la memoria técnica, nadie abre el rack para adivinar." }],
    obra: "cdmx-site",
    paso: { servicio: "infraestructura-ti", nombre: F.equipo.nombre, alt: F.equipo.alt, pos: "center 30%" },
    cierre: "sala-monitoreo-videowall-nexara",
  },
  "soporte-ti-con-sla-que-pedir": {
    portada: { posicion: "center 30%", corrido: true },
    iconos: ["clock", "headset", "fileCheck", "clipboard"],
    figuras: [{ capitulo: 2, fotos: [sinPie(F.camioneta)], pie: "La visita en sitio: cuándo procede, en qué horario y con qué costo, por escrito.", ancha: true }],
    equipo: [F.equipo, F.taller, F.chasis, GUANTES, F.site],
    paso: { servicio: "soporte-ti-pyme", nombre: F.colabora.nombre, alt: F.colabora.alt, pos: "center 32%" },
    cierre: "rack-nexara-led",
  },
};

const SIN_VISUAL: VisualGuia = { portada: {}, iconos: [], figuras: [], cierre: "campo-enlace-antena-ciudad" };

export function visualGuia(slug: string): VisualGuia {
  return POR_GUIA[slug] ?? SIN_VISUAL;
}

/** El ícono del capítulo `n` (desde 0); si la guía trae más capítulos que íconos, repite el último. */
export function iconoCapitulo(slug: string, n: number): PublicIconName {
  const iconos = visualGuia(slug).iconos;
  return iconos[Math.min(n, iconos.length - 1)] ?? "check";
}
