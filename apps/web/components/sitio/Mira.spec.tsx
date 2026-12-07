import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Mira from "./Mira";
import type { Caja } from "./geometria";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const LIGA: Caja = { left: 100, top: 200, width: 200, height: 46 };
const BOTON: Caja = { left: 400, top: 300, width: 120, height: 40 };

const conCaja = (el: HTMLElement, c: Caja) => {
  el.getBoundingClientRect = () =>
    ({ ...c, x: c.left, y: c.top, right: c.left + c.width, bottom: c.top + c.height, toJSON: () => c }) as DOMRect;
  return el;
};
const pieza = (id: string) => document.getElementById(id) as HTMLElement;
const mira = () => document.querySelector<HTMLElement>("[data-mira]")!;
const esquinas = () => Array.from(mira().children, (c) => (c as HTMLElement).style.transform);

/** jsdom no trae `PointerEvent`: un evento de ratón con el tipo de puntero que la mira consulta. */
const puntero = (tipo: string, el: Element, pointerType = "mouse") => {
  const ev = new MouseEvent(tipo, { bubbles: true, clientX: 10, clientY: 10 });
  Object.defineProperty(ev, "pointerType", { value: pointerType });
  act(() => {
    el.dispatchEvent(ev);
  });
};
const enfoca = (el: HTMLElement) => act(() => el.focus());

/** Los cuadros se avanzan a mano: así se ve qué hace la mira en cada uno y cuándo deja de pedirlos. */
let cola: FrameRequestCallback[] = [];
const cuadros = (cuantos = 1) =>
  act(() => {
    for (let i = 0; i < cuantos; i++) {
      const tanda = cola;
      cola = [];
      tanda.forEach((hacer) => hacer(0));
    }
  });

/** jsdom da por visible todo foco; aquí se decide si el navegador lo tomaría como foco de teclado. */
const focoDeTeclado = (visible: boolean) => {
  const real = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    return selector === ":focus-visible" ? visible && this === document.activeElement : real.call(this, selector);
  });
};

const escena = () => {
  const vista = render(
    <div data-sitio>
      <header>
        <a href="/" id="marca">
          NEXARA
        </a>
      </header>
      <main id="principal" tabIndex={-1}>
        <a href="/contacto" id="liga" style={{ ["--accent" as string]: "#7fd0e2", ["--fijado" as string]: "#2fbf9f" }}>
          Cotizar
        </a>
        <button id="boton">Enviar</button>
        <button id="apagado" disabled>
          Sin servicio
        </button>
        <div role="dialog" aria-label="Foto">
          <button id="enDialogo">Cerrar</button>
        </div>
      </main>
      <Mira />
    </div>,
  );
  conCaja(pieza("liga"), LIGA);
  conCaja(pieza("boton"), BOTON);
  conCaja(pieza("apagado"), BOTON);
  conCaja(pieza("enDialogo"), BOTON);
  conCaja(pieza("principal"), { left: 0, top: 0, width: 1280, height: 4000 });
  return vista;
};

