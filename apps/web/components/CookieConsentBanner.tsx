"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  COOKIE_CONSENT_OPEN_EVENT,
  acceptAllConsent,
  createConsentState,
  getCookieConsent,
  necessaryOnlyConsent,
  setCookieConsent,
  type CookieConsentState,
} from "@/lib/cookie-consent";
import styles from "./CookieConsentBanner.module.css";

export default function CookieConsentBanner() {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [configure, setConfigure] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [preferences, setPreferences] = useState(false);
  // El aviso se aparta mientras taparía lo importante (los botones del hero, el formulario).
  const [cede, setCede] = useState(false);
  const tarjeta = useRef<HTMLDivElement>(null);
  const camino = usePathname();

  useEffect(() => {
    setMounted(true);
    const existing = getCookieConsent();
    if (!existing) {
      setVisible(true);
      return;
    }
    setAnalytics(existing.categories.analytics);
    setPreferences(existing.categories.preferences);
  }, []);

  useEffect(() => {
    const onOpen = () => {
      const existing = getCookieConsent();
      setAnalytics(Boolean(existing?.categories.analytics));
      setPreferences(Boolean(existing?.categories.preferences));
      setConfigure(true);
      setVisible(true);
    };
    window.addEventListener(COOKIE_CONSENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(COOKIE_CONSENT_OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!mounted || !visible || configure) {
      setCede(false);
      return;
    }
    const medir = () => {
      const t = tarjeta.current;
      if (!t) return;
      // Con offset* y no con el rectángulo pintado: la animación de entrada lo desplaza.
      const izquierda = t.offsetLeft - 8;
      const derecha = t.offsetLeft + t.offsetWidth + 8;
      const desde = window.innerHeight - t.offsetHeight - 24;
      setCede(
        Array.from(document.querySelectorAll("[data-cede-aviso]")).some((z) => {
          const r = z.getBoundingClientRect();
          return r.height > 0 && r.bottom > desde && r.top < window.innerHeight && r.right > izquierda && r.left < derecha;
        }),
      );
    };
    medir();
    window.addEventListener("scroll", medir, { passive: true });
    window.addEventListener("resize", medir, { passive: true });
    return () => {
      window.removeEventListener("scroll", medir);
      window.removeEventListener("resize", medir);
    };
  }, [mounted, visible, configure, camino]);

  // Mientras el aviso está abierto, la página reserva su alto al final: el pie (enlaces legales, teléfono) se puede
  // subir por encima del aviso en vez de quedar tapado sin remedio.
  useEffect(() => {
    if (!mounted || !visible) return;
    const t = tarjeta.current;
    if (!t) return;
    const cuerpo = document.body;
    const previo = cuerpo.style.paddingBottom;
    const reservar = () => {
      cuerpo.style.paddingBottom = `${t.offsetHeight + 24}px`;
    };
    reservar();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(reservar) : null;
    ro?.observe(t);
    return () => {
      ro?.disconnect();
      cuerpo.style.paddingBottom = previo;
    };
  }, [mounted, visible, configure]);

  if (!mounted || !visible) return null;

  const persist = (state: CookieConsentState) => {
    setCookieConsent(state);
    setAnalytics(state.categories.analytics);
    setPreferences(state.categories.preferences);
    setConfigure(false);
    setVisible(false);
  };

  return (
    <div
      ref={tarjeta}
      className={styles.banner}
      data-cede={cede ? "true" : undefined}
      role="dialog"
      aria-modal="false"
      aria-labelledby="nexara-cookie-consent-title"
      aria-describedby="nexara-cookie-consent-desc"
    >
      <h2 id="nexara-cookie-consent-title" className={styles.title}>
        Cookies y privacidad
      </h2>
      <p id="nexara-cookie-consent-desc" className={styles.text}>
        {/* En el teléfono va la versión corta (una línea) para que el aviso no tape un quinto de la pantalla;
            el Aviso de Privacidad sigue a un toque en «Más info» y en el pie. Adam, 03-12-2026. */}
        <span className={styles.textoLargo}>
          Usamos cookies necesarias y, con tu permiso, de analítica: consulta el{" "}
          <Link href="/legal/privacidad">Aviso de Privacidad</Link> y la{" "}
          <Link href="/legal/cookies">Política de Cookies</Link>.
        </span>
        <span className={styles.textoCorto}>
          Cookies necesarias y, si aceptas, de analítica. <Link href="/legal/cookies">Más info</Link>
        </span>
      </p>

      {!configure ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={() => persist(necessaryOnlyConsent())}
          >
            Solo necesarias
          </button>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => persist(acceptAllConsent())}
          >
            Aceptar todas
          </button>
          <button
            type="button"
            className={styles.btnGhost}
            onClick={() => setConfigure(true)}
          >
            Configurar
          </button>
        </div>
      ) : (
        <>
          <div className={styles.prefs}>
            <div className={styles.prefRow}>
              <div className={styles.prefCopy}>
                <span className={styles.prefLabel}>Necesarias</span>
                <p className={styles.prefDesc}>
                  Autenticación, seguridad y funcionamiento básico, siempre activas.
                </p>
              </div>
              <button
                type="button"
                className={styles.toggle}
                data-on="true"
                data-disabled="true"
                aria-pressed="true"
                aria-label="Cookies necesarias (siempre activas)"
                disabled
              >
                <span className={styles.toggleKnob} />
              </button>
            </div>
            <div className={styles.prefRow}>
              <div className={styles.prefCopy}>
                <span className={styles.prefLabel}>Analítica</span>
                <p className={styles.prefDesc}>
                  Google Analytics y métricas de uso del sitio público para mejorar contenidos
                  y conversiones.
                </p>
              </div>
              <button
                type="button"
                className={styles.toggle}
                data-on={analytics ? "true" : "false"}
                aria-pressed={analytics}
                aria-label="Cookies de analítica"
                onClick={() => setAnalytics((v) => !v)}
              >
                <span className={styles.toggleKnob} />
              </button>
            </div>
            <div className={styles.prefRow}>
              <div className={styles.prefCopy}>
                <span className={styles.prefLabel}>Preferencias</span>
                <p className={styles.prefDesc}>
                  Recuerda opciones de interfaz cuando aplique (opcional).
                </p>
              </div>
              <button
                type="button"
                className={styles.toggle}
                data-on={preferences ? "true" : "false"}
                aria-pressed={preferences}
                aria-label="Cookies de preferencias"
                onClick={() => setPreferences((v) => !v)}
              >
                <span className={styles.toggleKnob} />
              </button>
            </div>
          </div>
          <div className={styles.actions} style={{ marginTop: 12 }}>
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() =>
                persist(createConsentState({ analytics, preferences }))
              }
            >
              Guardar preferencias
            </button>
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => setConfigure(false)}
            >
              Volver
            </button>
          </div>
        </>
      )}
    </div>
  );
}
