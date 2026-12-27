/**
 * Acabado de cine de la escena de la portada: lo muy claro (las pistas, los conos, las luces del rack, el canto del
 * emblema) derrama luz a su alrededor, y las orillas del cuadro se apagan un poco. La escena se pinta en un lienzo
 * aparte de mayor rango, se queda solo con lo que brilla, lo difumina en cinco tamaños cada vez más chicos y lo suma.
 *
 * Es un extra: si el equipo no tiene ese tipo de lienzo, o el vigilante del ritmo pide aligerar, la escena se pinta
 * directa como antes y no se pierde nada de lo que cuenta.
 */
import * as THREE from "three";

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** Reduce a la mitad con trece muestras; la primera pasada, además, deja solo lo que pasa del umbral. */
const FS_BAJA = `uniform sampler2D uTex; uniform vec2 uPx; uniform float uUmbral; varying vec2 vUv;
vec3 m(vec2 d){ return min(texture2D(uTex, vUv + d * uPx).rgb, vec3(1.6)); }
void main(){
  vec3 c = m(vec2(0.0)) * 0.125 + (m(vec2(-1.0, -1.0)) + m(vec2(1.0, -1.0)) + m(vec2(-1.0, 1.0)) + m(vec2(1.0, 1.0))) * 0.125
    + (m(vec2(-2.0, 0.0)) + m(vec2(2.0, 0.0)) + m(vec2(0.0, -2.0)) + m(vec2(0.0, 2.0))) * 0.0625
    + (m(vec2(-2.0, -2.0)) + m(vec2(2.0, -2.0)) + m(vec2(-2.0, 2.0)) + m(vec2(2.0, 2.0))) * 0.03125;
  if (uUmbral > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(uUmbral, uUmbral + 0.6, l); }
  gl_FragColor = vec4(c, 1.0);
}`;
/** Agranda con nueve muestras y suma el tamaño anterior. */
const FS_SUBE = `uniform sampler2D uTex; uniform sampler2D uSuma; uniform vec2 uPx; varying vec2 vUv;
void main(){
  vec3 c = texture2D(uTex, vUv).rgb * 4.0;
  c += (texture2D(uTex, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(uTex, vUv - vec2(uPx.x, 0.0)).rgb + texture2D(uTex, vUv + vec2(0.0, uPx.y)).rgb + texture2D(uTex, vUv - vec2(0.0, uPx.y)).rgb) * 2.0;
  c += texture2D(uTex, vUv + uPx).rgb + texture2D(uTex, vUv - uPx).rgb + texture2D(uTex, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(uTex, vUv + vec2(-uPx.x, uPx.y)).rgb;
  gl_FragColor = vec4(c / 16.0 + texture2D(uSuma, vUv).rgb, 1.0);
}`;
/** Une escena y brillo. El grano de medio tono evita las franjas que los degradados oscuros hacen en pantallas de 8 bits. */
const FS_UNE = `uniform sampler2D uTex; uniform sampler2D uBrillo; uniform float uK; varying vec2 vUv;
float azar(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 c = min(texture2D(uTex, vUv).rgb, vec3(1.0));
  vec3 b = texture2D(uBrillo, vUv).rgb * uK;
  c = 1.0 - (1.0 - c) * (1.0 - min(b, vec3(0.92)));
  vec2 q = vUv - 0.5;
  c *= 1.0 - smoothstep(0.3, 0.85, dot(q, q) * 1.7) * 0.35;
  gl_FragColor = vec4(c + (azar(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

const NIVELES = 5;

export type Brillo = { pintar(escena: THREE.Scene, camara: THREE.Camera): void; destruir(): void };

/** `null` si el equipo no puede pintar en lienzos de rango amplio. */
export function crearBrillo(renderer: THREE.WebGLRenderer, fuerza = 0.17): Brillo | null {
  if (!renderer.extensions.has("EXT_color_buffer_float") && !renderer.extensions.has("EXT_color_buffer_half_float")) return null;
  const tipo = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false } as const;
  const principal = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: false });
  const bajan = Array.from({ length: NIVELES }, () => new THREE.WebGLRenderTarget(1, 1, tipo));
  const suben = Array.from({ length: NIVELES - 1 }, () => new THREE.WebGLRenderTarget(1, 1, tipo));
  const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const baja = material(FS_BAJA, { uTex: { value: null }, uPx: { value: new THREE.Vector2() }, uUmbral: { value: 0 } });
  const sube = material(FS_SUBE, { uTex: { value: null }, uSuma: { value: null }, uPx: { value: new THREE.Vector2() } });
  const une = material(FS_UNE, { uTex: { value: null }, uBrillo: { value: null }, uK: { value: fuerza } });
  const placa = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), baja as THREE.ShaderMaterial);
  placa.frustumCulled = false;
  const lamina = new THREE.Scene();
  lamina.add(placa);
  const ojo = new THREE.Camera();
  const tam = new THREE.Vector2();
  let [w, h] = [0, 0];

  function medir() {
    renderer.getDrawingBufferSize(tam);
    if (tam.x === w && tam.y === h) return;
    [w, h] = [tam.x, tam.y];
    principal.setSize(w, h);
    for (let i = 0; i < NIVELES; i++) {
      const [a, b] = [Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))];
      bajan[i].setSize(a, b);
      suben[i]?.setSize(a, b);
    }
  }
  function pasar(mat: THREE.ShaderMaterial, destino: THREE.WebGLRenderTarget | null) {
    placa.material = mat;
    renderer.setRenderTarget(destino);
    renderer.render(lamina, ojo);
  }

  return {
    pintar(escena, camara) {
      medir();
      renderer.setRenderTarget(principal);
      renderer.render(escena, camara);
      let de = principal;
      for (let i = 0; i < NIVELES; i++) {
        baja.uniforms.uTex.value = de.texture;
        baja.uniforms.uPx.value.set(1 / de.width, 1 / de.height);
        baja.uniforms.uUmbral.value = i ? 0 : 0.78;
        pasar(baja, bajan[i]);
        de = bajan[i];
      }
      for (let i = NIVELES - 2; i >= 0; i--) {
        sube.uniforms.uTex.value = de.texture;
        sube.uniforms.uSuma.value = bajan[i].texture;
        sube.uniforms.uPx.value.set(1 / de.width, 1 / de.height);
        pasar(sube, suben[i]);
        de = suben[i];
      }
      une.uniforms.uTex.value = principal.texture;
      une.uniforms.uBrillo.value = de.texture;
      pasar(une, null);
    },
    destruir() {
      for (const r of [principal, ...bajan, ...suben]) r.dispose();
      for (const x of [baja, sube, une]) x.dispose();
      placa.geometry.dispose();
    },
  };
}
