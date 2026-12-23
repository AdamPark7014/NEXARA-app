/**
 * Medidas exactas del dibujo: el largo de un muro escrito a mano (con lo que está unido a él), figuras base
 * (cuadrado y círculo) hechas de muros, obstáculos o áreas, y escaleras y vacíos. Todo es puro: recibe un
 * plano en px del croquis y devuelve otro, con las medidas en metros.
 */
import { conservarHuecos, type Seleccion } from "./editor";
import { nuevoId } from "./ids";
import { distancia, type Marca, type MaterialPiso, type Muro, type Plano, type Punto } from "./plano";

export type FormaFigura = "cuadrado" | "circulo";
/** De qué se hace una figura base. */
export type FiguraComo = "muros" | "obstaculo" | "area";

const mas = (p: Punto, d: Punto): Punto => ({ x: p.x + d.x, y: p.y + d.y });
const entre = (a: Punto, b: Punto, t: number): Punto => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/* ── Puntos de cada figura ──────────────────────────────────────────────────────── */

/** Rectángulo entre dos esquinas, empezando arriba a la izquierda y en el sentido del reloj. */
export function puntosRectangulo(a: Punto, b: Punto): Punto[] {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/**
 * Círculo como polígono de `lados` (múltiplo de 4). Va por fuera del círculo: así, de lado a lado mide
 * justo el diámetro que se pidió, en la pantalla y en las cotas del plano técnico.
 */
export function puntosCirculo(centro: Punto, radio: number, lados = 32): Punto[] {
  const r = radio / Math.cos(Math.PI / lados);
  return Array.from({ length: lados }, (_, i) => {
    const t = ((i + 0.5) / lados) * Math.PI * 2;
    return { x: centro.x + Math.cos(t) * r, y: centro.y + Math.sin(t) * r };
  });
}

export function centroDe(puntos: readonly Punto[]): Punto {
  const n = Math.max(puntos.length, 1);
  return { x: puntos.reduce((s, p) => s + p.x, 0) / n, y: puntos.reduce((s, p) => s + p.y, 0) / n };
}

export type MedidasFigura = { tipo: "circulo"; diametroM: number } | { tipo: "rectangulo"; anchoM: number; fondoM: number; giroDeg: number };

const vuelta = (g: number, tope: number) => ((g % tope) + tope) % tope;

/** Las medidas de una figura. Null si es un polígono libre: no hay un ancho ni un fondo que dar. */
export function medidasDeFigura(puntos: readonly Punto[], forma: "circulo" | null | undefined, metrosPorPx: number): MedidasFigura | null {
  if (forma === "circulo" && puntos.length >= 3) {
    return { tipo: "circulo", diametroM: 2 * distancia(centroDe(puntos), puntos[0]) * Math.cos(Math.PI / puntos.length) * metrosPorPx };
  }
  if (puntos.length !== 4) return null;
  const [p0, p1, p2, p3] = puntos;
  const ancho = distancia(p0, p1);
  const fondo = distancia(p1, p2);
  const tolera = Math.max(ancho, fondo) * 0.01;
  const recto = Math.abs((p1.x - p0.x) * (p2.x - p1.x) + (p1.y - p0.y) * (p2.y - p1.y)) <= ancho * fondo * 0.02;
  if (!recto || Math.abs(distancia(p2, p3) - ancho) > tolera || Math.abs(distancia(p3, p0) - fondo) > tolera) return null;
  const giro = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
  return { tipo: "rectangulo", anchoM: ancho * metrosPorPx, fondoM: fondo * metrosPorPx, giroDeg: vuelta(giro, 180) };
}

/** Cambia una medida. El rectángulo crece desde su primera esquina y gira sobre su centro; el círculo crece parejo. */
export function cambiarMedidas(
  puntos: readonly Punto[],
  forma: "circulo" | null | undefined,
  metrosPorPx: number,
  cambio: { anchoM?: number; fondoM?: number; giroDeg?: number; diametroM?: number },
): Punto[] {
  const actual = medidasDeFigura(puntos, forma, metrosPorPx);
  if (!actual) return [...puntos];
  if (actual.tipo === "circulo") {
    if (!(cambio.diametroM && cambio.diametroM > 0)) return [...puntos];
    return puntosCirculo(centroDe(puntos), cambio.diametroM / 2 / metrosPorPx, puntos.length);
  }
  const [p0, p1, p2] = puntos;
  const u = { x: (p1.x - p0.x) / distancia(p0, p1), y: (p1.y - p0.y) / distancia(p0, p1) };
  const v = { x: (p2.x - p1.x) / distancia(p1, p2), y: (p2.y - p1.y) / distancia(p1, p2) };
  const w = (cambio.anchoM && cambio.anchoM > 0 ? cambio.anchoM : actual.anchoM) / metrosPorPx;
  const h = (cambio.fondoM && cambio.fondoM > 0 ? cambio.fondoM : actual.fondoM) / metrosPorPx;
  const nuevos = [p0, mas(p0, { x: u.x * w, y: u.y * w }), mas(p0, { x: u.x * w + v.x * h, y: u.y * w + v.y * h }), mas(p0, { x: v.x * h, y: v.y * h })];
  if (cambio.giroDeg == null) return nuevos;
  const c = centroDe(nuevos);
  const g = ((cambio.giroDeg - actual.giroDeg) * Math.PI) / 180;
  return nuevos.map((p) => ({ x: c.x + (p.x - c.x) * Math.cos(g) - (p.y - c.y) * Math.sin(g), y: c.y + (p.x - c.x) * Math.sin(g) + (p.y - c.y) * Math.cos(g) }));
}

/* ── Figuras base ───────────────────────────────────────────────────────────────── */

const LADO_MINIMO_M = 0.1;

/** Tramos de un muro circular: los que hacen falta para que se vea redondo. */
export const ladosDeMuroCircular = (diametroM: number) => (diametroM > 12 ? 48 : 32);

export function agregarFigura(
  plano: Plano,
  puntos: readonly Punto[],
  forma: FormaFigura,
  como: FiguraComo,
  extra: { alturaM: number; grosorM: number; piso?: MaterialPiso },
): { plano: Plano; seleccion: Seleccion | null } {
  const k = plano.escala.metrosPorPx;
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  if ((Math.max(...xs) - Math.min(...xs)) * k < LADO_MINIMO_M || (Math.max(...ys) - Math.min(...ys)) * k < LADO_MINIMO_M) return { plano, seleccion: null };
  const marca = forma === "circulo" ? { forma: "circulo" as const } : {};
  if (como === "obstaculo") {
    const o = { id: nuevoId("ob"), nombre: forma === "circulo" ? "Columna" : "Obstáculo", puntos: [...puntos], alturaM: extra.alturaM, ...marca };
    return { plano: { ...plano, obstaculos: [...plano.obstaculos, o] }, seleccion: { tipo: "obstaculo", id: o.id } };
  }
  if (como === "area") {
    const a = { id: nuevoId("ar"), nombre: null, piso: extra.piso ?? "concreto", puntos: [...puntos], ...marca };
    return { plano: { ...plano, areas: [...(plano.areas ?? []), a] }, seleccion: { tipo: "area", id: a.id } };
  }
  const circuloId = forma === "circulo" ? nuevoId("ci") : null;
  const muros: Muro[] = puntos.map((a, i) => ({
    id: nuevoId("m"),
    a: { ...a },
    b: { ...puntos[(i + 1) % puntos.length] },
    alturaM: extra.alturaM,
    grosorM: extra.grosorM,
    tipo: "muro",
    ...(circuloId ? { circuloId } : {}),
  }));
  return { plano: { ...plano, muros: [...plano.muros, ...muros] }, seleccion: { tipo: "muro", id: muros[0].id } };
}

/* ── Muro circular ──────────────────────────────────────────────────────────────── */

export const tramosDelCirculo = (plano: Pick<Plano, "muros">, circuloId: string) => plano.muros.filter((m) => m.circuloId === circuloId);

/** Centro de la vuelta: con tres vértices separados basta, aunque un tramo sea más largo porque lleva puerta. */
export function centroDelCirculo(muros: readonly Muro[]): Punto | null {
  const n = muros.length;
  if (n < 3) return null;
  const [p, q, r] = [muros[0].a, muros[Math.floor(n / 3)].a, muros[Math.floor((2 * n) / 3)].a];
  const d = 2 * (p.x * (q.y - r.y) + q.x * (r.y - p.y) + r.x * (p.y - q.y));
  if (Math.abs(d) < 1e-9) return null;
  const [pp, qq, rr] = [p, q, r].map((v) => v.x * v.x + v.y * v.y);
  return {
    x: (pp * (q.y - r.y) + qq * (r.y - p.y) + rr * (p.y - q.y)) / d,
    y: (pp * (r.x - q.x) + qq * (p.x - r.x) + rr * (q.x - p.x)) / d,
  };
}

export function diametroDelCirculo(plano: Plano, circuloId: string): number {
  const muros = tramosDelCirculo(plano, circuloId);
  const c = centroDelCirculo(muros);
  return c ? 2 * Math.max(...muros.map((m) => distancia(c, entre(m.a, m.b, 0.5)))) * plano.escala.metrosPorPx : 0;
}

/**
 * Hace lugar en un muro circular para un hueco de `anchoM`: junta tramos vecinos en uno recto donde quepa,
 * como se construye una puerta en un muro curvo. Si ya cabe, o los vecinos llevan otro hueco, no cambia nada.
 */
export function abrirCirculo(plano: Plano, muroId: string, anchoM: number): Plano {
  const muro = plano.muros.find((m) => m.id === muroId);
  const k = plano.escala.metrosPorPx;
  if (!muro?.circuloId) return plano;
  const necesario = anchoM / 0.9 / k;
  const largo = distancia(muro.a, muro.b);
  if (largo >= necesario - 1e-9) return plano;
  const vuelta = tramosDelCirculo(plano, muro.circuloId);
  const n = vuelta.length;
  const i = vuelta.indexOf(muro);
  for (let lado = 1; 2 * lado + 1 <= n / 3; lado++) {
    const vecinos = Array.from({ length: 2 * lado }, (_, j) => vuelta[(i + (j < lado ? j - lado : j - lado + 1) + n) % n]);
    if (vecinos.some((v) => plano.aberturas.some((h) => h.muroId === v.id))) return plano;
    const a = vuelta[(i - lado + n) % n].a;
    const b = vuelta[(i + lado) % n].b;
    const nuevo = distancia(a, b);
    if (nuevo < necesario) continue;
    const fuera = new Set(vecinos.map((v) => v.id));
    const corre = (nuevo - largo) / 2;
    return {
      ...plano,
      muros: plano.muros.filter((m) => !fuera.has(m.id)).map((m) => (m.id === muroId ? { ...m, a, b } : m)),
      // Lo que ya llevaba este tramo sigue al centro y del mismo ancho.
      aberturas: plano.aberturas.map((h) => (h.muroId === muroId ? { ...h, desde: (corre + h.desde * largo) / nuevo, hasta: (corre + h.hasta * largo) / nuevo } : h)),
    };
  }
  return plano;
}

export type Cambio = { plano: Plano; error?: string };

const NO_CABEN = "Con esa medida ya no caben las puertas y ventanas del muro.";

/** Cambia el diámetro de un muro circular sin mover su centro. Sus puertas conservan su ancho. */
export function cambiarDiametro(plano: Plano, circuloId: string, diametroM: number): Cambio {
  const actual = diametroDelCirculo(plano, circuloId);
  if (!(diametroM >= 0.5)) return { plano, error: "El círculo debe medir al menos 50 cm." };
  if (!actual) return { plano };
  const c = centroDelCirculo(tramosDelCirculo(plano, circuloId))!;
  const f = diametroM / actual;
  const crecer = (p: Punto): Punto => ({ x: c.x + (p.x - c.x) * f, y: c.y + (p.y - c.y) * f });
  return conMuros(plano, new Map(tramosDelCirculo(plano, circuloId).map((m) => [m.id, { a: crecer(m.a), b: crecer(m.b), fijo: "a" as const }])));
}

/** Lo que cambia igual en todos los tramos: altura, grosor o tipo. */
export function cambiarMuro(plano: Plano, muroId: string, cambios: Partial<Pick<Muro, "alturaM" | "grosorM" | "tipo">>): Plano {
  const circulo = plano.muros.find((m) => m.id === muroId)?.circuloId;
  return { ...plano, muros: plano.muros.map((m) => (m.id === muroId || (circulo && m.circuloId === circulo) ? { ...m, ...cambios } : m)) };
}

/* ── Largo exacto de un muro ────────────────────────────────────────────────────── */

type Movido = { a: Punto; b: Punto; fijo: "a" | "b" };

/** Aplica extremos nuevos y acomoda los huecos de cada muro que cambió de largo. */
function conMuros(plano: Plano, movidos: ReadonlyMap<string, Movido>): Cambio {
  let aberturas = plano.aberturas;
  for (const m of plano.muros) {
    const n = movidos.get(m.id);
    if (!n) continue;
    const suyos = plano.aberturas.filter((h) => h.muroId === m.id);
    const nuevos = conservarHuecos(suyos, distancia(m.a, m.b), distancia(n.a, n.b), n.fijo);
    if (!nuevos) return { plano, error: NO_CABEN };
    const porId = new Map(nuevos.map((h) => [h.id, h]));
    if (porId.size) aberturas = aberturas.map((h) => porId.get(h.id) ?? h);
  }
  return { plano: { ...plano, aberturas, muros: plano.muros.map((m) => (movidos.has(m.id) ? { ...m, a: movidos.get(m.id)!.a, b: movidos.get(m.id)!.b } : m)) } };
}

const UNION_M = 0.05;
/** Se considera paralelo al que se estira hasta con 8° de diferencia. */
const SENO_PARALELO = Math.sin((8 * Math.PI) / 180);

function distanciaATramo(p: Punto, a: Punto, b: Punto): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = l2 ? Math.min(Math.max(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2, 0), 1) : 0;
  return distancia(p, entre(a, b, t));
}

