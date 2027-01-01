/**
 * La portada «del plano a la operación», filmada: una sola toma con luz física (Blender Cycles) que va del emblema a
 * la fachada, entra a la tienda, pasa por la antena, el rack y la cámara de acceso, y sale por arriba. Cada cuadro es
 * una imagen y el desplazamiento elige cuál se ve; por eso no pide tarjeta de video ni three.js.
 *
 * Los cuadros viven en `public/portada/<versión>/<h|v>/NNN.webp` (h: apaisado con el sujeto a la derecha; v: de pie con el sujeto
 * al centro) y `pelicula-datos.json` dice a qué punto del recorrido corresponde cada uno y dónde cae en él cada
 * rótulo. Los dos salen del mismo guion de cámara, así que un rótulo siempre señala su equipo.
 *
 * Mientras la persona baja se ven esos cuadros, ligeros. Cuando se detiene, el cuadro que mira se cambia por su versión
 * fina (`<h|v>f/NNN.webp`, más grande y sin compresión visible): en movimiento el ojo no nota la diferencia, quieto sí.
 * Solo se baja el cuadro en el que la persona se quedó, así que la nitidez no le cuesta datos a quien pasa de largo.
 *
 * Cumple el mismo contrato que la escena anterior (`Montaje` y `Escena`), así que `Lienzo.tsx` no distingue una de otra.
 */
import type { Escena, Montaje } from "./contrato";
import {
  APILADO,
  PASOS,
  PASO_DE_ROTULO,
  acomodoDeRotulo,
  anclasDeTira,
  avanceVertical,
  capas,
  cicloSoporte,
  empujeDeTarjetas,
  limitar,
  mezclar,
  notas as opacidadDeNotas,
  pasoDesde,
  resolucion,
  rotuloALaIzquierda,
  suave,
  tarjetaEnTira,
  textoDePortada,
  type Rotulo,
} from "./guion";
import { borrarRastro } from "./rastro";
import { cuadroDe, entreCuadros, ordenDeCarga, rutaDeCuadro, tocaFino, type Rollo } from "./rollo";
import datos from "./pelicula-datos.json";

type Formato = "h" | "v";
const ROLLOS = datos.rollos as unknown as Record<Formato, Rollo>;
/** Carpeta de los cuadros finos de cada formato, si la filmación los trae. */
const FINOS = ((datos as { finos?: Partial<Record<Formato, string>> }).finos ?? {}) as Partial<Record<Formato, string>>;
/** Lo que tarda el cuadro fino en aparecer sobre el de base, en segundos. */
const FUNDIDO_FINO = 0.35;
/** Dónde queda el sujeto dentro del cuadro (0 a 1, de izquierda a derecha). */
const SUJETO: Record<Formato, number> = { h: 0.67, v: 0.5 };
/** Lo que dura la entrada, en segundos. */
const DURA_ENTRADA = 2.6;
/** Cuadros descifrados que se guardan a la vez: más gastan memoria de video, menos obligan a repetir trabajo. */
const EN_MANO = 26;
const FONDO = "#070b12";
/** El acercamiento lento que mantiene viva la toma quieta, y el aire que necesita para no enseñar la orilla. */
const AIRE = 1.025;

