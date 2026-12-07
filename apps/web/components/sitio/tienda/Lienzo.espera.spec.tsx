import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENTRADA_LISTA, ESPERA_ESCENA, TOPE_ESCENA } from "../entrada";
import { cargarEscena } from "./cargar";
import Lienzo from "./Lienzo";

// Cada prueba decide cuándo llega el archivo de la escena (trae three.js), o que no llegue. Se cambia la carga y no
// el módulo de la escena: con dos cargas esperando a la vez, vitest le entrega a la segunda el módulo de verdad.
vi.mock("./cargar", () => ({ cargarEscena: vi.fn() }));
const carga = vi.mocked(cargarEscena);

type Modulo = Awaited<ReturnType<typeof cargarEscena>>;
/** Una carga que se queda colgada hasta que la prueba la suelta. */
function colgada() {
  let llegar: (modulo: Modulo) => void = () => {};
  const promesa = new Promise<Modulo>((resolver) => {
    llegar = resolver;
  });
  return { promesa, llegar: (crearEscena: () => unknown) => llegar({ crearEscena } as unknown as Modulo) };
}

/** El documento que la portada le da al lienzo: la tira, las cajas de texto y las cinco piezas. */
function Escenario() {
  return (
    <section data-testid="escenario">
      <Lienzo />
      <div data-tienda-caja="" />
      <div data-tienda-tira="">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i}>
            <div data-tienda-caja="" />
          </div>
        ))}
        {Array.from({ length: 5 }, (_, i) => (
          <a key={i} href="#paso" data-tienda-pieza="">
            Pieza {i + 1}
          </a>
        ))}
      </div>
    </section>
  );
}

const html = document.documentElement;
const pasar = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

/**
 * Mientras la escena no llega, la portada tiene la disposición del recorrido 3D y el lugar del emblema vacío. Si la
 * red se cuelga, eso no puede durar toda la visita: pasado un tope vuelve a la disposición normal, con el emblema en
 * vectores, que ya viene en la página.
 */
describe("lienzo de la portada cuando la escena no termina de llegar", () => {
  const lista = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebGL2RenderingContext", class {});
    carga.mockReset();
    lista.mockReset();
    window.addEventListener(ENTRADA_LISTA, lista);
  });

  afterEach(() => {
    window.removeEventListener(ENTRADA_LISTA, lista);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const marca of ["data-tienda", "data-intro", "data-pausa", "data-public-theme"]) html.removeAttribute(marca);
    for (const llave of ["__nxTienda3d", "__nxGuion", "__nxEscena", "__nxNoche"]) Reflect.deleteProperty(window, llave);
    sessionStorage.clear();
  });

  it("deja de esperarla antes de que salga el aviso de cookies, para que el aviso encuentre la página ya acomodada", () => {
    expect(ESPERA_ESCENA).toBeLessThan(TOPE_ESCENA);
    // Con datos lentos el archivo tarda varios segundos en bajar: el tope no puede cortar a quien sí le va a llegar.
    expect(ESPERA_ESCENA).toBeGreaterThanOrEqual(6000);
  });

  it("pasado el tope vuelve a la disposición normal y avisa que ya no habrá entrada", async () => {
    carga.mockReturnValue(colgada().promesa);
    render(<Escenario />);
    expect(html).toHaveAttribute("data-tienda", "3d");

    await pasar(ESPERA_ESCENA - 1);
    expect(html).toHaveAttribute("data-tienda", "3d");
    expect(lista).not.toHaveBeenCalled();

    await pasar(1);
    expect(html).not.toHaveAttribute("data-tienda");
    expect(screen.getByTestId("escenario")).toHaveAttribute("data-paso", "0");
    expect(lista).toHaveBeenCalledTimes(1);
  });

  it("si el archivo llega después del tope ya no se monta: la página no cambia de forma a media lectura", async () => {
    const red = colgada();
    carga.mockReturnValue(red.promesa);
    render(<Escenario />);
    await pasar(ESPERA_ESCENA);
    expect(html).not.toHaveAttribute("data-tienda");

    const crearEscena = vi.fn();
    await act(async () => {
      red.llegar(crearEscena);
      await red.promesa;
    });

    expect(crearEscena).not.toHaveBeenCalled();
    expect(html).not.toHaveAttribute("data-tienda");
    expect(screen.queryByRole("button")).toBeNull();
    expect(lista).toHaveBeenCalledTimes(1);
  });

  it("si llega antes del tope, la escena se monta y el tope ya no la apaga", async () => {
    const red = colgada();
    carga.mockReturnValue(red.promesa);
    render(<Escenario />);
    await pasar(ESPERA_ESCENA - 500);

    const destruir = vi.fn();
    const crearEscena = vi.fn(() => ({ pausar: vi.fn(), repetir: vi.fn(), destruir, fijar: vi.fn(), cuadro: vi.fn(), datos: vi.fn() }));
    await act(async () => {
      red.llegar(crearEscena);
      await red.promesa;
    });
    expect(crearEscena).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();

    await pasar(ESPERA_ESCENA);
    expect(html).toHaveAttribute("data-tienda", "3d");
    expect(screen.getByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();
    expect(destruir).not.toHaveBeenCalled();
  });

  it("quien se va de la portada y regresa empieza su espera de nuevo: el reloj de la primera vez se fue con ella", async () => {
    carga.mockReturnValue(colgada().promesa);
    const primera = render(<Escenario />);
    await pasar(4000);
    primera.unmount();
    expect(lista).toHaveBeenCalledTimes(1);

    render(<Escenario />);
    expect(html).toHaveAttribute("data-tienda", "3d");
    // A los 7 s de la primera llegada: su reloj ya no existe, y el de esta apenas lleva 3.5 s.
    await pasar(3500);
    expect(html).toHaveAttribute("data-tienda", "3d");

    await pasar(ESPERA_ESCENA - 3500);
    expect(html).not.toHaveAttribute("data-tienda");
  });
});