/**
 * Le da a un muro su largo exacto. `fijo` es el extremo que no se mueve. Lo que está unido al otro extremo
 * se va con él, para que las esquinas no se abran: el muro de junto se recorre completo y el de enfrente se
 * estira o se encoge, como al ensanchar un cuarto. Las puertas conservan su ancho y las cámaras y equipos
 * pegados a un muro que se recorrió se van con ese muro.
 */
export function cambiarLargoMuro(plano: Plano, muroId: string, largoM: number, fijo: "a" | "b" = "a"): Cambio {
  const m = plano.muros.find((x) => x.id === muroId);
  if (!m || m.circuloId) return { plano };
  if (!(largoM >= LADO_MINIMO_M)) return { plano, error: "El muro debe medir al menos 10 cm." };
  const k = plano.escala.metrosPorPx;
  const libre = fijo === "a" ? "b" : "a";
  const quieto = m[fijo];
  const suelto = m[libre];
  const largo = distancia(quieto, suelto);
  if (largo < 1e-9) return { plano };
  const u = { x: (suelto.x - quieto.x) / largo, y: (suelto.y - quieto.y) / largo };
  const crece = largoM / k - largo;
  if (Math.abs(crece) < 1e-9) return { plano };
  const delta = { x: u.x * crece, y: u.y * crece };
  const tol = UNION_M / k;

  const nuevos = new Map<string, { a: Punto; b: Punto }>([[m.id, { a: m.a, b: m.b, [libre]: mas(suelto, delta) }]]);
  const hechos = new Set([`${m.id}:a`, `${m.id}:b`]);
  const recorridos: Muro[] = [];
  const cola: Punto[] = [suelto];
  const mueve = (w: Muro, ext: "a" | "b") => {
    if (hechos.has(`${w.id}:${ext}`)) return;
    hechos.add(`${w.id}:${ext}`);
    const actual = nuevos.get(w.id) ?? { a: w.a, b: w.b };
    nuevos.set(w.id, { ...actual, [ext]: mas(w[ext], delta) });
  };
  const paralelo = (w: Muro) => {
    const l = distancia(w.a, w.b) || 1;
    return Math.abs(((w.b.x - w.a.x) * u.y - (w.b.y - w.a.y) * u.x) / l) < SENO_PARALELO;
  };
  while (cola.length) {
    const p = cola.shift()!;
    for (const w of plano.muros) {
      if (w.id === m.id || w.circuloId || hechos.has(`${w.id}:a`) && hechos.has(`${w.id}:b`)) continue;
      const enA = distancia(w.a, p) <= tol;
      const enB = distancia(w.b, p) <= tol;
      const enMedio = !enA && !enB && distanciaATramo(p, w.a, w.b) <= tol;
      if (!enA && !enB && !enMedio) continue;
      if (paralelo(w)) {
        // Va en la misma dirección: solo se estira. A medio muro no le pasa nada.
        if (enA) mueve(w, "a");
        if (enB) mueve(w, "b");
        continue;
      }
      if (distanciaATramo(quieto, w.a, w.b) <= tol) {
        // También toca el extremo que no se mueve: no se puede recorrer completo.
        if (enA) mueve(w, "a");
        if (enB) mueve(w, "b");
        continue;
      }
      mueve(w, "a");
      mueve(w, "b");
      recorridos.push(w);
      cola.push(w.a, w.b);
      // Los que llegan a medio muro (en T) también lo siguen.
      for (const t of plano.muros) {
        if (t.id === w.id || t.id === m.id) continue;
        for (const ext of ["a", "b"] as const) if (distanciaATramo(t[ext], w.a, w.b) <= tol) cola.push(t[ext]);
      }
    }
  }

  const movidos = new Map<string, Movido>();
  for (const w of plano.muros) {
    const n = nuevos.get(w.id);
    if (!n) continue;
    const antes = { x: w.b.x - w.a.x, y: w.b.y - w.a.y };
    const luego = { x: n.b.x - n.a.x, y: n.b.y - n.a.y };
    if (antes.x * luego.x + antes.y * luego.y <= 0 || distancia(n.a, n.b) * k < LADO_MINIMO_M) {
      return { plano, error: "Con ese largo, el muro de enfrente se quedaría sin espacio." };
    }
    movidos.set(w.id, { ...n, fijo: distancia(n.a, w.a) < 1e-9 ? "a" : "b" });
  }
  const r = conMuros(plano, movidos);
  if (r.error || !recorridos.length) return r;
  const pegado = (pos: Punto) => recorridos.some((w) => distanciaATramo(pos, w.a, w.b) <= (w.grosorM / 2 + 0.35) / k);
  return {
    plano: {
      ...r.plano,
      camaras: r.plano.camaras.map((c) => (pegado(c.pos) ? { ...c, pos: mas(c.pos, delta) } : c)),
      ...(r.plano.equipos ? { equipos: r.plano.equipos.map((e) => (pegado(e.pos) ? { ...e, pos: mas(e.pos, delta) } : e)) } : {}),
    },
  };
}

