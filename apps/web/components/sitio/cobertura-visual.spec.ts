import { describe, expect, it } from "vitest";
import { GEO_SERVICE_SLUGS } from "@/lib/seo/geo-cities";
import { CIERRE_POR_OMISION, FOTO_PREGUNTAS, arteCobertura, cierreCobertura, mosaicoCobertura, portadaCobertura, tarjetaCobertura } from "./cobertura-visual";
import { foto } from "./fotos";
import { visualServicio } from "./visuales";
import medidas from "./fotos-medidas.json";

/** Todas las fotos que pinta la página de un servicio en una ciudad, en el orden en que salen. */
function fotosDeLaPagina(slug: string): string[] {
  const otros = GEO_SERVICE_SLUGS.filter((s) => s !== slug).map((s) => tarjetaCobertura(s).nombre);
  return [portadaCobertura(slug).nombre, arteCobertura(slug).nombre, ...mosaicoCobertura(slug).map((f) => f.nombre), FOTO_PREGUNTAS.nombre, ...otros, cierreCobertura(slug)];
}

/** El archivo más ancho que el navegador puede pedir de esa foto (el mayor de su `srcset`). */
function mayorVariante(nombre: string): number {
  const anchos = [...(foto(nombre).srcSet ?? "").matchAll(/ (\d+)w/g)].map((m) => Number(m[1]));
  return Math.max(0, ...anchos);
}

/** Ancho al que se pinta la foto cuando llena un recuadro de `w` × `h` recortada (`object-fit: cover`). */
function anchoPintado(nombre: string, w: number, h: number): number {
  const [fw, fh] = (medidas as Record<string, number[]>)[nombre];
  return fw * Math.max(w / fw, h / fh);
}

/** En pantallas retina la foto necesita el doble de lo que mide en pantalla; el capataz tolera hasta un 10 % menos. */
const alcanza = (nombre: string, w: number, h: number) => mayorVariante(nombre) >= anchoPintado(nombre, w, h) * 1.8;

describe("fotos de «un servicio en una ciudad»", () => {
  it.each([...GEO_SERVICE_SLUGS])("%s: ninguna foto sale dos veces en la misma página", (slug) => {
    const fotos = fotosDeLaPagina(slug);
    const repetidas = fotos.filter((f, n) => fotos.indexOf(f) !== n);
    expect(repetidas).toEqual([]);
  });

  it.each([...GEO_SERVICE_SLUGS])("%s: cinco fotos de trabajo y todas existen en el catálogo de medidas", (slug) => {
    expect(mosaicoCobertura(slug)).toHaveLength(5);
    for (const f of fotosDeLaPagina(slug)) expect(Object.keys(medidas)).toContain(f);
  });

  // Medidas del recuadro más grande en que sale cada una: el mosaico abre a 754 × 566 en tablet y a 584 × 547 en
  // escritorio, y sus fotos chicas llegan a 371 × 278 en tablet (trabajo-real.module.css); el marco de «Qué incluye»
  // llega a 588 × 441 (paginas.module.css).
  it.each([...GEO_SERVICE_SLUGS])("%s: ni las fotos del mosaico ni la de «Qué incluye» se ven suaves en retina", (slug) => {
    const [grande, ...chicas] = mosaicoCobertura(slug).map((f) => f.nombre);
    expect(alcanza(grande, 754, 566), `${grande} en tablet`).toBe(true);
    expect(alcanza(grande, 584, 547), `${grande} en escritorio`).toBe(true);
    for (const chica of chicas) expect(alcanza(chica, 371, 278), `${chica} en un recuadro chico`).toBe(true);
    const arte = arteCobertura(slug).nombre;
    expect(alcanza(arte, 588, 441), `${arte} en «Qué incluye»`).toBe(true);
  });

  it("nunca lleva escenas generadas ni renders: solo trabajo real", () => {
    for (const slug of GEO_SERVICE_SLUGS) for (const f of fotosDeLaPagina(slug)) expect(f).not.toMatch(/^(escena|render)-/);
  });

  it("un servicio sin selección propia cae en la foto y el mosaico de su línea", () => {
    expect(portadaCobertura("erp-industrial").nombre).toBe(visualServicio("erp-industrial").foto);
    expect(arteCobertura("erp-industrial").nombre).toBe(visualServicio("erp-industrial").foto);
    expect(mosaicoCobertura("erp-industrial")).toHaveLength(5);
    expect(cierreCobertura("erp-industrial")).toBe(CIERRE_POR_OMISION);
  });
});
