import type { Montaje } from "./contrato";

/** Las piezas del documento en las que la escena escribe mientras corre. */
export type Rastro = Pick<Montaje, "cajas" | "piezas" | "notas" | "tablero" | "velo">;

/**
 * Borra lo que la escena dejó escrito en el documento. Mientras corre, la escena mueve y desvanece piezas que el
 * servidor pintó: el texto de la portada (que en teléfono se apaga al llegar las tarjetas), la pieza del emblema encendida, los
 * rótulos, el tablero y el velo. Si se apaga con la página abierta (el equipo no pudo con ella, se perdió el contexto
 * 3D o la ventana quedó muy baja), la página vuelve a su disposición normal con esas mismas piezas, y sin esto la
 * portada podía quedarse sin titular ni botones. Solo quita lo que la escena pone; el color de cada pieza es del servidor.
 */
export function borrarRastro(m: Rastro): void {
  for (const caja of m.cajas) {
    caja.style.opacity = "";
    caja.removeAttribute("inert");
  }
  for (const pieza of m.piezas) pieza.removeAttribute("data-activa");
  for (const nota of Object.values(m.notas)) {
    nota.removeAttribute("data-izq");
    nota.style.removeProperty("--corre");
  }
  for (const movida of [...Object.values(m.notas), m.tablero]) {
    if (!movida) continue;
    movida.style.opacity = "";
    movida.style.transform = "";
  }
  m.velo.style.removeProperty("--cima");
  m.velo.style.removeProperty("--der");
}
