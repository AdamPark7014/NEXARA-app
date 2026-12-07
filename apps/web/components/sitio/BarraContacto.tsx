"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { buildWhatsAppLeadUrl } from "@/lib/seo/money-pages";
import s from "./sitio.module.css";
import b from "./barra-contacto.module.css";

/** Donde no va: el contacto ya es la página, o es un trámite (firmar, registrar un equipo) que no se interrumpe. */
const SIN_BARRA = ["/contacto", "/cotizaciones", "/device", "/qa"];
/** El aviso de cookies también vive abajo: mientras está abierto, la barra le cede el lugar. */
const AVISO_COOKIES = "nexara-cookie-consent-title";

/** Lo que hace las veces de primera pantalla: el escenario de noche o, si la página no lo tiene, la sección de su h1. */
function primeraPantalla(): Element | null {
  return document.querySelector("[data-hero-noche]") ?? document.querySelector("main h1")?.closest("section, header") ?? null;
}

/**
 * En el teléfono, una vez que dejas atrás la primera pantalla, abajo quedan a la mano «Cotizar» y WhatsApp. Se va al
 * llegar al cierre de la página o al pie (ahí ya están esos mismos botones) y mientras el aviso de cookies está abierto.
 * En pantallas anchas no existe (barra-contacto.module.css): la barra de arriba ya trae «Cotizar».
 */
export default function BarraContacto() {
  const camino = usePathname() ?? "/";
  const fuera = SIN_BARRA.some((r) => camino === r || camino.startsWith(`${r}/`));
  const [visible, setVisible] = useState(false);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (fuera) return;
    let enHero = true;
    const finales = new Set<Element>();
    let aviso = document.getElementById(AVISO_COOKIES) !== null;
    const decidir = () => setVisible(!enHero && finales.size === 0 && !aviso);

    const hero = primeraPantalla();
    const cierres = Array.from(document.querySelectorAll("[data-cierre], footer")).filter((el) => !nav.current?.contains(el));
    const vista = new IntersectionObserver((entradas) => {
      for (const e of entradas) {
        if (e.target === hero) enHero = e.isIntersecting;
        else if (e.isIntersecting) finales.add(e.target);
        else finales.delete(e.target);
      }
      decidir();
    });
    if (hero) vista.observe(hero);
    else enHero = false;
    cierres.forEach((el) => vista.observe(el));

    const cambios = new MutationObserver(() => {
      const ahora = document.getElementById(AVISO_COOKIES) !== null;
      if (ahora !== aviso) {
        aviso = ahora;
        decidir();
      }
    });
    cambios.observe(document.body, { childList: true, subtree: true });
    decidir();

    return () => {
      vista.disconnect();
      cambios.disconnect();
      setVisible(false);
    };
  }, [camino, fuera]);

  if (fuera) return null;

  const whatsapp = buildWhatsAppLeadUrl({ industryName: "mi empresa", serviceName: "CCTV, redes o soporte TI", path: camino });
  return (
    <nav
      ref={nav}
      className={`${s.noche} ${b.barra}`}
      aria-label="Contacto rápido"
      data-visible={visible ? "" : undefined}
      inert={visible ? undefined : true}
    >
      <Link href="/contacto" className={`${s.boton} ${s.botonPrimario} ${b.accion}`} data-track-conversion="barra_telefono_cotizar">
        Cotizar
      </Link>
      <a
        href={whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className={`${s.boton} ${s.botonSecundario} ${b.accion}`}
        data-track-conversion="barra_telefono_whatsapp"
      >
        WhatsApp
      </a>
    </nav>
  );
}
