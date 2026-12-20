/**
 * Solo para pruebas: jsdom no trae `PointerEvent`, y sin él `fireEvent.pointerDown` manda un evento pelado sin
 * `clientX` ni `pointerId`. Esto le da lo mínimo que lee el lienzo de la firma.
 */
export function instalarPointerEvent() {
  if (typeof window === "undefined" || typeof window.PointerEvent !== "undefined") return;
  class PointerEventDePrueba extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  Object.defineProperty(window, "PointerEvent", { value: PointerEventDePrueba, configurable: true, writable: true });
}
