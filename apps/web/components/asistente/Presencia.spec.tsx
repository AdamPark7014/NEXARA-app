import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Presencia from "./Presencia";

describe("Presencia (el orbe vivo del Asistente NEXARA)", () => {
  it("es decorativa, lleva el emblema de NEXARA y dice su estado", () => {
    const { container } = render(<Presencia talla={56} estado="pensando" />);
    const orbe = container.querySelector("[data-presencia]")!;
    expect(orbe).toHaveAttribute("aria-hidden", "true");
    expect(orbe).toHaveAttribute("data-estado", "pensando");
    expect(orbe.getAttribute("style")).toContain("--talla: 56px");
    // El emblema son las 13 piezas del logotipo, en vectores.
    expect(orbe.querySelectorAll("svg path")).toHaveLength(13);
  });

  it("en reposo de fábrica; dos orbes en la misma página no comparten degradados", () => {
    const { container } = render(
      <>
        <Presencia talla={40} />
        <Presencia talla={96} />
      </>,
    );
    const orbes = container.querySelectorAll("[data-presencia]");
    expect(orbes[0]).toHaveAttribute("data-estado", "reposo");
    const ids = Array.from(container.querySelectorAll("linearGradient")).map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Cada relleno con degradado apunta a un degradado de su propio orbe.
    for (const orbe of orbes) {
      const propios = new Set(Array.from(orbe.querySelectorAll("linearGradient")).map((g) => `url(#${g.id})`));
      for (const pieza of orbe.querySelectorAll("path[fill^='url']")) expect(propios.has(pieza.getAttribute("fill")!)).toBe(true);
    }
  });

  it("quieta lo dice, para que la hoja de estilos le quite el movimiento; viva, no lleva la marca", () => {
    const { container } = render(
      <>
        <Presencia talla={32} quieta />
        <Presencia talla={32} />
      </>,
    );
    const orbes = container.querySelectorAll("[data-presencia]");
    expect(orbes[0]).toHaveAttribute("data-quieta");
    expect(orbes[1]).not.toHaveAttribute("data-quieta");
  });
});
