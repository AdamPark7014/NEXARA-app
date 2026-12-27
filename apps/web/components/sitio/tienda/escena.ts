/**
 * Escena 3D de la portada, «del plano a la operación»: el emblema se arma con sus fragmentos, se abre en sus cinco
 * piezas y cada pieza enciende una capa de una tienda de ejemplo (cámaras, red, rack, soporte y plataforma).
 *
 * Es una mejora sobre lo que el servidor ya pintó: el texto, los enlaces y el plano en vectores existen sin ella.
 * Este módulo se carga aparte (trae three.js) y solo cuando la página decide que hay 3D; quien lo monta le pasa las
 * piezas del documento que debe medir y mover (`Montaje`). El guion (qué se ve en cada paso) vive en `guion.ts` y el
 * local en `plano.ts`: aquí solo se dibuja.
 */
import * as THREE from "three";
import { azar } from "../azar";
import { DEGRADADOS, EMBLEMA_ALTO, EMBLEMA_ANCHO, FRAGMENTOS, PIEZAS, type Pieza } from "../emblema-datos";
import { crearBrillo } from "./brillo";
import { Cintas, desplazar, type Punto2 } from "./cintas";
import {
  APILADO,
  PASOS,
  PASO_DE_ROTULO,
  T_LISTO,
  acomodoDeRotulo,
  anclasDeTira,
  avanceVertical,
  capas,
  cicloSoporte,
  empujeDeTarjetas,
  entraSale,
  limitar,
  mezclar,
  notas as opacidadDeNotas,
  pasoDesde,
  resolucion,
  rotuloALaIzquierda,
  saleCubo,
  saleExpo,
  suave,
  tarjetaEnTira,
  textoDePortada,
  vigilante,
  type Rotulo,
} from "./guion";
import * as plano from "./plano";
import { borrarRastro } from "./rastro";
import { surtir } from "./surtido";

export type Montaje = {
  lienzo: HTMLCanvasElement;
  /** Caja pegajosa que contiene al lienzo: de ella sale el tamaño. */
  marco: HTMLElement;
  /** Contenedor alto del recorrido: lo que se ha bajado dentro de él es el paso. */
  escenario: HTMLElement;
  /** Tira de pasos; en teléfono se desliza de lado. */
  tira: HTMLElement;
  /** Cajas de texto: la de la portada y la de cada paso, en orden (siete). */
  cajas: HTMLElement[];
  velo: HTMLElement;
  notas: Partial<Record<Rotulo, HTMLElement>>;
  tablero: HTMLElement | null;
  avisoTitulo: HTMLElement | null;
  avisoTexto: HTMLElement | null;
  /** Enlaces de las cinco piezas (paso 1), en el orden de los servicios. */
  piezas: HTMLElement[];
  /** El emblema nace armado: la entrada ya se vio en esta sesión, o el sitio está en pausa y no podría correr. */
  armado: boolean;
  enPausa: boolean;
  alCambiarPaso?: (paso: number) => void;
  /** El emblema quedó armado: terminó la entrada, o nació así. Se avisa una vez. */
  alArmar?: () => void;
  /** La escena se quedó sin contexto 3D o va demasiado lenta: toca pasar al plano en vectores. */
  alFallar?: (motivo: string) => void;
};

export type Escena = {
  pausar(pausa: boolean): void;
  /** Vuelve a correr la entrada del emblema. */
  repetir(): void;
  destruir(): void;
  /** Para pruebas y capturas: fija el reloj (segundos desde la entrada), o lo suelta con `null`. */
  fijar(t: number | null): void;
  /** Para pruebas y capturas: lleva la cámara de golpe al paso que marca el desplazamiento y pinta un cuadro. */
  cuadro(): void;
  datos(): { paso: number; t: number; llamadas: number; triangulos: number; apilado: boolean; razon: number };
};

/** Capa del emblema (de atrás hacia adelante) y el servicio que representa cada una. */
const ORDEN = ["rojo", "naranja", "teal", "cian", "magenta"];
/** Videovigilancia, redes, infraestructura, soporte y plataformas → su capa del emblema. */
const CAPA_DE_SERVICIO = [3, 2, 1, 4, 0];
const FONDO = 0x070b12;
/**
 * La escena se pinta sin gestión de color, como un lienzo 2D: cada color vale lo que dice su número y la luz se calcula
 * sobre esos valores. Así se hizo la muestra aprobada, y de ahí salen sus tonos saturados y sus sombras hondas (con la
 * gestión de color de three.js las mismas luces dejan el emblema pálido). Por eso la salida va sin curva
 * (`outputColorSpace` lineal) y TODO color de este archivo se crea con `crudo()`: también los de materiales, luces y niebla.
 */
const crudo = (hex: number) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);
const SENAL = { cian: 0x6ec6d9, teal: 0x2fbf9f, ambar: 0xfbc223, magenta: 0xc56ab6, coral: 0xf0704a };
const FRIO = 0x4f7fb5;
const terna = (c: THREE.Color, k = 1): [number, number, number] => [c.r * k, c.g * k, c.b * k];

const VS_CINTA = `attribute float aDist; attribute float aLado; attribute float aRet; attribute float aSem; attribute float aHalo; attribute vec3 aCol;
uniform vec2 uNiebla;
varying float vDist; varying float vLado; varying float vRet; varying float vSem; varying float vHalo; varying float vNiebla; varying vec3 vCol;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vDist = aDist; vLado = aLado; vRet = aRet; vSem = aSem; vHalo = aHalo; vCol = aCol; vNiebla = 1.0 - smoothstep(uNiebla.x, uNiebla.y, -mv.z); }`;
const FS_CINTA = `uniform float uT; uniform float uAlc; uniform float uPulso; uniform float uBrillo; uniform float uPaso;
varying float vDist; varying float vLado; varying float vRet; varying float vSem; varying float vHalo; varying float vNiebla; varying vec3 vCol;
void main(){
  float alc = uAlc - vRet; if (vDist > alc) discard;
  float frente = exp(-(alc - vDist) * 1.8);
  float f = fract((vDist - uT * 1.7) / uPaso + vSem);
  float pulso = smoothstep(0.0, 0.035, f) * (1.0 - smoothstep(0.035, 0.22, f)) * uPulso;
  float l = abs(vLado);
  float nucleo = (1.0 - smoothstep(0.3, 1.0, l)) * (0.36 + 1.5 * pulso + 2.0 * frente);
  float halo = (1.0 - l) * (1.0 - l) * (0.045 + 0.34 * pulso + 0.5 * frente);
  gl_FragColor = vec4(vCol * mix(nucleo, halo, vHalo) * uBrillo * vNiebla, 1.0);
}`;
const VS_CONO = `attribute float aR; uniform vec2 uNiebla; varying float vR; varying float vNiebla;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vR = aR; vNiebla = 1.0 - smoothstep(uNiebla.x, uNiebla.y, -mv.z); }`;
const FS_CONO = `uniform vec3 uCol; uniform float uAbre; uniform float uOp; varying float vR; varying float vNiebla;
void main(){ if (vR > uAbre) discard; float a = (1.0 - vR) * (1.0 - vR) * 0.78 + 0.13; float borde = smoothstep(uAbre - 0.07, uAbre, vR) * 0.55 * step(uAbre, 0.999); gl_FragColor = vec4(uCol * (a + borde) * uOp * vNiebla, 1.0); }`;
const VS_CHISPA = `attribute vec3 aDato; attribute vec3 aCol; uniform float uT; uniform float uGolpe; uniform float uArriba; uniform float uPx; varying vec3 vCol;
void main(){ vec3 p; float a;
  if (aDato.x > 0.5) { float f = fract(uT * 0.16 * aDato.z + aDato.y); p = vec3(position.x + sin(uT * 0.8 + aDato.y * 40.0) * 0.05, f * 2.1, position.z); a = uArriba * smoothstep(0.0, 0.08, f) * (1.0 - f) * (1.0 - f); }
  else { float k = max(uGolpe, 0.0); p = vec3(0.0, 1.75, 0.0) + position * (1.0 - exp(-k * 2.6)) * 0.8 + normalize(position) * 0.7; p.y -= k * k * 0.42 * aDato.z; a = uGolpe < 0.0 ? 0.0 : (1.0 - smoothstep(0.5 * aDato.z, 1.7 * aDato.z, k)) * smoothstep(0.0, 0.05, k); if (p.y < 0.02) a = 0.0; }
  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = a > 0.001 ? uPx * (0.5 + aDato.z * 0.5) / -mv.z : 0.0; vCol = aCol * a; }`;
const FS_CHISPA = `varying vec3 vCol; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float n = 1.0 - smoothstep(0.0, 1.0, d); gl_FragColor = vec4(vCol * n * n * 2.6, 1.0); }`;
const VS_REJILLA = `varying vec3 vW; varying float vZ; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vZ = -mv.z; gl_Position = projectionMatrix * mv; }`;
const FS_REJILLA = `uniform vec2 uNiebla; varying vec3 vW; varying float vZ;
float rejilla(vec2 p, float celda, float grosor){ vec2 q = p / celda; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1.0 - clamp(min(g.x, g.y) / grosor, 0.0, 1.0); }
void main(){ float f = 1.0 - smoothstep(uNiebla.x * 0.8, uNiebla.y * 0.9, vZ); float a = rejilla(vW.xz, 0.5, 1.0) * 0.055 + rejilla(vW.xz, 2.5, 1.3) * 0.12; gl_FragColor = vec4(vec3(0.42, 0.66, 1.0) * a * f, 1.0); }`;

/**
 * Cámara por claves: [posición x,y,z, mira x,y,z, campo de visión]. La clave da la dirección de la toma; la distancia
 * y el corrimiento salen del hueco que deja el texto (ver `encuadrar`). H: hueco apaisado. V: hueco alto.
 */
