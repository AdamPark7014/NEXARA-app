/**
 * Datos del plano técnico: ejes con letras y números, escala normalizada, cédula de equipos y
 * revisión del sistema. Sale todo del diseño real; lo que no se sabe se deja sin decir.
 */
import { ETIQUETA_TIPO_EQUIPO, PREFIJO_TIPO, modeloPorId, type TipoCamara } from "./catalogo";
import { listaNiveles } from "./niveles";
import { aMetros, type Plano } from "./plano";
import { wattsCamara } from "./sistema";

export type Eje = { nombre: string; m: number };

/** Junta valores cercanos; se queda con el promedio de cada grupo. */
function agrupar(valores: readonly number[], tolerancia: number): number[] {
  const orden = [...valores].sort((a, b) => a - b);
  const grupos: number[][] = [];
  for (const v of orden) {
    const g = grupos[grupos.length - 1];
    if (g && v - g[g.length - 1] <= tolerancia) g.push(v);
    else grupos.push([v]);
  }
  return grupos.map((g) => g.reduce((s, x) => s + x, 0) / g.length);
}

/** Con muchos ejes se quitan los que quedan más juntos, sin tocar los dos de la orilla. */
function limitar(valores: number[], maximo: number, separacionMin: number): number[] {
  const v = [...valores];
  while (v.length > 2) {
    let mejor = -1;
    let hueco = Infinity;
    for (let i = 1; i < v.length - 1; i++) {
      const h = Math.min(v[i] - v[i - 1], v[i + 1] - v[i]);
      if (h < hueco) {
        hueco = h;
        mejor = i;
      }
    }
    if (v.length <= maximo && hueco >= separacionMin) break;
    v.splice(mejor, 1);
  }
  return v;
}

