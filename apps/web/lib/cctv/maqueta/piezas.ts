/**
 * Piezas de obra de la maqueta: superficies con sus huecos, muros curvos, puertas con marco, hoja y herrajes,
 * cancelería, escaleras con sus peldaños y barandales. Medidas en metros; el plano (x, y) es (x, z).
 *
 * Cada elemento se arma pieza por pieza y al final se funde por material: una puerta completa son tres o cuatro
 * llamadas a la GPU y no veinte, y un sitio grande sigue girando con soltura en una laptop.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { enCurva, restarHuecos, type Curva } from "../curvas";
import type { Seleccion } from "../editor";
import { distancia, hojasPuerta, partesPuerta, type Abertura, type Muro, type Punto } from "../plano";
import { chapaDeMadera, manchasDeAplanado, relieveDeMuro } from "./texturas";

/* ── Materiales ─────────────────────────────────────────────────────────────────── */

export type Materiales = ReturnType<typeof materialesArquitectura>;

/**
 * Vidrio de verdad: de frente se ve a través y de lado refleja el cielo. Con la opacidad fija, el reflejo salía
 * tan tenue como el vidrio y parecía plástico; aquí la opacidad crece con el ángulo (Fresnel).
 */
function vidrioConReflejo(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xdcebee, transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `float ladeado = pow( 1.0 - clamp( abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 0.0, 1.0 ), 3.0 );
      float brillo = clamp( max( outgoingLight.r, max( outgoingLight.g, outgoingLight.b ) ) - 1.0, 0.0, 1.0 );
      diffuseColor.a = clamp( mix( diffuseColor.a, 0.82, max( ladeado, brillo ) ), 0.0, 1.0 );
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => "vidrio-con-reflejo";
  return m;
}

/** Material cuyas piezas llevan la textura en metros. */
function enMetros<T extends THREE.Material>(m: T): T {
  m.userData.enMetros = true;
  return m;
}

export function materialesArquitectura() {
  const manchas = manchasDeAplanado();
  const chapa = chapaDeMadera();
  const relieve = relieveDeMuro();
  /** Aplanado, mezcla o concreto: el mismo grano con otro color. */
  const mezcla = (color: number, roughness: number, fuerza: number) =>
    enMetros(new THREE.MeshStandardMaterial({ color, roughness, map: manchas, normalMap: relieve, normalScale: new THREE.Vector2(fuerza, fuerza) }));
  const madera = (color: number) => enMetros(new THREE.MeshStandardMaterial({ color, map: chapa.map, normalMap: chapa.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: chapa.roughnessMap, roughness: 1 }));
  const mats = {
    muro: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.92, vertexColors: true, map: manchas, normalMap: relieve, normalScale: new THREE.Vector2(0.6, 0.6) }),
    /** Muro de afuera que tapa el interior desde donde se ve. */
    muroTenue: new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.86, transparent: true, opacity: 0.16, depthWrite: false }),
    muroSeleccion: new THREE.MeshStandardMaterial({ color: 0xbfe7df, roughness: 0.7, emissive: 0x0f7f6c, emissiveIntensity: 0.18 }),
    muroApagado: new THREE.MeshStandardMaterial({ color: 0xb3b9c1, roughness: 0.9, transparent: true, opacity: 0.32, depthWrite: false }),
    /** Lo alto de un muro completo. */
    corte: mezcla(0xaeaba3, 0.94, 0.8),
    /** Donde el muro se corta para dejar ver el interior: oscuro y parejo, como el corte de un plano de arquitecto. */
    seccion: new THREE.MeshStandardMaterial({ color: 0x2f343b, roughness: 0.85 }),
    zoclo: new THREE.MeshStandardMaterial({ color: 0xdedbd3, roughness: 0.48 }),
    rodapie: mezcla(0x9b978f, 0.9, 1),
    marco: new THREE.MeshStandardMaterial({ color: 0x24282d, metalness: 0.55, roughness: 0.42 }),
    vidrio: vidrioConReflejo(),
    opaco: new THREE.MeshStandardMaterial({ color: 0xa8b4bc, roughness: 0.3 }),
    hoja: madera(0xffffff),
    marcoMadera: madera(0xc9b9a8),
    porton: new THREE.MeshStandardMaterial({ color: 0xd3d7da, metalness: 0.45, roughness: 0.42 }),
    /** Hoja de lámina pintada. */
    lamina: new THREE.MeshStandardMaterial({ color: 0x7f8992, metalness: 0.3, roughness: 0.46 }),
    /** Acero satinado: jaladeras, barandales y rieles. */
    acero: new THREE.MeshStandardMaterial({ color: 0xc6cacd, metalness: 1, roughness: 0.28 }),
    reja: new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.7, roughness: 0.44 }),
    bloque: mezcla(0xc9ccd0, 0.78, 0.6),
    columna: mezcla(0xdcd9d2, 0.86, 0.4),
    /** Cuerpo de la escalera: concreto. */
    concreto: mezcla(0xb4b1aa, 0.9, 1),
    huella: mezcla(0xdedad2, 0.5, 0.25),
    antiderrapante: new THREE.MeshStandardMaterial({ color: 0x34383e, roughness: 0.9 }),
    /** Lo que se ve al asomarse a un vacío: se oscurece hacia abajo con el color de cada vértice. */
    pozo: new THREE.MeshStandardMaterial({ color: 0xc9c6bf, roughness: 1, vertexColors: true, side: THREE.DoubleSide }),
  };
  for (const m of Object.values(mats)) m.userData.compartido = true;
  return mats;
}

/* ── Bases ──────────────────────────────────────────────────────────────────────── */

/**
 * Coordenadas de textura en metros, según hacia dónde mira cada cara: así el grano mide lo mismo en una jamba que
 * en una hoja, y la veta de la madera corre a lo alto. `x` e `y` corren el mosaico, para que no se repita.
 */
function texturaEnMetros(geo: THREE.BufferGeometry, x = 0, y = 0) {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const uv = geo.getAttribute("uv");
  if (!pos || !nor || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    const [nx, ny, nz] = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
    if (nz >= nx && nz >= ny) uv.setXY(i, pos.getX(i) + x, pos.getY(i) + y);
    else if (nx >= ny) uv.setXY(i, pos.getZ(i) + x, pos.getY(i) + y);
    else uv.setXY(i, pos.getX(i) + x, pos.getZ(i) + y);
  }
}

/** Una caja de pie sobre la línea a→b, de `y0` a `y1`. */
export function cajaRecta(a: Punto, b: Punto, y0: number, y1: number, grueso: number, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(distancia(a, b), y1 - y0, grueso), material);
  if (material.userData.enMetros) texturaEnMetros(m.geometry, a.x + b.x, a.y + b.y);
  m.position.set((a.x + b.x) / 2, (y0 + y1) / 2, (a.y + b.y) / 2);
  m.rotation.y = Math.atan2(-(b.y - a.y), b.x - a.x);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Grupo con su X a lo largo de a→b y el origen en `a`: adentro se arma como si todo estuviera de frente. */
function enTramo(a: Punto, b: Punto): THREE.Group {
  const g = new THREE.Group();
  g.position.set(a.x, 0, a.y);
  g.rotation.y = Math.atan2(-(b.y - a.y), b.x - a.x);
  return g;
}

function caja(g: THREE.Object3D, x0: number, x1: number, y0: number, y1: number, z: number, grueso: number, material: THREE.Material): THREE.Mesh | null {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return null;
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, grueso), material);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
  // Cada pieza toma otra parte de la chapa, según dónde está puesta.
  if (material.userData.enMetros) texturaEnMetros(m.geometry, x0 * 3.7 + g.position.x * 0.61 + g.position.z * 0.37, (y0 + y1) / 2);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

const EJE_Y = new THREE.Vector3(0, 1, 0);

/** Tubo entre dos puntos. */
function tubo(g: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, radio: number, material: THREE.Material, lados = 10) {
  const d = b.clone().sub(a);
  const largo = d.length();
  if (largo < 1e-3) return;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, largo, lados), material);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(EJE_Y, d.normalize());
  m.castShadow = m.receiveShadow = true;
  g.add(m);
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Funde las mallas de un grupo por material. Con `sel`, todo el resultado se elige como un solo elemento. Lo
 * transparente no da sombra; de lo demás, la da si alguna de sus piezas la daba.
 */
export function fundirPorMaterial(g: THREE.Object3D, sel?: Seleccion): THREE.Mesh[] {
  g.updateMatrixWorld(true);
  const grupos = new Map<string, { material: THREE.Material; sombra: boolean; geos: THREE.BufferGeometry[] }>();
  g.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh) return;
    const material = m.material as THREE.Material;
    const sombra = m.castShadow && !material.transparent;
    const clave = `${material.uuid}|${sombra}`;
    const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld);
    for (const nombre of Object.keys(geo.attributes)) if (nombre !== "position" && nombre !== "normal" && nombre !== "uv") geo.deleteAttribute(nombre);
    const previo = grupos.get(clave);
    if (previo) previo.geos.push(geo);
    else grupos.set(clave, { material, sombra, geos: [geo] });
    m.geometry.dispose();
  });
  const salida: THREE.Mesh[] = [];
  for (const { material, sombra, geos } of grupos.values()) {
    const unida = mergeGeometries(geos, false);
    geos.forEach((x) => x.dispose());
    if (!unida) continue;
    const malla = new THREE.Mesh(unida, material);
    malla.castShadow = sombra;
    malla.receiveShadow = !material.transparent;
    if (sel) malla.userData.sel = sel;
    salida.push(malla);
  }
  return salida;
}

/* ── Pisos con huecos ───────────────────────────────────────────────────────────── */

const alForma = (p: Punto) => new THREE.Vector2(p.x, -p.y);

function formas(puntos: readonly Punto[], huecos: readonly Punto[][]): THREE.Shape[] {
  return restarHuecos(puntos, huecos).map((z) => {
    const s = new THREE.Shape(z.puntos.map(alForma));
    for (const h of z.hoyos) s.holes.push(new THREE.Path(h.map(alForma)));
    return s;
  });
}

/** Superficie plana en el piso, abierta donde hay un vacío o una escalera que baja. */
export function piso(puntos: readonly Punto[], material: THREE.Material, y = 0, huecos: readonly Punto[][] = []): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.ShapeGeometry(formas(puntos, huecos)), material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

/** Losa con su canto: `y` es su cara de arriba. */
export function losa(puntos: readonly Punto[], material: THREE.Material, y: number, grueso: number, huecos: readonly Punto[][] = []): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(formas(puntos, huecos), { depth: grueso, bevelEnabled: false }), material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y - grueso;
  m.receiveShadow = true;
  return m;
}

/** Las paredes de un hueco hacia abajo, cada vez más oscuras, y su fondo. */
export function pozo(puntos: readonly Punto[], hondo: number, mats: Materiales): THREE.Mesh {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const centro = { x: puntos.reduce((s, p) => s + p.x, 0) / puntos.length, y: puntos.reduce((s, p) => s + p.y, 0) / puntos.length };
  const pone = (p: Punto, y: number, n: Punto, ny: number, tono: number) => {
    pos.push(p.x, y, p.y);
    nor.push(n.x, ny, n.y);
    col.push(tono, tono, tono);
  };
  const arriba = 0.62;
  const abajo = 0.16;
  puntos.forEach((p, i) => {
    const q = puntos[(i + 1) % puntos.length];
    const l = distancia(p, q) || 1;
    let n = { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
    if ((centro.x - p.x) * n.x + (centro.y - p.y) * n.y < 0) n = { x: -n.x, y: -n.y };
    for (const [z, y, t] of [[p, 0, arriba], [q, 0, arriba], [q, -hondo, abajo], [p, 0, arriba], [q, -hondo, abajo], [p, -hondo, abajo]] as const) pone(z, y, n, 0, t);
    for (const z of [p, q, centro]) pone(z, -hondo, { x: 0, y: 0 }, 1, abajo);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, mats.pozo);
  m.receiveShadow = true;
  return m;
}

/* ── Muro curvo ─────────────────────────────────────────────────────────────────── */

/**
 * Tramo de muro que sigue su arco. Las normales salen del centro, así que dos tramos seguidos se ven como uno
 * solo, sin aristas. Las coordenadas de textura van en metros y el pie se oscurece, igual que en el muro recto.
 */
export function muroCurvo(c: Curva, y0: number, y1: number, grueso: number, material: THREE.Material): THREE.Mesh {
  const pasos = Math.max(2, Math.ceil(Math.abs(c.a1 - c.a0) / 0.05));
  const h = y1 - y0;
  const niveles = [y0, y0 + Math.min(0.42, h / 3), y1 - Math.min(0.2, h / 3), y1];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const vertice = (p: Punto, y: number, n: THREE.Vector3, u: number, v: number) => {
    const tono = y < 0.42 ? 0.7 + (Math.max(y, 0) / 0.42) * 0.3 : 1;
    pos.push(p.x, y, p.y);
    nor.push(n.x, n.y, n.z);
    uv.push(u, v);
    col.push(tono, tono, tono);
    return pos.length / 3 - 1;
  };
  /** Cuadro con la cara hacia su normal, sin importar en qué orden vengan sus esquinas. */
  const cuadro = (a: number, b: number, c2: number, d: number) => {
    const P = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const N = new THREE.Vector3(nor[a * 3], nor[a * 3 + 1], nor[a * 3 + 2]);
    const cara = P(b).sub(P(a)).cross(P(c2).sub(P(a)));
    if (cara.dot(N) >= 0) idx.push(a, b, c2, a, c2, d);
    else idx.push(a, c2, b, a, d, c2);
  };
  const angulo = (i: number) => c.a0 + ((c.a1 - c.a0) * i) / pasos;
  const en = (t: number, r: number) => enCurva({ ...c, radio: r }, t);
  const fuera = c.radio + grueso / 2;
  const dentro = Math.max(c.radio - grueso / 2, 1e-3);
  for (const [r, s] of [[fuera, 1], [dentro, -1]] as const) {
    const filas = niveles.map((y) => Array.from({ length: pasos + 1 }, (_, i) => vertice(en(angulo(i), r), y, v3(Math.cos(angulo(i)) * s, 0, Math.sin(angulo(i)) * s), angulo(i) * c.radio, y)));
    for (let f = 0; f < filas.length - 1; f++) for (let i = 0; i < pasos; i++) cuadro(filas[f][i], filas[f][i + 1], filas[f + 1][i + 1], filas[f + 1][i]);
  }
  for (const [y, s] of [[y1, 1], [y0, -1]] as const) {
    const n = v3(0, s, 0);
    const [e, i2] = [fuera, dentro].map((r) => Array.from({ length: pasos + 1 }, (_, i) => vertice(en(angulo(i), r), y, n, angulo(i) * c.radio, r)));
    for (let i = 0; i < pasos; i++) cuadro(e[i], e[i + 1], i2[i + 1], i2[i]);
  }
  const giro = Math.sign(c.a1 - c.a0) || 1;
  for (const [t, s] of [[c.a0, -giro], [c.a1, giro]] as const) {
    const n = v3(-Math.sin(t) * s, 0, Math.cos(t) * s);
    const col2 = niveles.map((y) => [vertice(en(t, fuera), y, n, 0, y), vertice(en(t, dentro), y, n, grueso, y)]);
    for (let f = 0; f < col2.length - 1; f++) cuadro(col2[f][0], col2[f][1], col2[f + 1][1], col2[f + 1][0]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/* ── Puertas, ventanas y accesos ────────────────────────────────────────────────── */

const ALTURA_JALADERA_M = 1;

/** Manija de palanca por los dos lados, a `x` del eje; la palanca apunta hacia la bisagra. */
function manija(g: THREE.Group, x: number, base: number, grueso: number, hacia: 1 | -1, mats: Materiales) {
  const y = base + ALTURA_JALADERA_M;
  for (const s of [1, -1]) {
    caja(g, x - 0.022, x + 0.022, y - 0.09, y + 0.09, s * (grueso / 2 + 0.004), 0.008, mats.acero);
    tubo(g, v3(x, y, s * (grueso / 2)), v3(x, y, s * (grueso / 2 + 0.05)), 0.009, mats.acero, 8);
    tubo(g, v3(x, y, s * (grueso / 2 + 0.05)), v3(x + hacia * 0.125, y, s * (grueso / 2 + 0.05)), 0.009, mats.acero, 8);
  }
}

/** Jaladera vertical de tubo por los dos lados. */
function jaladera(g: THREE.Group, x: number, base: number, alto: number, grueso: number, mats: Materiales) {
  const largo = Math.min(0.9, alto * 0.45);
  const y0 = base + Math.max(ALTURA_JALADERA_M - largo / 2, 0.15);
  for (const s of [1, -1]) {
    const z = s * (grueso / 2 + 0.045);
    tubo(g, v3(x, y0, z), v3(x, y0 + largo, z), 0.013, mats.acero);
    for (const y of [y0 + 0.08, y0 + largo - 0.08]) tubo(g, v3(x, y, s * (grueso / 2)), v3(x, y, z), 0.008, mats.acero, 8);
  }
}

type Herraje = { x: "inicio" | "fin" | null; vertical: boolean };

/** Una hoja completa, de `a` (su bisagra) a `b`. `cortada`: solo lo de abajo, para el muro cortado. */
function hoja(a: Punto, b: Punto, y0: number, y1: number, material: Abertura["material"], herraje: Herraje, cortada: boolean, mats: Materiales): THREE.Group {
  const g = enTramo(a, b);
  const w = distancia(a, b);
  const h = y1 - y0;
  const base = y0 + 0.008;
  const orilla = herraje.x === "inicio" ? 0.075 : w - 0.075;
  const hacia = herraje.x === "inicio" ? 1 : -1;
  if (material === "vidrio") {
    const c = Math.min(0.055, w / 4);
    caja(g, 0, c, base, y1, 0, 0.045, mats.marco);
    caja(g, w - c, w, base, y1, 0, 0.045, mats.marco);
    caja(g, c, w - c, base, base + 0.09, 0, 0.045, mats.marco);
    if (!cortada) caja(g, c, w - c, y1 - 0.055, y1, 0, 0.045, mats.marco);
    else caja(g, 0, w, y1, y1 + 0.012, 0, 0.047, mats.seccion);
    caja(g, c, w - c, base + 0.09, y1 - (cortada ? 0 : 0.055), 0, 0.012, mats.vidrio);
    if (herraje.x && !cortada) jaladera(g, herraje.x === "inicio" ? c / 2 : w - c / 2, y0, h, 0.045, mats);
    return g;
  }
  const grueso = 0.044;
  if (material === "metal") {
    caja(g, 0, w, base, y1, 0, grueso, mats.lamina);
    caja(g, 0.03, w - 0.03, base + 0.02, base + 0.28, 0, grueso + 0.006, mats.acero);
  } else if (cortada) {
    caja(g, 0, w, base, y1, 0, grueso, mats.hoja);
    caja(g, 0, w, y1, y1 + 0.012, 0, grueso + 0.002, mats.seccion);
  } else {
    caja(g, 0, w, base, y1, 0, grueso, mats.hoja);
    // Dos tableros realzados por cara: abajo y arriba de la manija.
    const m = Math.min(0.13, w * 0.18);
    const medio = base + Math.min(0.92, h * 0.44);
    for (const [p, q] of [[base + 0.17, medio - 0.05], [medio + 0.1, y1 - 0.14]] as const) {
      caja(g, m, w - m, p, q, 0, grueso + 0.012, mats.marcoMadera);
      caja(g, m + 0.02, w - m - 0.02, p + 0.02, q - 0.02, 0, grueso + 0.02, mats.hoja);
    }
  }
  if (herraje.x && !cortada && w > 0.35) {
    if (herraje.vertical) jaladera(g, orilla, y0, h, grueso, mats);
    else manija(g, orilla, y0, grueso, hacia, mats);
  }
  return g;
}

/** Paño fijo de vidrio con su bastidor. */
function pano(g: THREE.Object3D, a: Punto, b: Punto, y0: number, y1: number, mats: Materiales) {
  const w = distancia(a, b);
  if (w < 0.02 || y1 - y0 < 0.02) return;
  const t = enTramo(a, b);
  const c = Math.min(0.045, w / 4);
  caja(t, 0, w, y0, y1, 0, 0.012, mats.vidrio);
  caja(t, 0, w, y0, y0 + c, 0, 0.07, mats.marco);
  caja(t, 0, w, y1 - c, y1, 0, 0.07, mats.marco);
  const partes = Math.max(1, Math.round(w / 1.4));
  for (let i = 0; i <= partes; i++) {
    const x = Math.min(Math.max((i * w) / partes, c / 2), w - c / 2);
    caja(t, x - c / 2, x + c / 2, y0 + c, y1 - c, 0, 0.07, mats.marco);
  }
  g.add(t);
}

/**
 * Lo que va en el hueco de un muro, con la medida exacta del plano. Sale ya fundido y elegible completo. Con
 * `corteM` se arma solo hasta esa altura, para el muro que se baja: sin dintel, cajón ni herrajes.
 */
export function construirHueco(grupo: THREE.Group, h: Abertura, a: Punto, b: Punto, muro: Muro, mats: Materiales, corteM?: number) {
  const y0 = h.baseM;
  const completo = Math.min(h.baseM + h.alturaM, muro.alturaM);
  const y1 = Math.min(completo, corteM ?? Infinity);
  const cortada = y1 < completo - 1e-6;
  const ancho = distancia(a, b);
  if (ancho < 1e-3 || y1 <= y0) return;
  const g = new THREE.Group();
  const t = enTramo(a, b);
  g.add(t);
  const hondo = muro.grosorM + 0.02;
  if (h.tipo === "ventana") {
    if (h.transparente) pano(g, a, b, y0, y1, mats);
    else {
      caja(t, 0, ancho, y0, y1, 0, 0.03, mats.opaco);
      caja(t, 0, ancho, y0, y0 + 0.05, 0, 0.07, mats.marco);
      caja(t, 0, ancho, y1 - 0.05, y1, 0, 0.07, mats.marco);
    }
    // Repisón: sale un poco del muro por los dos lados.
    if (y0 > 0.05) caja(t, -0.03, ancho + 0.03, y0 - 0.005, y0 + 0.022, 0, muro.grosorM + 0.08, mats.zoclo);
  } else if (h.tipo === "acceso") {
    // Cortina abierta: se ve el cajón arriba, las guías y el paso libre.
    const cajon = cortada ? 0 : 0.32;
    if (!cortada) {
      caja(t, 0, ancho, y1 - cajon, y1, 0, 0.34, mats.porton);
      caja(t, 0.02, ancho - 0.02, y1 - 0.38, y1 - cajon, 0, 0.05, mats.lamina);
    }
    caja(t, 0, 0.09, y0, y1 - cajon, 0, 0.12, mats.marco);
    caja(t, ancho - 0.09, ancho, y0, y1 - cajon, 0, 0.12, mats.marco);
  } else {
    const claro = cortada ? y1 : Math.max(y1 - (h.fijoArribaM ?? 0), y0 + 0.1);
    const apertura = h.apertura ?? "abatible";
    const material = h.material ?? (apertura === "enrollable" ? "metal" : "madera");
    const marco = material === "madera" ? mats.marcoMadera : mats.marco;
    const jamba = Math.min(0.05, ancho / 6);
    caja(t, 0, jamba, y0, y1, 0, hondo, marco);
    caja(t, ancho - jamba, ancho, y0, y1, 0, hondo, marco);
    if (!cortada) caja(t, jamba, ancho - jamba, y1 - jamba, y1, 0, hondo, marco);
    else for (const x of [0, ancho - jamba]) caja(t, x, x + jamba, y1, y1 + 0.013, 0, hondo + 0.002, mats.seccion);
    const partes = partesPuerta(h, a, b);
    for (const f of partes.fijos) pano(g, f.a, f.b, y0, claro, mats);
    if (y1 - claro > 0.05) {
      pano(g, a, b, claro, y1, mats);
      caja(t, jamba, ancho - jamba, claro - 0.025, claro + 0.025, 0, 0.09, marco);
    }
    if (apertura === "enrollable") {
      const p = enTramo(partes.a, partes.b);
      const w = distancia(partes.a, partes.b);
      const cajon = cortada ? 0 : Math.min(0.28, (claro - y0) / 3);
      caja(p, 0, w, claro - cajon, claro, h.sentido * (muro.grosorM / 2 + 0.08), 0.28, mats.porton);
      caja(p, 0, 0.06, y0, claro - cajon, 0, 0.09, mats.marco);
      caja(p, w - 0.06, w, y0, claro - cajon, 0, 0.09, mats.marco);
      // Abierta asoma su remate; cerrada, la cortina de tablillas.
      if (h.abierta && !cortada) caja(p, 0.05, w - 0.05, claro - cajon - 0.08, claro - cajon, 0, 0.03, mats.lamina);
      else if (!h.abierta) {
        const alto = claro - cajon - y0;
        const n = Math.max(1, Math.min(48, Math.round(alto / 0.09)));
        caja(p, 0.04, w - 0.04, y0, claro - cajon, 0, 0.012, mats.lamina);
        for (let i = 0; i < n; i++) caja(p, 0.04, w - 0.04, y0 + (alto * i) / n + 0.006, y0 + (alto * (i + 1)) / n - 0.006, 0, 0.034, mats.porton);
      }
      g.add(p);
    } else {
      const separacion = muro.grosorM / 2 + 0.05;
      const corrediza = apertura === "corrediza";
      const hojas = hojasPuerta(h, a, b, separacion);
      hojas.forEach((x, i) => {
        // La abierta de una corrediza queda con la punta junto al paso; en la plegable jala el último paño.
        const lado: Herraje["x"] = corrediza && h.abierta ? "inicio" : apertura === "plegable" && h.abierta ? (i % 2 ? "fin" : null) : "fin";
        g.add(hoja(x.a, x.b, y0, claro - (corrediza ? 0 : 0.012), material, { x: lado, vertical: corrediza || apertura === "vaiven" }, cortada, mats));
      });
      if (corrediza && h.abierta && !cortada) {
        // El riel corre desde donde se guarda la hoja hasta el otro lado del paso.
        for (const x of hojas) {
          const fin = { x: 2 * x.a.x - x.b.x, y: 2 * x.a.y - x.b.y };
          g.add(cajaRecta(x.b, fin, claro + 0.01, claro + 0.06, 0.05, mats.acero));
        }
      }
    }
  }
  for (const m of fundirPorMaterial(g, { tipo: "abertura", id: h.id })) grupo.add(m);
}

/* ── Escaleras y barandales ─────────────────────────────────────────────────────── */

export const PERALTE_M = 0.18;
export const ALTURA_BARANDAL_M = 1;

/**
 * Escalera que sube de `inicio` a `fin`, con el primer peldaño en `y0`: rampa de concreto con sus escalones,
 * huellas con cinta antiderrapante y, si se pide, pasamanos por los dos lados.
 */
export function escalera(inicio: Punto, fin: Punto, ancho: number, n: number, peralte: number, y0: number, conPasamanos: boolean, mats: Materiales): THREE.Group {
  const g = enTramo(inicio, fin);
  const largo = distancia(inicio, fin);
  const huella = largo / n;
  const total = n * peralte;
  // Perfil de lado: los escalones por arriba y la losa inclinada por abajo.
  const losaM = 0.16 * Math.hypot(1, peralte / huella);
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  for (let i = 0; i < n; i++) {
    s.lineTo(i * huella, (i + 1) * peralte);
    s.lineTo((i + 1) * huella, (i + 1) * peralte);
  }
  s.lineTo(largo, Math.max(total - losaM, 0));
  s.lineTo(Math.min((losaM * huella) / peralte, largo), 0);
  s.closePath();
  const cuerpo = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: ancho, bevelEnabled: false }), mats.concreto);
  cuerpo.position.set(0, y0 - 0.03, -ancho / 2);
  cuerpo.castShadow = cuerpo.receiveShadow = true;
  g.add(cuerpo);
  for (let i = 0; i < n; i++) {
    const y = y0 + (i + 1) * peralte;
    const x = i * huella;
    const h = new THREE.Mesh(new THREE.BoxGeometry(huella + 0.02, 0.03, ancho), mats.huella);
    texturaEnMetros(h.geometry, x * 1.7, i * 0.43);
    h.position.set(x + huella / 2 - 0.01, y - 0.015, 0);
    h.castShadow = h.receiveShadow = true;
    g.add(h);
    const cinta = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.004, ancho * 0.94), mats.antiderrapante);
    cinta.position.set(x + 0.022, y + 0.001, 0);
    g.add(cinta);
  }
  if (conPasamanos) {
    const alto = 0.92;
    const sobre = (x: number) => y0 + peralte + (x / huella) * peralte;
    const x0 = huella / 2;
    const x1 = largo - huella / 2;
    for (const z of [-ancho / 2 + 0.05, ancho / 2 - 0.05]) {
      tubo(g, v3(x0 - 0.12, sobre(x0 - 0.12) + alto - peralte / 2, z), v3(x1 + 0.12, sobre(x1 + 0.12) + alto - peralte / 2, z), 0.022, mats.acero, 14);
      for (const f of [0.3, 0.6]) tubo(g, v3(x0, sobre(x0) + alto * f - peralte / 2, z), v3(x1, sobre(x1) + alto * f - peralte / 2, z), 0.008, mats.acero, 8);
      const postes = Math.max(2, Math.round((x1 - x0) / 1) + 1);
      for (let i = 0; i < postes; i++) {
        // Cada poste se para al centro de una huella.
        const paso = Math.round((i * (n - 1)) / (postes - 1));
        const x = (paso + 0.5) * huella;
        tubo(g, v3(x, y0 + (paso + 1) * peralte, z), v3(x, sobre(x) + alto - peralte / 2, z), 0.017, mats.acero);
      }
    }
  }
  return g;
}

/** Barandal de vidrio con pasamanos de acero alrededor de un hueco. `abierto` es el lado por donde se entra. */
export function barandal(puntos: readonly Punto[], abierto: number, mats: Materiales): THREE.Group {
  const g = new THREE.Group();
  const H = ALTURA_BARANDAL_M;
  const poste = (p: Punto) => tubo(g, v3(p.x, 0, p.y), v3(p.x, H - 0.02, p.y), 0.02, mats.acero);
  let desdePoste = Infinity;
  puntos.forEach((p, i) => {
    if (i === abierto) {
      desdePoste = Infinity;
      return;
    }
    const q = puntos[(i + 1) % puntos.length];
    const l = distancia(p, q);
    if (l < 1e-3) return;
    const en = (d: number): Punto => ({ x: p.x + ((q.x - p.x) * d) / l, y: p.y + ((q.y - p.y) * d) / l });
    tubo(g, v3(p.x, H, p.y), v3(q.x, H, q.y), 0.025, mats.acero, 14);
    g.add(cajaRecta(p, q, 0, 0.09, 0.05, mats.acero));
    const partes = Math.max(1, Math.round(l / 1.2));
    for (let k = 0; k < partes; k++) {
      const corta = l < 0.6;
      if (!corta || desdePoste >= 0.9) {
        poste(en((k * l) / partes));
        desdePoste = 0;
      }
      const a = (k * l) / partes + (corta ? 0 : 0.03);
      const b = ((k + 1) * l) / partes - (corta ? 0 : 0.03);
      g.add(cajaRecta(en(a), en(b), 0.09, H - 0.06, 0.012, mats.vidrio));
    }
    desdePoste += l;
    if (l >= 0.6 && (i + 1) % puntos.length === abierto) poste(q);
  });
  return g;
}
