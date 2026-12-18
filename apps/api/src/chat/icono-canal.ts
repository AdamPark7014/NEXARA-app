/**
 * Ícono de un canal del chat (Adam, 18-12-2026: «que la IA, cuando se cree un grupo, le genere un ícono o algo
 * relacionado con los nombres»). La IA elige un emoji y un color de una paleta cerrada; si la IA no está o falla,
 * se elige por palabras del nombre. La foto que suba alguien gana sobre el ícono.
 */

/** Colores de fondo que las apps y la web saben pintar (claro y oscuro). */
export const COLORES_ICONO = ['azul', 'verde', 'ambar', 'rojo', 'morado', 'teal', 'rosa', 'gris'] as const;
export type ColorIcono = (typeof COLORES_ICONO)[number];

export type IconoCanal = { icono: string; color: ColorIcono };

const POR_PALABRA: Array<[RegExp, string, ColorIcono]> = [
  [/gasto|caja|viatic|pago|dinero|factur|cobr|conta|finanz/, '💰', 'verde'],
  [/camar|cctv|video|monitor/, '📹', 'azul'],
  [/obra|instala|proyect|construc/, '🏗️', 'ambar'],
  [/servic|soporte|ticket|manten/, '🛠️', 'teal'],
  [/venta|comercial|cotiza|client/, '🤝', 'morado'],
  [/vehic|auto|traslad|ruta|gasolin/, '🚚', 'ambar'],
  [/almac|inventar|material|compra/, '📦', 'gris'],
  [/recursos humanos|\brh\b|personal|nomina|asistencia/, '👥', 'rosa'],
  [/direcc|jefes|gerenc|mando/, '🧭', 'azul'],
  [/red|internet|wifi|sistema|ti\b/, '🌐', 'teal'],
  [/general|todos|equipo|nexara/, '💬', 'azul'],
  [/aviso|anuncio|noticia/, '📣', 'rojo'],
];

function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Sin IA: por palabras del nombre y, si nada coincide, un color fijo por nombre con 💬. */
export function iconoPorPalabras(nombre: string): IconoCanal {
  const n = sinAcentos(nombre ?? '');
  for (const [re, icono, color] of POR_PALABRA) if (re.test(n)) return { icono, color };
  let h = 0;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { icono: '💬', color: COLORES_ICONO[h % COLORES_ICONO.length] };
}

/** Lo que diga la IA solo vale si es un emoji corto y un color de la paleta. */
export function iconoValido(v: unknown): IconoCanal | null {
  const o = v as { icono?: unknown; color?: unknown } | null;
  if (!o || typeof o.icono !== 'string' || typeof o.color !== 'string') return null;
  const icono = o.icono.trim();
  if (!icono || icono.length > 16 || /[a-z0-9]/i.test(icono)) return null;
  if (!(COLORES_ICONO as readonly string[]).includes(o.color)) return null;
  return { icono, color: o.color as ColorIcono };
}

export const SISTEMA_ICONO = [
  'Eres el diseñador del chat interno de NEXARA, una empresa mexicana de CCTV, redes y control de acceso. ' +
    'Te dan el nombre y la descripción de un canal o grupo y eliges UN emoji que lo represente a simple vista ' +
    '(nada de banderas, caras de enojo, armas ni símbolos religiosos) y un color de fondo de esta lista: ' +
    COLORES_ICONO.join(', ') +
    '. Prefiere objetos concretos del tema (💰 gastos, 📹 cámaras, 🚚 vehículos) a caritas.',
];

export const ESQUEMA_ICONO = {
  type: 'object',
  properties: {
    icono: { type: 'string', description: 'Un solo emoji' },
    color: { type: 'string', enum: [...COLORES_ICONO] },
  },
  required: ['icono', 'color'],
  additionalProperties: false,
};
