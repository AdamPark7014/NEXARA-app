/**
 * La película de la portada va en su propio archivo y solo se pide cuando el navegador puede con ella. La carga
 * vive aparte de `Lienzo.tsx` para poder probar qué hace la portada cuando ese archivo tarda o no termina de llegar.
 */
export const cargarEscena = () => import("./pelicula");