const CLAVES_H = [
  [0, 1.95, 7.6, 0, 1.62, 0, 34],
  [4.9, 2.7, 5.9, 0.1, 1.72, -0.25, 34],
  [6.2, 8.4, -6.2, 0.2, 0, -16.0, 34],
  [3.3, 10.4, -5.8, 0.1, 0, -16.0, 34],
  [-4.4, 7.1, -8.4, -2.2, 0.2, -17.2, 34],
  [4.3, 6.1, -6.9, 0.2, 0.2, -14.6, 34],
  [0, 13.6, -6.8, 0, 0, -16.0, 34],
];
const CLAVES_V = [
  [0, 1.9, 10.6, 0, 1.72, 0, 46],
  [5.4, 3.0, 9.6, 0, 1.72, -0.2, 46],
  [11.8, 13.8, -16.0, 0.2, 0, -16.0, 46],
  [10.6, 14.8, -14.6, 0.1, 0, -16.1, 46],
  [5.0, 9.1, -20.0, -2.2, 0, -17.0, 46],
  [8.5, 9.6, -11.2, 0.4, 0, -14.6, 46],
  [0, 19.4, -5.7, 0, 0, -16, 46],
];
/** Hueco alto con el texto a un lado: la tienda vista desde el poniente, para que la entrada apunte lejos del texto. */
const CLAVES_VL: Record<number, number[]> = { 2: [-11.8, 13.8, -16.0, -0.2, 0, -16.0, 40], 3: [-10.6, 14.8, -14.6, -0.1, 0, -16.1, 40] };

/** Escala del plano (sus unidades → metros de la escena) y dónde queda la tienda. */
const E = 0.0125;
const CZ = -16;
const mx = (px: number) => (px - plano.ANCHO / 2) * E;
const mz = (py: number) => (py - plano.ALTO / 2) * E + CZ;
const alMundo = (pts: readonly (readonly [number, number])[]): [number, number][] => pts.map(([x, y]) => [mx(x), mz(y)]);

/** Lo que debe caber en el hueco en cada paso: caja [centro x,y,z, mitad x,y,z] y cuánto del hueco ocupa (lado a lado, apilado). */
const TIENDA = [0, 0.3, CZ, 3.8, 0.34, 2.3];
const SUJETOS: { lado?: number[]; pila?: number[]; despiece?: boolean; lleno: [number, number] }[] = [
  { lado: [0, 1.47, 0, 1.12, 1.52, 0.4], pila: [0, 1.75, 0, 1.1, 1.22, 0.36], lleno: [0.86, 0.88] },
  { despiece: true, lleno: [0.84, 0.94] },
  { lado: TIENDA, lleno: [0.94, 0.97] },
  { lado: TIENDA, lleno: [0.94, 0.97] },
  { lado: [-2.5, 0.45, -17.3, 1.4, 0.5, 1.05], lleno: [0.56, 0.62] },
  { lado: [-1.6, 0.35, -15.45, 1.95, 0.4, 1.75], lleno: [0.8, 0.86] },
  { lado: TIENDA, lleno: [0.94, 0.97] },
];

/**
 * El estudio que se refleja en el emblema: un cuarto oscuro con tres pantallas de luz. Son seis dibujos chicos (las seis
 * caras de un cubo), sin gestión de color como todo lo demás.
 */
function estudio() {
  const cara = (pinta: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    if (g) {
      const fondo = g.createLinearGradient(0, 0, 0, 128);
      fondo.addColorStop(0, "#141d2b");
      fondo.addColorStop(1, "#05080e");
      g.fillStyle = fondo;
      g.fillRect(0, 0, 128, 128);
      g.filter = "blur(4px)";
      pinta(g);
    }
    return c;
  };
  const caja = (color: string, x: number, y: number, w: number, h: number) => (g: CanvasRenderingContext2D) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const nada = () => {};
  // Orden de three.js: derecha, izquierda, arriba, abajo, atrás (+Z, de donde mira la cámara) y fondo (−Z).
  const t = new THREE.CubeTexture([cara(caja("#5fa9c8", 40, 10, 26, 96)), cara(caja("#d8e6f5", 30, 18, 44, 80)), cara(caja("#ffffff", 22, 34, 84, 40)), cara(nada), cara((g) => { caja("#c9d8ea", 8, 14, 22, 84)(g); caja("#8a6b4a", 92, 40, 16, 60)(g); }), cara(nada)]);
  t.needsUpdate = true;
  return t;
}

function discoTextura(tam: number, paradas: [number, string][]) {
  const c = document.createElement("canvas");
  c.width = c.height = tam;
  const g = c.getContext("2d");
  if (g) {
    const gr = g.createRadialGradient(tam / 2, tam / 2, 0, tam / 2, tam / 2, tam / 2);
    for (const [en, color] of paradas) gr.addColorStop(en, color);
    g.fillStyle = gr;
    g.fillRect(0, 0, tam, tam);
  }
  return new THREE.CanvasTexture(c);
}

const puntosDe = (d: string): [number, number][] =>
  d
    .replace(/Z/g, "")
    .split(/[ML]/)
    .filter((s) => s.trim())
    .map((s) => {
      const [x, y] = s.trim().split(/[ ,]+/).map(Number);
      return [x, y];
    });

/** Borde derecho real del texto (la caja mide más que sus renglones). */
function tintaDerecha(el: HTMLElement) {
  let max = 0;
  const rango = document.createRange();
  const textos = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = textos.nextNode(); n; n = textos.nextNode()) {
    if (!n.nodeValue?.trim()) continue;
    rango.selectNodeContents(n);
    for (const r of rango.getClientRects()) if (r.width > 1 && r.right > max) max = r.right;
  }
  for (const a of el.querySelectorAll("a, ul")) {
    const b = a.getBoundingClientRect();
    if (b.width > 1 && b.right > max) max = b.right;
  }
  return max;
}

