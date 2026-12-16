import type { Viewport } from "next";
import localFont from "next/font/local";
import "@/components/sitio/sitio-documento.css";
import s from "@/components/sitio/sitio.module.css";
import Encabezado from "@/components/sitio/Encabezado";
import Pie from "@/components/sitio/Pie";
import Aparecer from "@/components/sitio/Aparecer";
import Recorrido from "@/components/sitio/Recorrido";
import Interaccion from "@/components/sitio/Interaccion";
import Mira from "@/components/sitio/Mira";
import BarraContacto from "@/components/sitio/BarraContacto";
import AsistenteSitio from "@/components/sitio/AsistenteSitio";
import ExtrasSitio from "@/components/sitio/ExtrasSitio";
import Paleta from "@/components/sitio/Paleta";

/** Letra de exhibición para titulares y cifras; el texto corrido sigue en Inter. */
const display = localFont({ src: "../fonts/inter-tight-var-latin.woff2", weight: "100 900",
  display: "swap",
  variable: "--sitio-display",
  preload: false,
});

/**
 * La barra del navegador en el teléfono toma el marino del escenario con el que abre cada página (la plataforma usa
 * su azul). Lo demás del `viewport` llega del layout raíz: Next mezcla los dos y aquí solo cambia esta llave.
 */
export const viewport: Viewport = {
  themeColor: "#070b12",
};

/**
 * Sitio público 2026 (aprobado por el dueño el 26-10-2026): todas las páginas públicas, de la portada a Soluciones,
 * Cobertura, Blog, Preguntas, Legal y la firma de cotizaciones, con el mismo encabezado, pie y tipografía.
 */
export default function SitioLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={`${s.sitio} ${display.variable}`} data-sitio>
      <Encabezado />
      {/* Destino de «Saltar al contenido» cuando no hay JavaScript (con JavaScript el foco va al `<main>`). */}
      <span id="contenido" tabIndex={-1} className={s.contenidoAncla} />
      {children}
      <Pie />
      <BarraContacto />
      {/* Va justo después de la barra de contacto: su hoja de estilos sube el botón cuando esa barra está a la vista. */}
      <AsistenteSitio />
      <Aparecer />
      <Interaccion />
      <Mira />
      <Recorrido />
      <Paleta />
      <ExtrasSitio />
    </div>
  );
}