/* ── Escaleras y vacíos ─────────────────────────────────────────────────────────── */

export const HUELLA_M = 0.28;

export function agregarMarca(plano: Plano, puntos: readonly Punto[], tipo: Marca["tipo"], forma?: "circulo"): { plano: Plano; marca: Marca | null } {
  const k = plano.escala.metrosPorPx;
  const ancho = (Math.max(...puntos.map((p) => p.x)) - Math.min(...puntos.map((p) => p.x))) * k;
  const fondo = (Math.max(...puntos.map((p) => p.y)) - Math.min(...puntos.map((p) => p.y))) * k;
  if (ancho < 0.3 || fondo < 0.3) return { plano, marca: null };
  const marca: Marca = {
    id: nuevoId("ma"),
    tipo,
    puntos: [...puntos],
    ...(forma ? { forma } : {}),
    // Sube a lo largo: hacia arriba del dibujo si es más larga que ancha; si no, hacia la derecha.
    ...(tipo === "escalera" ? { haciaLado: ancho > fondo ? (1 as const) : (0 as const), sentido: "sube" as const } : {}),
  };
  return { plano: { ...plano, marcas: [...(plano.marcas ?? []), marca] }, marca };
}

export function actualizarMarca(plano: Plano, id: string, cambios: Partial<Marca>): Plano {
  return { ...plano, marcas: (plano.marcas ?? []).map((m) => (m.id === id ? { ...m, ...cambios } : m)) };
}

