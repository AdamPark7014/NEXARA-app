import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Interaccion from "./Interaccion";
import type { Caja } from "./geometria";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const conCaja = (el: HTMLElement, c: Caja) => {
  el.getBoundingClientRect = () =>
    ({ ...c, x: c.left, y: c.top, right: c.left + c.width, bottom: c.top + c.height, toJSON: () => c }) as DOMRect;
  return el;
};
const pieza = (id: string) => document.getElementById(id) as HTMLElement;

/** jsdom no trae `PointerEvent`: un evento de ratón con el tipo de puntero que el sitio consulta. */
const puntero = (tipo: string, el: Element, donde: { x: number; y: number }, pointerType = "mouse", viene: Element | null = null) => {
  const ev = new MouseEvent(tipo, { bubbles: true, clientX: donde.x, clientY: donde.y, relatedTarget: viene });
  Object.defineProperty(ev, "pointerType", { value: pointerType });
  act(() => {
    el.dispatchEvent(ev);
  });
};
const toque = (el: Element, donde: { x: number; y: number }) => {
  puntero("pointerdown", el, donde, "touch");
  puntero("pointerup", el, donde, "touch");
  puntero("click", el, donde, "touch");
};

/** Una tarjeta de 400 × 400 con una liga de 200 × 46 dentro, y una zona de noche aparte. */
const escena = () => {
  const vista = render(
    <div data-sitio>
      <main>
        <article data-luz id="tarjeta">
          <p id="texto">Cámaras que sí graban.</p>
          <a href="#videovigilancia" id="liga">
            <span id="letra">Ver videovigilancia</span>
          </a>
        </article>
        <section data-noche-zona id="noche">
          <div data-inclina="6" id="inclinada">
            Tablero
          </div>
        </section>
      </main>
      <Interaccion />
    </div>,
  );
  conCaja(pieza("tarjeta"), { left: 0, top: 0, width: 400, height: 400 });
  conCaja(pieza("liga"), { left: 100, top: 200, width: 200, height: 46 });
  conCaja(pieza("noche"), { left: 0, top: 500, width: 1000, height: 600 });
  conCaja(pieza("inclinada"), { left: 100, top: 600, width: 400, height: 200 });
  return vista;
};

