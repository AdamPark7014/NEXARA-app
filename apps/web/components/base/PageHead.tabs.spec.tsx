import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { Tabs } from "./PageHead";

/**
 * «Más» de las pestañas (capataz 19/20-12): en el teléfono las opciones salen EN LÍNEA, debajo de las pestañas y en el
 * flujo de la página, sin capa `position: fixed` que se quede colgada al desplazar o tape botones. En pantalla ancha
 * sigue siendo un menú flotante en <body>.
 */
const ITEMS = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id, label: `Sección ${id.toUpperCase()}` }));

function Ejemplo({ onCambio }: { onCambio?: (id: string) => void }) {
  const [valor, setValor] = useState<string>("a");
  return (
    <div data-testid="raiz">
      <Tabs
        items={ITEMS}
        value={valor}
        onChange={(id) => {
          setValor(id);
          onCambio?.(id);
        }}
        ariaLabel="Secciones"
      />
    </div>
  );
}

function simularAncho(estrecho: boolean) {
  window.matchMedia = vi.fn().mockImplementation((consulta: string) => ({
    matches: estrecho && consulta.includes("519px"),
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  cleanup();
  // @ts-expect-error: se quita el simulador para no contaminar otros archivos
  delete window.matchMedia;
});

describe("Tabs · «Más»", () => {
  it("en el teléfono abre las opciones en línea, dentro del flujo y sin posición fija", () => {
    simularAncho(true);
    render(<Ejemplo />);
    // 4 a la vista + «Más» con las 3 restantes
    fireEvent.click(screen.getByRole("tab", { name: /Más/ }));
    const menu = screen.getByRole("menu", { name: /Más: Secciones/ });
    expect(screen.getByTestId("raiz").contains(menu)).toBe(true);
    expect(menu.style.position).toBe("");
    expect(menu.style.top).toBe("");
    expect(screen.getAllByRole("menuitem")).toHaveLength(3);
  });

  it("en el teléfono elegir una opción cambia de sección y cierra la fila", () => {
    simularAncho(true);
    const onCambio = vi.fn();
    render(<Ejemplo onCambio={onCambio} />);
    fireEvent.click(screen.getByRole("tab", { name: /Más/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Sección G/ }));
    expect(onCambio).toHaveBeenCalledWith("g");
    expect(screen.queryByRole("menu")).toBeNull();
    // la sección elegida queda a la vista, aunque estuviera en «Más»
    expect(screen.getByRole("tab", { name: /Sección G/ })).toHaveAttribute("aria-selected", "true");
  });

  it("en el teléfono la fila no se cierra al desplazar la página (se desplaza con ella)", () => {
    simularAncho(true);
    render(<Ejemplo />);
    fireEvent.click(screen.getByRole("tab", { name: /Más/ }));
    fireEvent.scroll(window);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("Escape cierra la fila del teléfono", () => {
    simularAncho(true);
    render(<Ejemplo />);
    fireEvent.click(screen.getByRole("tab", { name: /Más/ }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("en pantalla ancha sigue siendo un menú flotante en el cuerpo de la página", () => {
    simularAncho(false);
    render(<Ejemplo />);
    fireEvent.click(screen.getByRole("tab", { name: /Más/ }));
    const menu = screen.getByRole("menu", { name: /Más: Secciones/ });
    expect(screen.getByTestId("raiz").contains(menu)).toBe(false);
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.position === "" || menu.style.top !== "").toBe(true);
  });
});
