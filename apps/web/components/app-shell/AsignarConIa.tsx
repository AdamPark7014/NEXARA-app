"use client";

/**
 * «Asignar con IA» en un cajón a la derecha (dirección visual v2). Se abre desde la barra superior («Asignar» o el
 * micrófono, que además empieza a dictar). Adentro va el mismo asistente de la pizarra, sin repetir su título: el
 * cajón ya lo trae. Nada se crea hasta que la persona confirma cada tarjeta, igual que siempre.
 */

import Link from "next/link";
import { useEffect, useRef } from "react";
import AsistenteIA from "@/components/pizarra/AsistenteIA";
import ModuloTile from "@/components/ui/ModuloTile";
import { lockScroll } from "@/components/ui/useScrollLock";
import { ShellIcon } from "./ShellIcons";
import styles from "./AsignarConIa.module.scss";

export default function AsignarConIa({
  open,
  dictar,
  paraMi = false,
  onClose,
  formularioHref,
}: {
  open: boolean;
  /** Quien no tiene gente a cargo: el cajón es para autoasignarse (el asistente lo sabe por la API). */
  paraMi?: boolean;
  /** Abrió el micrófono: el asistente empieza a escuchar. */
  dictar: boolean;
  onClose: () => void;
  /** «Formulario completo»: la pantalla de siempre para crear una actividad a mano (solo si esta persona la tiene). */
  formularioHref?: string | null;
}) {
  const panel = useRef<HTMLElement>(null);
  const cerrar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previo = document.activeElement as HTMLElement | null;
    const soltar = lockScroll();
    const raf = window.requestAnimationFrame(() => cerrar.current?.focus());
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const enfocables = panel.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!enfocables.length) return;
      const primero = enfocables[0]!;
      const ultimo = enfocables[enfocables.length - 1]!;
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", alTeclear);
      soltar();
      previo?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className={styles.velo} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={panel} className={styles.cajon} role="dialog" aria-modal="true" aria-labelledby="asignar-ia-titulo">
        <header className={styles.cabeza}>
          <ModuloTile tinta="inicio" glifo="sparkle" size={32} />
          <div className={styles.titulos}>
            <h2 id="asignar-ia-titulo" className={styles.titulo}>
              {paraMi ? "Asignarme con IA" : "Asignar con IA"}
            </h2>
            <p className={styles.subtitulo}>
              {paraMi ? "Dicta o escribe lo que vas a hacer. Tú revisas antes de crear nada." : "Dicta o escribe lo que hay que hacer. Tú revisas antes de crear nada."}
            </p>
          </div>
          <kbd className={styles.esc} aria-hidden="true">
            Esc
          </kbd>
          <button ref={cerrar} type="button" className={styles.cerrar} onClick={onClose} aria-label="Cerrar">
            <ShellIcon name="x" size={18} />
          </button>
        </header>
        <div className={styles.cuerpo}>
          <AsistenteIA enPanel dictarAlAbrir={dictar} onCreada={() => undefined} />
        </div>
        <footer className={styles.pie}>
          {formularioHref ? (
            <Link href={formularioHref} className={styles.enlace} onClick={onClose}>
              Formulario completo
            </Link>
          ) : (
            <span />
          )}
          <button type="button" className={styles.cancelar} onClick={onClose}>
            Cancelar
          </button>
        </footer>
      </aside>
    </div>
  );
}
