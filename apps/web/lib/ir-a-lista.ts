/** Baja a la lista que explica una cifra y deja ahí el foco, para que también sirva con el teclado y el lector de pantalla. */
export function irALista(id: string): void {
  const el = typeof document === "undefined" ? null : document.getElementById(id);
  if (!el) return;
  const quieto = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView?.({ block: "start", behavior: quieto ? "auto" : "smooth" });
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}
