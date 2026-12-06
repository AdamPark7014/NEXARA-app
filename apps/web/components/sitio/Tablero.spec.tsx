import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Tablero from "./Tablero";

/**
 * El tablero de la portada es una demostración con fotos fijas. Decía «En vivo» y dibujaba una detección
 * de «Persona» sobre una foto, y eso le resta confianza a todo lo demás (diagnóstico del 06-12-2026).
 */
describe("el tablero de la portada es un ejemplo y lo dice", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("se presenta como ejemplo, también para quien lo escucha, y no como transmisión en vivo", () => {
    render(<Tablero />);

    const tablero = screen.getByRole("group", { name: /^Ejemplo del centro de monitoreo/ });
    const rotulo = within(tablero).getByText("Ejemplo");

    expect(rotulo.closest('[aria-hidden="true"]')).toBeNull();
    expect(within(tablero).queryByText(/en vivo/i)).toBeNull();
  });

  it("ninguna cámara marca una detección que no ocurrió", () => {
    render(<Tablero />);

    expect(screen.queryByText("Persona")).toBeNull();
  });

  it("las cuatro cámaras marcan la misma hora", () => {
    // 12:30:05 en la Ciudad de México.
    vi.useFakeTimers().setSystemTime(new Date("2026-12-06T18:30:05.000Z"));

    render(<Tablero />);

    const horas = screen.getAllByText(/^\d{2}:\d{2}:\d{2}$/).map((n) => n.textContent);
    expect(horas).toEqual(["12:30:05", "12:30:05", "12:30:05", "12:30:05"]);
  });
});

/**
 * La misma regla en el resto del sitio: un rótulo «En vivo» encima de una ilustración (el tablero, el render de
 * videovigilancia de Servicios) promete una transmisión que no existe. Solo se revisa el rótulo suelto, el texto
 * que termina en «En vivo»; una frase que describa el servicio («ver tus cámaras en vivo») no cuenta.
 */
describe("ninguna ilustración del sitio se anuncia «En vivo»", () => {
  it("ningún rótulo del sitio termina en «En vivo»", () => {
    const ROTULO = /(?:>|·)\s*En vivo\s*</;

    expect(
      fuentesDelSitio()
        .filter((f) => ROTULO.test(sinComentarios(f.texto)))
        .map((f) => f.ruta),
    ).toEqual([]);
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

function sinComentarios(texto: string): string {
  return texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}
