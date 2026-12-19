"use client";

import Simbolo from "@/components/ui/Simbolo";
import Link from "next/link";
import chrome from "./erp-chrome.module.css";

export type ErpModuleCardItem = {
  href: string;
  title: string;
  description: string;
  icon?: string;
  cta?: string;
};

/** Tarjetas densas de acceso a módulos — dashboard / hub, no marketing. */
export default function ErpModuleCards({ items }: { items: ErpModuleCardItem[] }) {
  if (!items.length) return null;
  // Renglones parejos en pantalla ancha: 6 tarjetas van 3 y 3, no 5 y una sola (capataz 19-12).
  const columnas = items.length % 4 === 0 ? 4 : items.length % 3 === 0 ? 3 : undefined;
  return (
    <div className={chrome.moduleGrid} data-columnas={columnas}>
      {items.map((item) => (
        <Link key={item.href} href={item.href} className={chrome.moduleCard}>
          {item.icon ? <span className={chrome.moduleCardIcon} aria-hidden="true"><Simbolo valor={item.icon} /></span> : null}
          <span className={chrome.moduleCardTitle}>{item.title}</span>
          <span className={chrome.moduleCardDesc}>{item.description}</span>
          <span className={chrome.moduleCardCta}>{item.cta ?? "Abrir →"}</span>
        </Link>
      ))}
    </div>
  );
}
