/**
 * Ícono de un canal del chat (Adam, 18-12-2026: «que la IA, cuando se cree un grupo, le genere un ícono o algo
 * relacionado con los nombres»). La IA elige un emoji y un color de una paleta cerrada; si la IA no está o falla,
 * se elige por palabras del nombre. La foto que suba alguien gana sobre el ícono.
 *
 * Adam, 20-12-2026: «general y anuncios tienen el mismo ícono, todos deben tener distinto ícono, la IA no debe
 * repetir, debe ser más personalizadora». Dos canales activos de la misma empresa no comparten ícono: a la IA se le
 * dice cuáles ya están en uso, el servidor descarta lo que repita, y el respaldo sin IA recorre alternativas.
 */

/** Colores de fondo que las apps y la web saben pintar (claro y oscuro). */
export const COLORES_ICONO = ['azul', 'verde', 'ambar', 'rojo', 'morado', 'teal', 'rosa', 'gris'] as const;
export type ColorIcono = (typeof COLORES_ICONO)[number];

export type IconoCanal = { icono: string; color: ColorIcono };

/** Un ícono que otro canal ya usa. Basta el emoji; con el color se evita repetir también el par si hay que repetir. */
export type IconoEnUso = string | { icono: string; color?: string | null };

/**
 * Cada tema trae varias alternativas, de la más a la menos obvia: si la primera ya la usa otro canal, se toma la
 * siguiente libre. Una palabra puede caer en varias filas; se recorren todas en orden.
 */
const POR_PALABRA: Array<[RegExp, readonly string[], ColorIcono]> = [
  [/gasto|caja|viatic|pago|dinero|factur|cobr|conta|finanz/, ['💰', '🧾', '💳', '🪙'], 'verde'],
  [/camar|cctv|video|monitor/, ['📹', '🎥', '📷', '👁️'], 'azul'],
  [/obra|instala|proyect|construc/, ['🏗️', '🧱', '👷', '🪜'], 'ambar'],
  [/servic|soporte|ticket|manten/, ['🛠️', '🔧', '🧰', '🔩'], 'teal'],
  [/venta|comercial|cotiza|client/, ['🤝', '📈', '🏷️', '💼'], 'morado'],
  [/vehic|auto|traslad|ruta|gasolin/, ['🚚', '🚗', '🛻', '⛽'], 'ambar'],
  [/almac|inventar|material|compra/, ['📦', '🗃️', '🏭', '🛒'], 'gris'],
  [/recursos humanos|\brh\b|personal|nomina|asistencia/, ['👥', '🪪', '🙋', '📋'], 'rosa'],
  [/direcc|jefes|gerenc|mando/, ['🧭', '🎯', '🏛️', '🎖️'], 'azul'],
  [/red|internet|wifi|sistema|ti\b/, ['🌐', '📡', '🛜', '🔌'], 'teal'],
  [/general|todos|equipo|nexara/, ['💬', '🏠', '🧩', '🗨️'], 'azul'],
  [/aviso|anuncio|noticia/, ['📣', '📌', '🗞️', '📢'], 'rojo'],
];

/**
 * Último recurso cuando el nombre no dice nada (o sus alternativas ya están usadas): objetos concretos, sin caras,
 * banderas, armas ni símbolos religiosos. Se recorre desde un punto que depende del nombre, para que dos canales
 * distintos no arranquen siempre en el mismo.
 */
export const BOLSA_DE_OBJETOS: readonly string[] = [
  '🔑', '🔒', '🧲', '💡', '🔦', '📎', '📐', '🧮', '🗂️', '📚', '🧪', '⚙️', '🧯', '🪛', '🔬', '🎒',
  '🧳', '⏱️', '📆', '🗺️', '🪴', '☕', '🛡️', '🔔', '🎓', '🏆', '🧵', '🛰️', '🔋', '🖨️', '🖥️', '⌨️',
  '📟', '🎧', '📬', '🗝️', '📊', '🚀', '⚓', '🪁', '🧭', '🔭', '🧰', '🪜', '📡', '📌', '🗃️', '📋',
  '🧱', '🏷️', '🔩', '🎯', '🪙', '🧾', '🛒', '🏭', '🏛️', '🔌', '🧩', '📷', '🎥', '🪪', '🔧', '🛻',
];

function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Lo que identifica a un ícono al compararlo: sin el selector de variación (U+FE0E/U+FE0F). «🛠️» y «🛠» son el mismo
 * dibujo; sin esto un canal con uno y otro con el otro «no se repetirían».
 */
export function claveDeIcono(icono: string): string {
  return String(icono ?? '').replace(/[\uFE0E\uFE0F]/g, '').trim();
}

