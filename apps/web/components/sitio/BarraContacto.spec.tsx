import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let camino = "/servicios";
vi.mock("next/navigation", () => ({ usePathname: () => camino }));

import BarraContacto from "./BarraContacto";

/** Un IntersectionObserver a mano: la prueba dice qué entra y qué sale de la vista. */
type Aviso = (entradas: Array<{ target: Element; isIntersecting: boolean }>) => void;
let observadores: Array<{ aviso: Aviso; vistos: Set<Element> }> = [];
const real = window.IntersectionObserver;

const ver = (el: Element, dentro: boolean) =>
  act(() => {
    for (const o of observadores) if (o.vistos.has(el)) o.aviso([{ target: el, isIntersecting: dentro }]);
  });

const pagina = () => {
  document.body.innerHTML = `
    <div data-sitio>
      <section data-hero-noche id="hero">Hero</section>
      <main><p>Contenido</p></main>
      <section data-cierre id="cierre">Cierre</section>
      <footer id="pie">Pie</footer>
    </div>`;
};
const hero = () => document.getElementById("hero")!;
const cierre = () => document.getElementById("cierre")!;
const pie = () => document.getElementById("pie")!;
const barra = () => screen.getByRole("navigation", { name: /contacto rápido/i, hidden: true });

describe("La barra de contacto del teléfono", () => {
  beforeEach(() => {
    camino = "/servicios";
    observadores = [];
    window.IntersectionObserver = class {
      vistos = new Set<Element>();
      constructor(aviso: Aviso) {
        observadores.push({ aviso, vistos: this.vistos });
      }
      observe(el: Element) {
        this.vistos.add(el);
      }
      unobserve(el: Element) {
        this.vistos.delete(el);
      }
      disconnect() {
        this.vistos.clear();
      }
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
    pagina();
  });

  afterEach(() => {
    window.IntersectionObserver = real;
    document.body.replaceChildren();
  });

  it("ofrece cotizar y escribir por WhatsApp, con la página de origen en el mensaje", () => {
    render(<BarraContacto />);

    expect(screen.getByRole("link", { name: "Cotizar", hidden: true })).toHaveAttribute("href", "/contacto");
    const wa = screen.getByRole("link", { name: /WhatsApp/, hidden: true });
    expect(wa.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/522226960350\?text=/);
    expect(decodeURIComponent(wa.getAttribute("href")!)).toContain("Ref: /servicios");
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("no aparece mientras se ve la primera pantalla: ahí ya están los botones de la página", () => {
    render(<BarraContacto />);
    ver(hero(), true);

    expect(barra()).not.toHaveAttribute("data-visible");
    expect(barra()).toHaveAttribute("inert");
  });

  it("aparece al dejar atrás la primera pantalla y se va cuando llega el cierre o el pie", () => {
    render(<BarraContacto />);
    ver(hero(), false);
    expect(barra()).toHaveAttribute("data-visible");
    expect(barra()).not.toHaveAttribute("inert");

    ver(cierre(), true);
    expect(barra()).not.toHaveAttribute("data-visible");

    ver(cierre(), false);
    ver(pie(), true);
    expect(barra()).not.toHaveAttribute("data-visible");

    ver(pie(), false);
    expect(barra()).toHaveAttribute("data-visible");
  });

  it("cede el lugar al aviso de cookies mientras está abierto", async () => {
    render(<BarraContacto />);
    ver(hero(), false);

    const aviso = document.createElement("h2");
    aviso.id = "nexara-cookie-consent-title";
    aviso.textContent = "Cookies";
    await act(async () => {
      document.body.append(aviso);
    });
    expect(barra()).not.toHaveAttribute("data-visible");

    await act(async () => {
      aviso.remove();
    });
    expect(barra()).toHaveAttribute("data-visible");
  });

  it.each(["/contacto", "/cotizaciones/firmar/abc", "/device/register", "/qa"])(
    "no existe en %s, donde estorbaría o ya está el contacto",
    (ruta) => {
      camino = ruta;
      const { container } = render(<BarraContacto />);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it("al desmontarse deja de observar", () => {
    const { unmount } = render(<BarraContacto />);
    unmount();
    expect(observadores.every((o) => o.vistos.size === 0)).toBe(true);
  });
});
