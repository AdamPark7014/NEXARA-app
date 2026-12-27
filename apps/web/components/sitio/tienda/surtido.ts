/**
 * Lo que hace que la tienda de ejemplo se sienta viva: mercancía en los anaqueles, vitrinas y cajas encendidas, la gente
 * que camina (y el recuadro que le pone la cámara que la ve), la calle de afuera y la cuadra alrededor. Todo va por
 * lotes (`InstancedMesh`): cientos de piezas cuestan unas cuantas llamadas de dibujo.
 */
import * as THREE from "three";
import { PASEOS, aLaVista, personaEn } from "./gente";
import * as plano from "./plano";

type Caja = { x: number; y: number; z: number; w: number; h: number; d: number; c: THREE.Color; giro?: number };

type Entorno = {
  /** Escala del plano y sus dos conversiones a metros de la escena. */
  E: number;
  mx: (px: number) => number;
  mz: (py: number) => number;
  crudo: (hex: number) => THREE.Color;
  rnd: () => number;
  senal: Record<"cian" | "teal" | "ambar" | "magenta" | "coral", THREE.Color>;
};

const CUBO = new THREE.BoxGeometry(1, 1, 1);

function lote(cajas: Caja[], mat: THREE.Material) {
  const malla = new THREE.InstancedMesh(CUBO.clone(), mat, cajas.length);
  const o = new THREE.Object3D();
  cajas.forEach((c, i) => {
    o.position.set(c.x, c.y, c.z);
    o.rotation.y = c.giro ?? 0;
    o.scale.set(c.w, c.h, c.d);
    o.updateMatrix();
    malla.setMatrixAt(i, o.matrix);
    malla.setColorAt(i, c.c);
  });
  malla.frustumCulled = false;
  return malla;
}

/** Sombra de contacto: un rectángulo de orillas difusas. */
function texturaSombra() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    g.filter = "blur(7px)";
    g.fillStyle = "#fff";
    g.fillRect(14, 14, 36, 36);
  }
  return new THREE.CanvasTexture(c);
}

export type Surtido = { mover(t: number, estado: { alzado: number; camaras: number; otras: number }): void; destruir(): void };

