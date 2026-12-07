import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUION_ENTRADA } from "../entrada-guion";
import { SENALES } from "../senales";
import { APILADO } from "./guion";
import HeroTienda from "./HeroTienda";
import { BAJA, GUION_TIENDA, MARCA_NOCHE, SERVICIOS_TIENDA } from "./servicios";

const DATOS = {
  titulo: ["Todo conectado.", "Un solo responsable."] as [string, string],
  texto: "Diseñamos, instalamos y mantenemos la seguridad, las redes y el cómputo de tu empresa con un mismo equipo.",
  whatsapp: "https://wa.me/5210000000000?text=Hola",
};

/** Lo que manda el servidor, puesto en el documento tal cual: la página de quien todavía no tiene (o no usa) JavaScript. */
function pintar(): HTMLElement {
  const caja = document.createElement("div");
  caja.innerHTML = renderToStaticMarkup(<HeroTienda {...DATOS} />);
  document.body.append(caja);
  return caja;
}

/** Las reglas de documento del sitio (sitio-documento.css, que no anida nada): sus selectores y lo que declaran. */
function reglasDeDocumento(): { selectores: string[]; cuerpo: string }[] {
  const hoja = readFileSync(join(__dirname, "..", "sitio-documento.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return Array.from(hoja.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => ({
    selectores: m[1].split(",").map((sel) => sel.replace(/\s+/g, " ").trim()),
    cuerpo: m[2],
  }));
}
const declara = (selector: string) => reglasDeDocumento().find((r) => r.selectores.includes(selector))?.cuerpo ?? "";
const fondoDe = (selector: string) => /\bbackground: ([^;]+);/.exec(declara(selector))?.[1];
/** El documento que lleva en su `<head>` la marca de la portada de noche. */
const MARCADO = `html:has(> head > meta[name="${MARCA_NOCHE.name}"][content="${MARCA_NOCHE.content}"])`;
const MARCA = `meta[name="${MARCA_NOCHE.name}"]`;
/** El marino que el documento ya pinta cuando el escenario de noche llegó: con la marca nace del mismo y nada cambia. */
const MARINO = fondoDe("html:has([data-sitio]):has([data-hero-noche]) body");

/**
 * La portada nueva: el emblema en grande y la tienda de ejemplo que se enciende por capas. Todo su texto llega pintado
 * por el servidor; la escena 3D se monta encima cuando el navegador puede con ella (Lienzo.spec.tsx).
 */
