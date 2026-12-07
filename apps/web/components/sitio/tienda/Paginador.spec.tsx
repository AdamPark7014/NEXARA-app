import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APILADO } from "./guion";
import Paginador, { type Tarjeta } from "./Paginador";

const TARJETAS: Tarjeta[] = [
  { nombre: "Cinco servicios" },
  { nombre: "Videovigilancia", color: "#35c9f5" },
  { nombre: "Redes y Wi‑Fi", color: "#2dd4a7" },
  { nombre: "Infraestructura", color: "#f5b942" },
  { nombre: "Soporte TI", color: "#e45cc0" },
  { nombre: "Plataformas", color: "#8b7bf5" },
];

const paginador = <Paginador tira="tira-servicios" nombre="Servicios" tarjetas={TARJETAS} />;

/** Lo que el servidor manda alrededor del paginador: el escenario con la tira y una sección por tarjeta. */
function Escenario() {
  return (
    <section data-testid="escenario">
      {paginador}
      <div id="tira-servicios" data-tienda-tira="">
        {TARJETAS.map((tj, i) => (
          <section key={tj.nombre} aria-labelledby={`titulo-${i}`}>
            <h3 id={`titulo-${i}`}>{tj.nombre}</h3>
            <a href={`/servicios#${i}`}>Ver {tj.nombre}</a>
          </section>
        ))}
      </div>
    </section>
  );
}

const html = document.documentElement;
/** Teléfono de 390 px: las tarjetas empiezan cada 326 px y la tira se desliza 1586 px como mucho. */
const CADA = 326;
const TOPE = 1586;
const deslizar = vi.fn();
const oyentes = new Set<() => void>();
let apilada = false;

/**
 * jsdom no maqueta: se le dan las medidas de la tira en un teléfono, qué disposición hay (apilada o de escritorio) y si
 * la portada va con su escena 3D, que es lo que anotan en `<html>` el script en línea y Lienzo.tsx.
 */
function conPantalla(esApilada: boolean, con3d = true) {
  apilada = esApilada;
  if (con3d) html.setAttribute("data-tienda", "3d");
  else html.removeAttribute("data-tienda");
  vi.spyOn(window, "matchMedia").mockImplementation(
    (consulta) =>
      ({
        get matches() {
          return consulta === APILADO && apilada;
        },
        media: consulta,
        addEventListener: (_: string, fn: () => void) => oyentes.add(fn),
        removeEventListener: (_: string, fn: () => void) => oyentes.delete(fn),
      }) as unknown as MediaQueryList,
  );
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    const padre = this.parentElement;
    return padre?.hasAttribute("data-tienda-tira") ? 16 + CADA * Array.prototype.indexOf.call(padre.children, this) : 0;
  });
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
    return this.hasAttribute("data-tienda-tira") ? TOPE + 390 : 0;
  });
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    return this.hasAttribute("data-tienda-tira") ? 390 : 0;
  });
}

/** La pantalla gira o la ventana cambia de ancho: la consulta de medios avisa. */
function girar(esApilada: boolean) {
  apilada = esApilada;
  act(() => oyentes.forEach((fn) => fn()));
}

/** La escena se apaga (falló, o el teléfono se acostó) o vuelve con la página abierta: Lienzo.tsx lo anota en `<html>`. */
async function escena(encendida: boolean) {
  await act(async () => {
    if (encendida) html.setAttribute("data-tienda", "3d");
    else html.removeAttribute("data-tienda");
  });
}

const laTira = () => document.getElementById("tira-servicios") as HTMLElement;
const anterior = () => screen.getByRole("button", { name: "Tarjeta anterior" });
const siguiente = () => screen.getByRole("button", { name: "Tarjeta siguiente" });
const aviso = () => screen.getByRole("status");
const marcas = (raiz: ParentNode = document) => Array.from(raiz.querySelectorAll<HTMLElement>("[data-tienda-paginador] i"));
const marcaActual = () => marcas().findIndex((m) => m.hasAttribute("data-aqui"));

/** La tira se mueve (con el dedo o porque un botón la mandó) sin haber llegado todavía. */
function deslizarHasta(izquierda: number) {
  laTira().scrollLeft = izquierda;
  fireEvent.scroll(laTira());
}

/** La tira llega y se queda quieta: el navegador avisa con «scrollend». */
function asentarEn(izquierda: number) {
  deslizarHasta(izquierda);
  fireEvent(laTira(), new Event("scrollend"));
}

