import { act, render, screen, fireEvent, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MODELOS_CAMARA, MODELOS_EQUIPO } from "@/lib/cctv/catalogo";
import { agregarAbertura, agregarCamara, agregarEquipo, agregarMuro, agregarPersona, resumenDelPlano } from "@/lib/cctv/editor";
import { agregarMarca, puntosRectangulo } from "@/lib/cctv/figuras";
import { planoVacio, type Plano } from "@/lib/cctv/plano";
import type { Diseno } from "@/lib/cctv/api";
import EditorCctv from "./EditorCctv";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));

// El motor necesita WebGL de verdad: aquí se prueba lo que el editor le pide.
vi.mock("./Maqueta3D", () => ({
  default: ({ capas, verDesde, onPerderWebGL }: { capas: { noche: boolean }; verDesde: string | null; onPerderWebGL: () => void }) => (
    <div data-testid="maqueta" data-noche={String(capas.noche)} data-ver={verDesde ?? undefined}>
      <button type="button" data-testid="perder-webgl" onClick={onPerderWebGL} />
    </div>
  ),
}));

vi.mock("next/dynamic", async () => {
  const { lazy, Suspense } = await import("react");
  return {
    default: (cargar: () => Promise<{ default: React.ComponentType<Record<string, unknown>> }>) => {
      const L = lazy(cargar);
      return function Dinamico(p: Record<string, unknown>) {
        return (
          <Suspense fallback={null}>
            <L {...p} />
          </Suspense>
        );
      };
    },
  };
});

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "t", user: { id: 1, permissions: ["cotizaciones.access"] }, loading: false }) }));

vi.mock("@/lib/cctv/api", async (original) => ({
  ...(await original<typeof import("@/lib/cctv/api")>()),
  guardarDiseno: vi.fn(),
  subirCroquis: vi.fn(),
  listarCatalogo: vi.fn().mockResolvedValue([]),
  consultarDisponibilidad: vi.fn().mockResolvedValue([]),
}));

beforeAll(() => {
  // jsdom no trae ResizeObserver ni getScreenCTM.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  // Un px de pantalla es un px del plano: alcanza para mover el cursor sobre el dibujo.
  const identidad = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse: () => identidad };
  Object.defineProperty(SVGElement.prototype, "getScreenCTM", { configurable: true, value: () => identidad });
  Object.assign(SVGElement.prototype, { setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false });
  globalThis.DOMPoint ??= class {
    constructor(public x = 0, public y = 0) {}
    matrixTransform() {
      return this;
    }
  } as unknown as typeof DOMPoint;
});

function bodega(): Plano {
  let p: Plano = { ...planoVacio(), escala: { metrosPorPx: 0.05, calibracion: { a: { x: 0, y: 0 }, b: { x: 860, y: 0 }, metros: 43 } } };
  for (const [a, b] of [
    [{ x: 0, y: 0 }, { x: 860, y: 0 }],
    [{ x: 860, y: 0 }, { x: 860, y: 400 }],
    [{ x: 860, y: 400 }, { x: 0, y: 400 }],
    [{ x: 0, y: 400 }, { x: 0, y: 0 }],
  ]) p = agregarMuro(p, a, b, { alturaM: 5 }).plano;
  p = agregarCamara(p, { x: 7, y: 7 }, MODELOS_CAMARA[0], { nombre: "Domo 2 Z ALM", rumboDeg: 132, alturaM: 5, inclinacionDeg: 39, distanciaM: 13.8 }).plano;
  return agregarPersona(p, { x: 160, y: 145 });
}

const diseno = (plano: Plano): Diseno => ({
  id: 7,
  nombre: "Proyecto CCTV Bodegas VDM",
  clienteId: null,
  clienteNombre: "Concretos Pronto",
  cotizacionId: null,
  estado: "borrador",
  resumen: null,
  version: 1,
  creadoPor: { id: 3, nombre: "David Morales" },
  actualizadoPor: null,
  createdAt: "2026-10-29T17:00:00.000Z",
  updatedAt: "2026-10-29T17:00:00.000Z",
  plano,
  grabacion: null,
});

