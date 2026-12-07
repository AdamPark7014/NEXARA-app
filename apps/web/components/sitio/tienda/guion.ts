/**
 * Guion de la portada «del plano a la operación»: qué se ve en cada punto del recorrido. El recorrido se mide en pasos:
 * 0 es la portada (el emblema armado), 1 el emblema abierto en sus cinco piezas y del 2 al 6 un servicio por paso
 * (videovigilancia, red, infraestructura, soporte y plataformas), cada uno encendiendo su capa de la tienda.
 * Sin dependencias: la escena 3D y el plano en vectores leen lo mismo de aquí.
 */

export const PASOS = 6;
/**
 * Cuándo los pasos van apilados (teléfono y pantallas de pie) y forman una tira que se desliza de lado. Es la misma
 * consulta de tienda.module.css: si cambia aquí, cambia allá.
 */
export const APILADO = "(max-width: 760px), (max-aspect-ratio: 1/1)";
/** Segundos que tarda en armarse el emblema en la entrada. */
export const T_LISTO = 2.45;

export const limitar = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const mezclar = (a: number, b: number, t: number) => a + (b - a) * t;
/** De 0 a 1 entre `a` y `b`, con arranque y llegada suaves. */
export function suave(a: number, b: number, x: number) {
  const t = limitar((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Densidad a la que se pinta la escena: la de la pantalla con tope en 2, menos lo que el vigilante le haya quitado. */
export const resolucion = (densidad: number, rebaja: number) => Math.max(1, Math.min(densidad || 1, 2) - rebaja);
/**
 * Qué hacer con el ritmo medio de los últimos cuadros (segundos por cuadro) a la densidad `razon`: al equipo que no
 * puede se le baja primero la resolución y, ya en el mínimo, un ritmo muy malo cuenta para pasar al plano en vectores.
 * Una pantalla o un navegador que pinta a 30 cuadros (un iPhone en ahorro de batería, un monitor de 30 Hz) entrega un
 * cuadro cada 33.3 ms aunque le sobre equipo: no es lento, y con menos resolución solo se vería borroso.
 */
export function juzgarRitmo(medio: number, razon: number): "bajar" | "mala" | "bien" {
  if (medio > 0.04 && razon > 1) return "bajar";
  return medio > 0.085 ? "mala" : "bien";
}

/** Cuadros que junta el vigilante antes de juzgar: segundo y medio a 60 cuadros por segundo, tres segundos a 30. */
const TRAMO_CUADROS = 90;
/**
 * …o estos segundos, lo que llegue primero. Al equipo que va a tirones no se le esperan 90 cuadros: a 6 por segundo
 * (dibujo por software en una pantalla de densidad 2) serían 15 s antes de bajarle la resolución. A 30 cuadros o más
 * el tramo sigue cerrando por cuadros, así que esto no cambia nada para quien va a buen paso.
 */
const TRAMO_SEGUNDOS = 3;
/** Un cuadro así de largo (segundos) es un tirón, de cuando otra tarea ocupó al navegador: no es el ritmo del equipo… */
const TIRON = 0.25;
/** …salvo que vengan así de seguidos: entonces ese ES su ritmo, y cuentan. */
const TIRONES_SEGUIDOS = 4;

/**
 * El vigilante del ritmo de la escena. Se le pasa lo que tardó cada cuadro (segundos reales desde el anterior) y la
 * densidad a la que se está pintando; mientras junta cuadros devuelve `null` y, al cerrar cada tramo, lo que opina
 * `juzgarRitmo` de su promedio.
 */
export function vigilante() {
  let suma = 0;
  let n = 0;
  let tirones = 0;
  return (real: number, razon: number): ReturnType<typeof juzgarRitmo> | null => {
    if (real <= 0) return null;
    if (real < TIRON) tirones = 0;
    else if (++tirones < TIRONES_SEGUIDOS) return null;
    suma += real;
    if (++n < TRAMO_CUADROS && suma < TRAMO_SEGUNDOS) return null;
    const medio = suma / n;
    suma = n = 0;
    return juzgarRitmo(medio, razon);
  };
}

export const saleExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
export const saleCubo = (x: number) => 1 - Math.pow(1 - x, 3);
export const entraSale = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export type Capas = {
  /** El emblema sigue en la escena (deja de dibujarse cuando la cámara ya está sobre la tienda). */
  emblema: boolean;
  /** Cuánto se abrió el emblema en sus cinco piezas. */
  despiece: number;
  /** Cuánto del plano de la tienda está trazado. */
  plano: number;
  /** Cuánto subieron los muros y los muebles. */
  alzado: number;
  camaras: number;
  red: number;
  rack: number;
  soporte: number;
  tablero: number;
};

/** Cada capa entra durante el viaje hacia su paso y está completa al llegar a él. */
export function capas(s: number): Capas {
  return {
    emblema: s < 2.35,
    despiece: suave(0.12, 0.95, s),
    plano: suave(1.12, 1.6, s),
    alzado: suave(1.5, 1.9, s),
    camaras: suave(1.6, 1.96, s),
    red: suave(2.52, 2.96, s),
    rack: suave(3.5, 3.96, s),
    soporte: suave(4.5, 4.9, s) * (1 - suave(5.35, 5.7, s)),
    tablero: suave(5.5, 5.95, s),
  };
}

export type Rotulo = "sitio" | "cam1" | "cam4" | "ap1" | "rack" | "aviso";

/** Opacidad de cada rótulo anclado a la escena: se lee completo en su paso y se va antes del siguiente. */
export function notas(s: number): Record<Rotulo, number> {
  const c = capas(s);
  const camara = suave(1.8, 1.98, s) * (1 - suave(2.45, 2.75, s));
  return {
    sitio: c.plano * (1 - suave(3.3, 3.6, s)) * 0.9,
    cam1: camara,
    cam4: camara,
    ap1: suave(2.78, 2.98, s) * (1 - suave(3.45, 3.75, s)),
    rack: suave(3.78, 3.98, s) * (1 - suave(4.42, 4.7, s)),
    aviso: c.soporte,
  };
}

/**
 * El paso donde se lee cada rótulo que señala un punto de la tienda. Con la cámara ya quieta en ese paso se decide de
 * qué lado de su punto va el texto, y ahí se queda: decidirlo en cada cuadro lo hacía brincar de lado mientras la
 * cámara viajaba. El rótulo del local va fijo en la esquina del plano y no entra aquí.
 */
export const PASO_DE_ROTULO: Partial<Record<Rotulo, number>> = { cam1: 2, cam4: 2, ap1: 3, rack: 4, aviso: 5 };

/**
 * Si el texto de un rótulo va a la izquierda de su punto: solo cuando el punto (`x`, en px del lienzo) queda tan a la
 * derecha que el texto ya no cabe de ese lado. En lienzos angostos los rótulos son más cortos y piden menos lugar.
 */
export function rotuloALaIzquierda(x: number, anchoLienzo: number): boolean {
  return x > anchoLienzo - (anchoLienzo < 700 ? 215 : 250);
}

/** Aire que el texto de un rótulo guarda con la orilla del lienzo. */
const AIRE_ROTULO = 12;
/** Qué tan lejos de su punto empieza el texto; es el `left`/`right` de `.nota b` en tienda.module.css. */
const BRAZO_ROTULO = 29;
/** A esta distancia de la orilla el punto de un rótulo ya está bien adentro y el rótulo se ve completo. */
const ORILLA_ROTULO = 40;

/**
 * Acomodo del texto de un rótulo para que no se salga del lienzo: en un teléfono angosto el aviso de soporte no cabe
 * entero a ningún lado de su punto, y mientras la cámara viaja los puntos pasan cerca de las orillas. `x` es dónde cae
 * el punto, `ancho` lo que mide el texto e `izq` de qué lado va. Devuelve cuánto se recorre el texto (`corre`, en px;
 * el punto se queda en su sitio) y cuánto se ve el rótulo (`vista`, de 0 a 1): se apaga conforme su punto llega a la
 * orilla, porque un texto pegado a la orilla sin su punto ya no señala nada.
 */
export function acomodoDeRotulo(x: number, ancho: number, izq: boolean, anchoLienzo: number): { corre: number; vista: number } {
  const inicio = izq ? x - BRAZO_ROTULO - ancho : x + BRAZO_ROTULO;
  const tope = Math.max(AIRE_ROTULO, anchoLienzo - AIRE_ROTULO - ancho);
  return { corre: limitar(inicio, AIRE_ROTULO, tope) - inicio, vista: suave(0, ORILLA_ROTULO, Math.min(x, anchoLienzo - x)) };
}

/**
 * El paso de soporte cuenta una historia de 6 s que se repite: la cámara de acceso pierde señal (alerta), el aviso
 * viaja del rack a la cámara (`viaje` de 0 a 1) y queda resuelto. En pausa se queda en «resuelto», sin parpadeos.
 */
export function cicloSoporte(t: number, enPausa: boolean): { alerta: boolean; resuelto: boolean; viaje: number } {
  if (enPausa) return { alerta: false, resuelto: true, viaje: -1 };
  const fase = (((t % 6) + 6) % 6) / 6;
  if (fase < 0.3) return { alerta: true, resuelto: false, viaje: -1 };
  if (fase < 0.5) return { alerta: true, resuelto: false, viaje: (fase - 0.3) / 0.2 };
  return { alerta: false, resuelto: true, viaje: -1 };
}

/**
 * Cuánto se ha bajado, en pasos. `bajado` y `alto` (el de la pantalla) van en px; `paso` es lo que mide la sección de
 * cada paso, que en escritorio es un poco menos que la pantalla para que entre un texto y el siguiente no quede una
 * pantalla vacía. El texto va centrado en su sección: el paso k llega justo cuando ese texto queda a media pantalla.
 * Sin medir todavía (`paso` 0) cuenta pantallas.
 */
export function avanceVertical(bajado: number, alto: number, paso: number): number {
  const p = paso > 0 ? paso : alto;
  return p > 0 ? (bajado - (alto - p) / 2) / p : 0;
}

/**
 * Apilado: por dónde vienen las tarjetas respecto a la portada, en px. `arriba` y `abajo` son las orillas de la caja de
 * la portada en la pantalla y `tira` la orilla de arriba de la tira. Con la portada todavía fija cuenta, en negativo,
 * lo que le falta a la tira para llegar a su pie; ya empujada, lo que su caja asoma por encima de la pantalla.
 */
export function empujeDeTarjetas(arriba: number, abajo: number, tira: number): number {
  return Math.max(0, -arriba) - Math.max(0, tira - abajo);
}

/**
 * Apilado: cuánto se ve el texto de la portada según por dónde vienen las tarjetas (`empuje`, en px): negativo es lo
 * que les falta para llegar al pie de la portada y positivo lo que ya la subieron. La portada se queda fija, con sus
 * botones a la mano, y las tarjetas la empujan hacia arriba al llegar (tienda.module.css, `.antesala`). Su texto se
 * apaga en los últimos 96 px de la llegada y termina de irse con 32 px de empujón: en un teléfono chico el emblema
 * queda a menos de 20 px del titular, y un texto que sube todavía visible le pasa por encima. Sale de dónde están las
 * tarjetas y no de cuánto se ha bajado, porque la tira mide distinto en cada teléfono. Va en pasos de 1/25: así no se
 * escribe un estilo nuevo en cada cuadro.
 */
export function textoDePortada(empuje: number): number {
  return Math.round((1 - suave(-96, 32, empuje)) * 25) / 25;
}

/**
 * Paso del recorrido según cuánto se ha bajado (`vertical`, en pasos) y, en teléfono, cuánto se deslizó la tira de
 * servicios (`tira`, en tarjetas). En escritorio el escenario lleva la portada y seis pasos, y `tope` vale 6; en
 * teléfono mide dos pantallas (`tope` 1) y la tira lleva del paso 1 al 6. La tira empieza a contar al llegar al tope,
 * para que al regresar a la portada el emblema se cierre sin brincos aunque la tira se haya quedado en otro servicio.
 */
export function pasoDesde(vertical: number, tira: number, tope: number): number {
  const v = limitar(vertical, 0, tope);
  return limitar(v + tira * suave(tope - 0.35, tope, v), 0, PASOS);
}

/**
 * Cuánto hay que deslizar la tira para dejar cada tarjeta en su sitio (teléfono). `izquierdas` es dónde empieza cada
 * tarjeta dentro de la tira y `tope` lo más que la tira se desliza: la última tarjeta se queda con el tope, porque la
 * tira se acaba antes de que alcance a pegarse a la orilla. La escena y el paginador leen las mismas anclas.
 */
export function anclasDeTira(izquierdas: readonly number[], tope: number): number[] {
  return izquierdas.map((izquierda) => Math.min(tope, izquierda - izquierdas[0]));
}

/**
 * En qué tarjeta va la tira de pasos (teléfono), con decimales entre una y otra. `anclas` es cuánto hay que deslizar
 * para que cada tarjeta quede en su sitio, en orden; la última suele quedarse corta porque la tira se acaba antes, y
 * aun así cuenta como un paso entero: si se midiera en anchos de tarjeta, el último paso nunca terminaría de llegar.
 */
export function tarjetaEnTira(deslizado: number, anclas: readonly number[]): number {
  const ultima = anclas.length - 1;
  if (ultima < 1 || deslizado <= anclas[0]) return 0;
  if (deslizado >= anclas[ultima]) return ultima;
  let i = 1;
  while (deslizado >= anclas[i]) i++;
  return i - 1 + (deslizado - anclas[i - 1]) / (anclas[i] - anclas[i - 1]);
}