function letraEje(i: number): string {
  return i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`;
}

/**
 * Ejes del plano: uno por cada línea donde corren muros rectos. Las columnas llevan letras, de
 * izquierda a derecha; las filas, números, de arriba hacia abajo.
 */
export function ejesDelPlano(plano: Plano): { x: Eje[]; y: Eje[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const m of plano.muros) {
    const a = aMetros(m.a, plano.escala);
    const b = aMetros(m.b, plano.escala);
    const largo = Math.hypot(b.x - a.x, b.y - a.y);
    if (largo < 0.5) continue;
    if (Math.abs(b.x - a.x) < 0.05 * largo) xs.push((a.x + b.x) / 2);
    if (Math.abs(b.y - a.y) < 0.05 * largo) ys.push((a.y + b.y) / 2);
  }
  const lx = limitar(agrupar(xs, 0.3), 12, 1);
  const ly = limitar(agrupar(ys, 0.3), 10, 1);
  return {
    x: lx.map((m, i) => ({ nombre: letraEje(i), m })),
    y: ly.map((m, i) => ({ nombre: String(i + 1), m })),
  };
}

const ESCALAS = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000];

/** La escala normalizada más grande con la que `anchoM × altoM` cabe en el papel (mm). */
export function escalaNormalizada(anchoM: number, altoM: number, papelAnchoMm: number, papelAltoMm: number): number {
  for (const e of ESCALAS) {
    if ((anchoM * 1000) / e <= papelAnchoMm && (altoM * 1000) / e <= papelAltoMm) return e;
  }
  return ESCALAS[ESCALAS.length - 1];
}

/** Barra de escala: el tramo redondo para que 5 tramos midan unos 9 cm en el papel. */
export function pasoBarraEscala(denominador: number): number {
  const metros = (denominador * 90) / 1000 / 5;
  return [0.5, 1, 2, 5, 10, 20, 50, 100].find((m) => m >= metros) ?? 200;
}

export type FilaCedula = { clave: string; tipo: string; modelo: string; cantidad: number; watts: number };

const NOMBRE_TIPO: Readonly<Record<TipoCamara, string>> = {
  domo: "Domo",
  bala: "Bala",
  turret: "Turret",
  ptz: "PTZ",
  panoramica: "Panorámica",
  "ojo-de-pez": "Ojo de pez",
};

/** Cédula de equipos de todo el edificio: un renglón por modelo. */
export function cedulaDeEquipos(raiz: Plano): { filas: FilaCedula[]; total: number; watts: number } {
  const porModelo = new Map<string, FilaCedula>();
  for (const { plano } of listaNiveles(raiz)) {
    for (const c of plano.camaras) {
      const m = modeloPorId(c.productoId);
      const clave = c.productoId || c.modelo;
      const fila = porModelo.get(clave) ?? { clave: "CAM", tipo: m ? NOMBRE_TIPO[m.tipo] : c.esPtz ? "PTZ" : "Cámara", modelo: m?.modelo ?? c.modelo, cantidad: 0, watts: 0 };
      fila.cantidad += 1;
      fila.watts += wattsCamara(c);
      porModelo.set(clave, fila);
    }
  }
  for (const { plano } of listaNiveles(raiz)) {
    for (const e of plano.equipos ?? []) {
      const clave = `${e.tipo}|${e.productoId || e.modelo}`;
      const fila = porModelo.get(clave) ?? { clave: PREFIJO_TIPO[e.tipo], tipo: ETIQUETA_TIPO_EQUIPO[e.tipo], modelo: e.modelo.replace(/^HIKVISION\s+/i, ""), cantidad: 0, watts: 0 };
      fila.cantidad += 1;
      fila.watts += e.datos.poeW ?? 0;
      porModelo.set(clave, fila);
    }
  }
  const filas = [...porModelo.values()];
  return { filas, total: filas.reduce((s, f) => s + f.cantidad, 0), watts: filas.reduce((s, f) => s + f.watts, 0) };
}

export { revisionDelSistema, type RenglonRevision } from "./sistema";

/* ── Claves sin encimarse ────────────────────────────────────────────────────────── */

export type ClavePorAcomodar = {
  id: string;
  /** Dónde está el símbolo, en px del dibujo. */
  x: number;
  y: number;
  /** Ancho de la pastilla de la clave. */
  ancho: number;
  /** Corrimientos del centro de la pastilla respecto al símbolo, del preferido al último recurso. */
  candidatos: ReadonlyArray<{ dx: number; dy: number }>;
};

const ALTO_CLAVE = 16;
const RADIO_SIMBOLO = 11;

export type Caja = { x0: number; y0: number; x1: number; y1: number };
const seTocan = (a: Caja, b: Caja) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Lugar de cada clave (CAM-01, SI-02…) en la lámina. Va en orden: cada una toma su primer lugar que no
 * tape otra clave ya puesta ni el símbolo de otro equipo, y que quepa en el dibujo. Si ninguno queda
 * limpio se queda con el que menos estorba; nunca se omite una clave. `rotulos` son los nombres de las
 * áreas ya puestos: tampoco se tapan si hay otro lugar.
 */
export function acomodarClaves(claves: readonly ClavePorAcomodar[], limite: { ancho: number; alto: number }, rotulos: readonly Caja[] = []): Map<string, { dx: number; dy: number }> {
  const puestas: Caja[] = [];
  const salida = new Map<string, { dx: number; dy: number }>();
  const simbolo = (c: ClavePorAcomodar): Caja => ({ x0: c.x - RADIO_SIMBOLO, y0: c.y - RADIO_SIMBOLO, x1: c.x + RADIO_SIMBOLO, y1: c.y + RADIO_SIMBOLO });
  for (const c of claves) {
    let mejor: { dx: number; dy: number; costo: number } | null = null;
    for (const cand of c.candidatos) {
      const caja: Caja = { x0: c.x + cand.dx - c.ancho / 2 - 1, y0: c.y + cand.dy - ALTO_CLAVE / 2 - 1, x1: c.x + cand.dx + c.ancho / 2 + 1, y1: c.y + cand.dy + ALTO_CLAVE / 2 + 1 };
      let costo = 0;
      if (caja.x0 < 6 || caja.y0 < 6 || caja.x1 > limite.ancho - 6 || caja.y1 > limite.alto - 6) costo += 100;
      for (const p of puestas) if (seTocan(caja, p)) costo += 10;
      for (const o of claves) if (o !== c && seTocan(caja, simbolo(o))) costo += 4;
      for (const r of rotulos) if (seTocan(caja, r)) costo += 3;
      if (!mejor || costo < mejor.costo) mejor = { dx: cand.dx, dy: cand.dy, costo };
      if (!costo) break;
    }
    const lugar = mejor ?? { dx: 0, dy: -24 };
    salida.set(c.id, { dx: lugar.dx, dy: lugar.dy });
    puestas.push({ x0: c.x + lugar.dx - c.ancho / 2, y0: c.y + lugar.dy - ALTO_CLAVE / 2, x1: c.x + lugar.dx + c.ancho / 2, y1: c.y + lugar.dy + ALTO_CLAVE / 2 });
  }
  return salida;
}

/** Lugares para la clave de una cámara: primero del lado contrario a donde mira, luego girando y más lejos. */
export function candidatosDeCamara(dir: { x: number; y: number }, ancho: number): Array<{ dx: number; dy: number }> {
  const base = Math.atan2(-dir.y, -dir.x);
  const lista = [{ dx: -dir.x * 26, dy: -dir.y * 26 }];
  for (const lejos of [1, 1.55]) {
    for (const giro of [50, -50, 100, -100, 0, 150, -150]) {
      if (lejos === 1 && giro === 0) continue;
      const a = base + (giro * Math.PI) / 180;
      lista.push({ dx: Math.cos(a) * (14 + ancho / 2) * lejos, dy: Math.sin(a) * 26 * lejos });
    }
  }
  return lista;
}

/** Lugares para la clave de un equipo: arriba a la derecha, como siempre, y luego las otras esquinas. */
export function candidatosDeEquipo(ancho: number): Array<{ dx: number; dy: number }> {
  const lado = 14 + ancho / 2;
  return [
    { dx: 20, dy: -24 },
    { dx: -20, dy: -24 },
    { dx: 20, dy: 24 },
    { dx: -20, dy: 24 },
    { dx: lado, dy: 0 },
    { dx: -lado, dy: 0 },
    { dx: 0, dy: -40 },
    { dx: 0, dy: 40 },
    { dx: lado, dy: -40 },
    { dx: -lado, dy: -40 },
    { dx: lado, dy: 40 },
    { dx: -lado, dy: 40 },
  ];
}
