/**
 * El aviso entre el editor de la cotización y su historial.
 *
 * El historial se lee una vez al abrir la cotización. Para que no muestre una versión vieja de lo que la persona
 * acaba de cambiar, el editor avisa en `window` cada vez que termina de guardar (`avisarCotizacionGuardada`).
 *
 * La página del detalle lo escucha y vuelve a pedir el historial (ver `ESPERA_REFRESCO_HISTORIAL_MS`).
 */
export const EVENTO_COTIZACION_GUARDADA = "nexara:cotizacion-guardada";

/** Lo que lleva el aviso. Sin `id` vale para la cotización abierta; con `id` solo para esa. */
export type DetalleCotizacionGuardada = { id?: number | null };

/** El editor avisa que la cotización quedó guardada. Un guardado que falló NO avisa: no dejó nada nuevo en el historial. */
export function avisarCotizacionGuardada(id: number | null | undefined): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<DetalleCotizacionGuardada>(EVENTO_COTIZACION_GUARDADA, { detail: { id: id ?? null } }));
}

/**
 * ¿Hay una nota escrita en el historial que todavía no se envió? Se mira en la pantalla: el campo de la nota es de
 * `components/base/Historial` y su texto no sale de ahí. Volver a montar el historial mientras alguien escribe le
 * borraría la nota (o la que va en camino), así que la página espera.
 */
export function hayNotaSinEnviar(zona: ParentNode | null | undefined): boolean {
  if (!zona) return false;
  const campos = zona.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "form input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), form textarea",
  );
  return Array.from(campos).some((campo) => campo.value.trim() !== "");
}

/**
 * Cuánto se espera sin otro guardado antes de volver a pedir el historial. El autoguardado manda un aviso cada vez
 * que la persona hace una pausa al escribir; sin esta espera el historial parpadearía con cada uno.
 */
export const ESPERA_REFRESCO_HISTORIAL_MS = 2500;