describe("La mira: las cuatro esquinas que se fijan sobre el control", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    cola = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((hacer) => cola.push(hacer));
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {
      cola = [];
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("es un adorno de cuatro esquinas: apagada al llegar y fuera del árbol de accesibilidad", () => {
    escena();
    expect(mira()).toHaveAttribute("aria-hidden", "true");
    expect(mira().children).toHaveLength(4);
    expect(mira()).not.toHaveAttribute("data-fija");
  });

  it("con el teclado se fija sobre el control enfocado, con 7 px de aire", () => {
    escena();
    enfoca(pieza("liga"));

    expect(mira()).toHaveAttribute("data-fija", "foco");
    expect(esquinas()).toEqual([
      "translate(93px, 193px)",
      "translate(307px, 193px)",
      "translate(307px, 253px)",
      "translate(93px, 253px)",
    ]);
  });

  it("al pasar al siguiente control se va con él", () => {
    escena();
    enfoca(pieza("liga"));
    enfoca(pieza("boton"));

    expect(mira()).toHaveAttribute("data-fija", "foco");
    expect(esquinas()[0]).toBe("translate(393px, 293px)");
    expect(esquinas()[2]).toBe("translate(527px, 347px)");
  });

  it("cuando el foco sale de los controles, se apaga", () => {
    escena();
    enfoca(pieza("liga"));
    act(() => pieza("liga").blur());

    expect(mira()).not.toHaveAttribute("data-fija");
  });

  it("un foco que no viene del teclado no la enciende", () => {
    escena();
    focoDeTeclado(false);
    enfoca(pieza("boton"));

    expect(mira()).not.toHaveAttribute("data-fija");
  });

  it("no se fija en lo que no es un control, ni en uno apagado, ni dentro de un diálogo", () => {
    escena();
    enfoca(pieza("principal"));
    expect(mira()).not.toHaveAttribute("data-fija");

    enfoca(pieza("enDialogo"));
    expect(mira()).not.toHaveAttribute("data-fija");

    puntero("pointerdown", pieza("apagado"));
    expect(mira()).not.toHaveAttribute("data-fija");
  });

  it("al presionar aprieta sobre el control: 3 px de aire y el estado «toque»", () => {
    escena();
    puntero("pointerdown", pieza("boton"));

    expect(mira()).toHaveAttribute("data-fija", "toque");
    expect(esquinas()[0]).toBe("translate(397px, 297px)");
    expect(esquinas()[2]).toBe("translate(523px, 343px)");
  });

  it("al soltar se va, salvo que ese control tenga el foco del teclado: entonces vuelve a marcarlo", () => {
    escena();
    puntero("pointerdown", pieza("boton"));
    puntero("pointerup", pieza("boton"));
    expect(mira()).toHaveAttribute("data-fija", "toque");
    act(() => vi.advanceTimersByTime(240));
    expect(mira()).not.toHaveAttribute("data-fija");

    enfoca(pieza("liga"));
    puntero("pointerdown", pieza("liga"));
    puntero("pointerup", pieza("liga"));
    act(() => vi.advanceTimersByTime(240));
    expect(mira()).toHaveAttribute("data-fija", "foco");
    expect(esquinas()[0]).toBe("translate(93px, 193px)");
  });

  it("con el dedo espera al toque completo: fija un instante y suelta", () => {
    escena();
    puntero("pointerdown", pieza("boton"), "touch");
    expect(mira()).not.toHaveAttribute("data-fija");

    puntero("pointerup", pieza("boton"), "touch");
    puntero("click", pieza("boton"), "touch");
    expect(mira()).toHaveAttribute("data-fija", "toque");

    act(() => vi.advanceTimersByTime(420));
    expect(mira()).not.toHaveAttribute("data-fija");
  });

  it("toma el color de la zona donde está el control: el de acento al enfocar y el de fijado al presionar", () => {
    escena();
    enfoca(pieza("liga"));
    expect(mira().style.getPropertyValue("--mira-tono")).toBe("#7fd0e2");

    puntero("pointerdown", pieza("liga"));
    expect(mira().style.getPropertyValue("--mira-tono")).toBe("#2fbf9f");
  });

  it("si la página se desplaza, sigue al control", () => {
    escena();
    enfoca(pieza("liga"));
    conCaja(pieza("liga"), { ...LIGA, top: 120 });
    cuadros(60);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    cuadros();

    expect(esquinas()[0]).toBe("translate(93px, 113px)");
  });

  it("si el control se mueve solo después de fijarse (una sección que termina de aparecer), no se queda atrás", () => {
    escena();
    enfoca(pieza("liga"));
    conCaja(pieza("liga"), { ...LIGA, top: 180 });
    cuadros();
    expect(esquinas()[0]).toBe("translate(93px, 173px)");

    conCaja(pieza("liga"), { ...LIGA, top: 170 });
    cuadros();
    expect(esquinas()[0]).toBe("translate(93px, 163px)");
  });

  it("deja de vigilar al rato: no se queda midiendo la página mientras nada se mueve", () => {
    escena();
    enfoca(pieza("liga"));
    expect(cola).toHaveLength(1);

    cuadros(60);
    expect(cola).toHaveLength(0);
  });

  it("si el control fijado desaparece de la página, se apaga", () => {
    escena();
    enfoca(pieza("liga"));
    act(() => pieza("liga").remove());
    cuadros();

    expect(mira()).not.toHaveAttribute("data-fija");
  });

  it("al desmontarse deja de escuchar", () => {
    const { unmount } = escena();
    const liga = pieza("liga");
    unmount();
    document.body.append(liga);

    expect(() => {
      liga.focus();
      liga.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      vi.advanceTimersByTime(1000);
    }).not.toThrow();
    expect(document.querySelector("[data-mira]")).toBeNull();
    liga.remove();
  });
});
