import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_THEME_KEY } from "@/components/PublicThemeToggle";
import { SENALES } from "../senales";
import { GUION_TIENDA, LLAVE_TEMA, SERVICIOS_TIENDA, abreDeNoche, puedeCon3d } from "./servicios";

const html = document.documentElement;

/** Corre el script en línea como lo haría el navegador al leer el documento y dice si dejó la marca del 3D. */
function correrGuion(): boolean {
  html.removeAttribute("data-tienda");
  new Function(GUION_TIENDA)();
  return html.getAttribute("data-tienda") === "3d";
}

const conConexion = (conexion: unknown) => Object.defineProperty(navigator, "connection", { value: conexion, configurable: true });

/**
 * Quién ve la escena 3D. La regla existe dos veces a propósito: el script en línea decide antes del primer pintado
 * (para que la página no brinque de una disposición a otra) y `puedeCon3d` decide cuando se llega a la portada con
 * el menú, donde el script no corre. Las dos tienen que decir lo mismo en cada caso.
 */
describe("regla de la escena 3D", () => {
  beforeEach(() => {
    vi.stubGlobal("WebGL2RenderingContext", class {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "connection");
    Reflect.deleteProperty(window, "__nxTienda3d");
    html.removeAttribute("data-tienda");
    html.removeAttribute("data-tira");
    window.history.replaceState(null, "", "/");
  });

  const CASOS: { caso: string; preparar: () => void; hay3d: boolean }[] = [
    { caso: "un navegador con WebGL 2", preparar: () => {}, hay3d: true },
    { caso: "un navegador sin WebGL 2", preparar: () => vi.unstubAllGlobals(), hay3d: false },
    {
      caso: "quien pidió reducir el movimiento",
      preparar: () => vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: q.includes("reduce"), media: q }) as MediaQueryList),
      hay3d: false,
    },
    {
      // La escena necesita alto para el lienzo y el texto: en un teléfono acostado no caben, y se queda la página normal.
      caso: "una ventana muy baja, como un teléfono acostado",
      preparar: () => vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: q === "(max-height: 539px)", media: q }) as MediaQueryList),
      hay3d: false,
    },
    { caso: "quien pidió ahorrar datos", preparar: () => conConexion({ saveData: true }), hay3d: false },
    { caso: "una conexión que no pide ahorrar", preparar: () => conConexion({ saveData: false }), hay3d: true },
    { caso: "la dirección con ?sin3d", preparar: () => window.history.replaceState(null, "", "/?sin3d"), hay3d: false },
    { caso: "la dirección con ?origen=correo&sin3d=1", preparar: () => window.history.replaceState(null, "", "/?origen=correo&sin3d=1"), hay3d: false },
    { caso: "otro parámetro que solo se le parece", preparar: () => window.history.replaceState(null, "", "/?sin3dx=1"), hay3d: true },
  ];

  it.each(CASOS)("$caso: el script en línea y el componente deciden lo mismo", ({ preparar, hay3d }) => {
    preparar();

    expect(puedeCon3d()).toBe(hay3d);
    expect(correrGuion()).toBe(hay3d);
  });

  it("el script avisa que ya decidió, para que el componente no decida otra vez encima", () => {
    correrGuion();

    expect((window as unknown as { __nxTienda3d?: number }).__nxTienda3d).toBe(1);
  });

  it("con o sin 3D, el script marca que la tira tendrá su paginador: el teléfono le aparta el lugar antes del primer pintado", () => {
    expect(correrGuion()).toBe(true);
    expect(html).toHaveAttribute("data-tira", "viva");

    html.removeAttribute("data-tira");
    vi.unstubAllGlobals();
    expect(correrGuion()).toBe(false);
    expect(html).toHaveAttribute("data-tira", "viva");
  });
});

/**
 * La portada nueva es un escenario de noche y la página que le sigue va en el mismo tono: quien no ha elegido tema la
 * ve de noche de arriba abajo. Quien ya eligió con el botón de la barra conserva lo suyo. Igual que la regla del 3D,
 * existe dos veces: el script en línea (antes del primer pintado) y `abreDeNoche` (al llegar con el menú).
 */
describe("la portada nueva abre de noche", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(PUBLIC_THEME_KEY);
    html.removeAttribute("data-public-theme");
    html.removeAttribute("data-tienda");
    html.removeAttribute("data-tira");
    Reflect.deleteProperty(window, "__nxNoche");
    Reflect.deleteProperty(window, "__nxTienda3d");
  });

  /** Corre el script con el tema que ya dejó puesto el guion del sitio y dice con cuál se queda la página. */
  function temaTrasElGuion(yaPuesto: "light" | "dark"): string | null {
    html.setAttribute("data-public-theme", yaPuesto);
    new Function(GUION_TIENDA)();
    return html.getAttribute("data-public-theme");
  }
  const forzada = () => (window as unknown as { __nxNoche?: number }).__nxNoche === 1;

  it("usa la misma llave que el botón de tema del sitio", () => {
    expect(LLAVE_TEMA).toBe(PUBLIC_THEME_KEY);
  });

  it("a quien no ha elegido tema le pone la noche y lo deja anotado, para devolver el claro al salir", () => {
    expect(abreDeNoche()).toBe(true);
    expect(temaTrasElGuion("light")).toBe("dark");
    expect(forzada()).toBe(true);
  });

  it("quien eligió el tema claro lo conserva", () => {
    localStorage.setItem(PUBLIC_THEME_KEY, "light");

    expect(abreDeNoche()).toBe(false);
    expect(temaTrasElGuion("light")).toBe("light");
    expect(forzada()).toBe(false);
  });

  it("quien eligió el tema oscuro ya viene de noche: no hay nada que forzar ni que devolver", () => {
    localStorage.setItem(PUBLIC_THEME_KEY, "dark");

    expect(abreDeNoche()).toBe(false);
    expect(temaTrasElGuion("dark")).toBe("dark");
    expect(forzada()).toBe(false);
  });

  it("con el almacenamiento bloqueado no se sabe qué eligió la persona: se deja el tema como está", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("almacenamiento bloqueado");
    });

    expect(abreDeNoche()).toBe(false);
    expect(temaTrasElGuion("light")).toBe("light");
    expect(forzada()).toBe(false);
  });
});

describe("lo que la portada dice de cada servicio", () => {
  it("son los cinco servicios del sitio, en su orden, cada uno con su línea y el texto de su liga", () => {
    expect(SERVICIOS_TIENDA.map((sv) => sv.id)).toEqual(SENALES.map((sn) => sn.id));
    for (const sv of SERVICIOS_TIENDA) {
      expect(sv.texto.length).toBeGreaterThan(20);
      expect(sv.enlace).toMatch(/^Ver /);
    }
  });
});
