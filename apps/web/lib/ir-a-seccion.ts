/**
 * Lleva la vista a una sección de la misma pantalla (una cifra clave que abre «su lista»). Respeta el movimiento
 * reducido y deja el foco en la sección para quien navega con teclado o lector de pantalla.
 */
export function irASeccion(id: string): void {
  if (typeof document === "undefined") return;
  const el = document.getElementById(id);
  if (!el) return;
  const reducido = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "start" });
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}
