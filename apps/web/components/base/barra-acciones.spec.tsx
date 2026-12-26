import { describe, expect, it } from "vitest";
import { useRef } from "react";
import { render } from "@testing-library/react";
import { huecoParaBurbuja, subidaPorBarra, useAltoDeBarraDeAcciones } from "./barra-acciones";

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

describe("subidaPorBarra", () => {
  it("la burbuja sube encima del pie pegado y se queda en su esquina si el pie está más arriba", () => {
    expect(subidaPorBarra(900, { top: 840, bottom: 900 })).toBe(60);
    expect(subidaPorBarra(900, { top: 790, bottom: 850 })).toBe(110);
    expect(subidaPorBarra(900, { top: 721, bottom: 781 })).toBe(0);
    expect(subidaPorBarra(900, { top: 960, bottom: 1020 })).toBe(0);
  });
});

describe("huecoParaBurbuja", () => {
  it("aparta el lugar de la burbuja solo si el pie llega hasta ella", () => {
    expect(huecoParaBurbuja(1366, 1334)).toBe(56);
    expect(huecoParaBurbuja(1920, 1500)).toBe(0);
  });
});
