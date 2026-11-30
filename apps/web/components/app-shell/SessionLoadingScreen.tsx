"use client";

/**
 * Pantalla «Cargando tu sesión…» (30-11-2026).
 *
 * Ocupa toda la ventana y se centra en ella, no en la columna del contenido:
 * antes vivía dentro de la rejilla del shell y quedaba corrida a la derecha
 * el ancho de la barra lateral, que todavía no existe en este estado.
 *
 * Si la carga se alarga, ofrece recargar; no cambia la lógica de sesión.
 */
import { useEffect, useState } from "react";
import { NEXARA_LOGO_MARK } from "@/lib/brand";
import styles from "./AppShell.module.scss";

/** Tras este tiempo sin sesión se muestra el aviso de «tarda más de lo normal». */
export const SESSION_SLOW_MS = 10_000;

type Props = {
  title: string;
  panelName: string;
};

/** «NEXARA Core» ya dice NEXARA; no lo repetimos como «NEXARA · NEXARA Core». */
export function sessionLoadingCaption(panelName: string): string {
  const name = panelName.trim();
  if (!name) return "NEXARA";
  return /^nexara\b/i.test(name) ? name : `NEXARA · ${name}`;
}

export default function SessionLoadingScreen({ title, panelName }: Props) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), SESSION_SLOW_MS);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className={styles.loadScreen} role="status" aria-live="polite" aria-busy="true">
      <div className={styles.loadCard}>
        <div className={styles.loadMark} aria-hidden="true">
          <span className={styles.loadRing} />
          <img className={styles.loadLogo} src={NEXARA_LOGO_MARK} alt="" />
        </div>
        <p className={styles.loadTitle}>{title}</p>
        <p className={styles.loadCaption}>{sessionLoadingCaption(panelName)}</p>
        <span className={styles.loadTrack} aria-hidden="true">
          <span className={styles.loadBar} />
        </span>
        {slow ? (
          <div className={styles.loadSlow}>
            <p className={styles.loadSlowText}>Está tardando más de lo normal. Revisa tu conexión.</p>
            <button type="button" className={styles.stateBtn} onClick={() => window.location.reload()}>
              Reintentar
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
