import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HeroPagina from "./HeroPagina";
import DirectorioServicios, { DirectorioFilas } from "./DirectorioServicios";
import { SENALES } from "./senales";

/**
 * Etapa 4: cada página interior abre con algo suyo y no con la misma plantilla centrada. Servicios abre con sus cinco
 * servicios a la mano: la página es para escoger uno, así que la primera pantalla ya es esa elección.
 */
describe("La primera pantalla propia de las páginas interiores", () => {
  it("el hero puede llevar una pieza al lado del texto: el texto deja de ir centrado", () => {
    const { container } = render(
      <HeroPagina id="t" lado={<p>Al lado</p>}>
        <h1 id="t">Título</h1>
      </HeroPagina>,
    );
    const seccion = container.querySelector("section[data-hero-noche]")!;

    expect(seccion).toHaveAttribute("data-con-lado");
    expect(within(seccion as HTMLElement).getByText("Al lado")).toBeInTheDocument();
    expect(seccion.querySelector('[class*="centro"]')).toBeNull();
  });

  it("Servicios abre con los cinco servicios, cada uno con su señal y su liga a su sección", () => {
    render(<DirectorioServicios />);
    const lista = screen.getByRole("navigation", { name: "Los cinco servicios" });
    const ligas = within(lista).getAllByRole("link");

    expect(ligas).toHaveLength(5);
    SENALES.forEach((sv, i) => {
      expect(ligas[i]).toHaveAttribute("href", `#${sv.id}`);
      expect(ligas[i]).toHaveTextContent(sv.nombre);
      expect(ligas[i].closest("li")).toHaveAttribute("data-luz");
      expect((ligas[i].closest("li") as HTMLElement).style.getPropertyValue("--c")).toBe(sv.color);
    });
  });

  it("una industria abre con sus líneas, cada una con la señal de su servicio", () => {
    render(<DirectorioFilas etiqueta="Lo que más pide retail" filas={[{ id: "redes", nombre: "Redes y Wi‑Fi", linea: "Enlace estable.", href: "/soluciones/retail/redes-y-conectividad" }]} />);
    const liga = within(screen.getByRole("navigation", { name: "Lo que más pide retail" })).getByRole("link");

    expect(liga).toHaveAttribute("href", "/soluciones/retail/redes-y-conectividad");
    expect((liga.closest("li") as HTMLElement).style.getPropertyValue("--c")).toBe(SENALES[1].color);
  });

  it("cada servicio dice en una línea qué resuelve", () => {
    render(<DirectorioServicios />);

    for (const liga of screen.getAllByRole("link")) {
      const linea = liga.querySelector("[data-linea]");
      expect(linea?.textContent?.length, liga.textContent ?? "").toBeGreaterThan(20);
      expect(linea?.textContent?.length, liga.textContent ?? "").toBeLessThanOrEqual(64);
    }
  });
});
