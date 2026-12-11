import type { Senal } from "../senales";

/** Lo que la portada dice de cada servicio, en el orden del sitio: una línea y el enlace a su sección. */
export const SERVICIOS_TIENDA: { id: Senal["id"]; texto: string; enlace: string }[] = [
  { id: "cctv", texto: "Cobertura pensada por zona de riesgo y evidencia cuando se necesita.", enlace: "Ver videovigilancia" },
  { id: "redes", texto: "Cableado certificado y Wi‑Fi que aguanta la hora pico.", enlace: "Ver redes y Wi‑Fi" },
  { id: "computo", texto: "Racks, servidores y respaldos listos para operar.", enlace: "Ver infraestructura" },
  { id: "soporte", texto: "Mesa de ayuda con SLA, remota y en sitio.", enlace: "Ver soporte TI" },
  { id: "software", texto: "Portales, automatización e indicadores, por fases.", enlace: "Ver plataformas" },
];

/**
 * Ventana demasiado baja para la escena. El recorrido 3D pega el lienzo a la pantalla y pone el texto encima: necesita
 * alto para los dos. En un teléfono acostado quedan unos 300 a 430 px y el texto tapaba la tienda (o se salía de la
 * pantalla), así que ahí se queda la página normal. Un teléfono de pie tiene 550 px o más aun con las barras del
 * navegador a la vista. Solo cuenta si además es angosta (un teléfono acostado mide 960 px o menos de ancho): una tablet
 * grande acostada, como la Galaxy Tab S10 Ultra (1138 px de ancho), con la barra de Chrome, sus pestañas y la barra de
 * tareas de Samsung queda con 500 a 560 px de alto y sí lleva la escena, encuadrada al ancho.
 * La hoja de estilos usa la misma medida para poner los servicios en lista (tienda.module.css).
 */
export const BAJA = "(max-height: 539px) and (max-width: 1023px)";

/**
 * Donde el sitio guarda el tema que eligió la persona. Es la llave de `PublicThemeToggle` escrita otra vez porque este
 * archivo lo importa el servidor como texto y aquel es de cliente; `servicios.spec.ts` comprueba que sean la misma.
 */
export const LLAVE_TEMA = "nexara:public-theme";

/**
 * Script en línea que va antes de la portada: si el navegador puede con la escena 3D, la ventana tiene alto para ella
 * y la persona no pidió reducir el movimiento ni ahorrar datos, marca `<html data-tienda="3d">` antes del primer
 * pintado y la página nace ya con el lienzo pegado (tienda.module.css). Si no, se queda la página normal con el plano
 * en vectores. `?sin3d` la fuerza. Vive aquí, sin "use client", para que el servidor lo importe como texto;
 * `Lienzo.tsx` aplica la misma regla cuando se llega a la portada con el menú (ahí el script no corre) y cuando la
 * pantalla gira.
 *
 * Antes de eso marca `<html data-tira="viva">`: hay JavaScript, así que donde haya escena la tira del teléfono tendrá
 * su paginador (`Paginador.tsx`) y la hoja de estilos le aparta el lugar desde el primer pintado, sin brincos al
 * hidratar. Sin escena no hay tira: los servicios van en lista.
 *
 * Y pone el sitio de noche a quien no ha elegido tema (`abreDeNoche`), con `window.__nxNoche = 1` para que
 * `Lienzo.tsx` devuelva el tema claro al salir de la portada.
 */
export const GUION_TIENDA = `window.__nxTienda3d=1;document.documentElement.setAttribute('data-tira','viva');try{var t=localStorage.getItem('${LLAVE_TEMA}');if(t!=='dark'&&t!=='light'){document.documentElement.setAttribute('data-public-theme','dark');window.__nxNoche=1}}catch(e){}try{var c=navigator.connection;if(window.WebGL2RenderingContext&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!matchMedia('${BAJA}').matches&&!(c&&c.saveData)&&!/[?&]sin3d(&|=|$)/.test(location.search)){document.documentElement.setAttribute('data-tienda','3d')}}catch(e){}`;

/**
 * Marca que la portada deja en el `<head>` (`HeroTienda` la pinta y React la sube ahí): le dice al documento que esta
 * página abre de noche antes de que el navegador haya leído una sola línea del contenido. El primer pintado ocurre
 * justo entonces, con el `<head>` y las hojas de estilos listas y el cuerpo todavía vacío, cuando ningún script de la
 * portada ha corrido: sin la marca se veía un instante el fondo claro de la plataforma. Las reglas que la leen están
 * en sitio-documento.css. Va por página y sin script: al salir de la portada, React la quita.
 */
export const MARCA_NOCHE = { name: "nx-arranque", content: "noche" } as const;

/**
 * La portada nueva es un escenario de noche y lo que le sigue va en el mismo tono: quien no ha elegido tema con el
 * botón de la barra la ve de noche de arriba abajo (el resto del sitio abre en claro). Quien ya eligió conserva lo
 * suyo; con el almacenamiento bloqueado no se sabe qué eligió y el tema se deja como está. La misma regla del script.
 */
export function abreDeNoche(): boolean {
  try {
    const guardado = localStorage.getItem(LLAVE_TEMA);
    return guardado !== "dark" && guardado !== "light";
  } catch {
    return false;
  }
}

/** La misma regla del script, para cuando no corrió y para volver a decidir cuando la pantalla gira. */
export function puedeCon3d(): boolean {
  try {
    const conexion = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    return (
      "WebGL2RenderingContext" in window &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      !window.matchMedia(BAJA).matches &&
      !conexion?.saveData &&
      !/[?&]sin3d(&|=|$)/.test(window.location.search)
    );
  } catch {
    return false;
  }
}