function hashDe(texto: string): number {
  let h = 0;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

function ocupados(usados: Iterable<IconoEnUso>): { claves: Set<string>; coloresPorIcono: Map<string, Set<string>> } {
  const claves = new Set<string>();
  const coloresPorIcono = new Map<string, Set<string>>();
  for (const u of usados) {
    const icono = typeof u === 'string' ? u : u?.icono;
    const clave = claveDeIcono(icono ?? '');
    if (!clave) continue;
    claves.add(clave);
    const color = typeof u === 'string' ? null : u?.color;
    if (color) coloresPorIcono.set(clave, (coloresPorIcono.get(clave) ?? new Set<string>()).add(color));
  }
  return { claves, coloresPorIcono };
}

/** El primer color, a partir del preferido, que ningún canal usa ya con ese mismo ícono; si todos, el preferido. */
function colorDistinto(icono: string, preferido: ColorIcono, coloresPorIcono: Map<string, Set<string>>): ColorIcono {
  const ya = coloresPorIcono.get(claveDeIcono(icono)) ?? new Set<string>();
  const desde = COLORES_ICONO.indexOf(preferido);
  for (let k = 0; k < COLORES_ICONO.length; k++) {
    const c = COLORES_ICONO[(desde + k) % COLORES_ICONO.length]!;
    if (!ya.has(c)) return c;
  }
  return preferido;
}

/**
 * Sin IA: por palabras del nombre, tomando la primera alternativa que otro canal no use. Si el nombre no dice nada
 * (o todas sus alternativas están usadas) sigue la bolsa de objetos; si hasta eso se agotó, se repite el ícono, pero
 * con un color que ese ícono todavía no tenga.
 */
export function iconoPorPalabras(nombre: string, usados: Iterable<IconoEnUso> = []): IconoCanal {
  const n = sinAcentos(nombre ?? '');
  const { claves, coloresPorIcono } = ocupados(usados);
  const h = hashDe(n);

  const candidatos: Array<[string, ColorIcono]> = [];
  for (const [re, iconos, color] of POR_PALABRA) {
    if (re.test(n)) for (const i of iconos) candidatos.push([i, color]);
  }
  const libre = candidatos.find(([i]) => !claves.has(claveDeIcono(i)));
  if (libre) return { icono: libre[0], color: libre[1] };

  const colorDelNombre = COLORES_ICONO[h % COLORES_ICONO.length]!;
  for (let k = 0; k < BOLSA_DE_OBJETOS.length; k++) {
    const i = BOLSA_DE_OBJETOS[(h + k) % BOLSA_DE_OBJETOS.length]!;
    if (!claves.has(claveDeIcono(i))) return { icono: i, color: candidatos[0]?.[1] ?? colorDelNombre };
  }

  // Se agotaron todos: se repite, pero con un color distinto.
  const [icono, colorBase] = candidatos[0] ?? [BOLSA_DE_OBJETOS[h % BOLSA_DE_OBJETOS.length]!, colorDelNombre];
  return { icono, color: colorDistinto(icono, colorBase, coloresPorIcono) };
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

/**
 * El ícono definitivo: el de la IA si es válido y NINGÚN otro canal lo usa (se compara sin el selector de variación);
 * si repite o no sirve, el respaldo por palabras, que tampoco repite.
 */
export function iconoSinRepetir(datosIA: unknown, nombre: string, usados: Iterable<IconoEnUso> = []): IconoCanal {
  const lista = [...usados];
  const v = iconoValido(datosIA);
  if (v && !ocupados(lista).claves.has(claveDeIcono(v.icono))) return v;
  return iconoPorPalabras(nombre, lista);
}

export const SISTEMA_ICONO = [
  'Eres el diseñador del chat interno de NEXARA, una empresa mexicana de CCTV, redes y control de acceso. ' +
    'Te dan el nombre y la descripción de un canal o grupo, y la lista de los íconos que YA usan los demás canales. ' +
    'Eliges UN emoji que represente a simple vista el tema ESPECÍFICO de este canal y un color de fondo de esta lista: ' +
    COLORES_ICONO.join(', ') +
    '. Reglas: ' +
    '(1) Nunca uno de los íconos ya usados, ni una variante del mismo dibujo: cada canal tiene el suyo. ' +
    '(2) Personaliza: lee el nombre y la descripción y escoge un objeto concreto de ESE tema; evita lo genérico ' +
    '(💬, 📣, 📢, ⭐, 👍) salvo que no haya nada más específico y no esté usado. ' +
    '(3) Prefiere objetos concretos (💰 gastos, 📹 cámaras, 🚚 vehículos, 📌 avisos fijos, 🏠 lo general) a caritas. ' +
    '(4) Nada de banderas, caras de enojo, armas ni símbolos religiosos.',
];

/** La parte variable de la petición a la IA (va después de lo estable, para no romper el caché del sistema). */
export function usuarioDeIcono(nombre: string, descripcion: string | null, usados: Iterable<IconoEnUso> = []): string {
  const unicos = [...new Set([...usados].map((u) => (typeof u === 'string' ? u : u?.icono)).filter((i): i is string => !!i))];
  return (
    `Nombre: ${nombre}\nDescripción: ${descripcion ?? '—'}\n` +
    `Íconos ya usados por otros canales (no repitas ninguno): ${unicos.length ? unicos.join(' ') : 'ninguno todavía'}`
  );
}

export const ESQUEMA_ICONO = {
  type: 'object',
  properties: {
    icono: { type: 'string', description: 'Un solo emoji, distinto de los ya usados' },
    color: { type: 'string', enum: [...COLORES_ICONO] },
  },
  required: ['icono', 'color'],
  additionalProperties: false,
};
