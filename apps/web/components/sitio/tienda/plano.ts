/**
 * Plano de la tienda de ejemplo de la portada: el mismo local del simulador de cobertura de Servicios, en las unidades
 * de su dibujo (640 × 400). De aquí salen la escena 3D y el plano en vectores que la reemplaza cuando no hay 3D.
 * Sin dependencias: se prueba solo.
 */

export type Rect = readonly [x: number, y: number, ancho: number, alto: number];
export type Tramo = readonly [x1: number, y1: number, x2: number, y2: number];
export type Punto = [x: number, y: number];

export const ANCHO = 640;
export const ALTO = 400;

/** Muros: el contorno (con el hueco de la entrada abajo) y el cuarto del almacén. */
export const MUROS: Tramo[] = [
  [268, 380, 20, 380],
  [20, 380, 20, 20],
  [20, 20, 620, 20],
  [620, 20, 620, 380],
  [620, 380, 372, 380],
  [200, 20, 200, 150],
  [20, 150, 140, 150],
];
/** Hojas de la entrada y la puerta del almacén. */
export const PUERTAS: Tramo[] = [
  [268, 380, 268, 330],
  [372, 380, 372, 330],
  [200, 150, 200, 206],
];
export const GONDOLAS: Rect[] = [
  [262, 86, 16, 150],
  [342, 86, 16, 150],
  [422, 86, 16, 150],
];
export const REFRIGERADORES: Rect[] = [0, 1, 2, 3, 4, 5].map((i) => [246 + i * 58, 26, 52, 16] as const);
export const TARIMAS: Rect[] = [
  [40, 40, 34, 28],
  [80, 40, 34, 28],
  [40, 74, 34, 28],
  [152, 40, 34, 50],
];
export const EXHIBIDORES: Rect[] = [
  [58, 206, 96, 40],
  [58, 284, 96, 40],
];
export const MOSTRADOR: Rect = [486, 270, 96, 20];
export const RACK: Rect = [40, 110, 28, 34];
/** Zonas de riesgo y la señal (el servicio) que las cuida. */
export const ZONAS: { rect: Rect; senal: "cian" | "magenta" | "ambar" }[] = [
  { rect: [268, 320, 104, 56], senal: "cian" },
  { rect: [470, 250, 126, 64], senal: "magenta" },
  { rect: [28, 28, 168, 118], senal: "ambar" },
];

export type Camara = { id: string; x: number; y: number; /** Hacia dónde mira, en grados (0 = a la derecha, 90 = abajo). */ dir: number };
export const CAMARAS: Camara[] = [
  { id: "cam1", x: 320, y: 366, dir: -90 },
  { id: "cam2", x: 320, y: 392, dir: 90 },
  { id: "cam3", x: 610, y: 370, dir: -138 },
  { id: "cam4", x: 610, y: 48, dir: 138 },
  { id: "cam5", x: 30, y: 30, dir: 42 },
  { id: "cam6", x: 30, y: 370, dir: -40 },
];
/** Puntos de acceso de Wi‑Fi. */
export const ANTENAS: Punto[] = [
  [320, 290],
  [520, 150],
  [112, 96],
];

/** Ángulo de visión de una cámara (grados) y hasta dónde alcanza. */
export const CAMPO = 80;
export const ALCANCE = 250;

/** Lo que tapa la vista: muebles y muros (los muros, como franjas delgadas). */
export const OBSTACULOS: Rect[] = [
  ...GONDOLAS,
  ...REFRIGERADORES,
  ...TARIMAS,
  ...EXHIBIDORES,
  MOSTRADOR,
  [198, 20, 4, 130],
  [20, 148, 120, 4],
  [18, 18, 604, 3],
  [18, 18, 3, 364],
  [619, 18, 3, 364],
  [18, 379, 250, 3],
  [372, 379, 250, 3],
];

