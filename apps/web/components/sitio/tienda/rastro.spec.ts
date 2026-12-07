import { describe, expect, it } from "vitest";
import { borrarRastro } from "./rastro";

/** Las piezas del documento que la escena recibe, como las pinta el servidor. */
function montaje() {
  const crear = (etiqueta: string, texto: string, atributos: Record<string, string> = {}) => {
    const el = document.createElement(etiqueta);
    el.textContent = texto;
    for (const [nombre, valor] of Object.entries(atributos)) el.setAttribute(nombre, valor);
    return el;
  };
  return {
    cajas: [crear("div", "Todo conectado."), crear("div", "Cinco servicios.")],
    piezas: [crear("a", "Videovigilancia", { href: "#paso-cctv", style: "--c: #35c9f5" }), crear("a", "Redes y Wi‑Fi", { href: "#paso-redes", style: "--c: #2dd4a7" })],
    notas: { cam1: crear("div", "CAM 01 · Acceso", { style: "--c: var(--senal-cian)" }), rack: crear("div", "Rack principal") },
    tablero: crear("div", "Centro de monitoreo"),
    velo: crear("div", ""),
  };
}

/**
 * La escena 3D mueve y desvanece piezas que el servidor pintó. Si se apaga con la página abierta (el equipo no pudo
 * con ella, se perdió el contexto 3D o la ventana quedó muy baja), la página vuelve a su disposición normal con esas
 * mismas piezas: tienen que quedar como estaban.
 */
describe("lo que la escena deja en el documento", () => {
  it("al apagarse, el texto de la portada vuelve a verse y a poder tocarse aunque la escena lo hubiera apagado", () => {
    const m = montaje();
    // Apilado y con la tira a la vista, la escena apaga el texto de la portada para que no pase sobre el emblema, y
    // apagado lo deja inerte: ni se toca, ni se enfoca, ni lo anuncia un lector.
    m.cajas[0].style.opacity = "0";
    m.cajas[0].setAttribute("inert", "");

    borrarRastro(m);

    expect(m.cajas[0].style.opacity).toBe("");
    expect(m.cajas[0]).not.toHaveAttribute("inert");
  });

  it("ninguna pieza del emblema se queda encendida", () => {
    const m = montaje();
    m.piezas[1].setAttribute("data-activa", "");

    borrarRastro(m);

    expect(m.piezas.filter((p) => p.hasAttribute("data-activa"))).toEqual([]);
  });

  it("los rótulos, el tablero y el velo sueltan lo que la escena les puso", () => {
    const m = montaje();
    m.notas.cam1.style.opacity = "0.84";
    m.notas.cam1.style.transform = "translate(120.5px,300.0px)";
    m.notas.rack.style.opacity = "0";
    m.notas.rack.style.setProperty("--corre", "19px");
    m.tablero.style.opacity = "1";
    m.tablero.style.transform = "translateY(0.0px)";
    m.velo.style.setProperty("--cima", "355px");
    m.velo.style.setProperty("--der", "0px");

    borrarRastro(m);

    for (const el of [m.notas.cam1, m.notas.rack, m.tablero]) {
      expect(el.style.opacity).toBe("");
      expect(el.style.transform).toBe("");
    }
    expect(m.notas.rack.style.getPropertyValue("--corre")).toBe("");
    expect(m.velo.style.getPropertyValue("--cima")).toBe("");
    expect(m.velo.style.getPropertyValue("--der")).toBe("");
  });

  it("ningún rótulo se queda con el lado que la escena le eligió", () => {
    const m = montaje();
    m.notas.rack.setAttribute("data-izq", "");

    borrarRastro(m);

    expect(Object.values(m.notas).filter((n) => n.hasAttribute("data-izq"))).toEqual([]);
  });

  it("no toca lo que el servidor puso: el color de cada pieza y de cada rótulo", () => {
    const m = montaje();
    m.piezas[0].setAttribute("data-activa", "");
    m.notas.cam1.style.opacity = "1";

    borrarRastro(m);

    expect(m.piezas.map((p) => p.style.getPropertyValue("--c"))).toEqual(["#35c9f5", "#2dd4a7"]);
    expect(m.notas.cam1.style.getPropertyValue("--c")).toBe("var(--senal-cian)");
    expect(m.piezas[0]).toHaveAttribute("href", "#paso-cctv");
  });

  it("sin tablero también limpia lo demás", () => {
    const m = { ...montaje(), tablero: null };
    m.cajas[0].setAttribute("inert", "");

    expect(() => borrarRastro(m)).not.toThrow();
    expect(m.cajas[0]).not.toHaveAttribute("inert");
  });
});