/** Escalones a lo largo de la escalera, de donde empieza a donde llega: cada uno es una franja de cuatro puntos. */
export function escalonesDe(m: Marca, metrosPorPx: number): { franjas: Punto[][]; inicio: Punto; fin: Punto } | null {
  if (m.tipo !== "escalera" || m.puntos.length !== 4) return null;
  const i = m.haciaLado ?? 0;
  const p = (n: number) => m.puntos[(i + n) % 4];
  // El lado de llegada es p0–p1; el de arranque, p3–p2.
  const largoM = distancia(p(2), p(1)) * metrosPorPx;
  const n = Math.min(Math.max(Math.round(m.escalones ?? largoM / HUELLA_M), 2), 60);
  const franjas = Array.from({ length: n }, (_, j) => [entre(p(3), p(0), j / n), entre(p(2), p(1), j / n), entre(p(2), p(1), (j + 1) / n), entre(p(3), p(0), (j + 1) / n)]);
  return { franjas, inicio: entre(p(3), p(2), 0.5), fin: entre(p(0), p(1), 0.5) };
}

export type DibujoMarca = { contorno: Punto[]; lineas: Array<[Punto, Punto]>; flecha: [Punto, Punto] | null; centro: Punto; texto: string };

/** Cómo se señala en planta: la escalera con sus huellas y su flecha; el vacío, cruzado con dos diagonales. */
export function dibujoDeMarca(m: Marca, metrosPorPx: number): DibujoMarca {
  const centro = centroDe(m.puntos);
  const base = { contorno: m.puntos, centro };
  if (m.tipo === "escalera") {
    const e = escalonesDe(m, metrosPorPx);
    return {
      ...base,
      lineas: (e?.franjas.slice(1) ?? []).map((f) => [f[0], f[1]] as [Punto, Punto]),
      flecha: e ? [entre(e.inicio, e.fin, 0.08), entre(e.inicio, e.fin, 0.92)] : null,
      texto: m.nombre?.trim() || (m.sentido === "baja" ? "BAJA" : "SUBE"),
    };
  }
  const n = m.puntos.length;
  const cruz: Array<[Punto, Punto]> = n < 4 ? [] : [0, Math.floor(n / 4)].map((i) => [m.puntos[i], m.puntos[(i + Math.floor(n / 2)) % n]]);
  return { ...base, lineas: cruz, flecha: null, texto: m.nombre?.trim() || "VACÍO" };
}

