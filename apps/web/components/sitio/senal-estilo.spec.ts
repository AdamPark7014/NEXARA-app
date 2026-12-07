import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * «Señal», el estilo de interacción del sitio (aprobado por el dueño el 7 de diciembre de 2026 sobre un prototipo
 * filmado): todo lo que tocas se enlaza y se fija. Cómo se ve se revisa en el navegador; aquí queda lo que no debe
 * perderse sin que nadie lo note al editar las hojas: que nada dependa del cursor, que el movimiento sea opcional,
 * que el anillo de foco siga completo y que los colores se distingan de su fondo.
 */

type Regla = { selector: string; cuerpo: string; medios: string[] };

/** Las reglas de una hoja con las condiciones (`@media`, `@supports`) dentro de las que viven. */
function reglas(archivo: string): Regla[] {
  const hoja = readFileSync(join(__dirname, archivo), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const salida: Regla[] = [];
  const leer = (texto: string, medios: string[]) => {
    let i = 0;
    while (i < texto.length) {
      const abre = texto.indexOf("{", i);
      if (abre < 0) return;
      let nivel = 1;
      let j = abre + 1;
      for (; j < texto.length && nivel > 0; j++) nivel += texto[j] === "{" ? 1 : texto[j] === "}" ? -1 : 0;
      const cabeza = texto.slice(i, abre).replace(/\s+/g, " ").trim();
      const cuerpo = texto.slice(abre + 1, j - 1);
      if (/^@(media|supports|container)\b/.test(cabeza)) leer(cuerpo, [...medios, cabeza]);
      else salida.push({ selector: cabeza, cuerpo, medios });
      i = j;
    }
  };
  leer(hoja, []);
  return salida;
}

const SITIO = reglas("sitio.module.css");
const DOCUMENTO = reglas("sitio-documento.css");
const MIRA = reglas("mira.module.css");

/** El valor de una declaración dentro de un cuerpo de regla. */
const valor = (cuerpo: string, propiedad: string) =>
  new RegExp(`(?:^|[;{\\s])${propiedad.replace(/[-]/g, "\\-")}:\\s*([^;]+);`).exec(cuerpo)?.[1].replace(/\s+/g, " ").trim();
const dentroDe = (r: Regla, condicion: RegExp) => r.medios.some((m) => condicion.test(m));
const CON_CURSOR = /\(hover:\s*hover\)/;
const CON_MOVIMIENTO = /\(prefers-reduced-motion:\s*no-preference\)/;

/** Las reglas que dibujan «Señal»: el trazo de botones y tarjetas y el subrayado con nodo de las ligas. */
const esDeSenal = (r: Regla) =>
  /::(before|after)/.test(r.selector) && /\.boton\b|\[data-trazo\]|\[data-nodo\]|\.enlace\b|\[data-luz\]/.test(r.selector);
const DE_SENAL = [...SITIO, ...DOCUMENTO].filter(esDeSenal);

/** Contraste WCAG entre dos colores `#rrggbb`. */
function contraste(a: string, b: string): number {
  const luz = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [clara, oscura] = [luz(a), luz(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (oscura + 0.05);
}

/** Los tokens de las tres zonas del sitio: tema claro, tema oscuro y la noche (hero, cierre y pie). */
const ZONAS = {
  claro: SITIO.find((r) => r.selector === ".sitio" && /--bg:/.test(r.cuerpo))!,
  oscuro: SITIO.find((r) => r.selector === ':global(html[data-public-theme="dark"]) .sitio')!,
  noche: SITIO.find((r) => r.selector.startsWith(".sitio .noche,") && /--bg:/.test(r.cuerpo))!,
};

describe("«Señal»: el trazo de los botones", () => {
  it("el ángulo que recorre el trazo está registrado, para que el navegador pueda animarlo", () => {
    const registro = DOCUMENTO.find((r) => r.selector === "@property --trazo-giro");

    expect(registro, "falta @property --trazo-giro").toBeTruthy();
    expect(valor(registro!.cuerpo, "syntax")).toBe('"<angle>"');
    expect(valor(registro!.cuerpo, "inherits")).toBe("false");
    expect(valor(registro!.cuerpo, "initial-value")).toBe("0deg");
  });

  it("todo botón, y lo que lleva `data-trazo`, dibuja un anillo que parte de donde entró el cursor", () => {
    const anillo = SITIO.find((r) => /\.boton\b/.test(r.selector) && /\[data-trazo\]/.test(r.selector) && /::after$/.test(r.selector) && !/:hover|:active/.test(r.selector));

    expect(anillo, "falta la regla del anillo").toBeTruthy();
    expect(valor(anillo!.cuerpo, "background")).toMatch(/conic-gradient\(\s*from calc\(var\(--trazo-desde\) - var\(--trazo-giro\)\)/);
    expect(valor(anillo!.cuerpo, "opacity")).toBe("0");
    expect(valor(anillo!.cuerpo, "pointer-events")).toBe("none");
  });

  it("el botón principal ya no lleva el brillo de plantilla ni recorta lo que sale de él", () => {
    expect(SITIO.filter((r) => /\.botonPrimario[^,]*::before/.test(r.selector))).toEqual([]);
    expect(SITIO.filter((r) => /\.boton(Primario)?$/.test(r.selector) && /overflow:\s*hidden/.test(r.cuerpo))).toEqual([]);
  });

  it("presionar se distingue de pasar por encima: el anillo toma el color de «fijado» y el botón baja", () => {
    const presionado = SITIO.find((r) => /\.boton\b/.test(r.selector) && /:active/.test(r.selector) && /\[data-toque\]/.test(r.selector) && /::after$/.test(r.selector));
    const boton = SITIO.find((r) => /\.boton\b/.test(r.selector) && /:active/.test(r.selector) && /\[data-toque\]/.test(r.selector) && !/::/.test(r.selector));

    expect(presionado?.cuerpo).toMatch(/var\(--fijado\)/);
    expect(valor(boton?.cuerpo ?? "", "transform")).toMatch(/translateY\(1px\)/);
  });
});

describe("«Señal»: el subrayado con nodo de las ligas", () => {
  const trazo = () => SITIO.find((r) => /\[data-nodo\]\)?::after$/.test(r.selector) && !/::before|:hover|:focus|\[data-toque\]/.test(r.selector));

  it("es un trazo debajo del texto que crece desde el lado por donde entró el cursor", () => {
    expect(trazo(), "falta la regla del trazo").toBeTruthy();
    expect(valor(trazo()!.cuerpo, "transform")).toBe("scaleX(0)");
    expect(valor(trazo()!.cuerpo, "transform-origin")).toMatch(/var\(--nodo-dir, 1\)/);
  });

  it("no es un fondo de la liga: un color bajo las letras contaría como su fondo al medir el contraste", () => {
    const enLaLiga = SITIO.filter((r) => /\[data-nodo\]/.test(r.selector) && !/::/.test(r.selector) && /background/.test(r.cuerpo));

    expect(enLaLiga).toEqual([]);
  });

  it("también se ve con el teclado, con el dedo y en la página en la que estás", () => {
    const visible = SITIO.find((r) => /\[data-nodo\]/.test(r.selector) && /::after/.test(r.selector) && /scaleX\(1\)/.test(r.cuerpo) && !dentroDe(r, CON_CURSOR));

    expect(visible, "falta la regla que lo muestra sin cursor").toBeTruthy();
    for (const estado of [":focus-visible", "[data-toque]", '[aria-current="page"]', '[aria-expanded="true"]']) {
      expect(visible!.selector).toContain(estado);
    }
  });
});

describe("«Señal»: el puerto y el trazo de las tarjetas", () => {
  const borde = () => DOCUMENTO.find((r) => r.selector === "[data-sitio] [data-luz]::after");

  it("la tarjeta con `data-luz` dibuja su trazo por el borde, desde donde entró el cursor, y enciende su puerto", () => {
    expect(valor(borde()!.cuerpo, "background")).toMatch(/conic-gradient\(\s*from calc\(var\(--trazo-desde\) - var\(--trazo-giro\)\)/);
    // El puerto es una pestaña de 30 × 4 en la orilla de arriba, junto a la esquina.
    expect(valor(borde()!.cuerpo, "background")).toMatch(/24px 0 \/ 30px 4px no-repeat/);
    expect(valor(borde()!.cuerpo, "mask")).toMatch(/24px 0 \/ 30px 4px no-repeat/);
  });

  it("ya no sigue al cursor por el borde: lo reemplaza el trazo", () => {
    expect(DOCUMENTO.filter((r) => /var\(--m[xy]/.test(r.cuerpo))).toEqual([]);
  });

  it("se enciende también con el teclado, al tocarla y cuando va a media pantalla en el teléfono", () => {
    const encendida = DOCUMENTO.find((r) => /\[data-luz\]/.test(r.selector) && /::after$/.test(r.selector) && /opacity:\s*1/.test(r.cuerpo) && !dentroDe(r, CON_CURSOR));

    expect(encendida, "falta la regla que la enciende sin cursor").toBeTruthy();
    for (const estado of [":focus-within", "[data-encendida]", "[data-toque]"]) expect(encendida!.selector).toContain(estado);
  });
});

describe("«Señal»: nada depende del cursor ni obliga a ver movimiento", () => {
  it("hay reglas de «Señal» que revisar", () => {
    expect(DE_SENAL.length).toBeGreaterThan(10);
  });

  it("«pasar por encima» solo existe donde hay cursor: en pantalla táctil se quedaría pegado después de tocar", () => {
    const sueltas = DE_SENAL.filter((r) => /:hover/.test(r.selector) && !dentroDe(r, CON_CURSOR)).map((r) => r.selector);

    expect(sueltas).toEqual([]);
  });

  it("lo que viaja (el trazo, el subrayado y su nodo) solo se anima para quien no pidió reducir el movimiento", () => {
    const conViaje = DE_SENAL.filter((r) => /animation:/.test(r.cuerpo) || /transition:[^;]*(--trazo-giro|transform|translate|scale)/.test(r.cuerpo));

    expect(conViaje.length).toBeGreaterThan(2);
    expect(conViaje.filter((r) => !dentroDe(r, CON_MOVIMIENTO)).map((r) => r.selector)).toEqual([]);
  });

  it("sin movimiento quedan los estados finales: aparecer y apagarse sigue siendo un fundido", () => {
    const fundidos = DE_SENAL.filter((r) => /transition:/.test(r.cuerpo) && !dentroDe(r, CON_MOVIMIENTO));

    expect(fundidos.length).toBeGreaterThan(1);
    for (const r of fundidos) expect(valor(r.cuerpo, "transition"), r.selector).toMatch(/^opacity [\d.]+s linear$/);
  });
});

describe("«Señal»: el foco y los colores", () => {
  it("el anillo de foco del sitio sigue completo: la mira se suma, no lo reemplaza", () => {
    const foco = SITIO.find((r) => r.selector === ".sitio :focus-visible");

    expect(valor(foco!.cuerpo, "outline")).toBe("2px solid var(--accent)");
    expect(valor(foco!.cuerpo, "outline-offset")).toBe("3px");
    expect(DE_SENAL.filter((r) => /outline/.test(r.cuerpo))).toEqual([]);
    expect(MIRA.filter((r) => /outline/.test(r.cuerpo))).toEqual([]);
  });

  it.each(Object.entries(ZONAS))("en la zona «%s», «fijado» y el color del trazo se distinguen de sus fondos (3:1)", (_zona, tokens) => {
    const token = (nombre: string) => valor(tokens.cuerpo, nombre)!;

    expect(token("--fijado")).toMatch(/^#[0-9a-f]{6}$/);
    for (const fondo of ["--bg", "--bg-alt", "--tile", "--card"]) {
      expect(contraste(token("--fijado"), token(fondo)), `--fijado sobre ${fondo}`).toBeGreaterThanOrEqual(3);
      expect(contraste(token("--accent"), token(fondo)), `--accent sobre ${fondo}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("«Señal»: la mira", () => {
  it("es una capa fija que no recibe el cursor", () => {
    const base = MIRA.find((r) => r.selector === ".mira");

    expect(valor(base!.cuerpo, "position")).toBe("fixed");
    expect(valor(base!.cuerpo, "pointer-events")).toBe("none");
  });

  it("solo se mueve con propiedades que no repintan la página", () => {
    const transiciones = MIRA.flatMap((r) => (valor(r.cuerpo, "transition") ?? "").split(",").map((t) => t.trim().split(" ")[0])).filter(Boolean);

    expect(transiciones.length).toBeGreaterThan(2);
    expect(transiciones.filter((propiedad) => !["transform", "translate", "scale", "opacity", "border-color", "none"].includes(propiedad))).toEqual([]);
  });

  it("su viaje y su cierre son movimiento: sin él aparece ya en su lugar", () => {
    const conViaje = MIRA.filter((r) => !r.selector.startsWith("@") && (/animation:/.test(r.cuerpo) || /transition:[^;]*(transform|translate|scale)/.test(r.cuerpo)));

    expect(conViaje.length).toBeGreaterThan(1);
    expect(conViaje.filter((r) => !dentroDe(r, CON_MOVIMIENTO)).map((r) => r.selector)).toEqual([]);
  });

  it("el sitio la monta una sola vez, para todas sus páginas", () => {
    const marco = readFileSync(join(__dirname, "..", "..", "app", "(sitio)", "layout.tsx"), "utf8");

    expect(marco).toMatch(/import Mira from "@\/components\/sitio\/Mira";/);
    expect(marco.match(/<Mira \/>/g)).toHaveLength(1);
  });
});
