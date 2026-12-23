/**
 * Curvas y huecos del dibujo. Un muro circular se guarda como tramos rectos (así se calculan la cobertura y
 * las puertas), pero se dibuja como lo que es: un arco. Y un vacío o una escalera que baja abre de verdad el
 * piso: aquí se le resta a cada superficie. Lo usan igual el 2D, el plano técnico y la maqueta.
 */
import { centroDe, centroDelCirculo } from "./figuras";
import { aMetros, distancia, type Muro, type Plano, type Punto } from "./plano";

/* ── Círculos lisos ─────────────────────────────────────────────────────────────── */

/** El contorno para dibujar: si la figura es un círculo, con tantos puntos que ya no se le ven lados. */
export function contornoLiso(puntos: readonly Punto[], forma: "circulo" | null | undefined, n = 96): readonly Punto[] {
  if (forma !== "circulo" || puntos.length < 3 || puntos.length >= n) return puntos;
  const c = centroDe(puntos);
  // Los puntos guardados van por fuera del círculo; el radio de verdad llega a la mitad de cada lado.
  const r = distancia(c, puntos[0]) * Math.cos(Math.PI / puntos.length);
  return Array.from({ length: n }, (_, i) => ({ x: c.x + Math.cos((i / n) * Math.PI * 2) * r, y: c.y + Math.sin((i / n) * Math.PI * 2) * r }));
}

/** Arco de `a0` a `a1` (radianes, con x a la derecha e y hacia abajo). `a1` puede ser menor: da vuelta al revés. */
export type Curva = { centro: Punto; radio: number; a0: number; a1: number };

export const enCurva = (c: Curva, angulo: number): Punto => ({ x: c.centro.x + Math.cos(angulo) * c.radio, y: c.centro.y + Math.sin(angulo) * c.radio });

/**
 * El arco de cada tramo de muro circular, en las unidades del plano. No salen los tramos con puerta o ventana
 * ni los que se enderezaron para una: esos son rectos en la obra y rectos se dibujan.
 */
export function curvasDeMuros(plano: Pick<Plano, "muros" | "aberturas">): Map<string, Curva> {
  const salida = new Map<string, Curva>();
  const conHueco = new Set(plano.aberturas.map((h) => h.muroId));
  const circulos = new Map<string, Muro[]>();
  for (const m of plano.muros) {
    if (!m.circuloId) continue;
    const suyos = circulos.get(m.circuloId);
    if (suyos) suyos.push(m);
    else circulos.set(m.circuloId, [m]);
  }
  for (const muros of circulos.values()) {
    const centro = centroDelCirculo(muros);
    if (!centro) continue;
    const alMedio = (m: Muro) => distancia(centro, { x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 });
    const radio = Math.max(...muros.map(alMedio));
    for (const m of muros) {
      if (conHueco.has(m.id) || alMedio(m) < radio * 0.999) continue;
      const a0 = Math.atan2(m.a.y - centro.y, m.a.x - centro.x);
      let giro = Math.atan2(m.b.y - centro.y, m.b.x - centro.x) - a0;
      if (giro > Math.PI) giro -= 2 * Math.PI;
      if (giro < -Math.PI) giro += 2 * Math.PI;
      salida.set(m.id, { centro, radio, a0, a1: a0 + giro });
    }
  }
  return salida;
}

/** Tramos curvos seguidos, unidos en un solo arco. */
export type Racha = { muro: Muro; ids: string[]; curva: Curva; completa: boolean };

export function rachasDeCurva(plano: Pick<Plano, "muros">, curvas: ReadonlyMap<string, Curva>): Racha[] {
  const salida: Racha[] = [];
  const hechos = new Set<string>();
  for (const { circuloId } of plano.muros) {
    if (!circuloId || hechos.has(circuloId)) continue;
    hechos.add(circuloId);
    const muros = plano.muros.filter((m) => m.circuloId === circuloId);
    const n = muros.length;
    // Se empieza justo después de un tramo recto, para no partir un arco donde empieza la lista.
    const corte = muros.findIndex((m) => !curvas.has(m.id));
    let actual: Racha | null = null;
    for (let i = 0; i < n; i++) {
      const m = muros[(corte + 1 + i) % n];
      const c = curvas.get(m.id);
      if (!c) {
        actual = null;
        continue;
      }
      if (actual) {
        actual.ids.push(m.id);
        actual.curva = { ...actual.curva, a1: actual.curva.a1 + (c.a1 - c.a0) };
      } else {
        actual = { muro: m, ids: [m.id], curva: c, completa: corte < 0 };
        salida.push(actual);
      }
    }
  }
  return salida;
}