describe("editor del diseñador de videovigilancia", () => {
  it("pinta el plano, la cámara con su número y la vista de la cámara", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    expect(screen.getByRole("heading", { name: "Proyecto CCTV Bodegas VDM" })).toBeInTheDocument();
    // Calibrada no se anuncia en la cabeza: se ve en el panel del plano.
    expect(screen.queryByText("Escala sin calibrar")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Plano" }));
    expect(screen.getByText("43.00 m")).toBeInTheDocument();
    expect(screen.getByText("Creado por David Morales.")).toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Herramientas del plano" })).toBeInTheDocument();
    // sin cámara elegida el plano queda libre; al elegirla sale su vista
    expect(screen.queryByLabelText("Vista desde la cámara 1")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Cámaras · 1" }));
    fireEvent.click(screen.getByRole("button", { name: /Domo 2 Z ALM/ }));
    expect(screen.getByLabelText("Vista desde la cámara 1")).toBeInTheDocument();
    expect(screen.getAllByText(/PPM ·/, { selector: "span" }).length).toBeGreaterThan(0);
  });

  it("sin croquis ni muros pregunta cómo empezar, con la IA primero", () => {
    render(<EditorCctv diseno={diseno({ ...planoVacio() })} token="t" onRecargar={() => {}} />);
    expect(screen.getByText("¿Cómo quieres empezar?")).toBeInTheDocument();
    const caja = screen.getByText("¿Cómo quieres empezar?").parentElement as HTMLElement;
    const botones = within(caja).getAllByRole("button").map((b) => b.textContent);
    expect(botones).toEqual(["Diseñar con IA", "Subir croquis", "Dibujar a mano"]);
    // Sin nada dibujado todavía no hay nada que calibrar.
    expect(screen.queryByText("Escala sin calibrar")).toBeNull();
    // Elegir «a mano» quita la tarjeta: estorbaría para trazar el primer muro.
    fireEvent.click(within(caja).getByRole("button", { name: "Dibujar a mano" }));
    expect(screen.queryByText("¿Cómo quieres empezar?")).toBeNull();
    expect(screen.getByRole("button", { name: "Muro" })).toHaveAttribute("aria-pressed", "true");
  });

  it("con muros y sin calibrar avisa en la cabeza y lleva a marcar la cota", () => {
    const p = agregarMuro(planoVacio(), { x: 0, y: 0 }, { x: 400, y: 0 }, { alturaM: 3 }).plano;
    render(<EditorCctv diseno={diseno(p)} token="t" onRecargar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Escala sin calibrar" }));
    expect(screen.getByRole("button", { name: "Cota" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Marca los dos extremos de una cota conocida.")).toBeInTheDocument();
  });

  it("no da por pendiente lo opcional: croquis y persona de prueba", () => {
    const completo = bodega();
    render(<EditorCctv diseno={{ ...diseno({ ...completo, personas: [] }), resumen: resumenDelPlano(completo) }} token="t" onRecargar={() => {}} />);
    expect(screen.getByText("Diseño listo")).toBeInTheDocument();
    expect(screen.queryByText(/faltan/)).toBeNull();
    expect(screen.getByText("Cobertura del interior")).toBeInTheDocument();
  });

  it("en 3D pinta el sitio, sus vistas desde las cámaras y deja elegir la cámara", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Maqueta 3D" }));
    expect(screen.getByRole("img", { name: /Vista 3D del sitio/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Vistas desde las cámaras" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vista superior" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Muro" })).toBeNull();
    // controles a la vista: girar, acercar y encuadrar
    fireEvent.click(screen.getByRole("button", { name: "Girar a la derecha" }));
    fireEvent.click(screen.getByRole("button", { name: "Acercar" }));
    fireEvent.click(screen.getByRole("button", { name: "Encuadrar todo" }));
    expect(screen.getByRole("img", { name: /Vista 3D del sitio/ })).toBeInTheDocument();
  });

  it("la lista de cámaras abre la ficha de la cámara en el panel", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: "Cámaras · 1" }));
    fireEvent.click(screen.getByRole("button", { name: /Domo 2 Z ALM/ }));
    expect(screen.getByRole("tab", { name: "Cámara 1" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Alcance en el piso")).toBeInTheDocument();
    expect(screen.getByText("hasta 4.3 m")).toBeInTheDocument();
  });

  it("con foco en el lienzo, flechas mueven, Ctrl+C/V copia y Supr quita; capa bloqueada no borra", () => {
    const dos = agregarCamara(bodega(), { x: 80, y: 80 }, MODELOS_CAMARA[0], { nombre: "Torre B", rumboDeg: 0 }).plano;
    render(<EditorCctv diseno={diseno(dos)} token="t" onRecargar={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: "Cámaras · 2" }));
    fireEvent.click(screen.getByRole("button", { name: /Torre B/ }));
    const lienzo = document.querySelector("[data-lienzo-foco]") as HTMLElement;
    expect(lienzo).toBeTruthy();
    lienzo.focus();
    fireEvent.focusIn(lienzo);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    expect(screen.getByRole("tab", { name: "Cámaras · 3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bloquear Cámaras" }));
    fireEvent.click(screen.getByRole("tab", { name: "Cámaras · 3" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Torre B/ })[0]!);
    lienzo.focus();
    fireEvent.focusIn(lienzo);
    fireEvent.keyDown(window, { key: "Delete" });
    expect(screen.getByRole("tab", { name: "Cámaras · 3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desbloquear Cámaras" }));
    // Tras bloquear/desbloquear la ficha sigue abierta: se reabre la lista para elegir.
    fireEvent.click(screen.getByRole("tab", { name: "Cámaras · 3" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Torre B/ })[0]!);
    lienzo.focus();
    fireEvent.focusIn(lienzo);
    fireEvent.keyDown(window, { key: "Delete" });
    expect(screen.getByRole("tab", { name: "Cámaras · 2" })).toBeInTheDocument();
  });

  it("sin nada elegido guía los pasos y cada botón activa su herramienta", () => {
    const sinCamaras = { ...bodega(), camaras: [] };
    render(<EditorCctv diseno={{ ...diseno(sinCamaras), resumen: resumenDelPlano(bodega()) }} token="t" onRecargar={() => {}} />);
    expect(screen.getByText("Para armar el diseño · faltan 1")).toBeInTheDocument();
    expect(screen.getByText("Cobertura del interior")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Maqueta 3D" }));
    fireEvent.click(screen.getByRole("button", { name: "Poner: Cámaras" }));
    // vuelve al 2D con la herramienta de cámara lista
    expect(screen.getByRole("button", { name: "+ Cámara" })).toHaveAttribute("aria-pressed", "true");
  });

  it("agrega un nivel encima, le copia los muros y lo apila en 3D", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    const barra = screen.getByRole("region", { name: "Niveles del edificio" });
    expect(screen.getByRole("button", { name: /Planta baja.*±0.00 m · 1 cámara/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "+ Nivel" }));
    expect(within(barra).getByRole("button", { name: "Nivel 2 +3.50 m · sin cámaras" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Nivel 2/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Ver el nivel de abajo en gris")).toBeChecked();
    // la pestaña Plano trae los datos del nivel
    expect(screen.getByRole("textbox", { name: "Nombre" })).toHaveValue("Nivel 2");
    fireEvent.click(screen.getByRole("button", { name: "Copiar muros de Planta baja" }));
    expect(screen.getByText(/Muros copiados de Planta baja/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Maqueta 3D" }));
    expect(screen.getByText("Nivel 2 +3.50 m")).toBeInTheDocument();
    expect(screen.getByText("Planta baja ±0.00 m")).toBeInTheDocument();
    // volver a la planta baja la deja como estaba
    fireEvent.click(screen.getByRole("button", { name: /^Planta baja/ }));
    expect(screen.getByRole("tab", { name: "Cámaras · 1" })).toBeInTheDocument();
  });

  it("el juego de planos sale del diseño: planta con cajetín, unifilar y cédula", () => {
    render(<EditorCctv diseno={{ ...diseno(bodega()), resumen: resumenDelPlano(bodega()) }} token="t" onRecargar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Planos" }));
    const hoja = screen.getByRole("article", { name: "Plano técnico: Planta baja" });
    expect(hoja).toHaveTextContent("Cédula de equipos");
    expect(hoja).toHaveTextContent("DS-2CD1143G2-LIUF");
    expect(hoja).toHaveTextContent("CAM-01");
    expect(hoja).toHaveTextContent("Concretos Pronto");
    expect(hoja).toHaveTextContent("David Morales");
    expect(hoja).toHaveTextContent("LáminaCCTV-01");
    expect(hoja).toHaveTextContent("Hoja1 de 3");
    // La revisión del sistema va con el balance, en el unifilar: en la planta empujaba la carátula fuera de la hoja.
    expect(hoja).not.toHaveTextContent("Canales del grabador");
    const unifilar = screen.getByRole("article", { name: "Diagrama unifilar del sistema" });
    expect(unifilar).toHaveTextContent("Revisión del sistema");
    expect(unifilar).toHaveTextContent("Canales del grabador");
    expect(unifilar).toHaveTextContent("LáminaCCTV-02");
    expect(screen.getByRole("navigation", { name: "Láminas del juego" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Imprimir" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mandar al proyecto" })).toBeInTheDocument();
    // En la hoja no estorban las herramientas ni el panel.
    expect(screen.queryByRole("toolbar", { name: "Herramientas del plano" })).toBeNull();
  });

  it("el panel de equipos arma la herramienta con el modelo elegido", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    const panel = screen.getByRole("complementary", { name: "Equipos" });
    expect(panel).toHaveTextContent("DS-2CD2347G2-LU");
    fireEvent.click(screen.getByRole("button", { name: /Turret.*DS-2CD2347G2-LU/ }));
    expect(screen.getByRole("button", { name: "+ Cámara" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Ambientación" }));
    fireEvent.click(screen.getByRole("button", { name: "Camión" }));
    expect(screen.getByRole("button", { name: "+ Cámara" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Madera" }));
    expect(screen.getByRole("button", { name: "Área" })).toHaveAttribute("aria-pressed", "true");
  });

  it("donde no cabe fijo, los equipos se abren con su botón y se cierran al elegir", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    const abre = screen.getByRole("button", { name: "Equipos" });
    expect(abre).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(abre);
    expect(abre).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: /Turret.*DS-2CD2347G2-LU/ }));
    expect(abre).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "+ Cámara" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sin WebGL abre en el dibujo aunque haya muros, y la pestaña 3D usa la vista sencilla", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    expect(screen.getByRole("button", { name: "Dibujo" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Maqueta 3D" }));
    expect(screen.getByRole("button", { name: "Isométrica" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "De noche" })).toBeNull();
  });
});

describe("medidas exactas al dibujar", () => {
  const lienzo = () => screen.getByRole("application", { name: /Plano del sitio/ });
  const escribir = (campo: HTMLElement, texto: string) => {
    act(() => campo.focus());
    fireEvent.change(campo, { target: { value: texto } });
  };

  it("un muro queda con el largo que se escribe, y el siguiente sale de su extremo", () => {
    render(<EditorCctv diseno={diseno({ ...planoVacio() })} token="t" onRecargar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Dibujar a mano" }));
    fireEvent.pointerDown(lienzo(), { button: 0 });
    const largo = screen.getByRole("textbox", { name: "Largo del muro en metros" });
    escribir(largo, "4.5");
    fireEvent.keyDown(largo, { key: "Enter" });
    expect(screen.getByRole("tab", { name: "Muro" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("textbox", { name: /^Largo del muro m/ })).toHaveValue("4.5");
    // Ya puesto, se corrige en el panel; pasar por «6» camino a «6,25» no estorba.
    const enPanel = screen.getByRole("textbox", { name: /^Largo del muro m/ });
    escribir(enPanel, "6");
    fireEvent.change(enPanel, { target: { value: "6,25" } });
    act(() => enPanel.blur());
    expect(enPanel).toHaveValue("6.25");
    // El campo de la herramienta se vacía: el que sigue vuelve a llegar hasta el clic.
    expect(largo).toHaveValue("");
  });

  it("sin haber empezado el muro, Enter dice qué falta", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /^Trazar/ }));
    fireEvent.click(screen.getByRole("button", { name: "Muro" }));
    const largo = screen.getByRole("textbox", { name: "Largo del muro en metros" });
    escribir(largo, "3");
    fireEvent.keyDown(largo, { key: "Enter" });
    expect(screen.getByRole("status")).toHaveTextContent("Primero haz clic donde empieza el muro");
  });

  it("la puerta se edita completa: tipo, hojas, lado, medida y cancelería fija", () => {
    const base = bodega();
    const p = agregarAbertura(base, base.muros[0].id, 0.5, "puerta").plano;
    render(<EditorCctv diseno={diseno(p)} token="t" onRecargar={() => {}} />);
    fireEvent.pointerDown(document.querySelector(`[data-sel="abertura:${p.aberturas[0].id}"]`)!, { button: 0 });
    expect(screen.getByRole("tab", { name: "Puerta" })).toHaveAttribute("aria-selected", "true");
    const lados = within(screen.getByRole("group", { name: "Hacia dónde abre" })).getAllByRole("button");
    expect(lados.map((b) => b.textContent)).toEqual([
      "Hacia abajo, bisagra del lado izquierdo",
      "Hacia abajo, bisagra del lado derecho",
      "Hacia arriba, bisagra del lado izquierdo",
      "Hacia arriba, bisagra del lado derecho",
    ]);
    fireEvent.click(lados[3]);
    expect(screen.getByRole("button", { name: "Hacia arriba, bisagra del lado derecho" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByRole("combobox", { name: "Tipo de puerta" }), { target: { value: "corrediza" } });
    expect(screen.getByRole("group", { name: "Hacia dónde corre" })).toBeInTheDocument();
    escribir(screen.getByRole("textbox", { name: /^Ancho de la puerta m/ }), "1.2");
    escribir(screen.getByRole("textbox", { name: /^Lado derecho m/ }), "0.8");
    act(() => screen.getByRole("textbox", { name: /^Lado derecho m/ }).blur());
    expect(screen.getByRole("textbox", { name: /^Lado derecho m/ })).toHaveValue("0.8");
    act(() => screen.getByRole("textbox", { name: /^Ancho de la puerta m/ }).blur());
    expect(screen.getByRole("textbox", { name: /^Ancho de la puerta m/ })).toHaveValue("1.2");
    // Más ancha que su muro: lo dice y se queda como estaba.
    escribir(screen.getByRole("textbox", { name: /^Ancho de la puerta m/ }), "90");
    expect(screen.getByText("No cabe: el muro mide 43.00 m.")).toBeInTheDocument();
    act(() => screen.getByRole("textbox", { name: /^Ancho de la puerta m/ }).blur());
    expect(screen.getByRole("textbox", { name: /^Ancho de la puerta m/ })).toHaveValue("1.2");
  });

  it("la escalera se elige y dice hacia dónde sube; Supr la quita", () => {
    const p = agregarMarca(bodega(), puntosRectangulo({ x: 100, y: 100 }, { x: 130, y: 180 }), "escalera").plano;
    render(<EditorCctv diseno={diseno(p)} token="t" onRecargar={() => {}} />);
    fireEvent.pointerDown(document.querySelector(`[data-sel="marca:${p.marcas![0].id}"]`)!, { button: 0 });
    expect(screen.getByRole("tab", { name: "Escalera" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Sube hacia" })).toHaveDisplayValue("arriba");
    lienzo().focus();
    fireEvent.focusIn(lienzo());
    fireEvent.keyDown(window, { key: "Delete" });
    expect(document.querySelector('[data-sel^="marca:"]')).toBeNull();
  });
});

describe("editor con WebGL", () => {
  // `restoreMocks` del runner quita los espías antes de cada prueba.
  beforeEach(() => {
    vi.stubGlobal("WebGL2RenderingContext", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((tipo: string) => (tipo === "webgl2" ? ({} as unknown) : null)) as never);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("en la maqueta los trazos van en «Dibujar» y el botón dice cuál está en uso", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    expect(screen.queryByRole("button", { name: "Muro" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Dibujar" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Herramientas de dibujo" })).getByRole("button", { name: "Muro" }));
    expect(screen.queryByRole("group", { name: "Herramientas de dibujo" })).toBeNull();
    expect(screen.getByRole("button", { name: "Muro" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Dibujar" })).toBeNull();
  });

  it("las capas de a diario quedan a la vista y lo demás sigue a un clic", () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    expect(screen.getByRole("button", { name: "Cobertura" })).toBeInTheDocument();
    for (const capa of ["Personas", "Cableado", "Tamaño real", "Claves de equipos", "Nombres de áreas", "Croquis en el piso", "Muros translúcidos"]) {
      expect(screen.getByLabelText(capa)).toBeInTheDocument();
    }
    // La leyenda se abre sola cuando los colores la necesitan.
    expect(screen.queryByText("Identificación")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cobertura" }));
    expect(screen.getByText("Identificación")).toBeInTheDocument();
  });

  it("con muros abre en la maqueta, con sus capas y herramientas", async () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    expect(screen.getByRole("button", { name: "Maqueta 3D" })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByTestId("maqueta")).toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Herramientas del plano" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "De noche" }));
    expect(screen.getByRole("button", { name: "De noche" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/alcance de IR/)).toBeInTheDocument();
    expect(screen.getByTestId("maqueta")).toHaveAttribute("data-noche", "true");
  });

  it("«Ver lo que ve» pide a la maqueta la vista de esa cámara", async () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    await screen.findByTestId("maqueta");
    fireEvent.click(screen.getByRole("tab", { name: "Cámaras · 1" }));
    fireEvent.click(screen.getByRole("button", { name: /Domo 2 Z ALM/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ver lo que ve" }));
    expect(screen.getByTestId("maqueta").getAttribute("data-ver")).toBeTruthy();
    // Mientras se ve desde la cámara, no se dibuja.
    expect(screen.queryByRole("toolbar", { name: "Herramientas del plano" })).toBeNull();
  });

  it("lo de rack entra directo al gabinete y se ve en sus Equipos", async () => {
    const gabinete = MODELOS_EQUIPO.find((m) => m.tipo === "gabinete")!;
    render(<EditorCctv diseno={diseno(agregarEquipo(bodega(), { x: 100, y: 100 }, gabinete, 1).plano)} token="t" onRecargar={() => {}} />);
    await screen.findByTestId("maqueta");
    fireEvent.click(screen.getByRole("button", { name: "Rack y red" }));
    fireEvent.click(screen.getByRole("button", { name: /DS-7608NXI-K2/ }));
    expect(await screen.findByRole("status")).toHaveTextContent("entró a GAB-01, unidad 23");
    expect(screen.getByRole("tab", { name: "Equipos · 2" })).toBeInTheDocument();
  });

  it("el unifilar sale de lo colocado y marca lo que falta por colocar", async () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    await screen.findByTestId("maqueta");
    fireEvent.click(screen.getByRole("button", { name: "Planos" }));
    const unifilar = screen.getByRole("article", { name: "Diagrama unifilar del sistema" });
    expect(unifilar).toHaveTextContent("CAM-01");
    expect(unifilar).toHaveTextContent("POR COLOCAR");
  });

  it("si se pierde WebGL sigue con la vista sencilla y lo avisa", async () => {
    render(<EditorCctv diseno={diseno(bodega())} token="t" onRecargar={() => {}} />);
    fireEvent.click(await screen.findByTestId("perder-webgl"));
    expect(screen.getByRole("button", { name: "Isométrica" })).toBeInTheDocument();
    expect(screen.getByText(/seguimos con la vista sencilla/)).toBeInTheDocument();
  });
});
