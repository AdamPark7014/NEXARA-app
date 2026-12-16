import { describe, expect, it } from "vitest";
import { useRef } from "react";
import { render } from "@testing-library/react";
import { useAltoDeBarraDeAcciones } from "./barra-acciones";

/** Una barra que solo a veces se pega abajo (Mi perfil: solo con cambios por guardar). */
function Barra({ pegada }: { pegada: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useAltoDeBarraDeAcciones(ref, pegada);
  return (
    <div ref={ref}>
      <button type="button">Guardar cambios</button>
    </div>
  );
}

describe("useAltoDeBarraDeAcciones con interruptor", () => {
  const alto = () => document.documentElement.style.getPropertyValue("--nx-barra-acciones-alto");

  it("solo cuenta mientras la barra está pegada abajo: en su lugar no sube lo flotante", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 68 });
    try {
      const { rerender, unmount } = render(<Barra pegada={false} />);
      expect(alto()).toBe("");

      rerender(<Barra pegada />);
      expect(alto()).toBe("68px");

      rerender(<Barra pegada={false} />);
      expect(alto()).toBe("");

      rerender(<Barra pegada />);
      unmount();
      expect(alto()).toBe("");
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, "offsetHeight", original);
    }
  });
});