const f3 = (n: number) => Math.round(n * 1000) / 1000;

/** El arco como trazo de SVG, sin el «M» inicial si `sigue`. Va en dos mitades: así también sirve para la vuelta entera. */
function arco(c: Curva, a0: number, a1: number, radio: number, aDibujo: (p: Punto) => Punto, sigue: boolean): string {
  const en = (t: number) => aDibujo(enCurva({ ...c, radio }, t));
  const [p, q, s, o] = [en(a0), en((a0 + a1) / 2), en(a1), aDibujo(c.centro)];
  const r = f3(Math.hypot(p.x - o.x, p.y - o.y));
  const barre = a1 > a0 ? 1 : 0;
  const a = (z: Punto) => `A${r} ${r} 0 0 ${barre} ${f3(z.x)} ${f3(z.y)}`;
  return `${sigue ? "L" : "M"}${f3(p.x)} ${f3(p.y)} ${a(q)} ${a(s)}`;
}

const mismo = (p: Punto) => p;

export const trazoDeCurva = (c: Curva, aDibujo: (p: Punto) => Punto = mismo) => arco(c, c.a0, c.a1, c.radio, aDibujo, false);

/** El muro curvo con su grosor, como contorno cerrado: para rellenarlo en el plano técnico. */
export function bandaDeCurva(c: Curva, grosor: number, completa: boolean, aDibujo: (p: Punto) => Punto = mismo): string {
  const fuera = c.radio + grosor / 2;
  const dentro = Math.max(c.radio - grosor / 2, 0);
  if (completa) return `${arco(c, c.a0, c.a1, fuera, aDibujo, false)} Z ${arco(c, c.a1, c.a0, dentro, aDibujo, false)} Z`;
  return `${arco(c, c.a0, c.a1, fuera, aDibujo, false)} ${arco(c, c.a1, c.a0, dentro, aDibujo, true)} Z`;
}

/* ── Huecos en el piso ──────────────────────────────────────────────────────────── */

/** Lo que abre el piso de este nivel, en metros: los vacíos y las escaleras que bajan. */
export function huecosDePiso(plano: Pick<Plano, "marcas" | "escala">): Punto[][] {
  return (plano.marcas ?? [])
    .filter((m) => m.puntos.length >= 3 && (m.tipo === "vacio" || m.sentido === "baja"))
    .map((m) => contornoLiso(m.puntos, m.forma, 64).map((p) => aMetros(p, plano.escala)));
}

const cruz = (a: Punto, b: Punto, p: Punto) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

function areaDoble(p: readonly Punto[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    s += p[i].x * q.y - q.x * p[i].y;
  }
  return s;
}

export function puntoDentro(p: Punto, poligono: readonly Punto[]): boolean {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i];
    const b = poligono[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
}

/** ¿Se cortan o se tocan las orillas de los dos polígonos? Dos lados alineados pero separados no cuentan. */
function seCruzan(p: readonly Punto[], q: readonly Punto[]): boolean {
  const toca = (v: Punto, a: Punto, b: Punto) => {
    const l = distancia(a, b);
    if (l < 1e-9) return false;
    const t = ((v.x - a.x) * (b.x - a.x) + (v.y - a.y) * (b.y - a.y)) / (l * l);
    return t > -1e-9 && t < 1 + 1e-9 && Math.abs(cruz(a, b, v)) / l < 1e-6;
  };
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i], p[(i + 1) % p.length]];
    for (let j = 0; j < q.length; j++) {
      const [c, d] = [q[j], q[(j + 1) % q.length]];
      if (toca(c, a, b) || toca(a, c, d)) return true;
      if (cruz(a, b, c) * cruz(a, b, d) < 0 && cruz(c, d, a) * cruz(c, d, b) < 0) return true;
    }
  }
  return false;
}

