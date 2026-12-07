"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { COOKIE_CONSENT_OPEN_EVENT, getCookieConsent } from "@/lib/cookie-consent";
import { ENTRADA_LISTA } from "./entrada";

/* Lo que el sitio público hereda del layout anterior: medición de visitas (con consentimiento) y el aviso de cookies. */
const PublicTrafficTracker = dynamic(() => import("@/components/PublicTrafficTracker"), { ssr: false });
const CookieConsentBanner = dynamic(() => import("@/components/CookieConsentBanner"), { ssr: false });

/**
 * Lo que tarda la entrada de la portada anterior (`/?portada=anterior`) en quedar armada, con un respiro: corre en CSS
 * (ensamble.module.css) y empieza con la página.
 */
const ESPERA_ENTRADA = 3000;
/**
 * La entrada de la portada corre en su escena 3D y empieza cuando termina de bajar three.js, no cuando carga la
 * página: en un teléfono con datos eso tarda. Por eso es la escena quien avisa que el emblema quedó armado
 * (`ENTRADA_LISTA`, tienda/Lienzo.tsx), y el aviso de cookies sale con este respiro.
 */
const RESPIRO = 550;
/** Si la escena nunca avisa (la pestaña quedó escondida, la red se cayó a medias), el aviso no espera más que esto. */
const TOPE_ESCENA = 8000;

export default function ExtrasSitio() {
  // En la primera visita a la portada, el aviso de cookies espera a que termine la entrada para no taparla. Nada se
  // mide antes del consentimiento, así que esperar no cambia lo que se guarda.
  const [aviso, setAviso] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    // La portada solo tiene entrada cuando hay escena 3D (`<html data-tienda="3d">`, que el script en línea marca antes
    // del primer pintado); sin 3D nace ya armada. La portada anterior lleva su escenario.
    const conEscena = html.getAttribute("data-tienda") === "3d";
    const entrando =
      (conEscena || document.querySelector("[data-nx-escenario]") !== null) &&
      html.getAttribute("data-intro") !== "visto" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Con una elección ya guardada el aviso nace escondido: se monta de una vez para que «Gestionar cookies» del pie
    // lo encuentre escuchando. La espera es solo para el aviso de la primera visita.
    if (!entrando || getCookieConsent() !== null) {
      setAviso(true);
      return;
    }
    const mostrar = () => setAviso(true);
    let respiro = 0;
    const alArmar = () => {
      respiro = window.setTimeout(mostrar, RESPIRO);
    };
    const espera = window.setTimeout(mostrar, conEscena ? TOPE_ESCENA : ESPERA_ENTRADA);
    if (conEscena) window.addEventListener(ENTRADA_LISTA, alArmar, { once: true });
    // «Configurar cookies» en el pie: si alguien lo toca antes, el aviso sale de una vez.
    window.addEventListener(COOKIE_CONSENT_OPEN_EVENT, mostrar);
    return () => {
      window.clearTimeout(espera);
      window.clearTimeout(respiro);
      window.removeEventListener(ENTRADA_LISTA, alArmar);
      window.removeEventListener(COOKIE_CONSENT_OPEN_EVENT, mostrar);
    };
  }, []);

  return (
    <>
      <PublicTrafficTracker />
      {aviso ? <CookieConsentBanner /> : null}
    </>
  );
}
