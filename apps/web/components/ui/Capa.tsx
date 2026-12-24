"use client";

import { type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Saca un diálogo de la página y lo pone en el marco de la plataforma. Dentro de `<main>` (que va en su propia capa) la
 * barra de arriba y, en el teléfono, la de abajo quedaban encima y tapaban el botón de guardar. Fuera del marco (sitio
 * público, portal, pruebas) se queda donde está.
 */
export default function Capa({ children }: { children: ReactNode }) {
  const marco = typeof document === "undefined" ? null : document.querySelector(".nx-app-shell");
  return marco ? createPortal(children, marco) : <>{children}</>;
}
