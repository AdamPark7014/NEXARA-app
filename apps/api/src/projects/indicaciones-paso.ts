/**
 * Cada paso del proyecto se trabaja como una actividad: se asigna gente y se le dice qué documentar (Adam, 18-12-2026:
 * «en un proyecto el paso de levantamiento es como una actividad donde asignas a levantamiento del proyecto gente y
 * deben documentar lo que les indiques, y debes poder hacerlo con IA»). Aquí vive qué se pide por paso: la lista base
 * (sin IA) y el prompt con el que Haiku la adapta al proyecto.
 */

export const PASOS_CON_ACTIVIDAD = ['levantamiento', 'planos', 'cronologia', 'cierre'] as const;
export type PasoConActividad = (typeof PASOS_CON_ACTIVIDAD)[number];

const NOMBRE_PASO: Record<PasoConActividad, string> = {
  levantamiento: 'Levantamiento',
  planos: 'Planos',
  cronologia: 'Instalación',
  cierre: 'Cierre y entrega',
};

/** Lo mínimo que se documenta en cada paso cuando la IA no está. */
const BASE: Record<PasoConActividad, string[]> = {
  levantamiento: [
    'Foto general del sitio y de cada punto donde va un equipo',
    'Medidas y distancia de cada punto al rack o al lugar del grabador',
    'Tipo de muro, techo y altura de montaje',
    'Tomas de corriente y red existente (foto del rack si hay)',
    'Croquis o plano a mano con los puntos marcados',
    'Nombre y teléfono del contacto en sitio, y horarios de acceso',
  ],
  planos: [
    'Plano con cada equipo y su número',
    'Rutas de cableado y canalización',
    'Ubicación del rack y de la alimentación',
    'Lista de materiales que salen del plano',
  ],
  cronologia: [
    'Foto antes y después de cada punto instalado',
    'Etiqueta de cada cable en los dos extremos',
    'Prueba de imagen o de enlace de cada equipo',
    'Material usado y lo que sobró',
  ],
  cierre: [
    'Foto final de cada equipo funcionando',
    'Usuarios y contraseñas entregados al cliente (sin escribirlos en fotos)',
    'Acta de entrega firmada por el cliente',
    'Capacitación dada y a quién',
  ],
};

export function esPasoConActividad(p: unknown): p is PasoConActividad {
  return typeof p === 'string' && (PASOS_CON_ACTIVIDAD as readonly string[]).includes(p);
}

export function tituloDePaso(paso: PasoConActividad, proyecto: string): string {
  return `${NOMBRE_PASO[paso]}: ${proyecto}`.slice(0, 200);
}

/** Lo que se pide sin IA, ya con el título que la cronología reconoce («Levantamiento: …»). */
export function indicacionesBase(paso: PasoConActividad, proyecto: string) {
  return { titulo: tituloDePaso(paso, proyecto), indicaciones: BASE[paso] };
}

/** El título debe decir el paso: así el flujo del proyecto lo cuenta (`esLevantamiento` mira el título). */
export function tituloConPaso(paso: PasoConActividad | undefined, titulo: string): string {
  const t = titulo.trim();
  if (!paso) return t;
  const nombre = NOMBRE_PASO[paso];
  return new RegExp(`\\b${nombre.split(' ')[0]}`, 'i').test(t) ? t : `${nombre}: ${t}`.slice(0, 200);
}

/** Indicaciones como texto para la actividad: una por renglón, con viñeta. */
export function indicacionesComoTexto(lista: string[]): string {
  return lista
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `• ${l}`)
    .join('\n');
}

export function indicacionesValidas(v: unknown): string[] | null {
  const o = v as { indicaciones?: unknown } | null;
  if (!o || !Array.isArray(o.indicaciones)) return null;
  const lista = o.indicaciones
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 10);
  return lista.length >= 2 ? lista : null;
}

export const SISTEMA_PASO = [
  'Eres el coordinador de proyectos de NEXARA (CCTV, control de acceso, redes y cableado estructurado en México). ' +
    'Te dan un proyecto y el paso que va a hacer un técnico en sitio. Escribe qué debe documentar en ese paso: ' +
    'entre 4 y 8 renglones cortos, concretos y verificables con foto o dato (nada de «revisar todo»), en español ' +
    'de México, sin numerar, sin pedir contraseñas en fotos. Usa lo que diga el proyecto (tipo, sitios, alcance).',
];

export const ESQUEMA_PASO = {
  type: 'object',
  properties: { indicaciones: { type: 'array', items: { type: 'string' } } },
  required: ['indicaciones'],
  additionalProperties: false,
};

export function pedidoDePaso(
  paso: PasoConActividad,
  p: { title: string; projectType?: string | null; scopeSummary?: string | null; description?: string | null; siteCount?: number | null; cliente?: string | null },
  nota?: string | null,
): string {
  return [
    `Paso: ${NOMBRE_PASO[paso]}`,
    `Proyecto: ${p.title}`,
    p.cliente ? `Cliente: ${p.cliente}` : null,
    p.projectType ? `Tipo: ${p.projectType}` : null,
    p.siteCount ? `Sitios: ${p.siteCount}` : null,
    p.scopeSummary ? `Alcance: ${p.scopeSummary.slice(0, 800)}` : null,
    p.description ? `Descripción: ${p.description.slice(0, 500)}` : null,
    nota ? `Lo que pide quien asigna: ${nota.slice(0, 500)}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}
