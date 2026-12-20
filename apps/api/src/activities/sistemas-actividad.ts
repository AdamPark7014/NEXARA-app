/**
 * «Sistema» de una actividad (Adam, 20-12-2026: «en proyecto faltan otras cosas… instalación de cámaras… muchos sub
 * apartados necesitan el campo otro y debes de poder especificar por escrito otro tipo»): sobre qué sistema se
 * trabaja. Lista fija de los que vende y mantiene Nexara, más «Otro: <texto>» con el texto libre.
 *
 * Archivo hoja (sin Nest ni Prisma): lo comparten el catálogo, el alta de actividades y los formatos.
 * El valor viaja y se guarda en `Activity.sistema` (VarChar 80); el catálogo lo sirve `GET activities/tipos`.
 */

export const SISTEMAS = [
  'Cámaras (CCTV)',
  'Control de acceso',
  'Red y cableado',
  'Alarma e intrusión',
  'Detección de incendio',
  'Videoportero e interfon',
  'Audio y voceo',
  'Energía y UPS',
] as const;

export type SistemaCatalogo = (typeof SISTEMAS)[number];

export const SISTEMA_OTRO_PREFIJO = 'Otro: ';
/** Lo que se escribe después de «Otro:». */
export const SISTEMA_OTRO_MIN = 3;
export const SISTEMA_OTRO_MAX = 60;

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');

const POR_NORMA = new Map<string, SistemaCatalogo>(SISTEMAS.map((s) => [plano(s), s]));

/** Cómo se dice sin paréntesis: «Cámaras» o «CCTV» también son el sistema de cámaras. */
const SINONIMOS: Array<[RegExp, SistemaCatalogo]> = [
  [/^(camaras?|cctv|videovigilancia|video vigilancia)$/, 'Cámaras (CCTV)'],
  [/^(acceso|accesos|control de accesos?)$/, 'Control de acceso'],
  [/^(red|redes|cableado|cableado estructurado|red y cableado estructurado)$/, 'Red y cableado'],
  [/^(alarma|alarmas|intrusion|alarma e intrusion)$/, 'Alarma e intrusión'],
  [/^(incendio|contra incendio|deteccion de incendios?)$/, 'Detección de incendio'],
  [/^(videoportero|interfon|videoportero e interfon)$/, 'Videoportero e interfon'],
  [/^(audio|voceo|audio y voceo)$/, 'Audio y voceo'],
  [/^(energia|ups|no break|energia y no break)$/, 'Energía y UPS'],
];

export type SistemaLeido = { ok: true; valor: string | null } | { ok: false; error: string };

/** `Otro: texto` con el texto limpio, o null si no hay texto. */
function textoDeOtro(valor: string): string | null {
  const m = /^otro\s*:\s*(.*)$/i.exec(valor.trim());
  return m ? m[1].trim().replace(/\s+/g, ' ') : null;
}

/** `null` si vale; mensaje en palabras sencillas si no (3 a 60 caracteres). */
export function validarNombreOtroSistema(nombre: string): string | null {
  const t = nombre.trim();
  if (t.length < SISTEMA_OTRO_MIN) return 'Escribe al menos 3 caracteres del sistema';
  if (t.length > SISTEMA_OTRO_MAX) return 'El sistema no puede pasar de 60 caracteres';
  return null;
}

/** «Otro» o «Otro…» a secas, como se llama la opción de la lista. */
function soloOtro(valor: string): boolean {
  return plano(valor).replace(/[….]+$/, '').trim() === 'otro';
}

/** ¿Es «Otro», «Otro…» u «Otro: …»? */
export function esOtroSistema(valor: string | null | undefined): boolean {
  const n = plano(valor ?? '');
  return soloOtro(n) || n.startsWith('otro:');
}

/**
 * El sistema tal como se guarda. Vacío → null (no lo pide o no se dijo). Uno del catálogo (sin importar acentos,
 * mayúsculas ni cómo se abrevie) → su nombre oficial. «Otro: texto» → «Otro: texto» (3 a 60 caracteres). Un texto
 * que no es del catálogo y no trae «Otro:» se guarda como «Otro: texto», para que una app que escribe a mano no se
 * rompa. «Otro» a secas pide el texto.
 */
export function leerSistema(valor: unknown): SistemaLeido {
  if (valor == null) return { ok: true, valor: null };
  if (typeof valor !== 'string') return { ok: false, error: 'El sistema debe ser texto' };
  const crudo = valor.trim();
  if (!crudo) return { ok: true, valor: null };

  const otro = textoDeOtro(crudo);
  // «Otro» o «Otro…» (la opción de la lista) sin texto: falta decir cuál.
  if (otro === '' || soloOtro(crudo)) return { ok: false, error: 'Escribe qué sistema es (Otro…)' };
  const texto = otro ?? crudo;

  const n = plano(texto);
  const oficial = POR_NORMA.get(n) ?? SINONIMOS.find(([re]) => re.test(n))?.[1];
  if (oficial) return { ok: true, valor: oficial };

  const limpio = texto.replace(/\s+/g, ' ').trim();
  const error = validarNombreOtroSistema(limpio);
  if (error) return { ok: false, error };
  return { ok: true, valor: `${SISTEMA_OTRO_PREFIJO}${limpio}` };
}

/** El texto libre sin «Otro:» (para mostrarlo); vacío si es del catálogo. */
export function nombreOtroSistema(valor: string | null | undefined): string {
  return textoDeOtro(valor ?? '') ?? '';
}

/** Lo que se lee en pantalla: «Otro: Cercas eléctricas» → «Cercas eléctricas». */
export function sistemaVisible(valor: string | null | undefined): string {
  const t = (valor ?? '').trim();
  if (!t) return '';
  return nombreOtroSistema(t) || t;
}

/** Cómo se escribe «Otro» (`sistemaOtro` en `GET activities/tipos`): la app arma `prefijo + texto` y valida min/max. */
export const SISTEMA_OTRO_CATALOGO = {
  prefijo: SISTEMA_OTRO_PREFIJO,
  etiqueta: 'Otro…',
  min: SISTEMA_OTRO_MIN,
  max: SISTEMA_OTRO_MAX,
} as const;
