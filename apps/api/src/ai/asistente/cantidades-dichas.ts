/**
 * Cuánto pidieron de cada cosa y cuánto trabajo es.
 *
 * Caso de Adam (21-12-2026): «24 cámaras, 8 nuevos puntos de red y 100 m de tubería» salía en 95 min, porque la tabla
 * contaba una sola cosa y tomó el 24 de las cámaras como metros de tubería. Aquí se lee cada cantidad con lo suyo, manda
 * lo que dice el texto sobre lo que listó la IA y el tiempo es la suma de todo, repartida entre quienes hacen lo mismo.
 * Puro, con pruebas.
 */
import { estandarPorPartidas, type PartidaTrabajo } from '../estandar/partidas-trabajo.js';
import type { Desglose } from '../estandar/tabla-estandar.js';
import { elementosDelTexto, equiposSinCantidad, nombreCanonico, type ElementoPlan } from './elementos.js';

const UNIDADES: Record<string, number> = {
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13,
  catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21,
  veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
  veintisiete: 27, veintiocho: 28, veintinueve: 29,
};
const DECENAS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const CIENTOS: Record<string, number> = { cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500 };
const alt = (o: Record<string, number>) => Object.keys(o).sort((a, b) => b.length - a.length).join('|');
const UNO: Record<string, number> = { un: 1, uno: 1, una: 1, ...UNIDADES };
const NUMERO_EN_PALABRAS = new RegExp(
  `\\b(?:(${alt(CIENTOS)})(?:\\s+(?:(${alt(DECENAS)})(?:\\s+y\\s+(${alt(UNO)}))?|(${alt(UNIDADES)})))?|(${alt(DECENAS)})(?:\\s+y\\s+(${alt(UNO)}))?|(${alt(UNIDADES)}))\\b`,
  'g',
);

/** Minúsculas y sin acentos, con la puntuación intacta (los rangos y las listas la necesitan). */
export const llano = (t: string | null | undefined): string => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** «veinticuatro cámaras y cien metros» → «24 camaras y 100 metros». «Un/una» no se toca: casi siempre es artículo. */
export function numerosADigitos(texto: string | null | undefined): string {
  return llano(texto).replace(NUMERO_EN_PALABRAS, (_t, c, cd, cu, cs, d, du, s) => {
    const n =
      (c ? CIENTOS[c]! : 0) + (cd ? DECENAS[cd]! : 0) + (cu ? UNO[cu]! : 0) + (cs ? UNIDADES[cs]! : 0) + (d ? DECENAS[d]! : 0) + (du ? UNO[du]! : 0) + (s ? UNIDADES[s]! : 0);
    return String(n);
  });
}

const SE_CORRIGE = /\b(?:no,?\s+)?(?:perdon|digo|corrijo|me equivoque|mas bien|mejor dicho)\b/;
const QUITAR = /\b(quit\w*|sin|ya no|elimin\w*|cancel\w*|olvid\w*)\b/;

export const claveDe = (e: { nombre: string; unidad?: string | null }) => `${llano(e.nombre)}|${e.unidad ?? ''}`;

/**
 * Lo que dice cada mensaje; el último que nombra una cosa manda («perdón, son 6 cámaras»). Si después corrigen solo el
 * número («son 80») sin repetir la cosa, el dato viejo ya no manda: vale lo que entendió la IA.
 */
export function elementosDichos(mensajes: readonly string[], deIa: readonly ElementoPlan[] | null = null, deOtros: ReadonlySet<string> = new Set()): ElementoPlan[] {
  const salida = new Map<string, { e: ElementoPlan; en: number }>();
  // «4 cámaras, no, perdón, 6 cámaras»: lo de después del «perdón» corrige, igual que un mensaje nuevo.
  const llanos = mensajes.flatMap((m) => numerosADigitos(m).split(SE_CORRIGE));
  llanos.forEach((m, en) => {
    // «Los nodos quítalos», «ya sin tubería».
    if (en > 0 && QUITAR.test(m)) for (const { nombre } of equiposSinCantidad(m)) salida.delete(`${llano(nombre)}|`);
    for (const e of elementosDelTexto(m)) salida.set(claveDe(e), { e, en });
  });
  for (const k of [...salida.keys()]) if (deOtros.has(k)) salida.delete(k);
  return [...salida.values()]
    .filter(({ e, en }) => {
      const otra = (deIa ?? []).find((x) => llano(nombreCanonico(x.nombre, x.unidad)) === llano(e.nombre) && x.cantidad !== e.cantidad);
      if (!otra) return true;
      const dice = (m: string, n: number) => new RegExp(`\\b${n}\\b`).test(m);
      // «De las 24 cámaras revisa 2 cámaras»: la suma la hizo el código; si la IA dijo una de las dos, vale esa.
      if (dice(llanos[en]!, otra.cantidad) && !dice(llanos[en]!, e.cantidad)) return false;
      return !llanos.slice(en + 1).some((m) => dice(m, otra.cantidad));
    })
    .map((x) => x.e);
}

/** Título e indicaciones dicen lo mismo dos veces: de una cosa repetida vale la mayor, no la suma. */
function elementosDeLaActividad(...textos: Array<string | null | undefined>): ElementoPlan[] {
  const salida = new Map<string, ElementoPlan>();
  for (const t of textos) {
    for (const e of elementosDelTexto(numerosADigitos(t))) {
      const ya = salida.get(claveDe(e));
      if (!ya || ya.cantidad < e.cantidad) salida.set(claveDe(e), e);
    }
  }
  return [...salida.values()];
}

