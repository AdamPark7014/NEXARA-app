/**
 * La gente de la tienda de ejemplo: por dónde camina cada quien y qué cámara la alcanza a ver. En unidades del plano
 * (640 × 400) y sin dependencias, para probarlo solo. Son figuras de ejemplo, no personas ni datos de nadie.
 */
import { ALCANCE, CAMARAS, CAMPO, OBSTACULOS, rayo, type Punto } from "./plano";

export type Paseo = { ruta: Punto[]; /** Unidades del plano por segundo. */ paso: number; /** En qué parte de su vuelta empieza, de 0 a 1. */ desde: number; puesto?: boolean };

/** Vueltas cerradas por los pasillos; quien trabaja en su puesto (la caja, el rack) no camina. */
export const PASEOS: Paseo[] = [
  { ruta: [[312, 470], [312, 300], [310, 254], [310, 64], [390, 64], [390, 254], [334, 306], [334, 470]], paso: 26, desde: 0.3 },
  { ruta: [[462, 64], [596, 64], [596, 232], [462, 232]], paso: 20, desde: 0.1 },
  { ruta: [[310, 250], [310, 66], [390, 66], [390, 250]], paso: 17, desde: 0.62 },
  { ruta: [[40, 265], [172, 265], [226, 265], [226, 224], [172, 190], [172, 265]], paso: 18, desde: 0.45 },
  { ruta: [[400, 254], [460, 254], [534, 254], [596, 246], [600, 330], [440, 340], [400, 300]], paso: 19, desde: 0.35 },
  { ruta: [[534, 312]], paso: 0, desde: 0, puesto: true },
  { ruta: [[92, 127]], paso: 0, desde: 0, puesto: true },
];

export type Persona = { x: number; y: number; /** Hacia dónde va, en radianes sobre el plano. */ rumbo: number; /** Cuánto lleva andado: de ahí sale el vaivén del paso. */ andado: number };

/** Dónde va cada quien a los `t` segundos. En las esquinas gira poco a poco en vez de quebrarse. */
export function personaEn(p: Paseo, t: number): Persona {
  const [x0, y0] = p.ruta[0];
  if (p.puesto || p.ruta.length < 2) return { x: x0, y: y0, rumbo: -Math.PI / 2, andado: 0 };
  const largos = p.ruta.map(([x, y], i) => {
    const [bx, by] = p.ruta[(i + 1) % p.ruta.length];
    return Math.hypot(bx - x, by - y);
  });
  const total = largos.reduce((a, b) => a + b, 0);
  const andado = p.desde * total + t * p.paso;
  const punto = (d: number): Punto => {
    let r = ((d % total) + total) % total;
    for (let i = 0; i < largos.length; i++) {
      if (r <= largos[i]) {
        const [a, b] = [p.ruta[i], p.ruta[(i + 1) % p.ruta.length]];
        const f = largos[i] ? r / largos[i] : 0;
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      }
      r -= largos[i];
    }
    return p.ruta[0];
  };
  const [a, b] = [punto(andado - 5), punto(andado + 5)];
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, rumbo: Math.atan2(b[1] - a[1], b[0] - a[0]), andado };
}

/** Si alguna cámara la tiene a la vista: dentro de su ángulo y su alcance, y sin mueble ni muro de por medio. */
export function aLaVista(x: number, y: number): boolean {
  return CAMARAS.some((c) => {
    const [dx, dy] = [x - c.x, y - c.y];
    const d = Math.hypot(dx, dy);
    if (d > ALCANCE || d < 1) return false;
    const giro = Math.abs(((((Math.atan2(dy, dx) * 180) / Math.PI - c.dir) % 360) + 540) % 360 - 180);
    if (giro > CAMPO / 2) return false;
    const [ux, uy] = [dx / d || 1e-6, dy / d || 1e-6];
    return OBSTACULOS.every((o) => rayo(c.x, c.y, ux, uy, o) >= d);
  });
}