describe("portada «del plano a la operación»", () => {
  afterEach(() => {
    document.body.replaceChildren();
    // Lo que deja la portada montada de verdad (Lienzo.tsx): el tema y la entrada ya vista en esta sesión.
    for (const marca of ["data-public-theme", "data-intro", "data-tienda"]) document.documentElement.removeAttribute(marca);
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("el titular, el texto y las dos acciones están en el documento sin esperar a la escena", () => {
    pintar();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Todo conectado. Un solo responsable.");
    expect(screen.getByText(DATOS.texto)).toBeInTheDocument();

    const diagnostico = screen.getByRole("link", { name: "Agenda tu diagnóstico" });
    expect(diagnostico).toHaveAttribute("href", "/contacto");
    expect(diagnostico).toHaveAttribute("data-track-conversion", "home_hero_cta");

    const especialista = screen.getByRole("link", { name: "Habla con un especialista" });
    expect(especialista).toHaveAttribute("href", DATOS.whatsapp);
    expect(especialista).toHaveAttribute("target", "_blank");
    expect(especialista.getAttribute("rel")).toContain("noopener");
    expect(especialista).toHaveAttribute("data-track-conversion", "home_hero_whatsapp");
  });

  it("cada servicio tiene su tarjeta con nombre, una línea y la liga a su sección, en el orden del sitio", () => {
    pintar();

    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(SENALES.map((sn) => sn.nombre));
    for (const sv of SERVICIOS_TIENDA) {
      const liga = screen.getByRole("link", { name: sv.enlace });
      expect(liga).toHaveAttribute("href", `/servicios#${sv.id}`);
      expect(liga).toHaveAttribute("data-track-conversion", `home_hero_nodo_${sv.id}`);
      expect(screen.getByText(sv.texto)).toBeInTheDocument();
    }
  });

  it("sin 3D cada tarjeta lleva el plano de la tienda con la capa de su servicio encendida", () => {
    const container = pintar();

    const planos = Array.from(container.querySelectorAll("svg[data-capa]"));
    expect(planos.map((p) => p.getAttribute("data-capa"))).toEqual(SENALES.map((sn) => sn.id));
    // Las piezas del plano se dibujan una sola vez y cada tarjeta las usa: ninguna apunta a algo que no existe.
    const usos = Array.from(container.querySelectorAll("svg[data-capa] use")).map((u) => u.getAttribute("href") ?? "");
    expect(usos.length).toBeGreaterThan(0);
    expect(usos.filter((href) => !href.startsWith("#") || !container.querySelector(href))).toEqual([]);
  });

  it("las cinco piezas del emblema llevan cada una al paso de su servicio", () => {
    const container = pintar();

    const piezas = Array.from(container.querySelectorAll<HTMLAnchorElement>("a[data-tienda-pieza]"));
    expect(piezas.map((a) => a.textContent)).toEqual(SENALES.map((sn) => sn.nombre));
    expect(piezas.map((a) => a.getAttribute("href"))).toEqual(SENALES.map((sn) => `#paso-${sn.id}`));
    for (const sn of SENALES) {
      const ancla = container.querySelector(`#paso-${sn.id}`);
      const paso = ancla?.closest("section");
      expect(paso?.querySelector("h3")?.textContent).toBe(sn.nombre);
      // El ancla va aparte de la sección (la hoja de estilos dice dónde debe quedar el paso al llegar) y es lo primero
      // de ella: después de llegar, el tabulador sigue por el contenido de ese paso.
      expect(ancla?.tagName).toBe("SPAN");
      expect(paso?.firstElementChild).toBe(ancla);
      expect(ancla?.textContent).toBe("");
    }
  });

  it("la escena encuentra lo que busca: el lienzo dentro del escenario, la tira, siete cajas de texto y cinco piezas", () => {
    const container = pintar();

    const escenario = container.querySelector("[data-hero-noche]");
    expect(escenario).not.toBeNull();
    // Lienzo.tsx toma como escenario al padre de su marco.
    expect(container.querySelector("canvas")?.parentElement?.parentElement).toBe(escenario);

    const tira = escenario?.querySelectorAll("[data-tienda-tira]") ?? [];
    expect(tira).toHaveLength(1);
    const cajas = Array.from(escenario?.querySelectorAll("[data-tienda-caja]") ?? []);
    expect(cajas).toHaveLength(7);
    expect(escenario?.querySelectorAll("[data-tienda-pieza]")).toHaveLength(5);

    // La primera caja es el texto de la portada; las otras seis son los pasos, cada una en su sección de la tira.
    expect(cajas[0].querySelector("h1")).not.toBeNull();
    const pasos = cajas.slice(1).map((c) => c.parentElement);
    expect(new Set(pasos).size).toBe(6);
    for (const paso of pasos) expect(paso?.parentElement).toBe(tira[0]);
  });

  it("la portada va sola dentro de su antesala, antes de la tira: en teléfono las tarjetas la empujan al llegar", () => {
    const container = pintar();

    const escenario = container.querySelector("[data-hero-noche]") as HTMLElement;
    const portada = (container.querySelector("[data-tienda-caja]") as HTMLElement).parentElement as HTMLElement;
    const antesala = portada.parentElement as HTMLElement;
    // La antesala es hija directa del escenario y no lleva nada más: lo que ella mide es lo que la portada puede
    // quedarse fija, y la hoja de estilos le da justo lo que la tira deja libre.
    expect(antesala.parentElement).toBe(escenario);
    expect(Array.from(antesala.children)).toEqual([portada]);
    const tira = container.querySelector("[data-tienda-tira]") as HTMLElement;
    expect(antesala.compareDocumentPosition(tira) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("la tira lleva antes su paginador, con una marca por tarjeta y el nombre de la tira que sus botones controlan", () => {
    const container = pintar();

    const tira = container.querySelector("[data-tienda-tira]") as HTMLElement;
    const paginador = container.querySelector("[data-tienda-paginador]") as HTMLElement;
    expect(tira).toHaveAttribute("id", "tira-servicios");
    expect(paginador.parentElement).toBe(tira.parentElement);
    expect(paginador.compareDocumentPosition(tira) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const marcas = Array.from(paginador.querySelectorAll<HTMLElement>("i"));
    expect(marcas).toHaveLength(tira.children.length);
    // La primera tarjeta (las cinco piezas) no tiene color propio; las demás llevan el de su servicio.
    expect(marcas.map((m) => m.style.getPropertyValue("--c"))).toEqual(["", ...SENALES.map((sn) => sn.color)]);
  });

  it("el avance de la tira lo lleva solo el paginador: las tarjetas no repiten las marcas", () => {
    const container = pintar();

    const tira = container.querySelector("[data-tienda-tira]") as HTMLElement;
    expect(tira.querySelectorAll("i")).toHaveLength(0);
    expect(container.querySelectorAll("[data-tienda-paginador] i")).toHaveLength(tira.children.length);
  });

  it("sin 3D los servicios van en lista, también en teléfono: la tira solo se desliza de lado donde hay escena que recorrer", () => {
    const hoja = readFileSync(join(__dirname, "tienda.module.css"), "utf8");
    // En teléfono y pantallas de pie (donde con escena hay tira) y en ventanas bajitas, que nunca llevan escena.
    const desde = hoja.indexOf(`@media ${APILADO}, ${BAJA} {`);
    expect(desde).toBeGreaterThan(-1);
    const lista = hoja.slice(desde, hoja.indexOf("\n}\n", desde));
    const sin3d = (clase: string) => new RegExp(`html:not\\(\\[data-tienda="3d"\\]\\)\\) \\.${clase} \\{([^}]*)\\}`).exec(lista)?.[1] ?? "";

    // Una rejilla que no se desborda: nada que deslizar de lado ni punto donde la tira se detenga.
    expect(sin3d("recorrido")).toMatch(/\bdisplay: grid;/);
    expect(sin3d("recorrido")).toMatch(/\boverflow-x: visible;/);
    expect(sin3d("recorrido")).toMatch(/\bscroll-snap-type: none;/);
    // Va después de la disposición apilada, que es la que arma la tira: con el mismo peso, gana la última.
    expect(desde).toBeGreaterThan(hoja.indexOf(`@media ${APILADO} {`));
    // Y ninguna regla le vuelve a dar a una tarjeta sin 3D el ancho fijo de una diapositiva.
    expect(hoja).not.toMatch(/html:not\(\[data-tienda="3d"\]\)\) \.paso \{[^}]*flex-basis/);
  });

  it("sin 3D la leyenda de las cinco piezas no se pinta: sus ligas llevarían a las tarjetas que ya están a la vista", () => {
    const hoja = readFileSync(join(__dirname, "tienda.module.css"), "utf8");

    expect(/html:not\(\[data-tienda="3d"\]\)\) \.capas \{([^}]*)\}/.exec(hoja)?.[1] ?? "").toMatch(/\bdisplay: none;/);
  });

  it("sin 3D el emblema en vectores nace armado: no hereda la entrada por partes de la portada anterior", () => {
    const container = pintar();
    const hoja = readFileSync(join(__dirname, "tienda.module.css"), "utf8");
    const entrada = readFileSync(join(__dirname, "..", "ensamble.module.css"), "utf8");

    // El emblema lleva siempre las dos partes que la portada anterior anima en su entrada, con peso (0,2,1): sin los
    // fragmentos que vuelan, aquí se vería un logotipo que tarda un segundo en cargar.
    expect(container.querySelectorAll('[class*="emblemaPlano"] svg > g')).toHaveLength(2);
    expect(entrada).toMatch(/html:not\(\[data-intro="visto"\]\)\) \.solido \{\s*animation:/);
    expect(entrada).toMatch(/html:not\(\[data-intro="visto"\]\)\) \.nucleo \{\s*animation:/);
    // Se apaga con una regla que pesa más (0,3,1), cargue en el orden que cargue cada hoja.
    expect(/\n\.escenario \.portada \.emblemaPlano g \{([^}]*)\}/.exec(hoja)?.[1] ?? "").toMatch(/\banimation: none;/);
    expect(container.querySelector('[class*="escenario"] [class*="portada"] [class*="emblemaPlano"] g')).not.toBeNull();
  });

  it("el grosor de la ruta de soporte lo pone la hoja y no la pieza: así la miniatura puede engrosarla", () => {
    const container = pintar();
    const hoja = readFileSync(join(__dirname, "tienda.module.css"), "utf8");

    // Un grosor escrito en la pieza le gana al que hereda de su <use>, y la regla de la miniatura no haría nada.
    expect(container.querySelector("#tp-soporte")).not.toBeNull();
    expect(container.querySelector("#tp-soporte")).not.toHaveAttribute("stroke-width");
    expect(/\n\.plano \.pSoporte \{([^}]*)\}/.exec(hoja)?.[1] ?? "").toMatch(/\bstroke-width: 4;/);
    expect(/html:not\(\[data-tienda="3d"\]\)\) \.plano \.pSoporte \{([^}]*)\}/.exec(hoja)?.[1] ?? "").toMatch(/\bstroke-width: 12;/);
  });

  it("sin 3D el titular mide lo que su columna deja: cada frase cabe en su renglón, y donde el navegador no sabe queda el tamaño de siempre", () => {
    const hoja = readFileSync(join(__dirname, "tienda.module.css"), "utf8");
    // «Un solo responsable.» mide 8.72 veces la letra: con 11.2 % de la columna por letra ocupa menos del 98 %.
    const desde = hoja.indexOf("@supports (font-size: 1cqi) {");
    expect(desde).toBeGreaterThan(-1);
    const conUnidad = hoja.slice(desde, hoja.indexOf("\n  }\n", desde));
    expect(conUnidad).toMatch(/html:not\(\[data-tienda="3d"\]\)\) \.portadaTexto \{\s*container-type: inline-size;/);
    const letra = /html:not\(\[data-tienda="3d"\]\)\) \.titulo \{\s*font-size: ([^;]*);/.exec(conUnidad)?.[1] ?? "";
    const porColumna = Number(/([\d.]+)cqi/.exec(letra)?.[1]);
    expect(porColumna).toBeGreaterThan(9);
    expect(porColumna * 8.72).toBeLessThan(98);
    // Fuera de ese bloque nada usa la unidad: con `var()` dentro, un navegador que no la conoce no cae a la regla
    // anterior sino al tamaño heredado, y el titular saldría del tamaño del texto.
    const fuera = hoja.slice(0, desde) + hoja.slice(hoja.indexOf("\n}\n", desde));
    expect(fuera).not.toMatch(/\dcq[a-z]+\b/);
  });

  it("la tira se desliza de lado a propósito y lo dice: `data-scroll-x`, la marca que el capataz pide a un carrusel", () => {
    const container = pintar();

    expect(container.querySelector("[data-tienda-tira]")).toHaveAttribute("data-scroll-x");
    // Solo la tira: marcar de más escondería un desborde de verdad en otra parte de la portada.
    expect(container.querySelectorAll("[data-scroll-x]")).toHaveLength(1);
  });

  it("el aviso de cookies se aparta de lo que hay que tocar: las acciones de la portada y el paginador de la tira", () => {
    const container = pintar();

    // CookieConsentBanner se esconde mientras taparía una zona marcada; en teléfono cae justo sobre el paginador.
    const zonas = Array.from(container.querySelectorAll("[data-cede-aviso]"));
    expect(zonas).toContain(screen.getByRole("link", { name: "Agenda tu diagnóstico" }).parentElement);
    expect(zonas).toContain(container.querySelector("[data-tienda-paginador]"));
  });

  it("los dos scripts que deciden antes del primer pintado van antes del escenario", () => {
    const container = pintar();

    const scripts = Array.from(container.querySelectorAll("script"));
    expect(scripts.map((sc) => sc.textContent)).toEqual([GUION_ENTRADA, GUION_TIENDA]);
    const escenario = container.querySelector("[data-hero-noche]") as Element;
    for (const sc of scripts) expect(sc.compareDocumentPosition(escenario) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // El navegador pinta por primera vez cuando ya leyó el `<head>` y las hojas de estilos, pero todavía no el contenido:
  // en ese momento ningún script de la portada ha corrido y nada dice aún que la página es de noche. Lo dice esta marca.
  it("el servidor manda en el `<head>` la marca de que esta página abre de noche", () => {
    const documento = new DOMParser().parseFromString(
      renderToStaticMarkup(
        <html lang="es-MX">
          <body>
            <div data-sitio="">
              <HeroTienda {...DATOS} />
            </div>
          </body>
        </html>,
      ),
      "text/html",
    );

    const marcas = Array.from(documento.querySelectorAll(MARCA));
    expect(marcas).toHaveLength(1);
    expect(marcas[0].parentElement).toBe(documento.head);
    expect(marcas[0].getAttribute("content")).toBe(MARCA_NOCHE.content);
  });

  it("la marca dura lo que la portada: llega con ella al entrar por el menú y se va al salir, sin dejar la noche en otra página", () => {
    // Al pintar en el navegador React avisa que los scripts en línea no corren: es este caso, y `Lienzo` aplica sus reglas.
    const avisos = vi.spyOn(console, "error").mockImplementation(() => {});

    const { unmount } = render(<HeroTienda {...DATOS} />);
    expect(document.head.querySelectorAll(MARCA)).toHaveLength(1);

    unmount();
    expect(document.querySelector(MARCA)).toBeNull();
    expect(avisos.mock.calls.filter(([texto]) => !String(texto).includes("script tag"))).toEqual([]);
  });

  it("con la marca, el documento y su cuerpo nacen del marino del escenario y no del fondo claro de la plataforma", () => {
    expect(MARINO).toBe("#070b12");
    expect(fondoDe(MARCADO)).toBe(MARINO);
    expect(fondoDe(`${MARCADO} body`)).toBe(MARINO);
  });

  it("con la marca no asoma el brillo decorativo que la plataforma pinta detrás de todo", () => {
    for (const adorno of ["body::before", "body::after"]) expect(declara(`${MARCADO} ${adorno}`), adorno).toMatch(/\bdisplay: none !important;/);
  });

  it("con la marca, el envoltorio del sitio no pinta su fondo claro mientras no ha llegado el escenario", () => {
    expect(fondoDe(`${MARCADO} [data-sitio]:not(:has([data-hero-noche]))`)).toBe(MARINO);
  });

  it("lo que es adorno no se anuncia, y no hay controles de una escena que no arrancó", () => {
    const container = pintar();

    expect(container.querySelector("canvas")).toHaveAttribute("aria-hidden", "true");
    // Los rótulos y el tablero de la escena repiten lo que el texto ya dice.
    expect(screen.getByText("Centro de monitoreo").closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText("Rack principal").closest('[aria-hidden="true"]')).not.toBeNull();
    for (const svg of container.querySelectorAll("svg")) expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
