/**
 * Cintas: pistas de circuito y cables dibujados como tiras planas con brillo propio. Cada ruta lleva dos tiras, un
 * núcleo fino y un halo seis veces más ancho, y cada vértice guarda cuánto camino lleva recorrido: con eso el
 * sombreador hace avanzar el trazo y viajar los pulsos. Aquí solo se arma la geometría (sin three.js).
 */

export type Punto2 = readonly [x: number, z: number];

/** Normal y ajuste de esquina en el punto `i` de una ruta (la tira conserva su ancho al doblar). */
function esquina(pts: readonly Punto2[], i: number): [nx: number, nz: number, ajuste: number] {
  const p = pts[i];
  const a = pts[Math.max(0, i - 1)];
  const b = pts[Math.min(pts.length - 1, i + 1)];
  let d1x = p[0] - a[0];
  let d1z = p[1] - a[1];
  let d2x = b[0] - p[0];
  let d2z = b[1] - p[1];
  if (i === 0) [d1x, d1z] = [d2x, d2z];
  if (i === pts.length - 1) [d2x, d2z] = [d1x, d1z];
  const l1 = Math.hypot(d1x, d1z) || 1;
  const l2 = Math.hypot(d2x, d2z) || 1;
  d1x /= l1;
  d1z /= l1;
  d2x /= l2;
  d2z /= l2;
  let tx = d1x + d2x;
  let tz = d1z + d2z;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;
  const nx = -tz;
  const nz = tx;
  return [nx, nz, 1 / Math.max(0.45, nx * -d1z + nz * d1x)];
}

/** La misma ruta corrida `o` unidades a un lado (para llevar varios buses en paralelo). */
export function desplazar(pts: readonly Punto2[], o: number): [number, number][] {
  return pts.map((p, i) => {
    const [nx, nz, ajuste] = esquina(pts, i);
    return [p[0] + nx * o * ajuste, p[1] + nz * o * ajuste];
  });
}

export class Cintas {
  pos: number[] = [];
  /** Camino recorrido hasta el vértice. */
  dist: number[] = [];
  /** +1 y −1 en las dos orillas de la tira. */
  lado: number[] = [];
  /** Camino que la señal recorre antes de entrar a esta ruta. */
  ret: number[] = [];
  /** Desfase de los pulsos de esta ruta. */
  sem: number[] = [];
  /** 0 en el núcleo, 1 en el halo. */
  halo: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  vertices = 0;
  /** Camino total de la ruta más larga, con su retardo. */
  largo = 0;

  /** Agrega una ruta a la altura `y`. Devuelve su largo. */
  agregar(pts: readonly Punto2[], y: number, ancho: number, color: readonly [number, number, number], retardo: number, semilla: number): number {
    let total = 0;
    for (let h = 0; h < 2; h++) {
      const medio = (h ? ancho * 6 : ancho) / 2;
      const base = this.vertices;
      let d = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (i) d += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
        const [nx, nz, ajuste] = esquina(pts, i);
        const m = medio * ajuste;
        this.pos.push(p[0] + nx * m, y, p[1] + nz * m, p[0] - nx * m, y, p[1] - nz * m);
        this.dist.push(d, d);
        this.lado.push(1, -1);
        this.ret.push(retardo, retardo);
        this.sem.push(semilla, semilla);
        this.halo.push(h, h);
        this.col.push(color[0], color[1], color[2], color[0], color[1], color[2]);
        if (i) {
          const k = base + i * 2;
          this.idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
        }
      }
      this.vertices += pts.length * 2;
      total = d;
    }
    this.largo = Math.max(this.largo, total + retardo);
    return total;
  }
}
