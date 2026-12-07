import { StrictMode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENTRADA_LISTA } from "../entrada";
import type { Escena, Montaje } from "./escena";
import Lienzo from "./Lienzo";

const fabrica = vi.hoisted(() => ({ crearEscena: vi.fn() }));
vi.mock("./escena", () => fabrica);

/** El documento que la portada le da al lienzo: la tira, las cajas de texto y las cinco piezas. */
function Escenario({ cajas = 7 }: { cajas?: number }) {
  return (
    <section data-testid="escenario">
      <Lienzo />
      <div data-tienda-caja="" />
      <div data-tienda-tira="">
        {Array.from({ length: cajas - 1 }, (_, i) => (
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

function escenaFalsa(): Escena {
  return { pausar: vi.fn(), repetir: vi.fn(), destruir: vi.fn(), fijar: vi.fn(), cuadro: vi.fn(), datos: vi.fn() };
}

const html = document.documentElement;
const montaje = () => fabrica.crearEscena.mock.calls[0][0] as Montaje;
const conMovimientoReducido = () =>
  vi.spyOn(window, "matchMedia").mockImplementation((consulta) => ({ matches: consulta.includes("reduce"), media: consulta }) as MediaQueryList);
const ANCHO = window.innerWidth;
/** La ventana cambia de tamaño (el teléfono gira, o solo se esconde la barra del navegador): queda baja o no, con ese ancho. */
function redimensionar({ ancho, baja }: { ancho: number; baja: boolean }) {
  vi.spyOn(window, "matchMedia").mockImplementation((consulta) => ({ matches: baja && consulta.includes("max-height"), media: consulta }) as MediaQueryList);
  window.innerWidth = ancho;
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
}

/**
 * El lienzo decide si hay escena 3D y la conecta con la página. Si no la hay, o deja de haberla, la página se queda
 * (o vuelve) a su disposición normal, que ya trae todo el contenido.
 */
describe("lienzo de la portada", () => {
  beforeEach(() => {
    fabrica.crearEscena.mockReset();
    vi.stubGlobal("WebGL2RenderingContext", class {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.innerWidth = ANCHO;
    for (const marca of ["data-tienda", "data-intro", "data-pausa", "data-public-theme"]) html.removeAttribute(marca);
    for (const llave of ["__nxTienda3d", "__nxGuion", "__nxEscena", "__nxNoche"]) Reflect.deleteProperty(window, llave);
    localStorage.removeItem("nexara:public-theme");
  });

  it("si el navegador puede, marca el documento, carga la escena y entonces ofrece repetir y pausar", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());

    render(<Escenario />);

    expect(html).toHaveAttribute("data-tienda", "3d");
    expect(screen.queryByRole("button")).toBeNull();
    expect(await screen.findByRole("button", { name: "Repetir entrada del emblema" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();

    const m = montaje();
    expect(m.escenario).toBe(screen.getByTestId("escenario"));
    expect(m.lienzo.tagName).toBe("CANVAS");
    expect(m.tira).toHaveAttribute("data-tienda-tira");
    expect(m.cajas).toHaveLength(7);
    expect(m.piezas.map((p) => p.textContent)).toEqual(["Pieza 1", "Pieza 2", "Pieza 3", "Pieza 4", "Pieza 5"]);
    expect(Object.keys(m.notas).sort()).toEqual(["ap1", "aviso", "cam1", "cam4", "rack", "sitio"]);
    expect(m.tablero).toHaveTextContent("Centro de monitoreo");
  });

  it("sin WebGL 2 no marca nada ni carga la escena", async () => {
    vi.unstubAllGlobals();

    render(<Escenario />);
    await act(async () => {});

    expect(html).not.toHaveAttribute("data-tienda");
    expect(fabrica.crearEscena).not.toHaveBeenCalled();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("a quien pidió menos movimiento se le deja la página normal", async () => {
    conMovimientoReducido();

    render(<Escenario />);
    await act(async () => {});

    expect(html).not.toHaveAttribute("data-tienda");
    expect(fabrica.crearEscena).not.toHaveBeenCalled();
  });

  it("en una ventana muy baja, como un teléfono acostado, no hay escena: se queda la página normal", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation((consulta) => ({ matches: consulta.includes("max-height"), media: consulta }) as MediaQueryList);

    render(<Escenario />);
    await act(async () => {});

    expect(html).not.toHaveAttribute("data-tienda");
    expect(fabrica.crearEscena).not.toHaveBeenCalled();
  });

  it("si el teléfono se acuesta a media visita, la escena se apaga y la página vuelve a su disposición normal", async () => {
    const escena = escenaFalsa();
    fabrica.crearEscena.mockReturnValue(escena);
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });

    redimensionar({ ancho: 844, baja: true });

    expect(html).not.toHaveAttribute("data-tienda");
    expect(escena.destruir).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("si el teléfono se endereza, la escena regresa con el emblema ya armado", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    expect(montaje().armado).toBe(false);
    redimensionar({ ancho: 844, baja: true });

    redimensionar({ ancho: 390, baja: false });

    expect(html).toHaveAttribute("data-tienda", "3d");
    expect(await screen.findByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();
    expect(fabrica.crearEscena).toHaveBeenCalledTimes(2);
    // La entrada ya se vio en esta visita: no se repite cada vez que la pantalla gira.
    expect((fabrica.crearEscena.mock.calls[1][0] as Montaje).armado).toBe(true);
  });

  it("llegar con el teléfono acostado y enderezarlo después enciende la escena", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    vi.spyOn(window, "matchMedia").mockImplementation((consulta) => ({ matches: consulta.includes("max-height"), media: consulta }) as MediaQueryList);
    render(<Escenario />);
    await act(async () => {});
    expect(fabrica.crearEscena).not.toHaveBeenCalled();

    redimensionar({ ancho: 390, baja: false });

    expect(html).toHaveAttribute("data-tienda", "3d");
    expect(await screen.findByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();
  });

  it("un cambio solo de alto no decide nada: la barra del navegador que se esconde no apaga la escena", async () => {
    const escena = escenaFalsa();
    fabrica.crearEscena.mockReturnValue(escena);
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });

    redimensionar({ ancho: ANCHO, baja: true });

    expect(html).toHaveAttribute("data-tienda", "3d");
    expect(escena.destruir).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();
  });

  it("una escena que falló no se vuelve a intentar cuando la pantalla gira", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    act(() => montaje().alFallar?.("lenta"));

    redimensionar({ ancho: 844, baja: false });
    await act(async () => {});

    expect(html).not.toHaveAttribute("data-tienda");
    expect(fabrica.crearEscena).toHaveBeenCalledTimes(1);
  });

  it("si la escena no arranca, la página vuelve a su disposición normal", async () => {
    fabrica.crearEscena.mockImplementation(() => {
      throw new Error("sin contexto WebGL");
    });

    render(<Escenario />);

    await waitFor(() => expect(html).not.toHaveAttribute("data-tienda"));
    expect(fabrica.crearEscena).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("si a media visita el equipo ya no puede con la escena, se quita la marca y se van sus controles", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });

    act(() => montaje().alFallar?.("lenta"));

    expect(html).not.toHaveAttribute("data-tienda");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("si al documento le falta una caja de texto, no se intenta la escena", async () => {
    render(<Escenario cajas={6} />);

    await waitFor(() => expect(html).not.toHaveAttribute("data-tienda"));
    expect(fabrica.crearEscena).not.toHaveBeenCalled();
  });

  it("el nombre de cada control contiene el texto que se ve en él: quien lo dicta por voz dice lo que lee", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    const persona = userEvent.setup();
    render(<Escenario />);
    await screen.findByRole("button", { name: /Pausar/ });

    const revisar = () => {
      const botones = screen.getAllByRole("button");
      expect(botones).toHaveLength(2);
      for (const boton of botones) {
        const visto = boton.textContent?.trim() ?? "";
        expect(visto).not.toBe("");
        expect(boton.getAttribute("aria-label") ?? visto).toContain(visto);
      }
    };
    revisar();
    await persona.click(screen.getByRole("button", { name: /Pausar/ }));
    revisar();
  });

  it("pausar detiene la escena y vale para todo el sitio; reanudar la suelta", async () => {
    const escena = escenaFalsa();
    fabrica.crearEscena.mockReturnValue(escena);
    const persona = userEvent.setup();
    render(<Escenario />);

    await persona.click(await screen.findByRole("button", { name: "Pausar las animaciones" }));

    expect(escena.pausar).toHaveBeenLastCalledWith(true);
    expect(html).toHaveAttribute("data-pausa");

    await persona.click(screen.getByRole("button", { name: "Reanudar las animaciones" }));

    expect(escena.pausar).toHaveBeenLastCalledWith(false);
    expect(html).not.toHaveAttribute("data-pausa");
    expect(screen.getByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();
  });

  it("la escena nace en pausa si el sitio ya estaba en pausa", async () => {
    sessionStorage.setItem("nx:pausa", "1");
    fabrica.crearEscena.mockReturnValue(escenaFalsa());

    render(<Escenario />);

    expect(await screen.findByRole("button", { name: "Reanudar las animaciones" })).toBeInTheDocument();
    expect(montaje().enPausa).toBe(true);
  });

  it("en pausa el emblema nace armado: con el reloj detenido la entrada no correría y la portada se quedaría sin emblema", async () => {
    sessionStorage.setItem("nx:pausa", "1");
    fabrica.crearEscena.mockReturnValue(escenaFalsa());

    render(<Escenario />);
    await screen.findByRole("button", { name: "Reanudar las animaciones" });

    // Es la primera visita de la sesión: la entrada no se ha visto, y aun así no hay entrada que esperar.
    expect(html).not.toHaveAttribute("data-intro");
    expect(montaje().armado).toBe(true);
  });

  it("repetir la entrada la corre de nuevo y quita la pausa si la había", async () => {
    sessionStorage.setItem("nx:pausa", "1");
    const escena = escenaFalsa();
    fabrica.crearEscena.mockReturnValue(escena);
    const persona = userEvent.setup();
    render(<Escenario />);

    await persona.click(await screen.findByRole("button", { name: "Repetir entrada del emblema" }));

    expect(escena.repetir).toHaveBeenCalledTimes(1);
    expect(escena.pausar).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "Pausar las animaciones" })).toBeInTheDocument();
  });

  it("la entrada se ve una vez por sesión: la primera visita la corre y la siguiente encuentra el emblema armado", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());

    const primera = render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    expect(montaje().armado).toBe(false);
    primera.unmount();

    fabrica.crearEscena.mockClear();
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    expect(montaje().armado).toBe(true);
  });

  // En desarrollo React monta, limpia y vuelve a montar cada efecto. Aquí va sin escena (sin WebGL 2): lo que se
  // cuida es la decisión sobre la entrada, que queda anotada en el documento.
  it("en desarrollo React repite los efectos al montar: la primera visita no queda marcada como ya vista", async () => {
    vi.unstubAllGlobals();

    render(
      <StrictMode>
        <Escenario />
      </StrictMode>,
    );
    await act(async () => {});

    // La segunda pasada no debe leer como «ya vista» la marca que guardó la primera.
    expect(sessionStorage.getItem("nx:intro")).toBe("1");
    expect(html).not.toHaveAttribute("data-intro");
  });

  it("tampoco cuando la decisión ya la tomó el script en línea (carga directa) y los efectos se repiten", async () => {
    vi.unstubAllGlobals();
    // Lo que deja el script en la primera visita: la marca guardada y la entrada sin dar por vista.
    Object.assign(window, { __nxGuion: 1 });
    sessionStorage.setItem("nx:intro", "1");

    render(
      <StrictMode>
        <Escenario />
      </StrictMode>,
    );
    await act(async () => {});

    expect(html).not.toHaveAttribute("data-intro");
  });

  // El aviso de cookies espera a que termine la entrada (ExtrasSitio.tsx). Con escena, la entrada empieza cuando
  // termina de bajar three.js, no al cargar la página: por eso es la escena quien dice cuándo quedó armado el emblema.
  it("cuando la escena avisa que el emblema quedó armado, lo anuncia a la página", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    const anuncio = vi.fn();
    window.addEventListener(ENTRADA_LISTA, anuncio);
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    expect(anuncio).not.toHaveBeenCalled();

    act(() => montaje().alArmar?.());

    expect(anuncio).toHaveBeenCalledTimes(1);
    window.removeEventListener(ENTRADA_LISTA, anuncio);
  });

  it("si la escena no arranca no hay entrada que esperar: lo anuncia igual", async () => {
    fabrica.crearEscena.mockImplementation(() => {
      throw new Error("sin contexto WebGL");
    });
    const anuncio = vi.fn();
    window.addEventListener(ENTRADA_LISTA, anuncio);

    render(<Escenario />);

    await waitFor(() => expect(anuncio).toHaveBeenCalledTimes(1));
    window.removeEventListener(ENTRADA_LISTA, anuncio);
  });

  it("si la persona se va de la portada antes de que el emblema quede armado, lo anuncia: ya no hay entrada que esperar", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    const anuncio = vi.fn();
    window.addEventListener(ENTRADA_LISTA, anuncio);
    const { unmount } = render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });

    unmount();

    expect(anuncio).toHaveBeenCalledTimes(1);
    window.removeEventListener(ENTRADA_LISTA, anuncio);
  });

  it("el anuncio se da una sola vez: irse de la portada con el emblema ya armado no lo repite", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    const anuncio = vi.fn();
    window.addEventListener(ENTRADA_LISTA, anuncio);
    const { unmount } = render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    act(() => montaje().alArmar?.());

    unmount();

    expect(anuncio).toHaveBeenCalledTimes(1);
    window.removeEventListener(ENTRADA_LISTA, anuncio);
  });

  it("el paso del recorrido queda anotado en el escenario", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });

    act(() => montaje().alCambiarPaso?.(3));

    expect(screen.getByTestId("escenario")).toHaveAttribute("data-paso", "3");
  });

  it("sin escena ya no hay recorrido: el paso anotado vuelve al principio, falle la escena o se acueste el teléfono", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    act(() => montaje().alCambiarPaso?.(4));

    redimensionar({ ancho: 844, baja: true });

    expect(screen.getByTestId("escenario")).toHaveAttribute("data-paso", "0");

    redimensionar({ ancho: 390, baja: false });
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    const segunda = fabrica.crearEscena.mock.calls[1][0] as Montaje;
    act(() => segunda.alCambiarPaso?.(2));
    act(() => segunda.alFallar?.("contexto"));

    expect(screen.getByTestId("escenario")).toHaveAttribute("data-paso", "0");
  });

  it("al salir de la portada la escena se destruye y el documento queda sin la marca", async () => {
    const escena = escenaFalsa();
    fabrica.crearEscena.mockReturnValue(escena);
    const { unmount } = render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });

    unmount();

    expect(escena.destruir).toHaveBeenCalledTimes(1);
    expect(html).not.toHaveAttribute("data-tienda");
  });

  // `window.__nxEscena` es el asidero de las capturas y las pruebas en navegador. Si se queda puesto, la escena ya
  // destruida, su lienzo y todo el documento de la portada siguen alcanzables el resto de la visita.
  it("al salir de la portada suelta el asidero de la escena", async () => {
    const escena = escenaFalsa();
    fabrica.crearEscena.mockReturnValue(escena);
    const { unmount } = render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });
    expect(Reflect.get(window, "__nxEscena")).toBe(escena);

    unmount();

    expect(Reflect.has(window, "__nxEscena")).toBe(false);
  });

  it("si la escena deja de servir a media visita, también suelta el asidero", async () => {
    fabrica.crearEscena.mockReturnValue(escenaFalsa());
    render(<Escenario />);
    await screen.findByRole("button", { name: "Pausar las animaciones" });

    act(() => montaje().alFallar?.("contexto"));

    expect(Reflect.has(window, "__nxEscena")).toBe(false);
  });

  // La portada nueva abre de noche a quien no ha elegido tema (servicios.ts). Al llegar con el menú el script en línea
  // no corre, así que la regla se aplica aquí; y al salir el sitio vuelve a como abre en las demás páginas.
  describe("el tema con que abre", () => {
    /** Lo que el botón de tema de la barra escucha para ponerse al día. */
    function avisosDeTema(): string[] {
      const avisos: string[] = [];
      window.addEventListener("nexara:public-theme", (e) => avisos.push((e as CustomEvent<string>).detail), { once: false });
      return avisos;
    }

    it("al llegar con el menú, a quien no ha elegido tema le pone la noche y le avisa al botón de tema", async () => {
      html.setAttribute("data-public-theme", "light");
      const avisos = avisosDeTema();

      render(<Escenario />);
      await act(async () => {});

      expect(html).toHaveAttribute("data-public-theme", "dark");
      expect(avisos).toEqual(["dark"]);
    });

    it("al salir de la portada devuelve el tema claro, que es como abre el resto del sitio, y lo avisa", async () => {
      html.setAttribute("data-public-theme", "light");
      const { unmount } = render(<Escenario />);
      await act(async () => {});
      const avisos = avisosDeTema();

      unmount();

      expect(html).toHaveAttribute("data-public-theme", "light");
      expect(avisos).toEqual(["light"]);
    });

    it("si la noche la puso el script en línea (carga directa), también la devuelve al salir", async () => {
      Object.assign(window, { __nxTienda3d: 1, __nxNoche: 1 });
      html.setAttribute("data-tienda", "3d");
      html.setAttribute("data-public-theme", "dark");
      const avisos = avisosDeTema();
      const { unmount } = render(<Escenario />);
      await act(async () => {});

      expect(html).toHaveAttribute("data-public-theme", "dark");
      expect(avisos).toEqual([]);

      unmount();

      expect(html).toHaveAttribute("data-public-theme", "light");
    });

    it("quien ya eligió el tema claro lo conserva al llegar y al salir", async () => {
      localStorage.setItem("nexara:public-theme", "light");
      html.setAttribute("data-public-theme", "light");

      const { unmount } = render(<Escenario />);
      await act(async () => {});
      expect(html).toHaveAttribute("data-public-theme", "light");

      unmount();
      expect(html).toHaveAttribute("data-public-theme", "light");
    });

    it("si la persona elige tema estando en la portada, al salir se respeta lo que eligió", async () => {
      html.setAttribute("data-public-theme", "light");
      const { unmount } = render(<Escenario />);
      await act(async () => {});
      // Lo que hace el botón de tema al tocarlo: guarda la elección y la pone en el documento.
      localStorage.setItem("nexara:public-theme", "dark");
      html.setAttribute("data-public-theme", "dark");

      unmount();

      expect(html).toHaveAttribute("data-public-theme", "dark");
    });
  });
});
