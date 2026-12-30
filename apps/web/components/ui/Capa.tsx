"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Adentro de un cajón: el cajón vive en el documento, encima del marco. */
export const DentroDeCajon = createContext(false);

/**
 * Saca un diálogo de la página y lo pone en el marco de la plataforma. Dentro de `<main>` (que va en su propia capa) la
 * barra de arriba y, en el teléfono, la de abajo quedaban encima y tapaban el botón de guardar. Fuera del marco (sitio
 * público, portal, pruebas) se queda donde está. Lo que se abre desde un cajón va al documento: el marco aísla sus capas y
 * la ventana quedaba detrás del cajón, sin poder tocarla.
 */
export default function Capa({ children }: { children: ReactNode }) {
  const enCajon = useContext(DentroDeCajon);
  const marco = typeof document === "undefined" ? null : enCajon ? document.body : document.querySelector(".nx-app-shell");
  return marco ? createPortal(children, marco) : <>{children}</>;
}
