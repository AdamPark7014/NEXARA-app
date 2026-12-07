import { afterEach, describe, expect, it } from "vitest";
import { anguloDeEntrada, esquinasDeMira, marcarEntrada, sentidoDeEntrada, type Caja } from "./geometria";

/** Un botón alargado como los del sitio: 200 × 46, con su centro en (200, 223). */
const BOTON: Caja = { left: 100, top: 200, width: 200, height: 46 };

describe("Por dónde entra el cursor a un control", () => {
  it("cuenta los grados desde arriba y en el sentido del reloj", () => {
    expect(anguloDeEntrada(BOTON, 200, 200)).toBe(0);
    expect(anguloDeEntrada(BOTON, 300, 223)).toBe(90);
    expect(anguloDeEntrada(BOTON, 200, 246)).toBe(180);
    expect(anguloDeEntrada(BOTON, 100, 223)).toBe(270);
  });

  it("apunta al punto real de entrada también en un botón alargado", () => {
    // Entra por el borde de arriba, 50 px a la izquierda del centro. El trazo se pinta con un degradado cónico
    // centrado en el botón: su rayo debe cruzar el borde de arriba (23 px sobre el centro) justo en ese punto.
    const grados = anguloDeEntrada(BOTON, 150, 200);
    const cruce = Math.tan((grados * Math.PI) / 180) * 23;
    expect(Math.abs(cruce - -50)).toBeLessThan(2);
  });

  it("da siempre grados enteros de 0 a 359", () => {
    for (let x = 90; x <= 310; x += 11) {
      for (let y = 190; y <= 256; y += 7) {
        const grados = anguloDeEntrada(BOTON, x, y);
        expect(Number.isInteger(grados)).toBe(true);
        expect(grados).toBeGreaterThanOrEqual(0);
        expect(grados).toBeLessThan(360);
      }
    }
  });

  it("desde el centro exacto, o con una caja sin tamaño, sale de arriba", () => {
    expect(anguloDeEntrada(BOTON, 200, 223)).toBe(0);
    expect(anguloDeEntrada({ left: 0, top: 0, width: 0, height: 0 }, 0, 0)).toBe(0);
  });
});

describe("Hacia dónde corre el subrayado de una liga", () => {
  it("si el cursor entra por la mitad izquierda, corre hacia la derecha", () => {
    expect(sentidoDeEntrada(BOTON, 120)).toBe(1);
  });

  it("si entra por la mitad derecha, corre hacia la izquierda", () => {
    expect(sentidoDeEntrada(BOTON, 280)).toBe(-1);
  });
});

describe("Las esquinas de la mira", () => {
  it("rodean la caja con el aire pedido, en píxeles enteros y en orden ↖ ↗ ↘ ↙", () => {
    expect(esquinasDeMira({ left: 100.4, top: 200.6, width: 200.2, height: 46 }, 7)).toEqual([
      { x: 93, y: 194 },
      { x: 308, y: 194 },
      { x: 308, y: 254 },
      { x: 93, y: 254 },
    ]);
  });

  it("al apretar (menos aire) quedan más cerca del control", () => {
    const [suelta] = esquinasDeMira(BOTON, 7);
    const [apretada] = esquinasDeMira(BOTON, 3);
    expect(apretada.x - suelta.x).toBe(4);
    expect(apretada.y - suelta.y).toBe(4);
  });
});

describe("Marcar en la página por dónde entró el cursor", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const conCaja = (el: HTMLElement, c: Caja) => {
    el.getBoundingClientRect = () =>
      ({ ...c, x: c.left, y: c.top, right: c.left + c.width, bottom: c.top + c.height, toJSON: () => c }) as DOMRect;
    return el;
  };
  const pieza = (id: string) => document.getElementById(id) as HTMLElement;

  it("al control le deja el ángulo de entrada y hacia dónde corre su subrayado", () => {
    document.body.innerHTML = '<div data-sitio><a href="/contacto" id="liga"><span id="letra">Cotizar</span></a></div>';
    const liga = conCaja(pieza("liga"), BOTON);

    marcarEntrada(pieza("letra"), null, 300, 223);

    expect(liga.style.getPropertyValue("--trazo-desde")).toBe("90deg");
    expect(liga.style.getPropertyValue("--nodo-dir")).toBe("-1");
  });

  it("moverse dentro del mismo control no cambia de dónde salió el trazo", () => {
    document.body.innerHTML = '<div data-sitio><button id="boton"><span id="letra">Enviar</span></button></div>';
    const boton = conCaja(pieza("boton"), BOTON);

    marcarEntrada(boton, null, 100, 223);
    marcarEntrada(pieza("letra"), boton, 300, 223);

    expect(boton.style.getPropertyValue("--trazo-desde")).toBe("270deg");
    expect(boton.style.getPropertyValue("--nodo-dir")).toBe("1");
  });

  it("la tarjeta lleva su propio ángulo, aparte del control que tiene dentro", () => {
    document.body.innerHTML =
      '<div data-sitio><article data-luz id="tarjeta"><p id="texto">Cámaras</p><a href="/servicios" id="liga">Ver</a></article></div>';
    const tarjeta = conCaja(pieza("tarjeta"), { left: 0, top: 0, width: 400, height: 400 });
    const liga = conCaja(pieza("liga"), { left: 40, top: 300, width: 80, height: 40 });

    marcarEntrada(pieza("texto"), null, 200, 0);
    expect(tarjeta.style.getPropertyValue("--trazo-desde")).toBe("0deg");
    expect(liga.getAttribute("style")).toBeNull();

    // Del texto a la liga: la tarjeta no vuelve a marcarse (el cursor no salió de ella); la liga sí.
    marcarEntrada(liga, pieza("texto"), 80, 340);
    expect(tarjeta.style.getPropertyValue("--trazo-desde")).toBe("0deg");
    expect(liga.style.getPropertyValue("--trazo-desde")).toBe("180deg");
  });

  it("fuera del sitio público no escribe nada", () => {
    document.body.innerHTML = '<a href="/erp" id="liga">Plataforma</a><div data-luz id="tarjeta"></div>';
    conCaja(pieza("liga"), BOTON);
    conCaja(pieza("tarjeta"), BOTON);

    marcarEntrada(pieza("liga"), null, 100, 223);
    marcarEntrada(pieza("tarjeta"), null, 100, 223);

    expect(pieza("liga").getAttribute("style")).toBeNull();
    expect(pieza("tarjeta").getAttribute("style")).toBeNull();
  });
});
