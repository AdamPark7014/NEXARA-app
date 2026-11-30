/**
 * Reglas nuevas en modo aprendizaje.
 *
 * Toda regla nueva que cambia lo que le pasa a la gente (rechazar algo, responder «ya estaba guardado», mandar un
 * aviso) nace en APRENDIZAJE: no hace nada, solo cuenta cuántas veces habría actuado. Con esas cifras Adam decide si
 * pasa a ACTIVA. El candado «sin entrada no se trabaja» rechazó 44 veces el primer día a 3 personas: con esto se
 * habría sabido antes de encenderlo.
 *
 *   - `apagada`     : no hace nada y no cuenta.
 *   - `aprendizaje` : cuenta lo que habría hecho, no lo hace. Es como nacen todas.
 *   - `activa`      : lo hace y lo cuenta.
 *
 * Se cambia sin desplegar: `PUT /api/settings` con `{ key: 'reglas.<clave>.modo', value, category: 'reglas' }`.
 * `reglas.todas.apagadas = true` apaga todas de un golpe (botón rojo): cualquier valor no vacío que no sea claramente
 * falso (`false`, `0`, `no`, `off`) lo oprime, para que un error de dedo apague en vez de dejar todo encendido.
 * Nunca sube de nivel sola.
 *
 * Este archivo es puro.
 */

export type ModoRegla = 'apagada' | 'aprendizaje' | 'activa';

export const REGLAS = {
  idempotencia_evidencia: {
    defecto: 'aprendizaje',
    dias: 3,
    descripcion: 'El segundo envío idéntico de una evidencia responde «ya estaba guardada» en vez de un error.',
  },
  idempotencia_comida: {
    defecto: 'aprendizaje',
    dias: 3,
    descripcion: 'Repetir la salida o el regreso de comida devuelve el registro ya guardado.',
  },
  idempotencia_checada: {
    defecto: 'aprendizaje',
    dias: 7,
    descripcion: 'El segundo toque de entrada o salida devuelve la checada ya guardada, sin recalcular minutos.',
  },
  edicion_simultanea: {
    defecto: 'aprendizaje',
    dias: 7,
    descripcion: 'Si alguien más cambió el registro mientras lo editabas, se avisa en vez de pisar su cambio.',
  },
  recordatorio_cierre: {
    defecto: 'aprendizaje',
    dias: 5,
    descripcion: 'Aviso único antes de la salida: «esto quedará No cumplida».',
  },
  folios_contador_actividad: {
    defecto: 'aprendizaje',
    dias: 7,
    descripcion: 'El folio AN de la actividad sale de un contador atómico en vez de «el mayor + 1»: dos altas a la vez ya no chocan.',
  },
} as const satisfies Record<string, { defecto: ModoRegla; dias: number; descripcion: string }>;

export type ClaveRegla = keyof typeof REGLAS;

export const CLAVES_REGLA = Object.keys(REGLAS) as ClaveRegla[];
export const CLAVE_TODAS_APAGADAS = 'reglas.todas.apagadas';
export const claveModo = (clave: ClaveRegla): string => `reglas.${clave}.modo`;
export const claveDias = (clave: ClaveRegla): string => `reglas.${clave}.dias`;
export const claveDesde = (clave: ClaveRegla): string => `reglas.${clave}.desde`;

const limpio = (valor: unknown): string =>
  typeof valor === 'string' ? valor.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : '';

/** El texto guardado → modo. Lo que no se entiende es `null` (decide el valor de fábrica, NUNCA `activa` por accidente). */
export function interpretarModoRegla(valor: unknown): ModoRegla | null {
  const v = limpio(valor);
  if (v === 'activa' || v === 'activo') return 'activa';
  if (v === 'aprendizaje' || v === 'observar') return 'aprendizaje';
  if (v === 'apagada' || v === 'apagado' || v === 'off') return 'apagada';
  return null;
}

/** Lo que dice «no» sin dudas. Todo lo demás, si no está vacío, cuenta como «sí» (ver `esVerdadero`). */
const CLARAMENTE_FALSO = new Set(['false', '0', 'no', 'n', 'off', 'falso', 'desactivado', 'inactivo']);

/**
 * ¿Está oprimido el botón rojo? Falla hacia APAGAR: un texto no vacío que no sea claramente falso (`activo`,
 * `encendido`, `yes`, `y`, `apagadas`, `verdadero`, un error de dedo…) cuenta como oprimido. Apagar de más es seguro
 * (las reglas nuevas solo dejan de actuar); no apagar con el botón oprimido no lo es. Sin valor (fila ausente) no.
 */
export function esVerdadero(valor: unknown): boolean {
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return valor !== 0;
  const texto = limpio(valor);
  return texto !== '' && !CLARAMENTE_FALSO.has(texto);
}

/** El modo que rige: el botón rojo gana a todo; un valor ilegible deja el de fábrica. */
export function modoEfectivo(clave: ClaveRegla, guardado: unknown, todasApagadas: unknown): ModoRegla {
  if (esVerdadero(todasApagadas)) return 'apagada';
  return interpretarModoRegla(guardado) ?? REGLAS[clave].defecto;
}

/** Días de aprendizaje: lo guardado si es un entero de 1 a 90; si no, lo de fábrica. */
export function diasDeAprendizaje(clave: ClaveRegla, guardado: unknown): number {
  const n = Number(typeof guardado === 'string' ? guardado.trim() : guardado);
  return Number.isInteger(n) && n >= 1 && n <= 90 ? n : REGLAS[clave].dias;
}

/** ¿Ya pasaron los días de aprendizaje? `desde` y `hoy` son `AAAA-MM-DD`. Sin `desde` válido, no. */
export function ventanaVencida(desde: unknown, dias: number, hoy: string): boolean {
  if (typeof desde !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(desde.trim())) return false;
  const inicio = Date.parse(`${desde.trim()}T00:00:00Z`);
  const ahora = Date.parse(`${hoy}T00:00:00Z`);
  if (!Number.isFinite(inicio) || !Number.isFinite(ahora)) return false;
  return ahora - inicio >= dias * 86_400_000;
}

export type Conteo = { evaluadas: number; choques: number; aplicadas: number };

/**
 * Qué hace la regla con un intento y cómo se cuenta. `chocaria` = «aquí la regla habría hecho algo».
 * Devuelve el conteo nuevo (no muta el recibido).
 */
export function decidirRegla(modo: ModoRegla, chocaria: boolean, conteo: Conteo): { aplicar: boolean; conteo: Conteo } {
  if (modo === 'apagada') return { aplicar: false, conteo };
  const siguiente = { ...conteo, evaluadas: conteo.evaluadas + 1, choques: conteo.choques + (chocaria ? 1 : 0) };
  if (modo === 'activa' && chocaria) return { aplicar: true, conteo: { ...siguiente, aplicadas: siguiente.aplicadas + 1 } };
  return { aplicar: false, conteo: siguiente };
}
