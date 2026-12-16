/**
 * Evidencia estándar por cantidades (Adam, 13-12-2026: «cada cámara tiene que tener sus fotos, pero no sé cómo
 * le haces para que cada cuánto de cableado… estandarizarlo a cómo funciona la empresa profesional»; lista de
 * verificación del 14-12, punto 3.8: «antes y después por cámara; cable y tubería por tramo de máximo 30 m;
 * también NVR y racks»).
 *
 * De las cantidades del día sale la lista de puntos a fotografiar, cada uno con su antes y su después. Son los
 * mismos «campos de evidencia» de siempre (`evidence-fields.helpers.ts`): la web los propone y las apps los
 * llenan sin cambiar nada. Módulo PURO.
 */
import { MAX_CAMPOS, type Momento } from './evidence-fields.helpers.js';

/** Largo máximo de un tramo de cable o tubería. Ajustable en Parámetros › Evidencias. */
export const TRAMO_MAX_FABRICA_M = 30;
export const TRAMO_MIN_M = 5;
export const TRAMO_TOPE_M = 100;

export type CantidadesEvidencia = {
  camaras?: number | null;
  cableM?: number | null;
  tuberiaM?: number | null;
  nvr?: number | null;
  racks?: number | null;
};

export type CampoEstandar = { nombre: string; momentos: Momento[]; notas: string | null };

const ANTES_Y_DESPUES: Momento[] = ['ANTES', 'DESPUES'];

/** Tope de piezas o metros que se aceptan: evita listas absurdas por un dedazo. */
const TOPE_CANTIDAD = 5000;

function entero(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, TOPE_CANTIDAD) : 0;
}

export function tramoMaxDesde(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= TRAMO_MIN_M && n <= TRAMO_TOPE_M ? n : TRAMO_MAX_FABRICA_M;
}

function piezas(nombre: string, cuantas: number, notas: string): CampoEstandar[] {
  return Array.from({ length: cuantas }, (_, i) => ({ nombre: `${nombre} ${i + 1}`, momentos: [...ANTES_Y_DESPUES], notas }));
}

function tramos(nombre: string, metros: number, tramoMaxM: number, notas: string): CampoEstandar[] {
  const salida: CampoEstandar[] = [];
  for (let desde = 0, i = 1; desde < metros; desde += tramoMaxM, i += 1) {
    const hasta = Math.min(desde + tramoMaxM, metros);
    salida.push({ nombre: `${nombre} · tramo ${i} (${desde} a ${hasta} m)`, momentos: [...ANTES_Y_DESPUES], notas });
  }
  return salida;
}

/**
 * Los puntos a fotografiar para esas cantidades, en el orden del trabajo: tubería, cable, cámaras, NVR y racks.
 * Si no caben en una actividad (tope de campos), se dice cuántos pide y cuántos caben; la lista sale recortada al
 * tope para poder verla, pero `cabe: false` y el aviso mandan dividir el trabajo en más actividades.
 */
export function camposEstandar(cantidades: CantidadesEvidencia, opciones: { tramoMaxM?: unknown } = {}) {
  const tramoMaxM = tramoMaxDesde(opciones.tramoMaxM ?? TRAMO_MAX_FABRICA_M);
  const todos: CampoEstandar[] = [
    ...tramos('Tubería', entero(cantidades?.tuberiaM), tramoMaxM, 'Antes: por dónde va a pasar. Después: el tramo ya colocado, de extremo a extremo.'),
    ...tramos('Cable', entero(cantidades?.cableM), tramoMaxM, 'Antes: el recorrido sin cable. Después: el tramo ya tendido, de extremo a extremo.'),
    ...piezas('Cámara', entero(cantidades?.camaras), 'Antes: el punto donde va. Después: la cámara ya colocada.'),
    ...piezas('NVR', entero(cantidades?.nvr), 'Antes: el lugar donde va. Después: el equipo conectado.'),
    ...piezas('Rack', entero(cantidades?.racks), 'Antes: el lugar o el rack como estaba. Después: el rack armado y peinado.'),
  ];
  const cabe = todos.length <= MAX_CAMPOS;
  return {
    tramoMaxM,
    total: todos.length,
    tope: MAX_CAMPOS,
    cabe,
    campos: cabe ? todos : todos.slice(0, MAX_CAMPOS),
    aviso: cabe
      ? null
      : `Son ${todos.length} puntos y en una actividad caben ${MAX_CAMPOS}: divide el trabajo en más actividades (por día o por persona).`,
  };
}
