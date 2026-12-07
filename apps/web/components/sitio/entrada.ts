/**
 * Aviso de que la entrada de la portada ya terminó (el emblema quedó armado) o de que no va a haber entrada, porque la
 * escena 3D no arrancó. Lo da `tienda/Lienzo.tsx` y lo espera `ExtrasSitio.tsx` para sacar el aviso de cookies sin
 * taparla: con escena, la entrada empieza cuando termina de bajar three.js, no cuando carga la página.
 */
export const ENTRADA_LISTA = "nexara:entrada-lista";
/**
 * Lo más que la portada espera al archivo de su escena 3D. Si la red se queda colgada, sin dar error, la portada no
 * puede quedarse toda la visita con el lugar del emblema vacío: pasado este tiempo vuelve a su disposición normal, con
 * el emblema en vectores que ya viene en la página. Con datos lentos el archivo tarda de 4 a 5 s en bajar, así que no
 * le corta la escena a quien sí le va a llegar.
 */
export const ESPERA_ESCENA = 7000;
/**
 * Si la escena nunca avisa (la pestaña quedó escondida, la red se cayó a medias), el aviso de cookies no espera más
 * que esto. Va después de `ESPERA_ESCENA` para que el aviso encuentre la página ya acomodada.
 */
export const TOPE_ESCENA = 8000;