/**
 * Lo que se va a hacer, con cantidades: lo que dijo la persona manda, luego lo que quedó escrito en la actividad y al
 * final lo que listó la IA. Nada de lo que alguien listó se pierde.
 */
export function elementosFinales(
  deIa: readonly ElementoPlan[] | null | undefined,
  actividad: { titulo?: string | null; indicaciones?: string | null },
  dicho: readonly ElementoPlan[],
): ElementoPlan[] {
  const salida = new Map<string, ElementoPlan>();
  const poner = (e: ElementoPlan) => {
    // La IA mandó «Cable, 120» sin decir que son metros y el texto dice «120 m de cable»: es lo mismo.
    const gemela = `${llano(e.nombre)}|${e.unidad === 'm' ? '' : 'm'}`;
    if (salida.has(gemela) && e.unidad === 'm') salida.delete(gemela);
    salida.set(claveDe(e), { ...salida.get(claveDe(e)), ...e });
  };
  for (const e of deIa ?? []) {
    const cantidad = Math.floor(Number(e?.cantidad));
    if (e?.nombre && cantidad >= 1) poner({ ...e, nombre: nombreCanonico(e.nombre, e.unidad), cantidad });
  }
  for (const e of elementosDeLaActividad(actividad.titulo, actividad.indicaciones)) poner(e);
  for (const e of dicho) poner(e);
  return [...salida.values()];
}

/** Lo que le toca a la persona `i` de `de`: las piezas en bloques seguidos y los metros en tramos. */
export function parteDe(elementos: readonly ElementoPlan[], i: number, de: number): ElementoPlan[] {
  if (de <= 1) return [...elementos];
  return elementos.flatMap((e) => {
    // Una sola pieza no se parte: la documenta el primero.
    if (e.cantidad < de) return i < e.cantidad ? [{ ...e, cantidad: 1, desde: i, total: e.cantidad }] : [];
    const desde = Math.floor((e.cantidad * i) / de);
    const hasta = Math.floor((e.cantidad * (i + 1)) / de);
    return [{ ...e, cantidad: hasta - desde, desde, total: e.cantidad }];
  });
}

const pluralDe = (nombre: string, n: number) => (n === 1 || /^[A-Z0-9]{2,}$/.test(nombre) ? nombre : /[aeiouáéó]$/i.test(nombre) ? `${nombre}s` : /[rnl]$/i.test(nombre) ? `${nombre}es` : nombre);

/** «Cámaras 13 a 24 (de 24), Nodos 5 a 8 (de 8) y Tubería de 50 a 100 m (de 100 m)». */
export function textoDeParte(parte: readonly ElementoPlan[]): string | null {
  const frases = parte.map((e) => {
    const desde = e.desde ?? 0;
    const total = e.total ?? e.cantidad;
    if (e.unidad === 'm') return `${e.nombre} de ${desde} a ${desde + e.cantidad} m (de ${total} m)`;
    if (e.cantidad === 1) return total === 1 ? e.nombre : `${e.nombre} ${desde + 1} (de ${total})`;
    return `${pluralDe(e.nombre, 2)} ${desde + 1} a ${desde + e.cantidad} (de ${total})`;
  });
  if (!frases.length) return null;
  return frases.length === 1 ? frases[0]! : `${frases.slice(0, -1).join(', ')} y ${frases[frases.length - 1]}`;
}

/** «Switches (5) y Controlador (1)»: para un trabajo que no se fotografía pieza por pieza. */
export function resumenDeElementos(elementos: readonly ElementoPlan[]): string | null {
  const xs = elementos.map((e) => `${pluralDe(e.nombre, e.unidad === 'm' ? 1 : e.cantidad)} (${e.cantidad}${e.unidad === 'm' ? ' m' : ''})`);
  return xs.length ? (xs.length === 1 ? xs[0]! : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`) : null;
}

export type ModoTrabajo = 'instalacion' | 'mantenimiento' | 'configuracion';

const TUBERIA = /^(tuberia|canaleta|charola)/;

/** Cada cosa con la tarifa que le toca según lo que se le hace. */
export function partidasDe(elementos: readonly ElementoPlan[], modo: ModoTrabajo): PartidaTrabajo[] {
  if (modo !== 'instalacion') {
    const piezas = elementos.filter((e) => e.unidad !== 'm').reduce((n, e) => n + e.cantidad, 0);
    return piezas ? [{ trabajo: modo === 'configuracion' ? 'configuracion' : 'equipo', cantidad: piezas, detalle: '' }] : [];
  }
  return elementos.map((e) => {
    const n = llano(e.nombre);
    const trabajo = e.unidad === 'm' ? (TUBERIA.test(n) ? 'tuberia_m' : 'cable_m') : n === 'nodo' ? 'nodo_completo' : 'dispositivo';
    return { trabajo, cantidad: e.cantidad, detalle: pluralDe(e.nombre, e.unidad === 'm' ? 1 : e.cantidad) };
  });
}

/** Minutos de todo el trabajo, sin tope: el tope lo pone la jornada de quien lo hace. */
export function minutosDelTrabajo(partidas: PartidaTrabajo[]): { totalMin: number; desglose: Desglose } {
  const { desglose } = estandarPorPartidas(partidas);
  return { totalMin: desglose.reduce((s, d) => s + d.minutos, 0), desglose };
}
