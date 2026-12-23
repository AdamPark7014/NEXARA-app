/**
 * Afinado de la maqueta: cuando la vista se queda quieta, la imagen se termina de calcular poco a poco, como en
 * un render de despacho. Cada cuadro mueve apenas la cámara (bordes lisos) y la luz: unos con el sol, corrido
 * dentro de su disco (sombras que se suavizan al alejarse), y otros con un punto del cielo (los rincones y lo que
 * queda bajo una escalera se oscurecen de verdad). Se promedian con luz lineal y al final se les da el tono.
 *
 * Mientras alguien se mueve no cuesta nada, porque no corre. Si el equipo es lento, termina con menos cuadros.
 */
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import type { OutputPass } from "three/addons/postprocessing/OutputPass.js";

/** Secuencia de Halton: reparte puntos sin amontonarlos, y con cualquier cantidad ya está pareja. */
export function halton(i: number, base: number): number {
  let f = 1;
  let r = 0;
  for (let n = i; n > 0; n = Math.floor(n / base)) {
    f /= base;
    r += f * (n % base);
  }
  return r;
}

/** Radio aparente del sol, un poco más grande que el real para que la penumbra se note a esta escala. */
const RADIO_SOL = 0.022;

/** Hacia dónde está el sol en la muestra `i`: dentro de su disco. */
export function muestraDeSol(centro: THREE.Vector3, i: number): THREE.Vector3 {
  const r = Math.sqrt(halton(i + 1, 2)) * RADIO_SOL;
  const t = halton(i + 1, 3) * Math.PI * 2;
  const n = centro.clone().normalize();
  const a = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const b = n.clone().cross(a);
  return n.addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r).normalize();
}

/** Un punto del cielo para la muestra `i`, repartido según cuánto alumbra el piso. No baja de 9° para no rozar. */
export function muestraDeCielo(i: number): THREE.Vector3 {
  const alto = Math.sqrt(1 - halton(i + 1, 2) * 0.975);
  const lado = Math.sqrt(Math.max(1 - alto * alto, 0));
  const t = halton(i + 1, 3) * Math.PI * 2;
  return new THREE.Vector3(Math.cos(t) * lado, alto, Math.sin(t) * lado);
}

export class Afinador {
  n = 0;
  private readonly muestra: THREE.WebGLRenderTarget;
  private suma: THREE.WebGLRenderTarget;
  private otra: THREE.WebGLRenderTarget;
  private readonly cuadro: FullScreenQuad;
  private readonly mezcla: THREE.ShaderMaterial;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly escena: THREE.Scene,
    private readonly camara: THREE.PerspectiveCamera,
    private readonly salida: OutputPass,
  ) {
    const flotante = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    // Sin suavizado propio: los bordes salen lisos al promediar, y así no gasta memoria de más en pantallas densas.
    this.muestra = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.suma = new THREE.WebGLRenderTarget(1, 1, flotante);
    this.otra = new THREE.WebGLRenderTarget(1, 1, flotante);
    this.mezcla = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { previa: { value: null }, nueva: { value: null }, peso: { value: 1 } },
      vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      // Un destello muy fuerte en una sola muestra dejaría un punto: se recorta antes de promediar.
      fragmentShader: "varying vec2 v; uniform sampler2D previa; uniform sampler2D nueva; uniform float peso; void main(){ gl_FragColor = vec4(mix(texture2D(previa, v).rgb, min(texture2D(nueva, v).rgb, vec3(12.0)), peso), 1.0); }",
    });
    this.cuadro = new FullScreenQuad(this.mezcla);
  }

  medir(ancho: number, alto: number) {
    for (const t of [this.muestra, this.suma, this.otra]) t.setSize(ancho, alto);
    this.n = 0;
  }

  /** Suma un cuadro más. Quien llama ya puso la luz que le toca; con `pintar` el cuadro viene de otro lado. */
  sumar(pintar?: () => THREE.Texture) {
    const r = this.renderer;
    const { x: w, y: h } = r.getSize(new THREE.Vector2());
    this.camara.setViewOffset(w, h, halton(this.n + 1, 5) - 0.5, halton(this.n + 1, 7) - 0.5, w, h);
    let nueva = this.muestra.texture;
    if (pintar) nueva = pintar();
    else {
      r.setRenderTarget(this.muestra);
      r.clear();
      r.render(this.escena, this.camara);
    }
    this.camara.clearViewOffset();
    this.mezcla.uniforms.previa.value = this.suma.texture;
    this.mezcla.uniforms.nueva.value = nueva;
    this.mezcla.uniforms.peso.value = 1 / (this.n + 1);
    r.setRenderTarget(this.otra);
    this.cuadro.render(r);
    [this.suma, this.otra] = [this.otra, this.suma];
    this.n += 1;
    r.setRenderTarget(null);
  }

  /** Lleva a la pantalla lo que va sumado, ya con su tono. */
  mostrar() {
    const antes = this.salida.renderToScreen;
    this.salida.renderToScreen = true;
    this.salida.render(this.renderer, this.otra, this.suma, 0, false);
    this.salida.renderToScreen = antes;
  }

  dispose() {
    for (const t of [this.muestra, this.suma, this.otra]) t.dispose();
    this.mezcla.dispose();
    this.cuadro.dispose();
  }
}