const medios = (coinciden: (consulta: string) => boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (consulta: string) =>
      ({ matches: coinciden(consulta), media: consulta, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );

describe("Lo que responde al cursor y al dedo en todo el sitio", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((hacer) => {
      hacer(0);
      return 1;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("con cursor", () => {
    it("al entrar a un control deja escrito por dónde entró, para que de ahí salga su trazo", () => {
      escena();
      puntero("pointerover", pieza("letra"), { x: 300, y: 223 }, "mouse", pieza("texto"));

      expect(pieza("liga").style.getPropertyValue("--trazo-desde")).toBe("90deg");
      expect(pieza("liga").style.getPropertyValue("--nodo-dir")).toBe("-1");
    });

    it("al entrar a una tarjeta le deja su propio ángulo", () => {
      escena();
      puntero("pointerover", pieza("texto"), { x: 200, y: 0 });

      expect(pieza("tarjeta").style.getPropertyValue("--trazo-desde")).toBe("0deg");
    });

    it("moverse dentro del control no mueve el punto de donde salió el trazo", () => {
      escena();
      puntero("pointerover", pieza("liga"), { x: 100, y: 223 }, "mouse", pieza("texto"));
      puntero("pointerover", pieza("letra"), { x: 300, y: 223 }, "mouse", pieza("liga"));

      expect(pieza("liga").style.getPropertyValue("--trazo-desde")).toBe("270deg");
    });

    it("la pieza con `data-inclina` se inclina hacia el cursor", () => {
      escena();
      puntero("pointermove", pieza("inclinada"), { x: 500, y: 600 });

      expect(pieza("inclinada").style.getPropertyValue("--ry")).toBe("6.00deg");
      expect(pieza("inclinada").style.getPropertyValue("--rx")).toBe("6.00deg");
    });

    it("la zona de noche lleva la luz que sigue al cursor", () => {
      escena();
      puntero("pointermove", pieza("inclinada"), { x: 250, y: 650 });

      expect(pieza("noche").style.getPropertyValue("--mx")).toBe("250px");
      expect(pieza("noche").style.getPropertyValue("--my")).toBe("150px");
    });

    it("un clic de ratón no deja la marca de toque: el cursor ya tiene su propia respuesta", () => {
      escena();
      puntero("pointerdown", pieza("liga"), { x: 150, y: 223 });
      puntero("pointerup", pieza("liga"), { x: 150, y: 223 });
      puntero("click", pieza("liga"), { x: 150, y: 223 });

      expect(pieza("liga")).not.toHaveAttribute("data-toque");
      expect(pieza("tarjeta")).not.toHaveAttribute("data-toque");
    });
  });

  describe("con el dedo", () => {
    it("un dedo no «entra» a nada: pasar por encima no marca", () => {
      escena();
      puntero("pointerover", pieza("liga"), { x: 300, y: 223 }, "touch");

      expect(pieza("liga").getAttribute("style")).toBeNull();
    });

    it("al poner el dedo, el trazo nace debajo de él", () => {
      escena();
      puntero("pointerdown", pieza("letra"), { x: 300, y: 223 }, "touch");

      expect(pieza("liga").style.getPropertyValue("--trazo-desde")).toBe("90deg");
    });

    it("el toque mismo enlaza: marca el control un instante y su tarjeta un poco más", () => {
      escena();
      toque(pieza("letra"), { x: 300, y: 223 });

      expect(pieza("liga")).toHaveAttribute("data-toque");
      expect(pieza("tarjeta")).toHaveAttribute("data-toque");

      act(() => vi.advanceTimersByTime(420));
      expect(pieza("liga")).not.toHaveAttribute("data-toque");
      expect(pieza("tarjeta")).toHaveAttribute("data-toque");

      act(() => vi.advanceTimersByTime(480));
      expect(pieza("tarjeta")).not.toHaveAttribute("data-toque");
    });

    it("dos toques seguidos: la marca dura desde el último", () => {
      escena();
      toque(pieza("liga"), { x: 150, y: 223 });
      act(() => vi.advanceTimersByTime(300));
      toque(pieza("liga"), { x: 150, y: 223 });
      act(() => vi.advanceTimersByTime(300));

      expect(pieza("liga")).toHaveAttribute("data-toque");

      act(() => vi.advanceTimersByTime(120));
      expect(pieza("liga")).not.toHaveAttribute("data-toque");
    });

    it("empezar a deslizar no es tocar: sin clic no hay marca", () => {
      escena();
      puntero("pointerdown", pieza("liga"), { x: 150, y: 223 }, "touch");
      puntero("pointercancel", pieza("liga"), { x: 150, y: 260 }, "touch");

      expect(pieza("liga")).not.toHaveAttribute("data-toque");
    });
  });

  describe("en una pantalla sin cursor", () => {
    let alCruzar: (entradas: Array<{ target: Element; isIntersecting: boolean }>) => void = () => {};
    const observadas: Element[] = [];

    const real = window.IntersectionObserver;

    beforeEach(() => {
      observadas.length = 0;
      medios((consulta) => consulta === "(hover: none)");
      // El de `vitest.setup.ts` no avisa de nada: este guarda a quién observan y deja disparar el cruce a mano.
      window.IntersectionObserver = class {
        constructor(hacer: typeof alCruzar) {
          alCruzar = hacer;
        }
        observe(el: Element) {
          observadas.push(el);
        }
        disconnect() {}
      } as unknown as typeof IntersectionObserver;
    });

    afterEach(() => {
      window.IntersectionObserver = real;
    });

    it("se enciende la tarjeta que va a media pantalla", () => {
      escena();
      expect(observadas).toEqual([pieza("tarjeta")]);

      act(() => alCruzar([{ target: pieza("tarjeta"), isIntersecting: true }]));
      expect(pieza("tarjeta")).toHaveAttribute("data-encendida");

      act(() => alCruzar([{ target: pieza("tarjeta"), isIntersecting: false }]));
      expect(pieza("tarjeta")).not.toHaveAttribute("data-encendida");
    });

    it("y el toque sigue enlazando", () => {
      escena();
      toque(pieza("liga"), { x: 150, y: 223 });

      expect(pieza("liga")).toHaveAttribute("data-toque");
      expect(pieza("liga").style.getPropertyValue("--trazo-desde")).toBe("270deg");
    });
  });

  it("al desmontarse deja de escuchar y no deja marcas colgadas", () => {
    const { unmount } = escena();
    const liga = pieza("liga");
    toque(liga, { x: 150, y: 223 });
    unmount();
    document.body.append(liga);

    expect(liga).not.toHaveAttribute("data-toque");
    liga.removeAttribute("style");
    liga.dispatchEvent(new MouseEvent("pointerover", { bubbles: true, clientX: 300, clientY: 223 }));
    expect(liga.getAttribute("style")).toBeNull();
    liga.remove();
  });
});
