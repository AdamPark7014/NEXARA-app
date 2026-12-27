import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GenteEscena, PasosEscena } from "./Escenas";
import { evidenciaDe } from "./evidencia";
import TrabajoReal from "./TrabajoReal";
import { NOMBRE_LINEA } from "./visuales";

/**
 * Donde el sitio habla de trabajo real solo van fotos reales (Adam, 06-12-2026).
 *
 * Estas seis escenas de campo son generadas, con el logotipo pegado en la playera. Estuvieron en «Trabajo en
 * sitio» y en «Cuatro pasos» como si fueran obra de NEXARA, y el diagnóstico las señaló como lo que más resta
 * confianza. Se borraron el 26-12-2026 junto con `render-sala-monitoreo`; no pueden volver.
 */
const ESCENAS_GENERADAS = [
  "campo-camara-domo-nexara",
  "campo-rack-patch-nexara",
  "campo-wifi-oficina-nexara",
  "campo-tecnico-site-nexara",
  "campo-levantamiento-nexara",
  "campo-monitoreo-nexara",
];

const esGenerada = (texto: string) => ESCENAS_GENERADAS.some((nombre) => texto.includes(nombre));

/** Todas las direcciones de imagen que pinta una sección: `src` y cada variante de `srcset`. */
function imagenes(seccion: HTMLElement): string[] {
  return Array.from(seccion.querySelectorAll("img")).flatMap((img) => [
    img.getAttribute("src") ?? "",
    ...(img.getAttribute("srcset") ?? "")
      .split(",")
      .map((variante) => variante.trim().split(/\s+/)[0])
      .filter(Boolean),
  ]);
}

describe("el trabajo en sitio se enseña con fotos reales", () => {
  it("«Trabajo en sitio» no enseña ninguna escena generada", () => {
    const { container } = render(<GenteEscena />);

    expect(imagenes(container).filter(esGenerada)).toEqual([]);
  });

  it("«Cuatro pasos» no enseña ninguna escena generada", () => {
    const { container } = render(<PasosEscena />);

    expect(imagenes(container).filter(esGenerada)).toEqual([]);
  });

  it("ninguna página del sitio usa una escena de campo generada", () => {
    const culpables = fuentesDelSitio()
      .filter((f) => esGenerada(f.texto))
      .map((f) => f.ruta);

    expect(culpables).toEqual([]);
    expect(readdirSync(join(RAIZ, "public", "fotos")).filter(esGenerada)).toEqual([]);
  });

  it("«Así trabajamos» no enseña ni renders ni escenas ilustrativas, y todas sus fotos existen", () => {
    for (const linea of Object.keys(NOMBRE_LINEA) as Array<keyof typeof NOMBRE_LINEA>) {
      const fotos = evidenciaDe(linea);
      const { container, unmount } = render(<TrabajoReal fotos={fotos} />);
      const pedidas = imagenes(container);

      expect(new Set(fotos.map((f) => f.nombre)).size).toBe(5);
      expect(pedidas.filter((url) => esGenerada(url) || /\/(v\/)?(render|escena)-/.test(url))).toEqual([]);
      expect(pedidas.filter((url) => !existsSync(join(RAIZ, "public", url)))).toEqual([]);
      unmount();
    }
  });

  it("cada foto de las dos secciones existe en public/, en todos sus tamaños", () => {
    const { container } = render(
      <>
        <GenteEscena />
        <PasosEscena />
      </>,
    );
    const pedidas = imagenes(container);

    expect(pedidas.length).toBeGreaterThan(0);
    expect(pedidas.filter((url) => !existsSync(join(RAIZ, "public", url)))).toEqual([]);
  });
});

const RAIZ = join(__dirname, "..", "..");

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) && !/\.(spec|test)\.tsx?$/.test(nombre) ? [ruta] : [];
  });
}

/** El código del sitio público (sin pruebas), con su texto. */
function fuentesDelSitio(): Array<{ ruta: string; texto: string }> {
  return [join("components", "sitio"), join("app", "(sitio)")]
    .flatMap((carpeta) => archivos(join(RAIZ, carpeta)))
    .map((ruta) => ({ ruta: relative(RAIZ, ruta).replace(/\\/g, "/"), texto: readFileSync(ruta, "utf8") }));
}