export function crearEscena(m: Montaje): Escena {
  const g = m.lienzo.getContext("2d", { alpha: false });
  if (!g) throw new Error("sin lienzo");
  const mqApilado = window.matchMedia(APILADO);
  const fin = new AbortController();
  const escucha = { signal: fin.signal, passive: true } as const;
  let muerta = false;

  // ── Rollo: los cuadros se bajan de lo grueso a lo fino y se descifran cerca de donde va la persona ───────────
  let formato: Formato = mqApilado.matches ? "v" : "h";
  let rollo = ROLLOS[formato];
  let crudos: (Blob | undefined)[] = [];
  let mano = new Map<number, ImageBitmap>();
  let pidiendo = new Set<number>();
  let carga = new AbortController();
  let fallas = 0;

  function cargar() {
    carga.abort();
    carga = new AbortController();
    const señal = carga.signal;
    for (const b of mano.values()) b.close();
    mano = new Map();
    pidiendo = new Set();
    soltarFino();
    const lista: (Blob | undefined)[] = (crudos = new Array(rollo.s.length));
    const cola = ordenDeCarga(rollo, enEntrada());
    const carpeta = formato;
    const obrero = async () => {
      for (let i = cola.shift(); i !== undefined && !señal.aborted; i = cola.shift()) {
        try {
          const r = await fetch(rutaDeCuadro(datos.version, carpeta, i), { signal: señal });
          if (!r.ok) throw new Error(String(r.status));
          lista[i] = await r.blob();
          fallas = 0;
        } catch {
          if (señal.aborted) return;
          // Un cuadro que falta no se nota (se ve el vecino); una racha es que la red o los archivos no están.
          if (++fallas > 6) return fallar("red");
        }
      }
    };
    for (let k = 0; k < 6; k++) void obrero();
  }

  function descifrar(i: number): Promise<void> | undefined {
    const blob = crudos[i];
    if (!blob || mano.has(i) || pidiendo.has(i)) return;
    const [deMano, enCurso] = [mano, pidiendo];
    enCurso.add(i);
    return createImageBitmap(blob)
      .then((b) => {
        if (muerta || deMano !== mano) return b.close();
        mano.set(i, b);
        if (mano.size > EN_MANO) {
          let lejos = i;
          for (const k of mano.keys()) if (Math.abs(k - cuadroPedido) > Math.abs(lejos - cuadroPedido)) lejos = k;
          mano.get(lejos)?.close();
          mano.delete(lejos);
        }
      })
      .catch(() => {
        crudos[i] = undefined;
      })
      .finally(() => enCurso.delete(i));
  }
  /** El cuadro disponible más cercano al pedido. */
  function cercano(hay: (i: number) => boolean, i: number) {
    for (let d = 0; d < rollo.s.length; d++) {
      if (hay(i - d)) return i - d;
      if (hay(i + d)) return i + d;
    }
    return -1;
  }

  // ── Cuadro fino: al detenerse la persona, el cuadro que mira se cambia por su versión grande y nítida ─────────
  let fino: { i: number; img: ImageBitmap } | undefined;
  let finoPedido = -1;
  let finoCorte = new AbortController();
  let finoOp = 0;
  let quieto = 0;
  let cuadroVisto = -1;
  /** Con la red lenta o en ahorro de datos no se pide: el cuadro de base ya cuenta la historia. */
  function redJusta() {
    const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return !!c && (c.saveData === true || /2g|3g/.test(c.effectiveType ?? ""));
  }
  function soltarFino() {
    finoCorte.abort();
    fino?.img.close();
    fino = undefined;
    finoPedido = -1;
    finoOp = 0;
  }
  function pedirFino(i: number): Promise<void> {
    finoCorte.abort();
    // Queda como pedido aunque no se pida (sin cuadros finos, o con la red justa): así no se pregunta en cada cuadro.
    finoPedido = i;
    const carpeta = FINOS[formato];
    if (!carpeta || redJusta()) return Promise.resolve();
    const corte = (finoCorte = new AbortController());
    return fetch(rutaDeCuadro(datos.version, carpeta, i), { signal: corte.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => createImageBitmap(blob))
      .then((img) => {
        if (muerta || corte.signal.aborted || finoPedido !== i) return img.close();
        fino?.img.close();
        fino = { i, img };
        finoOp = 0;
      })
      .catch(() => {
        // Sin cuadro fino se queda el de base: no es una falla de la portada.
      });
  }

  // ── Encuadre ─────────────────────────────────────────────────────────────────────────────────────────────────
  type Hueco = { cx: number; cy: number; cima: number; der: number };
  const huecos: Hueco[] = [];
  let W = 0;
  let H = 0;
  let razon = 1;
  let apilado = false;
  let pasoPx = 0;
  let anclasTira: number[] = [];
  let porEncuadrar = true;
  let veloCima = -1;
  let veloDer = -1;
  const rotulos = (Object.keys(m.notas) as Rotulo[]).flatMap((id) => {
    const el = m.notas[id];
    return el ? [{ id, el, texto: el.querySelector<HTMLElement>("b"), ancho: 170, izq: false, op: -1, corre: 0 }] : [];
  });

  /** Borde derecho real del texto (la caja mide más que sus renglones). */
  function tintaDerecha(el: HTMLElement) {
    let max = 0;
    const rango = document.createRange();
    rango.selectNodeContents(el);
    for (const r of rango.getClientRects()) if (r.width > 1 && r.width < el.clientWidth && r.right > max) max = r.right;
    return max || el.getBoundingClientRect().right;
  }

  function encuadrar() {
    const izq = m.marco.getBoundingClientRect().left;
    const sobreLaTira = apilado ? Math.max(0, H - m.tira.offsetHeight) : 0;
    for (let k = 0; k <= PASOS; k++) {
      const el = m.cajas[k];
      const seccion = el.parentElement as HTMLElement;
      const cima = (el.offsetParent === seccion ? el.offsetTop : el.offsetTop - seccion.offsetTop) + (k > 0 ? sobreLaTira : 0);
      if (apilado) huecos[k] = { cx: W / 2, cy: (62 + Math.max(cima, H * 0.3)) / 2, cima, der: 0 };
      else {
        const texto = Math.min(tintaDerecha(el) - izq, W * 0.62);
        huecos[k] = { cx: (texto + W * 0.99) / 2, cy: H / 2, cima, der: texto };
      }
    }
    veloCima = veloDer = -1;
    for (const n of rotulos) {
      n.ancho = n.texto?.offsetWidth || n.ancho;
      const paso = PASO_DE_ROTULO[n.id];
      if (paso === undefined) continue;
      n.izq = rotuloALaIzquierda(enPantalla(n.id, paso, plan(paso))[0], W);
      n.el.toggleAttribute("data-izq", n.izq);
    }
    anclasTira = anclasDeTira(
      m.cajas.slice(1).map((caja) => (caja.parentElement as HTMLElement).offsetLeft),
      Math.max(0, m.tira.scrollWidth - m.tira.clientWidth),
    );
    pasoPx = Math.max(0, (m.cajas[2].parentElement as HTMLElement).offsetTop - (m.cajas[1].parentElement as HTMLElement).offsetTop);
  }

  type Plan = { x: number; y: number; w: number; h: number };
  /** Dónde cae el cuadro completo en el lienzo para que su sujeto quede en el hueco que deja el texto. */
  function plan(s: number, vida = 0): Plan {
    const i = Math.min(Math.floor(Math.max(0, s)), PASOS - 1);
    const f = suave(0, 1, limitar(s - i, 0, 1));
    const cx = mezclar(huecos[i].cx, huecos[i + 1].cx, f);
    const cy = mezclar(huecos[i].cy, huecos[i + 1].cy, f);
    const [iw, ih] = rollo.tam;
    // Apilado, el cuadro llena el ancho y llega hasta arriba; lo de abajo lo tapan las tarjetas.
    const e = (apilado ? Math.max(W / iw, (cy * 2) / ih) : Math.max(W / iw, H / ih)) * (AIRE + vida);
    const [w, h] = [iw * e, ih * e];
    // El corrimiento del ratón entra antes de los topes: después de ellos dejaba al descubierto una orilla del lienzo.
    const x = cx - w * (apilado ? 0.5 : SUJETO.h) + raton.sx * W * -0.006;
    const y = cy - h / 2 + raton.sy * H * -0.006;
    return { x: limitar(x, W - w, apilado ? 0 : W * 0.16), y: apilado ? Math.min(0, y) : limitar(y, H - h, 0), w, h };
  }
  function enPantalla(id: Rotulo, s: number, p: Plan): [number, number, boolean] {
    const [x, y, z] = entreCuadros(rollo, id, s);
    return [p.x + x * p.w, p.y + y * p.h, z > 0];
  }

  // ── Estado ───────────────────────────────────────────────────────────────────────────────────────────────────
  const reloj = { t: 0, t0: m.armado ? -99 : 0, pausa: m.enPausa, fijo: false, ultimo: 0 };
  const raton = { x: 0, y: 0, sx: 0, sy: 0 };
  let sObj = 0;
  let sSuave = 0;
  let empuje = 0;
  let cuadroPedido = 0;
  let visible = true;
  let cuadroId = 0;
  let arranco = m.armado;
  let armadoAvisado = false;
  let pasoAvisado = -1;
  let piezaFija = -1;
  let piezaAuto = 0;
  let opTexto = 1;
  let estadoAviso = "";

  /** La entrada sigue corriendo (y la persona no ha empezado a bajar). */
  function enEntrada() {
    return reloj.t - reloj.t0 < DURA_ENTRADA;
  }

  function medir() {
    const w = m.marco.clientWidth;
    const h = m.marco.clientHeight;
    const densidad = resolucion(window.devicePixelRatio, 0);
    if (w !== W || h !== H || densidad !== razon || porEncuadrar) {
      [W, H, razon, porEncuadrar] = [w, h, densidad, false];
      apilado = mqApilado.matches;
      const debe: Formato = apilado ? "v" : "h";
      if (debe !== formato) {
        formato = debe;
        rollo = ROLLOS[debe];
        cargar();
      }
      m.lienzo.width = Math.round(w * razon);
      m.lienzo.height = Math.round(h * razon);
      if (w && h) encuadrar();
    }
    const alto = h || 1;
    const tope = Math.max(1, Math.round((m.escenario.offsetHeight - alto) / (pasoPx || alto)));
    sObj = pasoDesde(avanceVertical(-m.escenario.getBoundingClientRect().top, alto, pasoPx), tarjetaEnTira(m.tira.scrollLeft, anclasTira), tope);
    empuje = 0;
    if (apilado) {
      const portada = (m.cajas[0].parentElement as HTMLElement).getBoundingClientRect();
      empuje = empujeDeTarjetas(portada.top, portada.bottom, m.tira.getBoundingClientRect().top);
    }
  }

  function ponerRotulo(n: (typeof rotulos)[number], opacidad: number, p: Plan) {
    let op = Math.round(opacidad * 50) / 50;
    if (op > 0) {
      let [x, y, delante] = enPantalla(n.id, sSuave, p);
      if (!delante) op = 0;
      if (n.id === "sitio") {
        // No señala un punto: va en la esquina libre, bajo la barra, donde nunca pisa el texto ni otro rótulo.
        [x, y] = [apilado ? n.ancho + 28 : W - 28, 122];
      } else {
        // El rack es más alto que la pantalla: su rótulo se queda en lo que sí se ve de él.
        if ((y < 40 && n.id !== "rack") || y > H + 20) op = 0;
        y = limitar(y, n.id === "rack" ? 128 : 64, H - 12);
        const acomodo = acomodoDeRotulo(x, n.ancho, n.izq, W);
        op = Math.round(op * acomodo.vista * 50) / 50;
        const corre = Math.round(acomodo.corre);
        if (corre !== n.corre) n.el.style.setProperty("--corre", `${(n.corre = corre)}px`);
      }
      n.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    if (n.op !== op) n.el.style.opacity = String((n.op = op));
  }

  /** Punto del recorrido que toca pintar: durante la entrada corre de −1 a 0; después manda el desplazamiento. */
  function punto() {
    if (sSuave > 0.02 || !enEntrada()) return sSuave;
    const x = limitar((reloj.t - reloj.t0) / DURA_ENTRADA, 0, 1);
    return -1 + x * (1.6 - 0.6 * x);
  }

  function pintar(dt: number) {
    if (!W || !H || !g) return;
    const s = punto();
    const c = capas(sSuave);
    raton.sx += (raton.x - raton.sx) * Math.min(1, dt * 4);
    raton.sy += (raton.y - raton.sy) * Math.min(1, dt * 4);
    const p = plan(sSuave, reloj.pausa || reloj.fijo ? 0 : 0.009 * (1 - Math.cos(reloj.t * 0.24)));
    cuadroPedido = cuadroDe(rollo, s);
    // Los de alrededor se piden antes de que hagan falta; el que se ve es el más cercano que ya esté descifrado.
    for (const d of [0, 1, -1, 2, 3, -2, 4, 5]) void descifrar(cuadroPedido + d);
    const listo = cercano((i) => mano.has(i), cuadroPedido);
    if (listo < 0 || Math.abs(listo - cuadroPedido) > 2) {
      const bajado = cercano((i) => crudos[i] !== undefined, cuadroPedido);
      if (bajado >= 0) void descifrar(bajado);
    }
    const img = mano.get(listo);
    // Quieta en el cuadro exacto que pidió: cuenta el tiempo para traer su versión fina. Al moverse, se suelta.
    if (listo === cuadroPedido && listo === cuadroVisto && sSuave === sObj) quieto += dt;
    else {
      quieto = 0;
      if (listo !== cuadroVisto && (fino || finoPedido >= 0)) soltarFino();
      cuadroVisto = listo;
    }
    if (img && tocaFino(quieto, listo, finoPedido, fino?.i ?? -1)) void pedirFino(listo);
    if (img) {
      g.setTransform(razon, 0, 0, razon, 0, 0);
      g.imageSmoothingQuality = "high";
      if (apilado && p.y + p.h < H) {
        g.fillStyle = FONDO;
        g.fillRect(0, p.y + p.h - 1, W, H - p.y - p.h + 1);
      }
      const poner = (b: ImageBitmap) => {
        g.drawImage(b, p.x, p.y, p.w, p.h);
        if (p.x > 0) {
          // El sujeto se recorrió a la derecha para dejarle lugar al texto: la orilla se continúa con su espejo.
          g.save();
          g.scale(-1, 1);
          g.drawImage(b, -p.x, p.y, p.w, p.h);
          g.restore();
        }
      };
      // El fino entra fundido sobre el de base: se siente como un enfoque, no como un cambio de imagen. Ya entero,
      // el de base no se pinta: son dos imágenes grandes menos por cuadro.
      const nitido = fino && fino.i === listo ? fino.img : undefined;
      if (nitido) finoOp = Math.min(1, finoOp + dt / FUNDIDO_FINO);
      if (!nitido || finoOp < 1) poner(img);
      if (nitido) {
        g.globalAlpha = suave(0, 1, finoOp);
        poner(nitido);
        g.globalAlpha = 1;
      }
      if (apilado) {
        const pie = Math.min(H, p.y + p.h);
        const v = g.createLinearGradient(0, pie - p.h * 0.3, 0, pie);
        v.addColorStop(0, "rgba(7,11,18,0)");
        v.addColorStop(1, FONDO);
        g.fillStyle = v;
        g.fillRect(0, pie - p.h * 0.3, W, p.h * 0.3 + 1);
      }
    }

    // El velo acompaña al texto del paso.
    const i = Math.min(Math.floor(sSuave), PASOS - 1);
    const cima = Math.round(mezclar(huecos[i].cima, huecos[i + 1].cima, sSuave - i));
    const der = Math.round(mezclar(huecos[i].der, huecos[i + 1].der, sSuave - i));
    if (cima !== veloCima) m.velo.style.setProperty("--cima", `${(veloCima = cima)}px`);
    if (der !== veloDer) m.velo.style.setProperty("--der", `${(veloDer = der)}px`);

    const op = { ...opacidadDeNotas(sSuave), sitio: Math.max(suave(1.75, 1.95, sSuave) * (1 - suave(2.2, 2.4, sSuave)), suave(5.6, 5.9, sSuave)) * 0.9 };
    for (const n of rotulos) ponerRotulo(n, op[n.id], p);
    if (c.soporte > 0.01) {
      const resuelto = cicloSoporte(reloj.t, reloj.pausa).resuelto;
      const estado = resuelto ? "r" : "a";
      if (estado !== estadoAviso && m.avisoTitulo && m.avisoTexto) {
        estadoAviso = estado;
        m.avisoTitulo.textContent = resuelto ? "Ticket resuelto en sitio" : "Cámara de acceso sin señal";
        m.avisoTexto.textContent = resuelto ? "Cámara de acceso reconfigurada y probada." : "Ticket recibido. Técnico asignado.";
      }
    }
  }

  function alDocumento() {
    const paso = Math.round(sSuave);
    if (paso !== pasoAvisado) m.alCambiarPaso?.((pasoAvisado = paso));
    const opT = apilado ? textoDePortada(empuje) : 1;
    if (opT !== opTexto) {
      opTexto = opT;
      m.cajas[0].style.opacity = opT === 1 ? "" : String(opT);
      m.cajas[0].toggleAttribute("inert", opT === 0);
    }
    const activa = sSuave > 0.6 && sSuave < 1.6 ? (piezaFija < 0 ? piezaAuto : piezaFija) : -1;
    m.piezas.forEach((el, i) => el.toggleAttribute("data-activa", i === activa));
  }

  function cuadro(ahora: number) {
    cuadroId = requestAnimationFrame(cuadro);
    const dt = Math.min(0.05, Math.max(0, (ahora - reloj.ultimo) / 1000));
    reloj.ultimo = ahora;
    medir();
    // La entrada espera a tener con qué correr sin tirones: dos de cada tres de sus cuadros.
    if (!arranco) {
      let hay = 0;
      for (let i = 0; i < rollo.entrada; i++) if (crudos[i]) hay++;
      if (hay >= rollo.entrada * 0.66 || sObj > 0.1) arranco = true;
    }
    if (arranco && !reloj.fijo && !reloj.pausa) reloj.t += dt;
    if (!armadoAvisado && arranco && (!enEntrada() || reloj.pausa)) {
      armadoAvisado = true;
      m.alArmar?.();
    }
    sSuave += (sObj - sSuave) * (1 - Math.exp(-dt * 7.5));
    if (Math.abs(sObj - sSuave) < 0.0004) sSuave = sObj;
    if (!reloj.pausa && piezaFija < 0) piezaAuto = Math.floor(reloj.t / 1.7) % 5;
    alDocumento();
    pintar(dt);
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
  function destruir() {
    if (muerta) return;
    muerta = true;
    detener();
    carga.abort();
    fin.abort();
    vista.disconnect();
    for (const b of mano.values()) b.close();
    mano.clear();
    soltarFino();
    borrarRastro(m);
  }

  // ── Documento ────────────────────────────────────────────────────────────────────────────────────────────────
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
  m.piezas.forEach((el, i) => {
    const fija = () => (piezaFija = i);
    const suelta = () => (piezaFija = -1);
    el.addEventListener("pointerenter", fija, escucha);
    el.addEventListener("pointerleave", suelta, escucha);
    el.addEventListener("focus", fija, escucha);
    el.addEventListener("blur", suelta, escucha);
  });
  window.addEventListener("resize", () => (porEncuadrar = true), escucha);
  document.fonts?.ready.then(() => (porEncuadrar = true)).catch(() => {});

  cargar();
  arrancar();

  return {
    pausar(pausa) {
      reloj.pausa = pausa;
      // En pausa el reloj no corre: la entrada a medias se da por terminada para no dejar el emblema en pedazos.
      if (pausa) reloj.t0 = Math.min(reloj.t0, reloj.t - DURA_ENTRADA);
    },
    repetir() {
      reloj.t0 = reloj.t;
    },
    destruir,
    fijar(t) {
      reloj.fijo = t !== null;
      if (t === null) return;
      arranco = true;
      reloj.t = t;
      reloj.t0 = 0;
    },
    /** Espera a que el cuadro exacto esté bajado y descifrado: las capturas no salen con el vecino. */
    async cuadro() {
      porEncuadrar = true;
      medir();
      sSuave = sObj;
      piezaAuto = Math.floor(reloj.t / 1.7) % 5;
      const i = (cuadroPedido = cuadroDe(rollo, punto()));
      for (let n = 0; n < 200 && !muerta && !mano.has(i); n++) {
        await descifrar(i);
        if (!mano.has(i)) await new Promise((r) => setTimeout(r, 50));
      }
      if (muerta) return;
      // Las capturas enseñan lo que ve quien se detiene: con el cuadro fino ya puesto.
      cuadroVisto = i;
      if (fino?.i !== i) await pedirFino(i);
      if (muerta) return;
      finoOp = 1;
      alDocumento();
      pintar(0);
    },
    datos: () => ({ paso: sSuave, t: reloj.t, llamadas: 1, triangulos: 0, apilado, razon }),
  };
}
