"use client";

import { ReactNode, useEffect, useRef } from "react";
import CrossPanelLink from "@/components/CrossPanelLink";
import styles from "./ContextRail.module.css";

/**
 * NEXARA · ContextRail
 * Fila de submódulos: las mismas pestañas con raya del resto de Core.
 */

export type ContextRailItem = {
  id: string;
  label: ReactNode;
  href?: string;
  active?: boolean;
  onClick?: () => void;
};

export default function ContextRail({
  items,
  ariaLabel = "Contexto",
}: {
  items: ContextRailItem[];
  ariaLabel?: string;
}) {
  const fila = useRef<HTMLElement>(null);
  const activa = items.find((i) => i.active)?.id;
  // La pestaña abierta siempre se ve: en la tableta la última quedaba cortada al entrar.
  useEffect(() => {
    const nav = fila.current;
    const abierta = nav?.querySelector<HTMLElement>('[data-active="true"]');
    if (!nav || !abierta) return;
    const sobra = abierta.offsetLeft - nav.offsetLeft + abierta.offsetWidth + 24 - nav.clientWidth;
    if (sobra > nav.scrollLeft) nav.scrollLeft = sobra;
  }, [activa]);
  return (
    // `data-scroll-x`: en el teléfono la fila se desliza a propósito, como las pestañas de PanelTabs.
    <nav ref={fila} aria-label={ariaLabel} className={styles.rail} data-scroll-x>
      {items.map((item) => {
        const clase = [styles.item, item.onClick || item.href ? "" : styles.fijo].filter(Boolean).join(" ");
        if (item.href) {
          return (
            <CrossPanelLink
              key={item.id}
              href={item.href}
              className={clase}
              data-active={item.active ? "true" : undefined}
              aria-current={item.active ? "page" : undefined}
            >
              {item.label}
            </CrossPanelLink>
          );
        }

        return (
          <button
            key={item.id}
            type="button"
            className={clase}
            data-active={item.active ? "true" : undefined}
            aria-pressed={item.active}
            onClick={item.onClick}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