/** «arriba», «abajo a la derecha»…: hacia dónde apunta una dirección en el dibujo. */
export function rumboEnPalabras(d: Punto): string {
  const g = vuelta((Math.atan2(d.y, d.x) * 180) / Math.PI, 360);
  return ["la derecha", "abajo a la derecha", "abajo", "abajo a la izquierda", "la izquierda", "arriba a la izquierda", "arriba", "arriba a la derecha"][Math.round(g / 45) % 8];
}

/** «derecho», «de arriba»…: el lado de algo, para nombrarlo en un campo. */
export function ladoEnPalabras(d: Punto): string {
  const g = vuelta((Math.atan2(d.y, d.x) * 180) / Math.PI, 360);
  return ["derecho", "de abajo a la derecha", "de abajo", "de abajo a la izquierda", "izquierdo", "de arriba a la izquierda", "de arriba", "de arriba a la derecha"][Math.round(g / 45) % 8];
}

/* ── Medidas de una puerta, ventana o acceso ────────────────────────────────────── */

export type MedidasHueco = {
  /** Largo del muro donde va. */
  muroM: number;
  /** Lo que mide la puerta sola, sin sus fijos. */
  anchoM: number;
  fijoInicioM: number;
  fijoFinM: number;
  /** De cada extremo del muro al hueco (con sus fijos). */
  alInicioM: number;
  alFinM: number;
};