export function surtir(sitio: THREE.Group, alzado: THREE.Group, { E, mx, mz, crudo, rnd, senal }: Entorno): Surtido {
  // ── Mercancía ───────────────────────────────────────────────────────────────────────────────────────────────
  // Tonos de empaque apagados: los colores vivos son de los servicios y no deben competir.
  const EMPAQUE = [0x8ea3bd, 0x5f7fa8, 0xb9c6d6, 0x4c6c8f, 0xa98f6a, 0x6f9c98, 0x9a7f9c, 0xb57f6a].map(crudo);
  const CARTON = [0x8b7355, 0x9a8160, 0x7a6549].map(crudo);
  const tono = (lista: THREE.Color[]) => lista[Math.floor(rnd() * lista.length)].clone().multiplyScalar(0.55 + rnd() * 0.4);
  const mercancia: Caja[] = [];
  for (const [x, y, w, h] of plano.GONDOLAS) {
    // Dos caras con tres charolas cada una, y una hilera arriba.
    for (const lado of [-1, 1]) {
      for (let nivel = 0; nivel < 3; nivel++) {
        for (let py = y + 4; py < y + h - 3; ) {
          const ancho = 3 + rnd() * 4;
          const alto = 0.045 + rnd() * 0.032;
          if (rnd() > 0.08) mercancia.push({ x: mx(x + w / 2) + lado * (w / 2) * E, y: 0.03 + nivel * 0.092 + alto / 2, z: mz(py + ancho / 2), w: 0.05, h: alto, d: ancho * E * 0.86, c: tono(EMPAQUE) });
          py += ancho;
        }
      }
    }
    for (let py = y + 5; py < y + h - 5; py += 7) {
      const alto = 0.03 + rnd() * 0.05;
      mercancia.push({ x: mx(x + w / 2), y: 0.3 + alto / 2, z: mz(py + 3), w: w * E * 0.7, h: alto, d: 5.4 * E, c: tono(EMPAQUE) });
    }
  }
  for (const [x, y, w, h] of plano.TARIMAS) {
    const [nx, nz] = [3, 2];
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < nz; k++) {
        const pisos = 1 + Math.floor(rnd() * 3);
        for (let p = 0; p < pisos; p++) mercancia.push({ x: mx(x + (w * (i + 0.5)) / nx), y: 0.2 + 0.055 + p * 0.11, z: mz(y + (h * (k + 0.5)) / nz), w: (w / nx) * E * 0.9, h: 0.104, d: (h / nz) * E * 0.9, c: tono(CARTON), giro: (rnd() - 0.5) * 0.12 });
      }
  }
  for (const [x, y, w, h] of plano.EXHIBIDORES)
    for (let i = 0; i < 7; i++)
      for (const k of [0.27, 0.73]) mercancia.push({ x: mx(x + (w * (i + 0.5)) / 7), y: 0.22 + 0.02, z: mz(y + h * k), w: 0.1, h: 0.04, d: 0.13, c: tono(EMPAQUE) });
  const matEmpaque = new THREE.MeshPhongMaterial({ color: crudo(0xffffff), specular: crudo(0x26364c), shininess: 20, flatShading: true });
  alzado.add(lote(mercancia, matEmpaque));

  // ── Lo que da luz: vitrinas frías, pantallas de los exhibidores y de la caja, la franja del mostrador ────────
  const luces: Caja[] = [];
  const frio = crudo(0xa9e2f2);
  for (const [x, y, w, h] of plano.REFRIGERADORES) {
    for (const k of [0.27, 0.73]) luces.push({ x: mx(x + w * k), y: 0.2, z: mz(y + h) + 0.004, w: w * E * 0.4, h: 0.29, d: 0.008, c: frio.clone().multiplyScalar(0.3 + rnd() * 0.08) });
    luces.push({ x: mx(x + w / 2), y: 0.375, z: mz(y + h) + 0.008, w: w * E * 0.92, h: 0.016, d: 0.01, c: frio.clone().multiplyScalar(1.05) });
  }
  for (const [x, y, w, h] of plano.EXHIBIDORES)
    for (let i = 0; i < 4; i++) luces.push({ x: mx(x + (w * (i + 0.5)) / 4), y: 0.3, z: mz(y + h / 2), w: 0.17, h: 0.11, d: 0.012, c: crudo([0x4d8fd0, 0x3fae9c, 0x7a6bc4, 0x4d8fd0][i]).multiplyScalar(0.95) });
  {
    const [x, y, w, h] = plano.MOSTRADOR;
    luces.push({ x: mx(x + w / 2), y: 0.05, z: mz(y) - 0.004, w: w * E * 0.96, h: 0.014, d: 0.01, c: senal.magenta.clone() });
    for (const k of [0.25, 0.72]) luces.push({ x: mx(x + w * k), y: 0.31, z: mz(y + h / 2) + 0.03, w: 0.17, h: 0.11, d: 0.014, c: crudo(0x9fd6ff).multiplyScalar(0.9) });
  }
  alzado.add(lote(luces, new THREE.MeshBasicMaterial({ color: crudo(0xffffff) })));

  // ── Afuera: banqueta, cajones y una camioneta de reparto ─────────────────────────────────────────────────────
  const calle = new THREE.Group();
  sitio.add(calle);
  const rayas: Caja[] = [];
  const pintura = crudo(0x3b5f88);
  for (let i = 0; i < 6; i++) rayas.push({ x: mx(400 + i * 42), y: 0.012, z: mz(438), w: 0.018, h: 0.004, d: 0.95, c: pintura });
  rayas.push({ x: mx(320), y: 0.01, z: mz(394), w: 600 * E, h: 0.004, d: 0.02, c: pintura });
  calle.add(lote(rayas, new THREE.MeshBasicMaterial({ color: crudo(0xffffff), transparent: true, opacity: 0.8 })));
  const auto = (px: number, largo: number, alto: number, color: number): Caja[] => {
    const [x, z] = [mx(px), mz(438)];
    const c = crudo(color);
    return [
      { x, y: 0.05 + alto * 0.28, z, w: 0.4, h: alto * 0.5, d: largo, c },
      { x, y: 0.05 + alto * 0.74, z: z + largo * 0.06, w: 0.36, h: alto * 0.46, d: largo * 0.62, c: c.clone().multiplyScalar(0.62) },
      ...[-1, 1].flatMap((lx) => [-1, 1].map((lz) => ({ x: x + lx * 0.185, y: 0.05, z: z + lz * largo * 0.3, w: 0.05, h: 0.1, d: 0.13, c: crudo(0x05080d) }))),
    ];
  };
  calle.add(lote([...auto(421, 0.86, 0.34, 0x33506f), ...auto(505, 0.8, 0.27, 0x54667a), ...auto(547, 0.84, 0.28, 0x22344b)], matEmpaque));
  const faros: Caja[] = [];
  for (const [px, largo] of [[421, 0.86], [505, 0.8], [547, 0.84]])
    for (const l of [-1, 1]) {
      faros.push({ x: mx(px) + l * 0.13, y: 0.15, z: mz(438) - largo / 2 - 0.004, w: 0.07, h: 0.022, d: 0.01, c: crudo(0xdbeeff) });
      faros.push({ x: mx(px) + l * 0.14, y: 0.16, z: mz(438) + largo / 2 + 0.004, w: 0.07, h: 0.02, d: 0.01, c: crudo(0xb02a2a) });
    }
  calle.add(lote(faros, new THREE.MeshBasicMaterial({ color: crudo(0xffffff) })));

  // ── La cuadra: edificios en penumbra con algunas ventanas prendidas ─────────────────────────────────────────
  const bloques: Caja[] = [];
  const ventanas: Caja[] = [];
  const [cx, cz] = [mx(320), mz(200)];
  for (let i = -4; i <= 4; i++)
    for (let k = -4; k <= 2; k++) {
      const [x, z] = [cx + i * 3.1 + (rnd() - 0.5) * 0.5, cz + k * 2.9 - 1.1 + (rnd() - 0.5) * 0.5];
      // Se deja libre el local, su estacionamiento y el camino por donde llegan los buses.
      if (Math.abs(x - cx) < 6.6 && z > cz - 4.4) continue;
      const [w, d, h] = [1.5 + rnd() * 0.8, 1.4 + rnd() * 0.7, 0.35 + rnd() * (k < -1 ? 1.7 : 0.7)];
      bloques.push({ x, y: h / 2, z, w, h, d, c: crudo(0x1c2f4e).multiplyScalar(0.8 + rnd() * 0.5) });
      for (let v = 0; v < 16; v++) {
        if (rnd() < 0.45) continue;
        const py = 0.12 + Math.floor((rnd() * (h - 0.16)) / 0.14) * 0.14;
        const calida = rnd() < 0.3;
        ventanas.push({ x: x + (Math.floor(rnd() * 6) / 6 - 0.4) * w, y: py, z: z + d / 2 + 0.004, w: 0.1, h: 0.055, d: 0.006, c: crudo(calida ? 0xffcf8f : 0x7fb4e6).multiplyScalar(0.4 + rnd() * 0.55) });
      }
    }
  const cuadra = new THREE.Group();
  const edificios = lote(bloques, new THREE.MeshPhongMaterial({ color: crudo(0xffffff), specular: crudo(0x1c2c44), shininess: 14, flatShading: true, vertexColors: true }));
  // El pie de cada edificio se pierde en la sombra de la calle: así se apoya en ella en vez de flotar.
  const alturas = edificios.geometry.attributes.position;
  const pie = new Float32Array(alturas.count * 3).map((_, i) => (alturas.getY(Math.floor(i / 3)) > 0 ? 1 : 0.22));
  edificios.geometry.setAttribute("color", new THREE.BufferAttribute(pie, 3));
  cuadra.add(edificios);
  cuadra.add(lote(ventanas, new THREE.MeshBasicMaterial({ color: crudo(0xffffff) })));
  sitio.add(cuadra);

  // ── Sombras de contacto ─────────────────────────────────────────────────────────────────────────────────────
  const texSombra = texturaSombra();
  const matSombra = new THREE.MeshBasicMaterial({ map: texSombra, color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false });
  const geoSombra = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const muebles = [...plano.GONDOLAS, ...plano.REFRIGERADORES, ...plano.TARIMAS, ...plano.EXHIBIDORES, plano.MOSTRADOR];
  const o = new THREE.Object3D();
  const sombras = new THREE.InstancedMesh(geoSombra, matSombra, muebles.length);
  muebles.forEach(([x, y, w, h], i) => {
    o.position.set(mx(x + w / 2), 0.02, mz(y + h / 2));
    o.rotation.y = 0;
    o.scale.set((w * E + 0.12) * 1.7, 1, (h * E + 0.12) * 1.7);
    o.updateMatrix();
    sombras.setMatrixAt(i, o.matrix);
  });
  sombras.renderOrder = 1;
  sombras.frustumCulled = false;
  sitio.add(sombras);

  // ── La gente ────────────────────────────────────────────────────────────────────────────────────────────────
  const N = PASEOS.length;
  const matGente = new THREE.MeshPhongMaterial({ color: crudo(0xffffff), emissive: crudo(0x0c131d), specular: crudo(0x2c3f58), shininess: 22 });
  const cuerpos = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.052, 0.13, 4, 12), matGente, N);
  const cabezas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 14, 10), matGente, N);
  const piernas = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.02, 0.1, 3, 8), matGente, N * 2);
  const pisadas = new THREE.InstancedMesh(geoSombra, matSombra, N);
  pisadas.renderOrder = 1;
  const ROPA = [0x9db4cf, 0x3f6fa8, 0x4f9a8c, 0xa35f56, 0x7d6aa6, 0xc56ab6, 0xe0a81c].map(crudo);
  const piel = [0xd9b08c, 0xb98a66, 0xe2bd9c].map(crudo);
  const pantalon = crudo(0x2b3a52);
  PASEOS.forEach((_, i) => {
    cuerpos.setColorAt(i, ROPA[i % ROPA.length]);
    cabezas.setColorAt(i, piel[i % piel.length]);
    piernas.setColorAt(i * 2, pantalon);
    piernas.setColorAt(i * 2 + 1, pantalon);
  });
  for (const m of [cuerpos, cabezas, piernas, pisadas]) {
    m.frustumCulled = false;
    sitio.add(m);
  }
  // El recuadro de la cámara: solo las esquinas, como en un visor.
  const [a, alto, l] = [0.1, 0.44, 0.045];
  const esquinas: number[] = [];
  for (const x of [-a, a])
    for (const y of [0.01, alto])
      for (const z of [-a, a]) {
        esquinas.push(x, y, z, x - Math.sign(x) * l, y, z, x, y, z, x, y + (y > 0.2 ? -l : l), z, x, y, z, x, y, z - Math.sign(z) * l);
      }
  const geoMarco = new THREE.BufferGeometry();
  geoMarco.setAttribute("position", new THREE.Float32BufferAttribute(esquinas, 3));
  const marcos = PASEOS.map(() => {
    const m = new THREE.LineSegments(geoMarco, new THREE.LineBasicMaterial({ color: crudo(0xbdf3ff), transparent: true, opacity: 0, depthTest: false }));
    m.renderOrder = 4;
    sitio.add(m);
    return m;
  });
  const visto = PASEOS.map(() => 0);
  let antes = 0;

  return {
    mover(t, { alzado: sube, camaras, otras }) {
      const dt = Math.min(0.1, Math.abs(t - antes));
      antes = t;
      cuadra.visible = calle.visible = sube > 0.002;
      cuadra.scale.y = calle.scale.y = Math.max(0.001, sube);
      matSombra.opacity = 0.6 * sube;
      const hay = sube > 0.6;
      for (const m of [cuerpos, cabezas, piernas, pisadas]) m.visible = hay;
      for (const m of marcos) m.visible = hay;
      if (!hay) return;
      const talla = Math.min(1, (sube - 0.6) / 0.35);
      PASEOS.forEach((p, i) => {
        const q = personaEn(p, t);
        const [x, z] = [mx(q.x), mz(q.y)];
        const compas = q.andado * 0.32;
        const brinco = p.puesto ? Math.sin(t * 1.4 + i) * 0.002 : Math.abs(Math.sin(compas)) * 0.008;
        const giro = Math.PI / 2 - q.rumbo;
        o.rotation.set(0, giro, 0);
        o.scale.set(talla * 1.12, talla, talla * 0.8);
        o.position.set(x, (0.24 + brinco) * talla, z);
        o.updateMatrix();
        cuerpos.setMatrixAt(i, o.matrix);
        o.scale.setScalar(talla);
        o.position.y = (0.395 + brinco) * talla;
        o.updateMatrix();
        cabezas.setMatrixAt(i, o.matrix);
        for (const k of [0, 1]) {
          const zancada = p.puesto ? 0 : Math.sin(compas + k * Math.PI) * 0.5;
          const [sx, cxr] = [Math.sin(giro), Math.cos(giro)];
          const lado = (k ? 1 : -1) * 0.024;
          const adelante = -zancada * 0.05;
          o.position.set(x + cxr * lado + sx * adelante, 0.075 * talla, z - sx * lado + cxr * adelante);
          o.rotation.set(zancada, giro, 0, "YXZ");
          o.updateMatrix();
          piernas.setMatrixAt(i * 2 + k, o.matrix);
        }
        o.rotation.set(0, 0, 0, "XYZ");
        o.position.set(x, 0.034, z);
        o.scale.set(0.3 * talla, 1, 0.3 * talla);
        o.updateMatrix();
        pisadas.setMatrixAt(i, o.matrix);
        // El recuadro prende al entrar a cuadro y se apaga al salir, sin parpadear en la orilla.
        const meta = aLaVista(q.x, q.y) ? 1 : 0;
        visto[i] = dt ? visto[i] + (meta - visto[i]) * Math.min(1, dt * 6) : meta;
        marcos[i].position.set(x, 0, z);
        marcos[i].material.opacity = visto[i] * camaras * (1 - 0.85 * otras);
        marcos[i].scale.setScalar(1 + (1 - visto[i]) * 0.5);
      });
      for (const m of [cuerpos, cabezas, piernas, pisadas]) m.instanceMatrix.needsUpdate = true;
    },
    destruir() {
      texSombra.dispose();
    },
  };
}