export function crearEscena(m: Montaje): Escena {
  const renderer = new THREE.WebGLRenderer({ canvas: m.lienzo, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(crudo(FONDO), 1);
  renderer.info.autoReset = false;
  /** Las luces que derraman; al equipo que va lento es lo primero que se le quita. */
  let brillo = crearBrillo(renderer);
  /** Lo que el vigilante de ritmo le ha quitado a la resolución en esta visita. */
  let rebaja = 0;
  let razon = resolucion(window.devicePixelRatio, rebaja);
  renderer.setPixelRatio(razon);
  const scene = new THREE.Scene();
  const NIEBLA = new THREE.Vector2(9.5, 27);
  const niebla = new THREE.Fog(crudo(FONDO), NIEBLA.x, NIEBLA.y);
  scene.fog = niebla;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 240);
  const rnd = azar(20261206);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const senal = { cian: crudo(SENAL.cian), teal: crudo(SENAL.teal), ambar: crudo(SENAL.ambar), magenta: crudo(SENAL.magenta), coral: crudo(SENAL.coral) };

  // Luces: una principal desde arriba a la izquierda, un contraluz frío y un orbe cálido que ronda al emblema.
  // Las intensidades van en las unidades de three.js (un material mate devuelve luz / π): 0.36, 0.6 y 0.4 por π.
  scene.add(new THREE.HemisphereLight(crudo(0xcfe2ff), crudo(0x0a0f18), 1.13));
  const clave = new THREE.DirectionalLight(crudo(0xffffff), 1.885);
  clave.position.set(-3.5, 5, 6);
  scene.add(clave);
  const contra = new THREE.DirectionalLight(crudo(0x6ec6d9), 1.257);
  contra.position.set(5, 2.5, -5);
  scene.add(contra);
  // El orbe pasa a entre 1.5 y 5 m de las piezas; su caída suave (distancia a la 0.5) da a esa distancia la luz de la muestra.
  const ORBE = 2.86;
  const orbe = new THREE.PointLight(crudo(0xffd9b0), ORBE, 14, 0.5);
  scene.add(orbe);

  const texHalo = discoTextura(256, [[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,0.42)"], [0.6, "rgba(255,255,255,0.08)"], [1, "rgba(255,255,255,0)"]]);
  const texPunto = discoTextura(64, [[0, "rgba(255,255,255,1)"], [0.45, "rgba(255,255,255,0.9)"], [0.6, "rgba(255,255,255,0.25)"], [1, "rgba(255,255,255,0)"]]);
  const luz = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

  // ── Piso: rejilla de tarjeta ─────────────────────────────────────────────────────────────────────────────────
  const rejilla = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.ShaderMaterial({ uniforms: { uNiebla: { value: NIEBLA } }, vertexShader: VS_REJILLA, fragmentShader: FS_REJILLA, ...luz }),
  );
  rejilla.rotation.x = -Math.PI / 2;
  rejilla.position.set(0, 0, -8);
  rejilla.renderOrder = -2;
  scene.add(rejilla);

  // ── Pistas (cintas con brillo propio) ───────────────────────────────────────────────────────────────────────
  type Pistas = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  function mallaDe(c: Cintas, paso: number): Pistas {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(c.pos, 3));
    g.setAttribute("aDist", new THREE.Float32BufferAttribute(c.dist, 1));
    g.setAttribute("aLado", new THREE.Float32BufferAttribute(c.lado, 1));
    g.setAttribute("aRet", new THREE.Float32BufferAttribute(c.ret, 1));
    g.setAttribute("aSem", new THREE.Float32BufferAttribute(c.sem, 1));
    g.setAttribute("aHalo", new THREE.Float32BufferAttribute(c.halo, 1));
    g.setAttribute("aCol", new THREE.Float32BufferAttribute(c.col, 3));
    g.setIndex(c.idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uAlc: { value: 0 }, uPulso: { value: 1 }, uBrillo: { value: 1 }, uPaso: { value: paso }, uNiebla: { value: NIEBLA } },
      vertexShader: VS_CINTA,
      fragmentShader: FS_CINTA,
      side: THREE.DoubleSide,
      ...luz,
    });
    const malla = new THREE.Mesh(g, mat);
    malla.frustumCulled = false;
    malla.renderOrder = 2;
    return malla;
  }

  // Pistas decorativas alrededor del emblema: salen en abanico y se alinean a los ejes, como en una tarjeta.
  const pistas = new Cintas();
  const vias: number[] = [];
  const viasCol: number[] = [];
  {
    const N = 34;
    const R0 = 0.86;
    const tintas = [senal.cian, senal.teal, senal.ambar, senal.magenta, senal.coral];
    const frio = crudo(FRIO);
    for (let i = 0; i < N; i++) {
      const ang = ((i + 0.5) / N) * Math.PI * 2;
      // El sector que apunta a la tienda (−Z) queda libre: por ahí van los buses.
      if (Math.cos(ang - Math.PI * 1.5) > 0.86) continue;
      const d8 = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
      const eje = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
      let x = Math.cos(ang) * R0;
      let z = Math.sin(ang) * R0;
      const pts: [number, number][] = [[x, z]];
      const l1 = 0.35 + rnd() * 1.5;
      const l2 = 0.5 + rnd() * 1.6;
      let l3 = 2.5 + rnd() * 9;
      if (Math.sin(ang) < -0.2) l3 = 1.2 + rnd() * 3.2; // hacia la tienda, cortas
      const dirs = Math.abs(d8 - eje) < 0.01 ? [eje, eje + ((rnd() < 0.5 ? 1 : -1) * Math.PI) / 4, eje] : [d8, eje, eje];
      const largos = [l1, l2, l3];
      for (let k = 0; k < 3; k++) {
        x += Math.cos(dirs[k]) * largos[k];
        z += Math.sin(dirs[k]) * largos[k];
        pts.push([x, z]);
      }
      const col = i % 4 === 1 ? terna(tintas[(i >> 2) % 5], 0.8) : terna(frio, 0.55 + rnd() * 0.5);
      pistas.agregar(pts, 0.012, 0.026 + rnd() * 0.02, col, 0.2 + rnd() * 1.6, rnd());
      // Las vías: los puntos donde termina o dobla una pista.
      vias.push(x, 0.014, z);
      viasCol.push(Math.min(1, col[0] * 1.6), Math.min(1, col[1] * 1.6), Math.min(1, col[2] * 1.6));
      if (rnd() < 0.5) {
        vias.push(pts[2][0], 0.014, pts[2][1]);
        viasCol.push(col[0], col[1], col[2]);
      }
    }
  }
  const mallaPistas = mallaDe(pistas, 4.6);
  scene.add(mallaPistas);
  const geoVias = new THREE.BufferGeometry();
  geoVias.setAttribute("position", new THREE.Float32BufferAttribute(vias, 3));
  geoVias.setAttribute("color", new THREE.Float32BufferAttribute(viasCol, 3));
  const matVias = new THREE.PointsMaterial({ size: 0.13, map: texPunto, vertexColors: true, opacity: 0, ...luz });
  scene.add(new THREE.Points(geoVias, matVias));

  // Los cinco buses, uno por servicio: del emblema al rack de la tienda.
  const EJE_BUS: Punto2[] = [[0, -0.86], [0, -9.6], [-4.75, -14.35], [-4.75, -16.91], [-3.42, -16.91]];
  const buses = new Cintas();
  [senal.cian, senal.teal, senal.ambar, senal.magenta, senal.coral].forEach((c, i) => buses.agregar(desplazar(EJE_BUS, (i - 2) * 0.1), 0.013, 0.04, terna(c), 0, i * 0.2));
  const mallaBuses = mallaDe(buses, 3.4);
  scene.add(mallaBuses);

  // Base del emblema: anillo, onda de cierre y resplandor en el piso.
  function anillo(r1: number, r2: number, color: number, conNiebla = false) {
    const a = new THREE.Mesh(new THREE.RingGeometry(r1, r2, 96), new THREE.MeshBasicMaterial({ color: crudo(color), opacity: 0, side: THREE.DoubleSide, fog: conNiebla, ...luz }));
    a.rotation.x = -Math.PI / 2;
    return a;
  }
  const base = anillo(0.845, 0.86, 0x9fd0ff);
  base.position.y = 0.011;
  scene.add(base);
  const onda = anillo(0.96, 1, 0xffd9a8);
  onda.position.y = 0.016;
  scene.add(onda);
  const charco = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshBasicMaterial({ map: texHalo, color: crudo(0x5f9be0), opacity: 0, fog: false, ...luz }));
  charco.rotation.x = -Math.PI / 2;
  charco.position.y = 0.009;
  charco.renderOrder = -1;
  scene.add(charco);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: texHalo, color: crudo(0x3f79c9), opacity: 0, fog: false, ...luz }));
  aura.scale.set(8.5, 8.5, 1);
  aura.position.set(0, 1.75, -1.2);
  aura.renderOrder = -1;
  scene.add(aura);

  // Polvo en el aire.
  const polvo = (() => {
    const p: number[] = [];
    for (let i = 0; i < 240; i++) p.push((rnd() - 0.5) * 16, rnd() * 6, (rnd() - 0.5) * 14);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: 0.045, map: texPunto, color: crudo(0x9fc4f0), opacity: 0.5, ...luz }));
  })();
  scene.add(polvo);

  // Chispas: el golpe de luz cuando el emblema cierra, y las que suben de la base mientras está armado.
  const chispas = (() => {
    const N = 420;
    const SUBEN = 130;
    const dir = new Float32Array(N * 3);
    const dato = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const tintas = [senal.cian, senal.teal, senal.ambar, senal.magenta, senal.coral, crudo(0xffffff)];
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2;
      const sube = i < SUBEN;
      const r = sube ? 0.35 + rnd() * 0.5 : 1.2 + rnd() * rnd() * 5.5;
      dir.set([Math.cos(a) * r, sube ? 0 : Math.sin(a) * r, sube ? Math.sin(a) * r : (rnd() - 0.4) * 3.2], i * 3);
      dato.set([sube ? 1 : 0, rnd(), 0.5 + rnd()], i * 3);
      tintas[Math.floor(rnd() * tintas.length)].toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(dir, 3));
    g.setAttribute("aDato", new THREE.BufferAttribute(dato, 3));
    g.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uGolpe: { value: -1 }, uArriba: { value: 0 }, uPx: { value: 1 } }, vertexShader: VS_CHISPA, fragmentShader: FS_CHISPA, ...luz });
    const p = new THREE.Points(g, mat);
    p.frustumCulled = false;
    return p;
  })();
  scene.add(chispas);
  // El haz que sale de la base y sostiene al emblema.
  const haz = new THREE.Mesh(
    new THREE.CylinderGeometry(1.08, 0.84, 1.5, 72, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { uOp: { value: 0 }, uCol: { value: crudo(0x6fb4ff) } },
      vertexShader: "varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uOp; uniform vec3 uCol; varying float vY; void main(){ gl_FragColor = vec4(uCol * pow(max(1.0 - vY, 0.0), 2.4) * uOp, 1.0); }",
      side: THREE.DoubleSide,
      ...luz,
    }),
  );
  haz.position.y = 0.76;
  scene.add(haz);

  // ── Emblema en relieve ──────────────────────────────────────────────────────────────────────────────────────
  const K = 2.4 / EMBLEMA_ALTO;
  const CX = EMBLEMA_ANCHO / 2;
  const CY = EMBLEMA_ALTO / 2;
  /** Por capa: a qué fondo va y cuánto relieve tiene. */
  const RELIEVE: Record<string, [number, number]> = { oscuro: [-0.17, 0.09], rojo: [0, 0.1], naranja: [0.035, 0.13], teal: [0.075, 0.14], cian: [0.095, 0.16], magenta: [0.135, 0.17] };
  const hexDe = (c: string) => parseInt(c.slice(1), 16);
  const rgbDe = (c: string): [number, number, number] => [((hexDe(c) >> 16) & 255) / 255, ((hexDe(c) >> 8) & 255) / 255, (hexDe(c) & 255) / 255];
  const GRADOS = new Map(DEGRADADOS.map((g) => [g.id, { x1: g.x1, y1: g.y1, dx: g.x2 - g.x1, dy: g.y2 - g.y1, l2: (g.x2 - g.x1) ** 2 + (g.y2 - g.y1) ** 2, c: g.c.map(rgbDe) }]));

  function solido(pts: [number, number][], cx: number, cy: number, fondo: number, bisel: number) {
    const forma = new THREE.Shape();
    pts.forEach(([px, py], i) => {
      const x = (px - cx) * K;
      const y = -(py - cy) * K;
      if (i) forma.lineTo(x, y);
      else forma.moveTo(x, y);
    });
    forma.closePath();
    return new THREE.ExtrudeGeometry(forma, { depth: fondo, steps: 1, curveSegments: 1, bevelEnabled: bisel > 0, bevelThickness: bisel, bevelSize: bisel, bevelOffset: -bisel, bevelSegments: 1 });
  }
  /** Pinta cada vértice con el color de la pieza; las de degradado, con el mismo degradado del logotipo. */
  function colorear(geo: THREE.BufferGeometry, f: Pieza, cx: number, cy: number) {
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const g = f.grad ? GRADOS.get(f.grad) : undefined;
    const liso = f.clase === "oscuro" ? rgbDe("#18202b") : rgbDe(f.color);
    for (let i = 0; i < pos.count; i++) {
      let rgb = liso;
      if (g) {
        const x = pos.getX(i) / K + cx;
        const y = -pos.getY(i) / K + cy;
        const t = limitar(((x - g.x1) * g.dx + (y - g.y1) * g.dy) / g.l2, 0, 1);
        const [a, b, u] = t < 0.5 ? [g.c[0], g.c[1], t * 2] : [g.c[1], g.c[2], t * 2 - 1];
        rgb = [mezclar(a[0], b[0], u), mezclar(a[1], b[1], u), mezclar(a[2], b[2], u)];
      }
      col.set(rgb, i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }

  const emblema = new THREE.Group();
  emblema.position.set(0, 1.75, 0);
  scene.add(emblema);
  const matArista = new THREE.LineBasicMaterial({ color: crudo(0xffffff), opacity: 0.2, fog: false, ...luz });
  const QI = new THREE.Quaternion();
  const reflejos = estudio();
  // El piso pulido: el mismo emblema de cabeza, debajo de una capa oscura que lo deja a medias y lo apaga con la distancia.
  const espejo = new THREE.Group();
  espejo.scale.y = -1;
  const alReves = new THREE.Group();
  espejo.add(alReves);
  scene.add(espejo);
  const pulido = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.ShaderMaterial({
      uniforms: { uCol: { value: crudo(FONDO) } },
      vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 uCol; varying vec2 vP; void main(){ gl_FragColor = vec4(uCol, mix(0.7, 1.0, smoothstep(0.2, 3.4, length(vP)))); }",
      transparent: true,
      depthWrite: false,
    }),
  );
  pulido.rotation.x = -Math.PI / 2;
  pulido.position.y = 0.002;
  pulido.renderOrder = -3;
  scene.add(pulido);
  type Trozo = {
    /** Su reflejo en el piso. */
    eco: THREE.Mesh;
    malla: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshPhongMaterial>;
    casa: THREE.Vector3;
    capa: number;
    ini: THREE.Vector3;
    qIni: THREE.Quaternion;
    t0: number;
    dur: number;
    /** Estallido al tocar el emblema: hacia dónde sale, cuánto y con qué giro. */
    dirB: THREE.Vector3;
    alc: number;
    ejeB: THREE.Vector3;
    giroB: number;
    brillo: number;
    destello: number;
    llego: boolean;
  };
  const trozos: Trozo[] = [];
  function trozo(f: Pieza, cx: number, cy: number, capa: number, esPlaca: boolean) {
    const [fondo, relieve] = RELIEVE[f.clase];
    const geo = solido(puntosDe(f.d), cx, cy, relieve + (esPlaca ? 0 : (rnd() - 0.5) * 0.05), esPlaca ? 0.01 : 0.011);
    colorear(geo, f, cx, cy);
    const mat = new THREE.MeshPhongMaterial({
      color: crudo(0xffffff),
      vertexColors: true,
      emissive: crudo(esPlaca ? 0x0b1017 : hexDe(f.color)),
      emissiveIntensity: esPlaca ? 0.7 : 0.3,
      specular: crudo(esPlaca ? 0x1e2935 : 0x56657a),
      shininess: esPlaca ? 36 : 48,
      flatShading: true,
      transparent: true,
      opacity: 0,
      fog: false,
      envMap: reflejos,
      combine: THREE.AddOperation,
      reflectivity: esPlaca ? 0.2 : 0.26,
    });
    const malla = new THREE.Mesh(geo, mat);
    malla.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), matArista));
    const casa = V((cx - CX) * K, -(cy - CY) * K, fondo);
    const dir = V(casa.x, casa.y, 0);
    if (dir.lengthSq() < 0.0001) dir.set(rnd() - 0.5, rnd() - 0.5, 0);
    dir.normalize();
    const lejos = 2.4 + rnd() * 3.4;
    const ini = V(casa.x + dir.x * lejos + (rnd() - 0.5) * 1.6, casa.y + dir.y * lejos + (rnd() - 0.5) * 1.6, casa.z + (rnd() < 0.45 ? -(2.5 + rnd() * 6) : 1.5 + rnd() * 3.6));
    const eje = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const qIni = new THREE.Quaternion().setFromAxisAngle(eje, (rnd() < 0.5 ? -1 : 1) * (1.2 + rnd() * 2.4));
    const angulo = (Math.atan2(casa.y, casa.x) + Math.PI) / (Math.PI * 2);
    // Las placas del fondo llegan primero; los fragmentos, por capas y dando la vuelta al hexágono.
    const t0 = esPlaca ? 0.1 : 0.35 + 1.05 * (0.42 * (capa / 4) + 0.43 * angulo + 0.15 * rnd());
    malla.visible = false;
    emblema.add(malla);
    const eco = new THREE.Mesh(geo, mat);
    eco.matrix = malla.matrix;
    eco.matrixAutoUpdate = false;
    eco.renderOrder = -4;
    alReves.add(eco);
    trozos.push({ malla, eco, casa, capa, ini, qIni, t0, dur: esPlaca ? 0.9 : 0.95 + rnd() * 0.35, dirB: V(dir.x, dir.y, (rnd() - 0.5) * 1.4).normalize(), alc: 0.8 + rnd() * 1.7, ejeB: eje, giroB: (rnd() - 0.5) * 4.4, brillo: mat.emissiveIntensity, destello: 0, llego: false });
  }
  for (const p of PIEZAS) {
    if (p.clase !== "oscuro") continue;
    const pts = puntosDe(p.d);
    trozo(p, pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length, -1, true);
  }
  for (const f of FRAGMENTOS) trozo(f, f.cx, f.cy, ORDEN.indexOf(f.clase), false);
  const mallas = trozos.map((o) => o.malla);

  // Eje del despiece: la línea punteada que atraviesa las capas.
  const ejeDespiece = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([V(0, 0, -2.5), V(0, 0, 2.1)]),
    new THREE.LineDashedMaterial({ color: crudo(0xbcd8ff), dashSize: 0.07, gapSize: 0.06, transparent: true, opacity: 0, depthWrite: false, fog: false }),
  );
  ejeDespiece.computeLineDistances();
  emblema.add(ejeDespiece);

  // ── La tienda de ejemplo ────────────────────────────────────────────────────────────────────────────────────
  const sitio = new THREE.Group();
  sitio.visible = false;
  scene.add(sitio);
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(600 * E, 360 * E), new THREE.MeshBasicMaterial({ color: crudo(0x0c1727), transparent: true, opacity: 0 }));
  piso.rotation.x = -Math.PI / 2;
  piso.position.set(mx(320), 0.004, mz(200));
  piso.renderOrder = -1;
  sitio.add(piso);
  const zonas = plano.ZONAS.map(({ rect: [x, y, w, h], senal: s }) => {
    const z = new THREE.Mesh(new THREE.PlaneGeometry(w * E, h * E), new THREE.MeshBasicMaterial({ color: senal[s], opacity: 0, ...luz }));
    z.rotation.x = -Math.PI / 2;
    z.position.set(mx(x + w / 2), 0.008, mz(y + h / 2));
    sitio.add(z);
    return z;
  });

  // El plano dibujado: muros, puertas y muebles, en el orden en que se trazan.
  const MUEBLES = [...plano.GONDOLAS, ...plano.REFRIGERADORES, ...plano.TARIMAS, ...plano.EXHIBIDORES, plano.MOSTRADOR, plano.RACK];
  const trazo: number[] = [];
  const seg = (x1: number, y1: number, x2: number, y2: number) => trazo.push(mx(x1), 0.014, mz(y1), mx(x2), 0.014, mz(y2));
  for (const [x1, y1, x2, y2] of [...plano.MUROS, ...plano.PUERTAS]) seg(x1, y1, x2, y2);
  for (const [x, y, w, h] of MUEBLES) {
    seg(x, y, x + w, y);
    seg(x + w, y, x + w, y + h);
    seg(x + w, y + h, x, y + h);
    seg(x, y + h, x, y);
  }
  const geoTrazo = new THREE.BufferGeometry();
  geoTrazo.setAttribute("position", new THREE.Float32BufferAttribute(trazo, 3));
  geoTrazo.setDrawRange(0, 0);
  const lineasPlano = new THREE.LineSegments(geoTrazo, new THREE.LineBasicMaterial({ color: crudo(0x9fd4ff), transparent: true, opacity: 0.75 }));
  sitio.add(lineasPlano);
  const N_TRAZO = trazo.length / 3;

  // El alzado: muros y muebles que suben del plano.
  const alzado = new THREE.Group();
  alzado.visible = false;
  sitio.add(alzado);
  const matMuro = new THREE.MeshPhongMaterial({ color: crudo(0x1a2a44), emissive: crudo(0x0a1626), specular: crudo(0x3c5676), shininess: 24, flatShading: true });
  const matMueble = new THREE.MeshPhongMaterial({ color: crudo(0x132036), emissive: crudo(0x081120), specular: crudo(0x2c405c), shininess: 18, flatShading: true });
  const matFilo = new THREE.LineBasicMaterial({ color: crudo(0xa9d9ff), transparent: true, opacity: 0.62 });
  const matFilo2 = new THREE.LineBasicMaterial({ color: crudo(0x8fc2ee), transparent: true, opacity: 0.3 });
  function caja(cx: number, cz: number, w: number, alto: number, d: number, mat: THREE.Material, filo: THREE.Material, giro = 0) {
    const g = new THREE.BoxGeometry(w, alto, d);
    const c = new THREE.Mesh(g, mat);
    c.position.set(cx, alto / 2, cz);
    c.rotation.y = giro;
    c.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), filo));
    alzado.add(c);
  }
  function muro([x1, y1, x2, y2]: plano.Tramo, grosor: number) {
    const [ax, az, bx, bz] = [mx(x1), mz(y1), mx(x2), mz(y2)];
    caja((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) + grosor, 0.5, grosor, matMuro, matFilo, -Math.atan2(bz - az, bx - ax));
  }
  plano.MUROS.forEach((s) => muro(s, 0.07));
  plano.PUERTAS.forEach((s) => muro(s, 0.035));
  const mueble = ([x, y, w, h]: plano.Rect, alto: number) => caja(mx(x + w / 2), mz(y + h / 2), w * E, alto, h * E, matMueble, matFilo2);
  plano.GONDOLAS.forEach((r) => mueble(r, 0.3));
  plano.REFRIGERADORES.forEach((r) => mueble(r, 0.4));
  plano.TARIMAS.forEach((r) => mueble(r, 0.2));
  plano.EXHIBIDORES.forEach((r) => mueble(r, 0.22));
  mueble(plano.MOSTRADOR, 0.24);

  const vida = surtir(sitio, alzado, { E, mx, mz, crudo, rnd, senal });

  // Cámaras, cada una con lo que de verdad alcanza a ver (los muebles y los muros le tapan, como en el simulador).
  // Cuerpo de bala con su visera, el aro oscuro y el lente encendido, mirando hacia +Z.
  const geoCamara = new THREE.CylinderGeometry(0.052, 0.052, 0.19, 20).rotateX(Math.PI / 2);
  const geoAro = new THREE.CylinderGeometry(0.057, 0.057, 0.05, 20).rotateX(Math.PI / 2).translate(0, 0, 0.08);
  const geoLente = new THREE.CircleGeometry(0.03, 18).translate(0, 0, 0.107);
  const matCamara = new THREE.MeshPhongMaterial({ color: crudo(0xe6eef7), emissive: crudo(0x4a5868), specular: crudo(0xffffff), shininess: 60 });
  const matAro = new THREE.MeshPhongMaterial({ color: crudo(0x18222f), specular: crudo(0x8fb4d8), shininess: 60 });
  const matLente = new THREE.MeshBasicMaterial({ color: crudo(0x9beeff) });
  const camaras = plano.CAMARAS.map((c) => {
    const orilla = plano.conoDeVision(c);
    const pos = [mx(c.x), 0.03, mz(c.y)];
    const aR = [0];
    const borde = [V(mx(c.x), 0.032, mz(c.y))];
    for (const p of orilla) {
      pos.push(mx(p.x), 0.03, mz(p.y));
      aR.push(p.r);
      borde.push(V(mx(p.x), 0.032, mz(p.y)));
    }
    borde.push(borde[0]);
    const idx: number[] = [];
    for (let k = 1; k < orilla.length; k++) idx.push(0, k, k + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aR", new THREE.Float32BufferAttribute(aR, 1));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({ uniforms: { uCol: { value: senal.cian.clone() }, uAbre: { value: 0 }, uOp: { value: 1 }, uNiebla: { value: NIEBLA } }, vertexShader: VS_CONO, fragmentShader: FS_CONO, side: THREE.DoubleSide, ...luz });
    const cono = new THREE.Mesh(g, mat);
    cono.renderOrder = 1;
    cono.frustumCulled = false;
    sitio.add(cono);
    const dir = (c.dir * Math.PI) / 180;
    const cuerpo = new THREE.Mesh(geoCamara, matCamara);
    cuerpo.add(new THREE.Mesh(geoAro, matAro), new THREE.Mesh(geoLente, matLente));
    cuerpo.position.set(mx(c.x), 0.56, mz(c.y));
    cuerpo.rotation.set(0.32, Math.atan2(Math.cos(dir), Math.sin(dir)), 0, "YXZ");
    cuerpo.scale.setScalar(0.001);
    sitio.add(cuerpo);
    const contorno = new THREE.Line(new THREE.BufferGeometry().setFromPoints(borde), new THREE.LineBasicMaterial({ color: senal.cian, transparent: true, opacity: 0 }));
    sitio.add(contorno);
    const poste = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(mx(c.x), 0.03, mz(c.y)), V(mx(c.x), 0.56, mz(c.y))]), new THREE.LineBasicMaterial({ color: senal.cian, transparent: true, opacity: 0 }));
    sitio.add(poste);
    return { mat, cuerpo, poste, contorno, ancla: V(mx(c.x), 0.6, mz(c.y)) };
  });

  // Puntos de acceso con sus ondas, y el cableado por charola hasta el rack.
  const antenas = plano.ANTENAS.map(([x, y]) => {
    const disco = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.035, 28), new THREE.MeshBasicMaterial({ color: crudo(0xbff5e6) }));
    disco.position.set(mx(x), 0.58, mz(y));
    disco.scale.setScalar(0.001);
    sitio.add(disco);
    const ondas = [0, 1, 2].map(() => {
      const r = anillo(0.965, 1, SENAL.teal, true);
      r.position.set(mx(x), 0.035, mz(y));
      sitio.add(r);
      return r;
    });
    return { disco, ondas, ancla: V(mx(x), 0.62, mz(y)) };
  });
  const cables = new Cintas();
  {
    let camara = 0;
    let antena = 0;
    for (const r of plano.rutasDeCable()) {
      const pts = alMundo(r.puntos);
      if (r.tipo === "charola") cables.agregar(pts, 0.6, 0.034, terna(senal.teal, 0.85), 0, 0.1);
      else if (r.tipo === "camara") cables.agregar(pts, 0.6, 0.024, terna(senal.cian, 0.8), r.retardo * E, camara++ * 0.17);
      else cables.agregar(pts, 0.6, 0.024, terna(senal.teal), r.retardo * E, 0.5 + antena++ * 0.21);
    }
  }
  const mallaCables = mallaDe(cables, 2.6);
  sitio.add(mallaCables);

  // Rack, con sus luces.
  const [rackAncho, rackFondo] = [plano.RACK[2] * E, plano.RACK[3] * E];
  const rack = new THREE.Group();
  rack.position.set(mx(plano.RACK_X), 0, mz(plano.RACK_Y));
  rack.scale.set(1, 0.001, 1);
  sitio.add(rack);
  {
    const g = new THREE.BoxGeometry(rackAncho, 0.96, rackFondo);
    const cuerpo = new THREE.Mesh(g, new THREE.MeshPhongMaterial({ color: crudo(0x1b2433), emissive: crudo(0x120d04), specular: crudo(0x8c6a2a), shininess: 40, flatShading: true }));
    cuerpo.position.y = 0.48;
    cuerpo.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: senal.ambar, transparent: true, opacity: 0.9 })));
    rack.add(cuerpo);
  }
  const leds: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  const geoLed = new THREE.PlaneGeometry(0.05, 0.022);
  for (let i = 0; i < 10; i++) {
    const color = i % 3 ? senal.ambar : senal.teal;
    const frente = new THREE.Mesh(geoLed, new THREE.MeshBasicMaterial({ color, transparent: true }));
    frente.position.set(i % 2 ? 0.07 : -0.07, 0.16 + (i >> 1) * 0.16, rackFondo / 2 + 0.004);
    const costado = new THREE.Mesh(geoLed, new THREE.MeshBasicMaterial({ color, transparent: true }));
    costado.position.set(-rackAncho / 2 - 0.004, frente.position.y, i % 2 ? 0.08 : -0.08);
    costado.rotation.y = -Math.PI / 2;
    rack.add(frente, costado);
    leds.push(frente, costado);
  }
  const brilloRack = new THREE.Sprite(new THREE.SpriteMaterial({ map: texHalo, color: senal.ambar, opacity: 0, ...luz }));
  brilloRack.scale.set(2.6, 2.6, 1);
  brilloRack.position.set(mx(plano.RACK_X), 0.5, mz(plano.RACK_Y));
  sitio.add(brilloRack);

  // Soporte: el aviso que viaja del rack a la cámara de acceso.
  const chispa = new THREE.Sprite(new THREE.SpriteMaterial({ map: texHalo, color: senal.magenta, opacity: 0, ...luz }));
  chispa.scale.set(0.7, 0.7, 1);
  sitio.add(chispa);
  const rutaSoporte = alMundo(plano.rutaDeSoporte());
  const tramos = rutaSoporte.slice(1).map((p, i) => Math.hypot(p[0] - rutaSoporte[i][0], p[1] - rutaSoporte[i][1]));
  const largoSoporte = tramos.reduce((a, b) => a + b, 0);
  function enRuta(u: number): [number, number] {
    let d = u * largoSoporte;
    for (let i = 0; i < tramos.length; i++) {
      if (d <= tramos[i] || i === tramos.length - 1) {
        const f = limitar(d / tramos[i], 0, 1);
        return [mezclar(rutaSoporte[i][0], rutaSoporte[i + 1][0], f), mezclar(rutaSoporte[i][1], rutaSoporte[i + 1][1], f)];
      }
      d -= tramos[i];
    }
    return rutaSoporte[0];
  }

  // ── Rótulos del documento anclados a la escena ──────────────────────────────────────────────────────────────
  const ANCLAS: Record<Rotulo, THREE.Vector3> = { sitio: V(mx(20) - 0.15, 0.5, mz(20) - 0.15), cam1: camaras[0].ancla, cam4: camaras[3].ancla, ap1: antenas[0].ancla, rack: V(mx(plano.RACK_X), 1.0, mz(plano.RACK_Y)), aviso: camaras[0].ancla };
  const rotulos = (Object.keys(ANCLAS) as Rotulo[]).flatMap((id) => {
    const el = m.notas[id];
    return el ? [{ id, el, texto: el.querySelector<HTMLElement>("b"), p: ANCLAS[id], op: -1, ancho: 200, izq: false, corre: 0 }] : [];
  });
  let estadoAviso = "";
  let opTablero = -1;

  // ── Encuadre: la cámara se coloca para que el sujeto de cada paso quepa en el hueco que deja el texto ────────
  const mqApilado = window.matchMedia(APILADO);
  const POSES: number[][] = [];
  const huecos: { cima: number; der: number }[] = [];
  let apilado = false;
  let sepDespiece = 0.62;
  /** Cuánto hay que deslizar la tira para dejar cada paso en su sitio (teléfono). */
  let anclasTira: number[] = [];
  /** Alto de la sección de un paso, en px; 0 si los pasos van lado a lado (apilado) o todavía no se mide. */
  let pasoPx = 0;
  let veloCima = -1;
  let veloDer = -1;
  let W = 0;
  let H = 0;
  const camP = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
  const esquina = V(0, 0, 0);
  const centroCaja = V(0, 0, 0);

  function encuadrar() {
    if (!W || !H) return;
    apilado = mqApilado.matches;
    sepDespiece = apilado ? 0.42 : 0.62;
    const izq = m.marco.getBoundingClientRect().left;
    camP.aspect = W / H;
    // Apilado: la tira mide lo que sus tarjetas y llega al pie de la pantalla. La orilla de arriba de cada tarjeta se
    // mide dentro de la tira; para saber dónde queda en la pantalla se le suma lo que la tira deja libre arriba.
    const sobreLaTira = apilado ? Math.max(0, H - m.tira.offsetHeight) : 0;
    for (let k = 0; k <= PASOS; k++) {
      const el = m.cajas[k];
      const seccion = el.parentElement as HTMLElement;
      const cima = (el.offsetParent === seccion ? el.offsetTop : el.offsetTop - seccion.offsetTop) + (k > 0 ? sobreLaTira : 0);
      let x0: number;
      let x1: number;
      let y0: number;
      let y1: number;
      if (apilado) {
        x0 = W * 0.04;
        x1 = W * 0.96;
        // El encabezado del sitio tapa los primeros 62 px del lienzo en todos los pasos.
        y0 = 66;
        y1 = cima - H * 0.02;
        if (k === PASOS && m.tablero) y0 = m.tablero.offsetTop + m.tablero.offsetHeight + 10;
        if (y1 - y0 < H * 0.2) y1 = y0 + H * 0.2;
      } else {
        x0 = tintaDerecha(el) - izq + W * 0.035;
        x1 = W * 0.975;
        y0 = k === 0 ? 76 : H * 0.05;
        y1 = H - 74;
        // En el último paso la tienda queda entera debajo del tablero, sin que le tape la esquina.
        if (k === PASOS && m.tablero) y0 = m.tablero.offsetTop + m.tablero.offsetHeight + 8;
        if (x1 - x0 < W * 0.25) x0 = x1 - W * 0.25;
        if (y1 - y0 < H * 0.3) y0 = y1 - H * 0.3;
      }
      const fw = x1 - x0;
      const fh = y1 - y0;
      const sujeto = SUJETOS[k];
      const usaV = k < 2 ? apilado : fw / fh < 0.9 && (apilado || !!CLAVES_VL[k]);
      const c = usaV ? (!apilado && CLAVES_VL[k]) || CLAVES_V[k] : CLAVES_H[k];
      const caja = sujeto.despiece ? [0, 1.75, 0, 1.16, 1.28, 2 * sepDespiece + 0.36] : (apilado && sujeto.pila) || (sujeto.lado as number[]);
      const lleno = sujeto.lleno[apilado ? 1 : 0];
      let kd = 1;
      let [bx0, bx1, by0, by1] = [0, 0, 0, 0];
      camP.fov = c[6];
      camP.updateProjectionMatrix();
      for (let it = 0; it < 5; it++) {
        camP.position.set(c[3] + (c[0] - c[3]) * kd, c[4] + (c[1] - c[4]) * kd, c[5] + (c[2] - c[5]) * kd);
        camP.lookAt(c[3], c[4], c[5]);
        camP.updateMatrixWorld();
        bx0 = by0 = 1e9;
        bx1 = by1 = -1e9;
        for (let e8 = 0; e8 < 8; e8++) {
          esquina.set(caja[0] + (e8 & 1 ? 1 : -1) * caja[3], caja[1] + (e8 & 2 ? 1 : -1) * caja[4], caja[2] + (e8 & 4 ? 1 : -1) * caja[5]).project(camP);
          const sx = (esquina.x * W) / 2;
          const sy = (-esquina.y * H) / 2;
          bx0 = Math.min(bx0, sx);
          bx1 = Math.max(bx1, sx);
          by0 = Math.min(by0, sy);
          by1 = Math.max(by1, sy);
        }
        const g = Math.max((bx1 - bx0) / (fw * lleno), (by1 - by0) / (fh * lleno));
        if (Math.abs(g - 1) < 0.008) break;
        kd *= g;
      }
      const dist = camP.position.distanceTo(centroCaja.set(caja[0], caja[1], caja[2]));
      POSES[k] = [camP.position.x, camP.position.y, camP.position.z, c[3], c[4], c[5], ((x0 + x1) / 2 - W / 2 - (bx0 + bx1) / 2) / W, ((y0 + y1) / 2 - H / 2 - (by0 + by1) / 2) / H, c[6], dist * 1.22, dist * 3.45];
      huecos[k] = { cima, der: apilado ? 0 : x0 - W * 0.035 };
    }
    veloCima = veloDer = -1;
    // De qué lado de su punto va cada rótulo: se decide aquí, con la cámara quieta en el paso donde se lee, y no se
    // toca hasta el siguiente encuadre. Decidido en cada cuadro, el rótulo brincaba de lado a media transición.
    for (const n of rotulos) {
      // El texto se vuelve a medir: cambia con la letra del sitio ya cargada y de teléfono a escritorio.
      n.ancho = n.texto?.offsetWidth || n.ancho;
      const a = POSES[PASO_DE_ROTULO[n.id] ?? -1];
      if (!a) continue;
      camP.fov = a[8];
      camP.position.set(a[0], a[1], a[2]);
      camP.lookAt(a[3], a[4], a[5]);
      camP.setViewOffset(W, H, -a[6] * W, -a[7] * H, W, H);
      camP.updateMatrixWorld();
      n.izq = rotuloALaIzquierda((esquina.copy(n.p).project(camP).x * 0.5 + 0.5) * W, W);
      n.el.toggleAttribute("data-izq", n.izq);
    }
    camP.clearViewOffset();
    // Las mismas anclas que usa el paginador de la tira: así el botón «siguiente» deja la escena justo en un paso.
    anclasTira = anclasDeTira(
      m.cajas.slice(1).map((caja) => (caja.parentElement as HTMLElement).offsetLeft),
      Math.max(0, m.tira.scrollWidth - m.tira.clientWidth),
    );
    // Lo que mide un paso en el documento: de una sección a la siguiente. Apiladas van lado a lado y da 0.
    pasoPx = Math.max(0, (m.cajas[2].parentElement as HTMLElement).offsetTop - (m.cajas[1].parentElement as HTMLElement).offsetTop);
  }

  const pose = new Array<number>(11).fill(0);
  /** La toma que había justo antes de girar la pantalla y cuánto falta (1 → 0) para llegar al nuevo encuadre. */
  const poseGiro = new Array<number>(11).fill(0);
  let giro = 0;
  /** Lo que tarda la cámara en acomodarse cuando la pantalla gira, en segundos. */
  const DURA_GIRO = 0.9;
  const mira = V(0, 0, 0);
  function calcularPose(s: number) {
    const i = Math.min(Math.floor(s), PASOS - 1);
    let f = limitar(s - i, 0, 1);
    const a = POSES[i];
    const b = POSES[i + 1];
    // El velo acompaña al texto del paso.
    const cima = Math.round(mezclar(huecos[i].cima, huecos[i + 1].cima, f));
    const der = Math.round(mezclar(huecos[i].der, huecos[i + 1].der, f));
    if (cima !== veloCima) m.velo.style.setProperty("--cima", `${(veloCima = cima)}px`);
    if (der !== veloDer) m.velo.style.setProperty("--der", `${(veloDer = der)}px`);
    f = mezclar(f, f * f * (3 - 2 * f), 0.7);
    for (let k = 0; k < 11; k++) pose[k] = mezclar(a[k], b[k], f);
  }

  // ── Estado ──────────────────────────────────────────────────────────────────────────────────────────────────
  const reloj = { t: m.armado ? 30 : 0, t0: m.armado ? -30 : 0, pausa: m.enPausa, fijo: false, ultimo: 0, estallido: -99 };
  let sObj = 0;
  let sSuave = 0;
  /** Apilado: por dónde vienen las tarjetas, en px: negativo, lo que les falta para llegar al pie de la portada; positivo, lo que ya la subieron. */
  let empuje = 0;
  let porEncuadrar = true;
  const raton = { x: 0, y: 0, sx: 0, sy: 0 };
  const resalte = [0, 0, 0, 0, 0];
  let piezaFija = -1;
  let piezaAuto = 0;
  let pasoAvisado = -1;
  let visible = true;
  let cuadroId = 0;
  let opTexto = 1;
  let muerta = false;
  let armadoAvisado = false;
  const tmp = V(0, 0, 0);
  const tmp2 = V(0, 0, 0);
  const q = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const proy = V(0, 0, 0);

  function medir() {
    const w = m.marco.clientWidth;
    const h = m.marco.clientHeight;
    // La densidad de la pantalla cambia a media visita (el zoom del navegador, la ventana que pasa a otra pantalla) y
    // no siempre con un aviso de cambio de tamaño: se lee en cada cuadro y se pinta a la nueva.
    const densidad = resolucion(window.devicePixelRatio, rebaja);
    if (w !== W || h !== H || densidad !== razon || porEncuadrar) {
      // Al girar la pantalla (de pie ↔ acostada) la cámara no brinca a su nuevo encuadre: se desliza desde donde iba.
      if (W && H && w && h && w > h !== W > H) {
        for (let k = 0; k < 11; k++) poseGiro[k] = pose[k];
        giro = 1;
      }
      W = w;
      H = h;
      porEncuadrar = false;
      if (densidad !== razon) renderer.setPixelRatio((razon = densidad));
      renderer.setSize(w, h, false);
      camera.aspect = w / (h || 1);
      encuadrar();
    }
    const alto = h || 1;
    // El escenario lleva la portada (una pantalla) y luego los pasos: seis en escritorio; apilado, una pantalla más.
    const tope = Math.max(1, Math.round((m.escenario.offsetHeight - alto) / (pasoPx || alto)));
    sObj = pasoDesde(avanceVertical(-m.escenario.getBoundingClientRect().top, alto, pasoPx), tarjetaEnTira(m.tira.scrollLeft, anclasTira), tope);
    // Apilado: la portada va pegada arriba hasta que las tarjetas la empujan. Se lee de dónde están una y otras, sin
    // suavizar: el texto de la portada va con la página y responde con el dedo.
    empuje = 0;
    if (apilado) {
      const portada = (m.cajas[0].parentElement as HTMLElement).getBoundingClientRect();
      empuje = empujeDeTarjetas(portada.top, portada.bottom, m.tira.getBoundingClientRect().top);
    }
  }

  function ponerRotulo(n: (typeof rotulos)[number], opacidad: number) {
    let op = Math.round(opacidad * 50) / 50;
    if (op <= 0) {
      if (n.op !== 0) n.el.style.opacity = String((n.op = 0));
      return;
    }
    proy.copy(n.p).project(camera);
    let x = (proy.x * 0.5 + 0.5) * W;
    let y = (-proy.y * 0.5 + 0.5) * H;
    if (proy.z > 1) op = 0;
    if (n.id === "sitio") {
      x = limitar(x, Math.min(W - 12, n.ancho + 22), W - 12);
      y = limitar(y, 46, H - 12);
    } else {
      y = limitar(y, 64, H - 12);
      // El texto no se sale del lienzo: se recorre lo que haga falta (su punto no) y se apaga si el punto llega a la orilla.
      const acomodo = acomodoDeRotulo(x, n.ancho, n.izq, W);
      op = Math.round(op * acomodo.vista * 50) / 50;
      const corre = Math.round(acomodo.corre);
      if (corre !== n.corre) n.el.style.setProperty("--corre", `${(n.corre = corre)}px`);
    }
    n.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    if (n.op !== op) n.el.style.opacity = String((n.op = op));
  }

  function pintar(dt: number) {
    const t = reloj.t;
    const ti = t - reloj.t0;
    const s = sSuave;
    const c = capas(s);
    calcularPose(s);
    if (giro > 0) {
      giro = Math.max(0, giro - dt / DURA_GIRO);
      const f = 1 - giro;
      const e = 1 - (1 - f) * (1 - f) * (1 - f);
      for (let k = 0; k < 11; k++) pose[k] = mezclar(poseGiro[k], pose[k], e);
    }
    camera.fov = pose[8];
    raton.sx += (raton.x - raton.sx) * Math.min(1, dt * 4);
    raton.sy += (raton.y - raton.sy) * Math.min(1, dt * 4);
    const deriva = reloj.pausa ? 0 : 1;
    camera.position.set(pose[0] + raton.sx * 0.35 + Math.sin(t * 0.21) * 0.12 * deriva, pose[1] - raton.sy * 0.2 + Math.sin(t * 0.17 + 1) * 0.06 * deriva, pose[2]);
    camera.lookAt(mira.set(pose[3], pose[4], pose[5]));
    camera.setViewOffset(W, H, -pose[6] * W, -pose[7] * H, W, H);
    NIEBLA.set(pose[9], pose[10]);
    niebla.near = NIEBLA.x;
    niebla.far = NIEBLA.y;

    // Emblema
    emblema.visible = espejo.visible = chispas.visible = haz.visible = c.emblema;
    if (c.emblema) {
      const e = c.despiece;
      const pieza = piezaFija < 0 ? piezaAuto : piezaFija;
      let hayResalte = 0;
      for (let i = 0; i < 5; i++) {
        const meta = s > 0.6 && s < 1.6 && CAPA_DE_SERVICIO[pieza] === i ? 1 : 0;
        resalte[i] += (meta - resalte[i]) * Math.min(1, dt * 7);
        hayResalte = Math.max(hayResalte, resalte[i]);
      }
      let B = 0;
      const xb = (t - reloj.estallido) / 1.9;
      if (xb >= 0 && xb < 1) B = xb < 0.26 ? saleCubo(xb / 0.26) : 1 - entraSale((xb - 0.26) / 0.74);
      const cierre = ti > T_LISTO ? Math.exp(-(ti - T_LISTO) * 2.6) : 0;
      for (const o of trozos) {
        const a = limitar((ti - o.t0) / o.dur, 0, 1);
        if (a <= 0) {
          o.malla.visible = o.eco.visible = false;
          o.llego = false;
          continue;
        }
        o.malla.visible = true;
        const res = o.capa >= 0 ? resalte[o.capa] : 0;
        tmp.set(o.casa.x * (1 + 0.05 * e), o.casa.y * (1 + 0.05 * e), o.casa.z + (o.capa - 2) * sepDespiece * e + res * 0.24);
        tmp2.lerpVectors(o.ini, tmp, saleExpo(a));
        if (B > 0) tmp2.addScaledVector(o.dirB, B * o.alc);
        o.malla.position.copy(tmp2);
        q.copy(o.qIni).slerp(QI, saleCubo(a));
        if (B > 0) q.multiply(qb.setFromAxisAngle(o.ejeB, B * o.giroB));
        o.malla.quaternion.copy(q);
        // Lo que todavía viene de abajo del piso no tiene reflejo: saldría por encima.
        o.eco.visible = tmp2.y > -1.6;
        if (a >= 1 && !o.llego) {
          o.llego = true;
          o.destello = reloj.fijo ? 0 : 1;
        }
        o.destello *= Math.exp(-dt * 5);
        const op = limitar(a * 5, 0, 1);
        const mat = o.malla.material;
        if (mat.opacity !== op) {
          mat.opacity = op;
          mat.transparent = op < 1;
          mat.needsUpdate = true;
        }
        mat.emissiveIntensity = o.brillo * (1 - 0.6 * hayResalte * (1 - res)) + res * 0.24 + o.destello * 0.5 + cierre * 0.22 + B * 0.3;
      }
      const flota = reloj.pausa ? 0 : 1;
      emblema.position.y = 1.75 + Math.sin(t * 0.9) * 0.035 * flota * (1 - e);
      emblema.rotation.y = raton.sx * 0.42 * (1 - e * 0.6) + Math.sin(t * 0.42) * 0.1 * flota;
      emblema.rotation.x = raton.sy * 0.16 * (1 - e) + Math.sin(t * 0.31 + 2) * 0.03 * flota;
      alReves.position.copy(emblema.position);
      alReves.rotation.copy(emblema.rotation);
      chispas.material.uniforms.uT.value = t;
      chispas.material.uniforms.uGolpe.value = reloj.pausa ? -1 : ti - T_LISTO + 0.05;
      chispas.material.uniforms.uArriba.value = suave(1.9, T_LISTO + 0.6, ti) * (1 - suave(0.1, 0.8, s));
      chispas.material.uniforms.uPx.value = H * razon * 0.055;
      haz.material.uniforms.uOp.value = (0.2 + cierre * 0.5) * suave(1.7, T_LISTO + 0.4, ti) * (1 - suave(0.05, 0.6, s));
      ejeDespiece.material.opacity = e * 0.55;
      matArista.opacity = 0.2 + cierre * 0.5;
      const prende = suave(1.7, T_LISTO + 0.4, ti);
      base.material.opacity = 0.4 * prende * (1 - suave(1.6, 2.2, s));
      charco.material.opacity = (0.22 + cierre * 0.45) * prende * (1 - suave(1.4, 2.2, s));
      aura.material.opacity = (0.34 + cierre * 0.3) * suave(0.5, T_LISTO, ti) * (1 - suave(0.4, 1.3, s));
      const xo = ti - T_LISTO;
      onda.visible = xo > 0 && xo < 1.3;
      if (onda.visible) {
        onda.scale.setScalar(0.7 + saleCubo(xo / 1.3) * 3.4);
        onda.material.opacity = (1 - xo / 1.3) * 0.7;
      }
      orbe.position.set(Math.cos(t * 0.7) * 3.2, 2.2 + Math.sin(t * 0.9) * 1.2, 2.6 + Math.sin(t * 0.7) * 1.4);
      orbe.intensity = ORBE * (1 - suave(1.5, 2.3, s));
    } else {
      base.material.opacity = charco.material.opacity = aura.material.opacity = 0;
      onda.visible = false;
      orbe.intensity = 0;
    }

    // Pistas y buses
    const crece = Math.max(0, ti - (T_LISTO - 0.35));
    const pulso = reloj.pausa ? 0 : 1;
    let u = mallaPistas.material.uniforms;
    u.uT.value = t;
    u.uAlc.value = crece * 6.5;
    u.uPulso.value = pulso;
    u.uBrillo.value = 1 - 0.5 * suave(1.2, 2.2, s);
    u = mallaBuses.material.uniforms;
    u.uT.value = t;
    u.uAlc.value = crece * 8;
    u.uPulso.value = pulso;
    u.uBrillo.value = 1 + 0.6 * suave(3.5, 4, s);
    matVias.opacity = suave(1.2, 3.2, crece) * 0.9;
    if (!reloj.pausa) polvo.rotation.y = t * 0.012;

    // Tienda
    sitio.visible = c.plano > 0.001;
    const op = opacidadDeNotas(s);
    if (sitio.visible) {
      geoTrazo.setDrawRange(0, Math.floor((N_TRAZO * c.plano) / 2) * 2);
      piso.material.opacity = 0.9 * c.plano;
      lineasPlano.material.opacity = 0.75 - 0.35 * c.alzado;
      alzado.visible = c.alzado > 0.002;
      alzado.scale.y = Math.max(0.002, saleCubo(c.alzado));
      const { camaras: a1, red: a2, rack: a3, soporte: a4, tablero: a5 } = c;
      zonas[0].material.opacity = 0.1 * c.plano + 0.05 * a1;
      zonas[1].material.opacity = 0.1 * c.plano;
      zonas[2].material.opacity = 0.09 * c.plano + 0.09 * a3;
      vida.mover(t, { alzado: saleCubo(c.alzado), camaras: a1, otras: Math.max(a2 * (1 - a4), a5) });
      const ciclo = a4 > 0.01 ? cicloSoporte(t, reloj.pausa) : { alerta: false, resuelto: false, viaje: -1 };
      const fase = (t % 6) / 6;
      camaras.forEach((o, i) => {
        const ai = suave(i * 0.11, i * 0.11 + 0.45, a1);
        o.cuerpo.scale.setScalar(Math.max(0.001, saleCubo(ai)));
        o.poste.material.opacity = 0.5 * ai;
        o.mat.uniforms.uAbre.value = ai * 1.02;
        // Cuando el paso habla de otra capa, los conos bajan para dejarla ver.
        let opc = limitar(1 - 0.45 * Math.max(a2 * (1 - a3), 0) - 0.55 * a3 * (1 - a5), 0.25, 1);
        const col = o.mat.uniforms.uCol.value as THREE.Color;
        col.copy(senal.cian);
        if (i === 0 && a4 > 0.01) {
          const parpadeo = ciclo.alerta ? 0.45 + 0.55 * (Math.sin(t * 9) > 0 ? 1 : 0.25) : 1;
          col.lerp(senal.magenta, (ciclo.alerta ? 1 : 0) * a4).lerp(senal.teal, (ciclo.resuelto ? 1 : 0) * a4 * (reloj.pausa ? 0 : Math.max(0, 1 - (fase - 0.5) * 6)));
          opc = mezclar(opc, 1.25 * parpadeo, a4);
        }
        o.mat.uniforms.uOp.value = opc;
        o.contorno.material.opacity = 0.5 * ai * limitar(opc, 0, 1);
        o.contorno.material.color.copy(col);
      });
      antenas.forEach((o, i) => {
        const bi = suave(i * 0.15, i * 0.15 + 0.5, a2);
        o.disco.scale.setScalar(Math.max(0.001, saleCubo(bi)));
        o.ondas.forEach((anilloOnda, j) => {
          const fraccion = ((reloj.pausa ? 0.35 : t * 0.3) + j / 3 + i * 0.13) % 1;
          anilloOnda.scale.setScalar(0.15 + fraccion * 1.75);
          anilloOnda.material.opacity = (1 - fraccion) * 0.6 * bi * (1 - 0.5 * a3 * (1 - a5));
        });
      });
      u = mallaCables.material.uniforms;
      u.uT.value = t;
      u.uAlc.value = a2 * (cables.largo + 0.5);
      u.uPulso.value = pulso;
      u.uBrillo.value = 0.8 + 0.35 * a3;
      rack.scale.y = Math.max(0.001, saleCubo(a3));
      rack.visible = a3 > 0.002;
      brilloRack.material.opacity = 0.42 * a3 * (1 - 0.4 * a5);
      leds.forEach((led, i) => (led.material.opacity = reloj.pausa ? 0.9 : Math.sin(t * (3 + (i >> 1) * 0.7) + (i >> 1) * 2.1) > -0.3 ? 1 : 0.15));
      if (ciclo.viaje >= 0) {
        const [x, z] = enRuta(ciclo.viaje);
        chispa.position.set(x, 0.6, z);
        chispa.material.opacity = a4;
        chispa.material.color.copy(senal.magenta).lerp(senal.teal, ciclo.viaje);
      } else chispa.material.opacity = 0;
      const estado = ciclo.resuelto ? "r" : "a";
      if (a4 > 0.01 && estado !== estadoAviso && m.avisoTitulo && m.avisoTexto) {
        estadoAviso = estado;
        m.avisoTitulo.textContent = ciclo.resuelto ? "Ticket resuelto en sitio" : "Cámara de acceso sin señal";
        m.avisoTexto.textContent = ciclo.resuelto ? "Cámara de acceso reconfigurada y probada." : "Ticket recibido. Técnico asignado.";
      }
      for (const n of rotulos) ponerRotulo(n, op[n.id]);
      if (m.tablero) {
        const ot = Math.round(a5 * 100) / 100;
        if (opTablero !== ot) {
          opTablero = ot;
          m.tablero.style.opacity = String(ot);
          m.tablero.style.transform = `translateY(${((1 - a5) * 14).toFixed(1)}px)`;
        }
      }
    } else {
      for (const n of rotulos) ponerRotulo(n, 0);
      if (m.tablero && opTablero !== 0) m.tablero.style.opacity = String((opTablero = 0));
    }
    // Con el acabado hay varias pasadas por cuadro: la cuenta de `datos()` las suma todas.
    renderer.info.reset();
    if (brillo) brillo.pintar(scene, camera);
    else renderer.render(scene, camera);
  }

  /** Lo que depende del paso y vive en el documento: el aviso del paso, la pieza encendida y el texto de la portada. */
  function alDocumento() {
    const paso = Math.round(sSuave);
    if (paso !== pasoAvisado) m.alCambiarPaso?.((pasoAvisado = paso));
    // Apilado: el texto de la portada se apaga mientras llegan las tarjetas, para no subir visible y pasar encima del
    // emblema. Apagado del todo queda inerte (ni se toca, ni se enfoca, ni lo anuncia un lector) pero no se esconde:
    // sigue en su sitio, y lo que cuente los enlaces a la vista justo al volver arriba no los echa en falta por un cuadro.
    const opT = apilado ? textoDePortada(empuje) : 1;
    if (opT !== opTexto) {
      opTexto = opT;
      m.cajas[0].style.opacity = opT === 1 ? "" : String(opT);
      m.cajas[0].toggleAttribute("inert", opT === 0);
    }
    const activa = sSuave > 0.6 && sSuave < 1.6 ? (piezaFija < 0 ? piezaAuto : piezaFija) : -1;
    m.piezas.forEach((el, i) => el.toggleAttribute("data-activa", i === activa));
  }

  // Si el equipo no puede con la escena, primero baja la resolución; si ni así, avisa para pasar al plano en vectores.
  const juzgar = vigilante();
  let malas = 0;
  function vigilar(real: number) {
    if (reloj.fijo) return;
    const juicio = juzgar(real, razon);
    if (!juicio) return;
    if (juicio !== "bien" && brillo) {
      // Lo primero que se quita es el derrame de luz: es lo que más cuesta y lo que menos se extraña.
      brillo.destruir();
      brillo = null;
    } else if (juicio === "bajar") {
      rebaja += 0.5;
      razon = resolucion(window.devicePixelRatio, rebaja);
      renderer.setPixelRatio(razon);
      renderer.setSize(W, H, false);
      malas = 0;
    } else if (juicio === "mala") {
      if (++malas >= 2) fallar("lenta");
    } else malas = 0;
  }

  function cuadro(ahora: number) {
    cuadroId = requestAnimationFrame(cuadro);
    const real = (ahora - reloj.ultimo) / 1000;
    const dt = Math.min(0.05, Math.max(0, real));
    reloj.ultimo = ahora;
    if (!reloj.fijo && !reloj.pausa) reloj.t += dt;
    // Quien espera a que termine la entrada (el aviso de cookies) se entera aquí, una sola vez.
    if (!armadoAvisado && reloj.t - reloj.t0 >= T_LISTO) {
      armadoAvisado = true;
      m.alArmar?.();
    }
    medir();
    sSuave += (sObj - sSuave) * (1 - Math.exp(-dt * 6.5));
    if (Math.abs(sObj - sSuave) < 0.0004) sSuave = sObj;
    if (!reloj.pausa && piezaFija < 0) piezaAuto = Math.floor(reloj.t / 1.7) % 5;
    alDocumento();
    pintar(dt);
    vigilar(real);
  }
  function arrancar() {
    if (muerta || cuadroId || !visible || document.hidden) return;
    reloj.ultimo = performance.now();
    cuadroId = requestAnimationFrame(cuadro);
  }
  function detener() {
    if (cuadroId) cancelAnimationFrame(cuadroId);
    cuadroId = 0;
  }
  function fallar(motivo: string) {
    if (muerta) return;
    destruir();
    m.alFallar?.(motivo);
  }

  // ── Documento ───────────────────────────────────────────────────────────────────────────────────────────────
  const fin = new AbortController();
  const escucha = { signal: fin.signal, passive: true } as const;
  const vista = new IntersectionObserver(([x]) => {
    visible = x.isIntersecting;
    if (visible) arrancar();
    else detener();
  });
  vista.observe(m.escenario);
  document.addEventListener("visibilitychange", () => (document.hidden ? detener() : arrancar()), escucha);
  if (window.matchMedia("(hover: hover)").matches) {
    window.addEventListener(
      "pointermove",
      (ev) => {
        raton.x = (ev.clientX / window.innerWidth - 0.5) * 2;
        raton.y = (ev.clientY / window.innerHeight - 0.5) * 2;
      },
      escucha,
    );
  }
  // Tocar el emblema ya armado lo hace estallar un instante y volver a su sitio.
  const rc = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  m.lienzo.addEventListener(
    "click",
    (ev) => {
      if (sSuave > 0.5 || reloj.pausa || reloj.t - reloj.t0 < T_LISTO) return;
      const r = m.lienzo.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      rc.setFromCamera(ndc, camera);
      if (rc.intersectObjects(mallas, false).length) reloj.estallido = reloj.t;
    },
    escucha,
  );
  m.piezas.forEach((el, i) => {
    const fija = () => (piezaFija = i);
    const suelta = () => (piezaFija = -1);
    el.addEventListener("pointerenter", fija, escucha);
    el.addEventListener("pointerleave", suelta, escucha);
    el.addEventListener("focus", fija, escucha);
    el.addEventListener("blur", suelta, escucha);
  });
  // El texto cambia de medida cuando cargan las letras o gira la pantalla: se vuelve a encuadrar.
  window.addEventListener("resize", () => (porEncuadrar = true), escucha);
  document.fonts?.ready.then(() => (porEncuadrar = true)).catch(() => {});
  m.lienzo.addEventListener("webglcontextlost", () => fallar("contexto"), escucha);

  function destruir() {
    if (muerta) return;
    muerta = true;
    detener();
    fin.abort();
    vista.disconnect();
    // La página puede seguir abierta sin la escena: el documento se queda como lo pintó el servidor.
    borrarRastro(m);
    scene.traverse((o) => {
      const malla = o as THREE.Mesh;
      malla.geometry?.dispose();
      const mat = malla.material as THREE.Material | THREE.Material[] | undefined;
      for (const uno of Array.isArray(mat) ? mat : mat ? [mat] : []) uno.dispose();
    });
    texHalo.dispose();
    reflejos.dispose();
    vida.destruir();
    brillo?.destruir();
    texPunto.dispose();
    // Otra escena puede nacer después en este mismo lienzo (la pantalla gira y regresa): el contexto se entrega sin
    // el volteo de imagen que piden las texturas; si se queda puesto, el siguiente renderizador llena la consola de avisos.
    const gl = renderer.getContext();
    if (!gl.isContextLost()) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    renderer.dispose();
  }

  arrancar();

  return {
    pausar(pausa) {
      reloj.pausa = pausa;
    },
    repetir() {
      reloj.t0 = reloj.t;
      for (const o of trozos) {
        o.llego = false;
        o.destello = 0;
      }
    },
    destruir,
    fijar(t) {
      reloj.fijo = t !== null;
      if (t === null) return;
      reloj.t = t;
      reloj.t0 = 0;
      for (const o of trozos) o.destello = 0;
    },
    cuadro() {
      porEncuadrar = true;
      medir();
      sSuave = sObj;
      piezaAuto = Math.floor(reloj.t / 1.7) % 5;
      alDocumento();
      pintar(0.016);
    },
    datos: () => ({ paso: sSuave, t: reloj.t, llamadas: renderer.info.render.calls, triangulos: renderer.info.render.triangles, apilado, razon }),
  };
}