export function medidasDeHueco(plano: Plano, id: string): MedidasHueco | null {
  const h = plano.aberturas.find((x) => x.id === id);
  const m = h && plano.muros.find((x) => x.id === h.muroId);
  if (!h || !m) return null;
  const muroM = distancia(m.a, m.b) * plano.escala.metrosPorPx;
  const total = (h.hasta - h.desde) * muroM;
  const fijoInicioM = (h.fijoInicio ?? 0) * total;
  const fijoFinM = (h.fijoFin ?? 0) * total;
  return { muroM, anchoM: total - fijoInicioM - fijoFinM, fijoInicioM, fijoFinM, alInicioM: h.desde * muroM, alFinM: (1 - h.hasta) * muroM };
}

/**
 * Cambia las medidas de un hueco. El ancho crece parejo desde su centro, un fijo se agrega hacia su lado sin
 * mover la puerta, y si se sale del muro se recorre. No se encima con otro hueco: en ese caso dice por qué.
 */
export function cambiarHueco(original: Plano, id: string, cambio: Partial<Pick<MedidasHueco, "anchoM" | "fijoInicioM" | "fijoFinM" | "alInicioM" | "alFinM">>): Cambio {
  const antes = medidasDeHueco(original, id);
  if (!antes) return { plano: original };
  const pedido = { ...antes, ...cambio };
  const plano = abrirCirculo(original, original.aberturas.find((x) => x.id === id)!.muroId, pedido.anchoM + pedido.fijoInicioM + pedido.fijoFinM);
  const h = plano.aberturas.find((x) => x.id === id)!;
  const m = medidasDeHueco(plano, id)!;
  const n = { ...m, ...cambio };
  if (n.anchoM < 0.3) return { plano: original, error: "Debe medir al menos 30 cm." };
  const total = n.anchoM + n.fijoInicioM + n.fijoFinM;
  if (total > m.muroM + 1e-6) return { plano: original, error: `No cabe: el muro mide ${m.muroM.toFixed(2)} m.` };
  const centro = m.alInicioM + m.fijoInicioM + m.anchoM / 2;
  let desde = centro - n.anchoM / 2 - n.fijoInicioM;
  if (cambio.alInicioM != null) desde = cambio.alInicioM;
  if (cambio.alFinM != null) desde = m.muroM - cambio.alFinM - total;
  if ((cambio.alInicioM != null || cambio.alFinM != null) && (desde < -1e-6 || desde + total > m.muroM + 1e-6)) {
    return { plano: original, error: `Se sale del muro: quedan ${(m.muroM - total).toFixed(2)} m libres.` };
  }
  desde = Math.min(Math.max(desde, 0), m.muroM - total);
  const nuevo = {
    ...h,
    desde: desde / m.muroM,
    hasta: Math.min((desde + total) / m.muroM, 1),
    fijoInicio: n.fijoInicioM > 1e-6 ? n.fijoInicioM / total : null,
    fijoFin: n.fijoFinM > 1e-6 ? n.fijoFinM / total : null,
  };
  const choca = plano.aberturas.some((o) => o.id !== id && o.muroId === h.muroId && o.desde < nuevo.hasta - 1e-6 && o.hasta > nuevo.desde + 1e-6);
  if (choca) return { plano: original, error: "Se encima con otro hueco del mismo muro." };
  return { plano: { ...plano, aberturas: plano.aberturas.map((x) => (x.id === id ? nuevo : x)) } };
}

/** Alto de la puerta y de su fijo de arriba, sin pasar del muro. */
export function cambiarAltoHueco(plano: Plano, id: string, cambio: { altoM?: number; fijoArribaM?: number }): Cambio {
  const h = plano.aberturas.find((x) => x.id === id);
  const m = h && plano.muros.find((x) => x.id === h.muroId);
  if (!h || !m) return { plano };
  const fijo = cambio.fijoArribaM ?? h.fijoArribaM ?? 0;
  const alto = cambio.altoM ?? h.alturaM - (h.fijoArribaM ?? 0);
  if (alto < 0.1) return { plano, error: "Debe medir al menos 10 cm." };
  if (h.baseM + alto + fijo > m.alturaM + 1e-6) return { plano, error: `No cabe: el muro mide ${m.alturaM.toFixed(2)} m de alto.` };
  return { plano: { ...plano, aberturas: plano.aberturas.map((x) => (x.id === id ? { ...x, alturaM: alto + fijo, fijoArribaM: fijo > 0 ? fijo : null } : x)) } };
}