/** Distancia a la que un rayo toca un rectángulo; `Infinity` si no lo toca o si nace pegado a él. */
export function rayo(ox: number, oy: number, dx: number, dy: number, [x, y, w, h]: Rect): number {
  const t1 = (x - ox) / dx;
  const t2 = (x + w - ox) / dx;
  const t3 = (y - oy) / dy;
  const t4 = (y + h - oy) / dy;
  const entra = Math.max(Math.min(t1, t2), Math.min(t3, t4));
  const sale = Math.min(Math.max(t1, t2), Math.max(t3, t4));
  return sale < 0 || entra > sale || entra < 0.5 ? Infinity : entra;
}

export type PuntoDeCono = { x: number; y: number; /** Qué tan lejos llegó el rayo, de 0 a 1 del alcance. */ r: number };

/** Orilla del cono de visión de una cámara: un rayo por paso, cortado por lo primero que tapa. */
export function conoDeVision(cam: Camara, pasos = 56): PuntoDeCono[] {
  const dir = (cam.dir * Math.PI) / 180;
  const campo = (CAMPO * Math.PI) / 180;
  const orilla: PuntoDeCono[] = [];
  for (let k = 0; k <= pasos; k++) {
    const a = dir - campo / 2 + (campo * k) / pasos;
    const dx = Math.cos(a) || 1e-6;
    const dy = Math.sin(a) || 1e-6;
    let t = ALCANCE;
    for (const o of OBSTACULOS) t = Math.min(t, rayo(cam.x, cam.y, dx, dy, o));
    orilla.push({ x: cam.x + dx * t, y: cam.y + dy * t, r: t / ALCANCE });
  }
  return orilla;
}

export type Cable = { tipo: "charola" | "camara" | "antena"; puntos: Punto[]; /** Cuánto recorre la señal antes de entrar a este cable. */ retardo: number };

/** Centro del rack y la charola que sale de él: por el almacén, por su puerta y a lo largo de la tienda. */
export const RACK_X = RACK[0] + RACK[2] / 2;
export const RACK_Y = RACK[1] + RACK[3] / 2;
const SALIDA = RACK_X + 16;
const CHAROLA_Y = 168;
const CHAROLA_X = 170;

function bajada(x: number, y: number, tipo: Cable["tipo"]): Cable {
  if (y < 150 && x < 200) {
    // Dentro del almacén: directo desde el rack o desde su salida.
    if (x < SALIDA) return { tipo, puntos: [[RACK[0], RACK_Y], [x, RACK_Y], [x, y]], retardo: 0 };
    const cruce = Math.min(Math.max(x, SALIDA), CHAROLA_X);
    return { tipo, puntos: [[cruce, RACK_Y], [x, y]], retardo: cruce - SALIDA };
  }
  const cruce = Math.max(x, CHAROLA_X);
  const puntos: Punto[] = x < CHAROLA_X ? [[CHAROLA_X, CHAROLA_Y], [x, CHAROLA_Y], [x, y]] : [[cruce, CHAROLA_Y], [x, y]];
  return { tipo, puntos, retardo: CHAROLA_X - SALIDA + (CHAROLA_Y - RACK_Y) + (cruce - CHAROLA_X) };
}

/** El cableado: la charola, una bajada por cámara y una por antena, en ese orden. */
export function rutasDeCable(): Cable[] {
  return [
    { tipo: "charola", puntos: [[SALIDA, RACK_Y], [CHAROLA_X, RACK_Y], [CHAROLA_X, CHAROLA_Y], [600, CHAROLA_Y]], retardo: 0 },
    ...CAMARAS.map((c) => bajada(c.x, Math.min(c.y, 378), "camara")),
    ...ANTENAS.map(([x, y]) => bajada(x, y, "antena")),
  ];
}

/** Por dónde viaja el aviso de soporte: del rack a la cámara de acceso, siguiendo la charola. */
export function rutaDeSoporte(): Punto[] {
  const c = CAMARAS[0];
  return [[SALIDA, RACK_Y], [CHAROLA_X, RACK_Y], [CHAROLA_X, CHAROLA_Y], [c.x, CHAROLA_Y], [c.x, c.y]];
}
