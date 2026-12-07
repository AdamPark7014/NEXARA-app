import { render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Encabezado from "./Encabezado";
import { PasosEscena } from "./Escenas";
import Industrias, { type Industria } from "./Industrias";
import Pie from "./Pie";
import SubNav from "./SubNav";
import HeroTienda from "./tienda/HeroTienda";
import { SERVICIOS_TIENDA } from "./tienda/servicios";

vi.mock("next/navigation", () => ({
  usePathname: () => "/proyectos",
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, back: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

/** Lo que manda el servidor, puesto en el documento tal cual. */
function pintar(pieza: React.ReactElement): HTMLElement {
  const caja = document.createElement("div");
  caja.innerHTML = renderToStaticMarkup(pieza);
  document.body.append(caja);
  return caja;
}

const INDUSTRIAS: Industria[] = [
  { slug: "retail", nombre: "Retail", icono: "camera", riesgo: "Merma y robo hormiga.", texto: "Cámaras y control en piso de venta.", incluye: ["Videovigilancia"] },
  { slug: "salud", nombre: "Salud", icono: "camera", riesgo: "Áreas restringidas.", texto: "Accesos y red para clínicas.", incluye: ["Control de acceso"] },
];

/**
 * «Señal» se reparte con marcas en el documento: `data-trazo` (el anillo de un botón que no usa la clase de botón del
 * sitio), `data-nodo` (el subrayado con nodo de una liga, en la liga o en el `span` de su texto) y `data-luz` (la
 * tarjeta que enciende su puerto). Estas son las piezas que las llevan; sin la marca, la pieza se queda sin responder.
 */
describe("«Señal»: qué piezas del sitio la llevan", () => {
  afterEach(() => {
    document.body.replaceChildren();
    for (const marca of ["data-public-theme", "data-intro", "data-tienda"]) document.documentElement.removeAttribute(marca);
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("la barra: cada destino del menú lleva el subrayado con nodo y «Cotizar» lleva el trazo", () => {
    render(<Encabezado />);
    const menu = screen.getByRole("navigation", { name: /principal/i });

    const destinos = [...within(menu).getAllByRole("link"), ...within(menu).getAllByRole("button")];
    expect(destinos.length).toBeGreaterThanOrEqual(4);
    for (const destino of destinos) expect(destino, destino.textContent ?? "").toHaveAttribute("data-nodo");

    expect(screen.getAllByRole("link", { name: "Contacto" })[0]).toHaveAttribute("data-nodo");
    expect(screen.getByRole("link", { name: /Cotizar/ })).toHaveAttribute("data-trazo");
  });

  it("la barra marca con el mismo subrayado la página en la que estás", () => {
    render(<Encabezado />);

    const actual = screen.getAllByRole("link", { name: "Proyectos" })[0];
    expect(actual).toHaveAttribute("aria-current", "page");
    expect(actual).toHaveAttribute("data-nodo");
  });

  it("la sub-barra de una página: su botón lleva el trazo", () => {
    // jsdom no trae `ResizeObserver`, que la sub-barra usa para medir sus pestañas.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    render(<SubNav titulo="Servicios" secciones={[{ id: "cctv", label: "Videovigilancia" }]} cta={{ href: "/contacto", label: "Cotizar" }} />);

    expect(screen.getByRole("link", { name: "Cotizar" })).toHaveAttribute("data-trazo");
  });

  it("el pie: las ligas de sus columnas llevan el nodo, y las legales lo llevan en su texto", () => {
    const pie = pintar(<Pie />);

    const deColumnas = Array.from(pie.querySelectorAll("nav ul a"));
    expect(deColumnas.length).toBeGreaterThan(10);
    for (const liga of deColumnas) expect(liga, liga.textContent ?? "").toHaveAttribute("data-nodo");

    for (const nombre of ["Privacidad", "Términos", "Cookies", "Eliminar cuenta"]) {
      const liga = within(pie).getByRole("link", { name: nombre });
      // Estas ligas ya usan su `::before` para la rayita que las separa: el nodo va en el `span` del texto.
      expect(liga).not.toHaveAttribute("data-nodo");
      expect(liga.querySelector(":scope > span[data-nodo]"), nombre).toHaveTextContent(nombre);
    }
  });

  it("las industrias: la liga de cada puerta lleva el nodo en su texto, no en su alto de 44 px", () => {
    render(<Industrias industrias={INDUSTRIAS} />);

    for (const ind of INDUSTRIAS) {
      const liga = screen.getByRole("link", { name: `Ver la solución para ${ind.nombre.toLowerCase()}`, hidden: true });
      expect(liga.querySelector(":scope > span[data-nodo]"), ind.nombre).toHaveTextContent(`Ver la solución para ${ind.nombre.toLowerCase()}`);
    }
  });

  it("la portada: la tarjeta de cada servicio enciende su puerto y su liga lleva el nodo en su texto", () => {
    const portada = pintar(<HeroTienda titulo={["Todo conectado.", "Un solo responsable."]} texto="Un mismo equipo." whatsapp="https://wa.me/5210000000000" />);

    for (const sv of SERVICIOS_TIENDA) {
      const liga = within(portada).getByRole("link", { name: sv.enlace });
      expect(liga.querySelector(":scope > span[data-nodo]"), sv.id).toHaveTextContent(sv.enlace);
      expect(liga.closest("[data-tienda-caja]"), sv.id).toHaveAttribute("data-luz");
    }
    // La primera caja presenta el recorrido y en escritorio es texto suelto sobre la escena: no es una tarjeta.
    expect(portada.querySelector("[data-tienda-caja]:not([data-luz])")).not.toBeNull();
  });

  it("«Cuatro pasos»: cada paso es una tarjeta que enciende su puerto", () => {
    const pasos = pintar(<PasosEscena />);

    const tarjetas = Array.from(pasos.querySelectorAll("ol > li"));
    expect(tarjetas).toHaveLength(4);
    for (const tarjeta of tarjetas) expect(tarjeta).toHaveAttribute("data-luz");
  });
});
