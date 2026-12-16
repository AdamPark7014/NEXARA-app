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
import { MAX_CAMPOS } from './evidence-fields.helpers.js';
import {
  TRAMO_MAX_FABRICA_M,
  camposDeElementos,
  momentosDe,
  puntosDe,
  tramoMaxDesde,
  type CampoEvidenciaPropuesto,
  type ElementoPlan,
} from '../../ai/asistente/elementos.js';

/**
 * El estándar es uno solo y vive en `ai/asistente/elementos.ts` (Adam, 15-12-2026: «homologa los estándares»):
 * «Por cantidades» y «Asignar con IA» arman los mismos campos, con los mismos nombres, momentos y notas.
 */
export { TRAMO_MAX_FABRICA_M, TRAMO_MIN_M, TRAMO_TOPE_M, tramoMaxDesde } from '../../ai/asistente/elementos.js';

export type CantidadesEvidencia = {
  camaras?: number | null;
  cableM?: number | null;
  tuberiaM?: number | null;
  nvr?: number | null;
  racks?: number | null;
};

export type CampoEstandar = CampoEvidenciaPropuesto;

/** Tope de piezas o metros que se aceptan: evita listas absurdas por un dedazo. */
const TOPE_CANTIDAD = 5000;

function entero(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, TOPE_CANTIDAD) : 0;
}

/**
 * Los puntos a fotografiar para esas cantidades, en el orden del trabajo: tubería, cable, cámaras, NVR y racks,
 * y al final el cierre del estándar (grabador si hay cámaras y no se dijo, pruebas y entrega). Sin tipo de
 * actividad se toma como instalación: antes, durante y después; con `tipo` y `subtipo` rigen los momentos de ese
 * trabajo (un mantenimiento pide antes y después). Si no caben en una actividad (tope de campos), se dice cuántos
 * pide y cuántos caben, y `cabe: false` y el aviso mandan dividir el trabajo en más actividades.
 */
export function camposEstandar(
  cantidades: CantidadesEvidencia,
  opciones: { tramoMaxM?: unknown; tipo?: string | null; subtipo?: string | null } = {},
) {
  const tramoMaxM = tramoMaxDesde(opciones.tramoMaxM ?? TRAMO_MAX_FABRICA_M);
  const elementos: ElementoPlan[] = [
    { nombre: 'Tubería', cantidad: entero(cantidades?.tuberiaM), unidad: 'm' as const },
    { nombre: 'Cable', cantidad: entero(cantidades?.cableM), unidad: 'm' as const },
    { nombre: 'Cámara', cantidad: entero(cantidades?.camaras) },
    { nombre: 'NVR', cantidad: entero(cantidades?.nvr) },
    { nombre: 'Rack', cantidad: entero(cantidades?.racks) },
  ].filter((e) => e.cantidad > 0);
  if (!elementos.length) return { tramoMaxM, total: 0, tope: MAX_CAMPOS, cabe: true, campos: [] as CampoEstandar[], aviso: null };
  const puntos = puntosDe(elementos, tramoMaxM);
  const cabe = puntos <= MAX_CAMPOS;
  // Un tipo que no documenta equipos (administrativa, junta) no tiene momentos propios: si alguien pidió cantidades,
  // es una instalación.
  const conMomentos = !!opciones.tipo && momentosDe(opciones.tipo, opciones.subtipo).length > 0;
  const campos = camposDeElementos(
    { elementos },
    conMomentos ? opciones.tipo! : 'proyecto',
    conMomentos ? opciones.subtipo ?? null : null,
    { tramoMaxM },
  );
  return {
    tramoMaxM,
    total: cabe ? campos.length : puntos,
    tope: MAX_CAMPOS,
    cabe,
    campos,
    aviso: cabe
      ? null
      : `Son ${puntos} puntos y en una actividad caben ${MAX_CAMPOS}: divide el trabajo en más actividades (por día o por persona).`,
  };
}
