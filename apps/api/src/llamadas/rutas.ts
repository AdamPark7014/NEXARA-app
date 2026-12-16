/**
 * Quién recibe cada llamada de un cliente (Adam, 16-12-2026): «las llamadas de soporte caigan a Carolina, a
 * Alejandro; el tema de clientes a Mónica o Daniela o David…; y los clientes pesados que ya traemos, directo a
 * Christian». Antonio (encargado de soporte) va después de Carolina y Alejandro.
 *
 * Cada carril es una lista de tandas: los de una tanda suenan juntos; si nadie contesta en `timbreSeg`, suena la
 * siguiente. Sin nadie disponible, la llamada queda como recado con ticket. Se cambia en Parámetros › Llamadas.
 * Puro: sin Nest ni Prisma.
 */

export const CARRILES = ['SOPORTE', 'COMERCIAL', 'DIRECCION'] as const;
export type Carril = (typeof CARRILES)[number];

export const ETIQUETA_CARRIL: Record<Carril, string> = {
  SOPORTE: 'Soporte',
  COMERCIAL: 'Clientes y cotizaciones',
  DIRECCION: 'Dirección',
};

/** Una tanda: personas que suenan a la vez. En la configuración por omisión van por nombre (aún sin id). */
export type Tanda = { userIds: number[]; nombres?: string[] };

export type ConfigLlamadas = {
  /** El módulo entero. Apagado: nadie ve el botón de llamar. */
  activo: boolean;
  /** La IA contesta a los clientes del portal. Apagada: el cliente elige el área con botones. */
  iaRecepcion: boolean;
  /** Grabar para la minuta (se avisa a todos al entrar). */
  minuta: boolean;
  /** Links para invitados de fuera en las reuniones con videollamada. */
  invitadosPorLink: boolean;
  /** Segundos que suena cada tanda antes de pasar a la siguiente. */
  timbreSeg: number;
  carriles: Record<Carril, Tanda[]>;
};

export const CLAVE_CONFIG = 'llamadas.config';

/** Lo que Adam dictó. Los nombres se buscan en la base la primera vez; luego se guardan los ids. */
export const CONFIG_POR_OMISION: ConfigLlamadas = {
  activo: false,
  iaRecepcion: true,
  minuta: true,
  invitadosPorLink: true,
  timbreSeg: 20,
  carriles: {
    SOPORTE: [
      { userIds: [], nombres: ['Carolina Juárez', 'Alejandro González'] },
      { userIds: [], nombres: ['José Antonio Ramírez'] },
    ],
    COMERCIAL: [
      { userIds: [], nombres: ['Daniela Galindo', 'Mónica García'] },
      { userIds: [], nombres: ['David Morales'] },
    ],
    DIRECCION: [{ userIds: [], nombres: ['Christian Del Pozo'] }],
  },
};

const TIMBRE_MIN = 10;
const TIMBRE_MAX = 60;
const MAX_TANDAS = 4;
const MAX_POR_TANDA = 6;

function ids(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out: number[] = [];
  for (const x of v) {
    const n = Number(x);
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
  }
  return out.slice(0, MAX_POR_TANDA);
}

/** Lo guardado (o lo que manda la pantalla) se limpia aquí: lo que falte o no sirva toma el valor por omisión. */
export function configDesde(crudo: unknown): ConfigLlamadas {
  const c = (crudo && typeof crudo === 'object' ? crudo : {}) as Record<string, unknown>;
  const bool = (k: keyof ConfigLlamadas) =>
    typeof c[k] === 'boolean' ? (c[k] as boolean) : (CONFIG_POR_OMISION[k] as boolean);
  const timbre = Number(c.timbreSeg);
  const carrilesCrudos = (c.carriles && typeof c.carriles === 'object' ? c.carriles : {}) as Record<string, unknown>;
  const carriles = {} as Record<Carril, Tanda[]>;
  for (const carril of CARRILES) {
    const lista = carrilesCrudos[carril];
    if (!Array.isArray(lista)) {
      carriles[carril] = CONFIG_POR_OMISION.carriles[carril].map((t) => ({ ...t }));
      continue;
    }
    carriles[carril] = lista
      .slice(0, MAX_TANDAS)
      .map((t) => ({ userIds: ids((t as Tanda)?.userIds) }))
      .filter((t) => t.userIds.length > 0);
  }
  return {
    activo: bool('activo'),
    iaRecepcion: bool('iaRecepcion'),
    minuta: bool('minuta'),
    invitadosPorLink: bool('invitadosPorLink'),
    timbreSeg: Number.isFinite(timbre) ? Math.min(TIMBRE_MAX, Math.max(TIMBRE_MIN, Math.round(timbre))) : CONFIG_POR_OMISION.timbreSeg,
    carriles,
  };
}

/** Quita acentos y mayúsculas para comparar nombres. */
export function normalizarNombre(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Busca a una persona por nombre entre las activas: todas las palabras del nombre buscado tienen que estar en su
 * nombre completo. Si hay más de una, no adivina.
 */
export function buscarPorNombre(nombre: string, personas: ReadonlyArray<{ id: number; nombre: string }>): number | null {
  const palabras = normalizarNombre(nombre).split(' ').filter(Boolean);
  if (!palabras.length) return null;
  const hallados = personas.filter((p) => {
    const completo = ` ${normalizarNombre(p.nombre)} `;
    return palabras.every((w) => completo.includes(` ${w} `));
  });
  return hallados.length === 1 ? hallados[0].id : null;
}

/** Pone ids a las tandas que vienen por nombre. Las tandas que se quedan vacías se quitan. */
export function resolverNombres(
  config: ConfigLlamadas,
  personas: ReadonlyArray<{ id: number; nombre: string }>,
): ConfigLlamadas {
  const carriles = {} as Record<Carril, Tanda[]>;
  for (const carril of CARRILES) {
    carriles[carril] = config.carriles[carril]
      .map((t) => {
        const extra = (t.nombres ?? []).map((n) => buscarPorNombre(n, personas)).filter((x): x is number => x != null);
        return { userIds: [...new Set([...t.userIds, ...extra])] };
      })
      .filter((t) => t.userIds.length > 0);
  }
  return { ...config, carriles };
}

/**
 * Las tandas que suenan, en orden, sin repetir a nadie y sin quien ya está ocupado o fuera. `excluir` son los que
 * ya sonaron o rechazaron. Una tanda sin nadie disponible se salta.
 */
export function tandasDisponibles(
  tandas: ReadonlyArray<Tanda>,
  disponibles: ReadonlySet<number>,
  excluir: ReadonlySet<number> = new Set(),
): number[][] {
  const vistos = new Set<number>();
  const out: number[][] = [];
  for (const t of tandas) {
    const quienes = t.userIds.filter((id) => !vistos.has(id) && !excluir.has(id) && disponibles.has(id));
    t.userIds.forEach((id) => vistos.add(id));
    if (quienes.length) out.push(quienes);
  }
  return out;
}
