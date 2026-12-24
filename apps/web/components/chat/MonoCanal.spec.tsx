import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MonoCanal } from "./ChatAtoms";

describe("MonoCanal: foto, ícono o iniciales (Adam, 18-12-2026)", () => {
  it("la foto del canal gana sobre el ícono", () => {
    const { container } = render(
      <MonoCanal canal={{ id: 1, slug: null, name: "Gastos Caja Chica", fotoUrl: "/uploads/chat/a.jpg", icono: "💰" }} />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toContain("/uploads/chat/a.jpg");
  });

  it("sin foto enseña el ícono de la IA", () => {
    const { container } = render(<MonoCanal canal={{ id: 1, slug: null, name: "Gastos Caja Chica", icono: "💰" }} />);
    expect(container.textContent).toBe("💰");
  });

  it("sin foto ni ícono, las iniciales de siempre", () => {
    const { container } = render(<MonoCanal canal={{ id: 1, slug: null, name: "Gastos Caja Chica" }} />);
    expect(container.textContent).not.toBe("");
    expect(container.querySelector("img")).toBeNull();
  });

  it("sin foto ni ícono, un canal conocido lleva el dibujo de color de su tipo (maqueta v4)", () => {
    const { container } = render(<MonoCanal canal={{ id: 1, slug: "operaciones", name: "operaciones", kind: "PUBLIC" }} />);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.textContent).toBe("");
  });
});