/** Un navegador que todavía no conoce «scrollend» (Safari anterior a 26.2). Devuelve cómo dejarlo como estaba. */
function sinScrollend(): () => void {
  let duenio: object | null = window;
  while (duenio && !Object.getOwnPropertyDescriptor(duenio, "onscrollend")) duenio = Object.getPrototypeOf(duenio);
  if (!duenio) return () => {};
  const donde = duenio;
  const original = Object.getOwnPropertyDescriptor(donde, "onscrollend") as PropertyDescriptor;
  Reflect.deleteProperty(donde, "onscrollend");
  return () => void Object.defineProperty(donde, "onscrollend", original);
}

/**
 * En teléfono y en pantallas de pie los pasos de la portada son una tira que se desliza de lado. El paginador le pone
 * dos botones (no todos pueden o quieren deslizar), dice en qué tarjeta va y trae al frente la tarjeta que recibe el
 * foco del teclado. La tira manda: los botones solo piden el movimiento y el estado sale de dónde quedó la tira.
 */
describe("paginador de la tira de servicios", () => {
  beforeEach(() => {
    deslizar.mockReset();
    Object.defineProperty(Element.prototype, "scrollTo", { value: deslizar, configurable: true, writable: true });
  });

  afterEach(() => {
    oyentes.clear();
    html.removeAttribute("data-tira");
    html.removeAttribute("data-tienda");
    Reflect.deleteProperty(Element.prototype, "scrollTo");
  });

  it("el servidor manda solo las marcas de avance, sin botones: sin JavaScript no queda nada que no funcione", () => {
    const caja = document.createElement("div");
    caja.innerHTML = renderToStaticMarkup(paginador);

    expect(caja.querySelector("button")).toBeNull();
    expect(caja.querySelector('[role="status"]')).toBeNull();
    const todas = marcas(caja);
    expect(todas.map((m) => m.hasAttribute("data-aqui"))).toEqual([true, false, false, false, false, false]);
    // Son adorno: el lugar se anuncia con palabras cuando hay con qué.
    expect(todas[0].closest('[aria-hidden="true"]')).not.toBeNull();
    // Cada marca lleva el color de su servicio; la de las cinco piezas, ninguno.
    expect(todas.map((m) => m.style.getPropertyValue("--c"))).toEqual(["", "#35c9f5", "#2dd4a7", "#f5b942", "#e45cc0", "#8b7bf5"]);
  });

  it("al montarse marca el documento, por si se llegó con el menú y el script en línea no corrió; al irse lo limpia", () => {
    conPantalla(false);

    const { unmount } = render(<Escenario />);
    expect(html).toHaveAttribute("data-tira", "viva");

    unmount();
    expect(html).not.toHaveAttribute("data-tira");
  });

  it("en escritorio la tira no se desliza: no hay botones y las secciones conservan su nombre", () => {
    conPantalla(false);

    render(<Escenario />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(laTira()).not.toHaveAttribute("role");
    expect(laTira().children[1]).toHaveAttribute("aria-labelledby", "titulo-1");
    expect(laTira().children[1]).not.toHaveAttribute("aria-roledescription");
  });

  it("sin escena 3D los servicios van en lista: aunque la pantalla sea de teléfono no hay botones ni carrusel", () => {
    conPantalla(true, false);

    render(<Escenario />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(laTira()).not.toHaveAttribute("role");
    expect(laTira().children[1]).toHaveAttribute("aria-labelledby", "titulo-1");
    expect(laTira().children[1]).not.toHaveAttribute("aria-roledescription");
    // Y no mueve nada: en una lista, la liga que recibe el foco ya está a la vista.
    act(() => screen.getByRole("link", { name: "Ver Infraestructura" }).focus());
    expect(deslizar).not.toHaveBeenCalled();
  });

  it("si la escena se apaga con la página abierta (falló, o el teléfono se acostó), el paginador suelta la tira", async () => {
    conPantalla(true);
    render(<Escenario />);
    expect(siguiente()).toBeEnabled();
    expect(laTira()).toHaveAttribute("aria-roledescription", "carrusel");

    await escena(false);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    for (const atributo of ["role", "aria-roledescription", "aria-label"]) expect(laTira()).not.toHaveAttribute(atributo);
    expect(laTira().children[1]).toHaveAttribute("aria-labelledby", "titulo-1");
  });

  it("si la escena regresa (el teléfono se endereza), vuelven los botones, puestos en la tarjeta donde va la tira", async () => {
    conPantalla(true, false);
    render(<Escenario />);
    expect(screen.queryByRole("button")).toBeNull();
    laTira().scrollLeft = 652;

    await escena(true);

    expect(anterior()).toBeEnabled();
    expect(siguiente()).toBeEnabled();
    expect(marcaActual()).toBe(2);
    expect(aviso()).toBeEmptyDOMElement();
  });

  it("al irse deja de vigilar el documento: la marca de la escena puede cambiar sin que nadie responda", async () => {
    conPantalla(true);
    const vigias: MutationObserver[] = [];
    const Original = window.MutationObserver;
    const desconectar = vi.spyOn(Original.prototype, "disconnect");
    const observar = vi.spyOn(Original.prototype, "observe").mockImplementation(function (this: MutationObserver, ...args) {
      if (args[0] === html) vigias.push(this);
      return undefined;
    });

    const { unmount } = render(<Escenario />);
    expect(vigias).toHaveLength(1);
    expect(observar.mock.calls.find(([nodo]) => nodo === html)?.[1]).toEqual({ attributes: true, attributeFilter: ["data-tienda"] });

    unmount();

    expect(desconectar.mock.contexts).toContain(vigias[0]);
  });

  it("la banda del paginador solo se pinta con la escena 3D: sin ella no hay tira que recorrer", () => {
    const hoja = readFileSync(join(__dirname, "tienda.module.css"), "utf8");
    const reglas = Array.from(hoja.matchAll(/([^{}]*)\.paginador \{([^}]*)\}/g)).map(([, selector, cuerpo]) => ({ selector, cuerpo }));
    const visibles = reglas.filter((r) => /\bdisplay: (?!none)/.test(r.cuerpo));

    expect(visibles.length).toBeGreaterThan(0);
    for (const r of visibles) expect(r.selector).toContain('[data-tienda="3d"]');
  });

  it("en teléfono ofrece anterior y siguiente antes de la tira; al llegar no hay anterior ni aviso", () => {
    conPantalla(true);

    render(<Escenario />);

    expect(anterior()).toBeDisabled();
    expect(siguiente()).toBeEnabled();
    for (const boton of [anterior(), siguiente()]) {
      expect(boton).toHaveAttribute("type", "button");
      expect(boton).toHaveAttribute("aria-controls", "tira-servicios");
    }
    expect(anterior().compareDocumentPosition(siguiente()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(siguiente().compareDocumentPosition(laTira()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Cargar la página no interrumpe a quien usa lector de pantalla.
    expect(aviso()).toBeEmptyDOMElement();
    expect(marcaActual()).toBe(0);
  });

  it("«siguiente» manda la tira a la tarjeta que sigue: la marca cambia al decidir y lo demás cuando la tira llega", async () => {
    conPantalla(true);
    const persona = userEvent.setup();
    render(<Escenario />);

    await persona.click(siguiente());

    expect(deslizar).toHaveBeenCalledTimes(1);
    expect(deslizar).toHaveBeenLastCalledWith({ left: 326 });
    expect(deslizar.mock.contexts[0]).toBe(laTira());
    expect(marcaActual()).toBe(1);
    expect(aviso()).toBeEmptyDOMElement();
    expect(anterior()).toBeDisabled();

    asentarEn(326);

    expect(aviso()).toHaveTextContent("Videovigilancia, 2 de 6");
    expect(anterior()).toBeEnabled();
    expect(marcaActual()).toBe(1);
  });

  it("dos toques seguidos avanzan dos tarjetas: el segundo cuenta desde la que ya se pidió, no desde donde va la tira", async () => {
    conPantalla(true);
    const persona = userEvent.setup();
    render(<Escenario />);

    await persona.click(siguiente());
    deslizarHasta(120);
    await persona.click(siguiente());

    expect(deslizar).toHaveBeenLastCalledWith({ left: 652 });
    expect(marcaActual()).toBe(2);

    asentarEn(652);
    expect(aviso()).toHaveTextContent("Redes y Wi‑Fi, 3 de 6");
  });

  it("un «scrollend» atrasado, cuando la tira aún no arranca hacia la tarjeta pedida, no se toma como llegada", async () => {
    conPantalla(true);
    const persona = userEvent.setup();
    render(<Escenario />);

    await persona.click(siguiente());
    fireEvent(laTira(), new Event("scrollend"));

    expect(aviso()).toBeEmptyDOMElement();
    expect(marcaActual()).toBe(1);

    await persona.click(siguiente());
    expect(deslizar).toHaveBeenLastCalledWith({ left: 652 });
  });

  it("en la última tarjeta ya no hay siguiente, y el foco que tenía pasa a «anterior»", async () => {
    conPantalla(true);
    const persona = userEvent.setup();
    render(<Escenario />);
    asentarEn(1304);

    await persona.click(siguiente());
    expect(deslizar).toHaveBeenLastCalledWith({ left: 1586 });
    expect(siguiente()).toHaveFocus();
    expect(siguiente()).toBeEnabled();

    asentarEn(1586);

    expect(siguiente()).toBeDisabled();
    expect(anterior()).toHaveFocus();
    expect(aviso()).toHaveTextContent("Plataformas, 6 de 6");
  });

  it("de vuelta en la primera ya no hay anterior, y el foco pasa a «siguiente»", async () => {
    conPantalla(true);
    const persona = userEvent.setup();
    render(<Escenario />);
    asentarEn(326);

    await persona.click(anterior());
    expect(deslizar).toHaveBeenLastCalledWith({ left: 0 });

    asentarEn(0);

    expect(anterior()).toBeDisabled();
    expect(siguiente()).toHaveFocus();
    expect(aviso()).toHaveTextContent("Cinco servicios, 1 de 6");
  });

  it("al deslizar con el dedo la marca sigue a la tira y el aviso llega cuando se asienta; nadie la manda a otro lado", async () => {
    conPantalla(true);
    render(<Escenario />);

    deslizarHasta(700);

    await waitFor(() => expect(marcaActual()).toBe(2));
    expect(aviso()).toBeEmptyDOMElement();

    asentarEn(652);

    expect(aviso()).toHaveTextContent("Redes y Wi‑Fi, 3 de 6");
    expect(deslizar).not.toHaveBeenCalled();
  });

  it("si alguien toma la tira a medio camino de un botón, la marca vuelve a seguir al dedo", async () => {
    conPantalla(true);
    const persona = userEvent.setup();
    render(<Escenario />);
    await persona.click(siguiente());

    fireEvent.pointerDown(laTira());
    deslizarHasta(1000);

    await waitFor(() => expect(marcaActual()).toBe(3));
  });

  it("con el teclado, la tarjeta que recibe el foco pasa al frente; la que ya está al frente no se mueve", () => {
    conPantalla(true);
    render(<Escenario />);

    act(() => screen.getByRole("link", { name: "Ver Cinco servicios" }).focus());
    expect(deslizar).not.toHaveBeenCalled();

    act(() => screen.getByRole("link", { name: "Ver Infraestructura" }).focus());
    expect(deslizar).toHaveBeenCalledTimes(1);
    expect(deslizar).toHaveBeenLastCalledWith({ left: 978 });
    expect(marcaActual()).toBe(3);
  });

  it("mientras la tira se desliza es un carrusel con diapositivas numeradas; al dejar de serlo, todo vuelve a su nombre", () => {
    conPantalla(true);
    render(<Escenario />);
    const tira = laTira();
    const segunda = tira.children[1];

    expect(tira).toHaveAttribute("role", "group");
    expect(tira).toHaveAttribute("aria-roledescription", "carrusel");
    expect(tira).toHaveAttribute("aria-label", "Servicios");
    expect(segunda).toHaveAttribute("role", "group");
    expect(segunda).toHaveAttribute("aria-roledescription", "diapositiva");
    expect(segunda).toHaveAttribute("aria-label", "2 de 6");
    expect(segunda).not.toHaveAttribute("aria-labelledby");

    girar(false);

    expect(screen.queryByRole("button")).toBeNull();
    for (const atributo of ["role", "aria-roledescription", "aria-label"]) {
      expect(tira).not.toHaveAttribute(atributo);
      expect(segunda).not.toHaveAttribute(atributo);
    }
    expect(segunda).toHaveAttribute("aria-labelledby", "titulo-1");

    // Y ya no escucha a la tira.
    asentarEn(326);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("al girar a la disposición apilada aparecen los botones, puestos en la tarjeta donde ya iba la tira", () => {
    conPantalla(false);
    render(<Escenario />);
    laTira().scrollLeft = 978;

    girar(true);

    expect(anterior()).toBeEnabled();
    expect(siguiente()).toBeEnabled();
    expect(marcaActual()).toBe(3);
    expect(aviso()).toBeEmptyDOMElement();
  });

  it("donde el navegador no conoce «scrollend», se da por asentada cuando la tira deja de moverse", async () => {
    const reponer = sinScrollend();
    try {
      conPantalla(true);
      render(<Escenario />);

      deslizarHasta(200);
      deslizarHasta(326);
      expect(aviso()).toBeEmptyDOMElement();

      await waitFor(() => expect(aviso()).toHaveTextContent("Videovigilancia, 2 de 6"));
      expect(anterior()).toBeEnabled();
    } finally {
      reponer();
    }
  });
});
