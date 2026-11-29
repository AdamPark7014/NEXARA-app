/**
 * El aviso entre el editor de la cotización y su historial.
 *
 * El historial se lee una vez al abrir la cotización. Para que no muestre una versión vieja de lo que la persona
 * acaba de cambiar, el editor avisa en `window` cada vez que termina de guardar:
 *
 *   window.dispatchEvent(new CustomEvent(EVENTO_COTIZACION_GUARDADA, { detail: { id: idRef.current } }));
 *
 * La página del detalle lo escucha y vuelve a pedir el historial (ver `ESPERA_REFRESCO_HISTORIAL_MS`).
 */
export const EVENTO_COTIZACION_GUARDADA = "nexara:cotizacion-guardada";

/** Lo que lleva el aviso. Sin `id` vale para la cotización abierta; con `id` solo para esa. */
export type DetalleCotizacionGuardada = { id?: number | null };

/**
 * Cuánto se espera sin otro guardado antes de volver a pedir el historial. El autoguardado manda un aviso cada vez
 * que la persona hace una pausa al escribir; sin esta espera el historial parpadearía con cada uno.
 */
export const ESPERA_REFRESCO_HISTORIAL_MS = 2500;
