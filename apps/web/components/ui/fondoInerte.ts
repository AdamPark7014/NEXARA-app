/**
 * Con un cajón abierto, el teclado y el lector de pantalla no deben llegar a la página de atrás. Se apagan las piezas del
 * marco que ya estaban al abrir: un aviso o una ventana que se abra después se agrega aparte y sigue viva. Lleva la cuenta
 * por pieza, así dos cajones encimados no la encienden antes de tiempo.
 */
const cuentas = new Map<Element, number>();

export function apagarFondo(): () => void {
  const piezas = [...document.querySelectorAll(".nx-app-shell > *")].filter(
    // Lo que ya venía apagado por otra razón no es nuestro, y los avisos se siguen anunciando.
    (el) => (cuentas.has(el) || !el.hasAttribute("inert")) && !el.matches("[aria-live], [role='status'], [role='alert']"),
  );
  for (const el of piezas) {
    cuentas.set(el, (cuentas.get(el) ?? 0) + 1);
    el.setAttribute("inert", "");
  }
  let suelto = false;
  return () => {
    if (suelto) return;
    suelto = true;
    for (const el of piezas) {
      const quedan = (cuentas.get(el) ?? 1) - 1;
      if (quedan > 0) cuentas.set(el, quedan);
      else {
        cuentas.delete(el);
        el.removeAttribute("inert");
      }
    }
  };
}
