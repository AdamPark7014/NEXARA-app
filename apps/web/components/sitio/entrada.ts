/**
 * Aviso de que la entrada de la portada ya terminó (el emblema quedó armado) o de que no va a haber entrada, porque la
 * escena 3D no arrancó. Lo da `tienda/Lienzo.tsx` y lo espera `ExtrasSitio.tsx` para sacar el aviso de cookies sin
 * taparla: con escena, la entrada empieza cuando termina de bajar three.js, no cuando carga la página.
 */
export const ENTRADA_LISTA = "nexara:entrada-lista";