/** La parte del polígono de un lado de la recta a→b. */
function recortar(p: readonly Punto[], a: Punto, b: Punto, lado: 1 | -1): Punto[] {
  const salida: Punto[] = [];
  const l = distancia(a, b) || 1;
  // Lo que queda a menos de una milésima de milímetro de la recta está sobre ella: si no, el redondeo pierde esquinas.
  const lejos = (v: Punto) => {
    const d = (cruz(a, b, v) * lado) / l;
    return Math.abs(d) < 1e-6 ? 0 : d;
  };
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    const d0 = lejos(p[i]);
    const d1 = lejos(q);
    if (d0 >= 0) salida.push(p[i]);
    if (d0 * d1 < 0) {
      const t = d0 / (d0 - d1);
      salida.push({ x: p[i].x + (q.x - p[i].x) * t, y: p[i].y + (q.y - p[i].y) * t });
    }
  }
  return salida;
}

export type PiezaPiso = { puntos: readonly Punto[]; hoyos: Punto[][] };

/** Pedazos con menos área que esto son astillas del redondeo. */
const MINIMA = 1e-4;

/** Una superficie menos sus huecos (convexos). Si caben completos van como hoyos; si se salen, se parte en piezas. */
export function restarHuecos(puntos: readonly Punto[], huecos: readonly Punto[][]): PiezaPiso[] {
  const entera = [{ puntos, hoyos: [] }];
  if (puntos.length < 3 || !huecos.length) return entera;
  const adentro = huecos.every((h, i) => h.every((p) => puntoDentro(p, puntos)) && !seCruzan(h, puntos) && huecos.every((o, j) => j <= i || (!seCruzan(h, o) && !puntoDentro(h[0], o) && !puntoDentro(o[0], h))));
  if (adentro) return [{ puntos, hoyos: huecos.map((h) => [...h]) }];
  let piezas: Array<readonly Punto[]> = [puntos];
  for (const h of huecos) {
    const lado = areaDoble(h) > 0 ? 1 : -1;
    piezas = piezas.flatMap((p) => {
      const fuera: Array<readonly Punto[]> = [];
      let resto: readonly Punto[] = p;
      for (let i = 0; i < h.length && resto.length >= 3; i++) {
        const [a, b] = [h[i], h[(i + 1) % h.length]];
        const parte = recortar(resto, a, b, lado === 1 ? -1 : 1);
        if (Math.abs(areaDoble(parte)) > MINIMA) fuera.push(parte);
        resto = recortar(resto, a, b, lado);
      }
      // Si no se tocan, la pieza se queda entera.
      return resto.length < 3 || Math.abs(areaDoble(resto)) <= MINIMA ? [p] : fuera;
    });
  }
  return piezas.map((p) => ({ puntos: p, hoyos: [] }));
}

/** Un segmento menos lo que pasa sobre los huecos (convexos). */
export function restarHuecosATramo(a: Punto, b: Punto, huecos: readonly Punto[][]): Array<[Punto, Punto]> {
  let libres: Array<[number, number]> = [[0, 1]];
  for (const h of huecos) {
    const lado = areaDoble(h) > 0 ? 1 : -1;
    let t0 = 0;
    let t1 = 1;
    for (let i = 0; i < h.length && t0 < t1; i++) {
      const [p, q] = [h[i], h[(i + 1) % h.length]];
      const d0 = cruz(p, q, a) * lado;
      const d1 = cruz(p, q, b) * lado;
      if (d0 < 0 && d1 < 0) t1 = t0;
      else if (d0 < 0) t0 = Math.max(t0, d0 / (d0 - d1));
      else if (d1 < 0) t1 = Math.min(t1, d0 / (d0 - d1));
    }
    if (t1 - t0 <= 1e-9) continue;
    libres = libres.flatMap(([u, v]) => ([[u, Math.min(v, t0)], [Math.max(u, t1), v]] as Array<[number, number]>).filter(([x, y]) => y - x > 1e-9));
  }
  const en = (t: number): Punto => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return libres.map(([u, v]) => [en(u), en(v)]);
}
