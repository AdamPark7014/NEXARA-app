import type { Rotulo } from "./guion";

/** Un rollo de la película: los cuadros van en orden de recorrido y los primeros `entrada` son los de la entrada (−1 a 0). */
export type Rollo = {
  /** Ancho y alto de los cuadros. */
  tam: [number, number];
  /** Punto del recorrido de cada cuadro, de menor a mayor. */
  s: number[];
  /** Cuántos cuadros son de la entrada; el siguiente es el emblema armado. */
  entrada: number;
  /** Dónde cae cada rótulo en cada cuadro: x, y (0 a 1) y distancia (negativa si queda detrás). `null` donde no sale. */
  anclas: Partial<Record<Rotulo, ([number, number, number] | null)[]>>;
};

/** Índice del último cuadro que no pasa de `s`. */
function piso(r: Rollo, s: number) {
  let a = 0;
  let b = r.s.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (r.s[m] <= s) a = m;
    else b = m - 1;
  }
  return a;
}

/** El cuadro que toca en el punto `s` del recorrido: el más cercano. */
export function cuadroDe(r: Rollo, s: number): number {
  const a = piso(r, s);
  return a + 1 < r.s.length && r.s[a + 1] - s < s - r.s[a] ? a + 1 : a;
}

/** Dónde cae un rótulo en el punto `s`. Se toma del cuadro que se está viendo: a medio camino señalaría al aire. */
export function entreCuadros(r: Rollo, id: Rotulo, s: number): [number, number, number] {
  return r.anclas[id]?.[cuadroDe(r, s)] ?? [0.5, 0.5, -1];
}

/**
 * En qué orden se bajan los cuadros. Primero lo que se ve al abrir (la entrada completa, o el emblema armado si ya se
 * vio) y luego el recorrido de lo grueso a lo fino: uno de cada ocho, de cada cuatro, de cada dos y el resto. Así quien
 * baja de prisa siempre tiene algo cerca de donde va.
 */
export function ordenDeCarga(r: Rollo, conEntrada: boolean): number[] {
  const orden = new Set<number>();
  if (conEntrada) for (let i = 0; i < r.entrada; i++) orden.add(i);
  for (const salto of [8, 4, 2, 1]) for (let i = r.entrada; i < r.s.length; i += salto) orden.add(i);
  for (let i = 0; i < r.entrada; i++) orden.add(i);
  return [...orden];
}

/** Segundos que la persona debe llevar detenida en un cuadro antes de pedir su versión fina. */
export const ESPERA_FINO = 0.28;

/** Dónde vive el cuadro `i` de una carpeta de la película (`h`, `v` o las de cuadros finos). */
export function rutaDeCuadro(version: number | string, carpeta: string, i: number): string {
  return `/portada/${version}/${carpeta}/${String(i).padStart(3, "0")}.webp`;
}

/**
 * ¿Toca pedir el cuadro fino? Solo cuando la persona lleva `quieto` segundos en el cuadro `visto` y ese cuadro no se ha
 * pedido ni está ya puesto: un cuadro que falló no se vuelve a pedir hasta que la persona se mueva.
 */
export function tocaFino(quieto: number, visto: number, pedido: number, puesto: number): boolean {
  return quieto >= ESPERA_FINO && visto >= 0 && visto !== pedido && visto !== puesto;
}
