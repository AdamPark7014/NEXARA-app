/**
 * La geometría de «Señal», el estilo de interacción del sitio: por dónde entra el cursor a un control (de ahí sale el
 * trazo que cierra su circuito y el subrayado de las ligas) y dónde van las cuatro esquinas de la mira.
 * Funciones puras, más una que deja el resultado escrito en la página para que lo lea el CSS.
 */

export type Caja = { left: number; top: number; width: number; height: number };
export type Punto = { x: number; y: number };

/**
 * Ángulo del punto visto desde el centro de la caja: 0° arriba, crece en el sentido del reloj, entero de 0 a 359.
 * Es el ángulo real, sin ajustar a la proporción de la caja: el degradado cónico que pinta el trazo está centrado en
 * ella y su rayo a ese ángulo pasa justo por el punto de entrada.
 */
export function anguloDeEntrada(caja: Caja, x: number, y: number): number {
  const dx = x - (caja.left + caja.width / 2);
  const dy = y - (caja.top + caja.height / 2);
  if (dx === 0 && dy === 0) return 0;
  return Math.round((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
}

/** Hacia dónde corre el subrayado: 1 (a la derecha) si el cursor entró por la mitad izquierda; -1 si por la derecha. */
export function sentidoDeEntrada(caja: Caja, x: number): 1 | -1 {
  return x < caja.left + caja.width / 2 ? 1 : -1;
}

/** Las cuatro esquinas de la mira alrededor de la caja, con `aire` px de separación: ↖ ↗ ↘ ↙, en píxeles enteros. */
export function esquinasDeMira(caja: Caja, aire: number): [Punto, Punto, Punto, Punto] {
  const izq = Math.round(caja.left - aire);
  const arr = Math.round(caja.top - aire);
  const der = Math.round(caja.left + caja.width + aire);
  const aba = Math.round(caja.top + caja.height + aire);
  return [
    { x: izq, y: arr },
    { x: der, y: arr },
    { x: der, y: aba },
    { x: izq, y: aba },
  ];
}

/**
 * Deja escrito por dónde entró el cursor (o cayó el dedo): en el control, `--trazo-desde` (el ángulo) y `--nodo-dir`
 * (hacia dónde corre su subrayado); en la tarjeta con `data-luz`, su propio `--trazo-desde`. `viene` es de dónde llegó
 * el cursor: si ya estaba dentro de la misma pieza, no entró de nuevo y no se toca. Solo dentro del sitio público.
 */
export function marcarEntrada(destino: Element, viene: Element | null, x: number, y: number): void {
  const control = destino.closest<HTMLElement>("a, button");
  if (control && control.closest("[data-sitio]") && !(viene && control.contains(viene))) {
    const caja = control.getBoundingClientRect();
    control.style.setProperty("--trazo-desde", `${anguloDeEntrada(caja, x, y)}deg`);
    control.style.setProperty("--nodo-dir", String(sentidoDeEntrada(caja, x)));
  }
  const tarjeta = destino.closest<HTMLElement>("[data-sitio] [data-luz]");
  if (tarjeta && !(viene && tarjeta.contains(viene))) {
    tarjeta.style.setProperty("--trazo-desde", `${anguloDeEntrada(tarjeta.getBoundingClientRect(), x, y)}deg`);
  }
}
