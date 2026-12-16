import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import AccesosDePersona from "./AccesosDePersona";

describe("AccesosDePersona", () => {
  it("enseña los cuadros que le da su puesto", () => {
    render(<AccesosDePersona puesto="Encargada comercial" cuadros={[{ id: "erp-proyectos", label: "Proyectos" }, { id: "chat", label: "Chat" }]} accesos={[]} puedeCambiar={false} onCambiar={vi.fn()} />);
    expect(screen.getByText("Por su puesto ve estos cuadros")).toBeTruthy();
    expect(screen.getByText("Proyectos")).toBeTruthy();
    expect(screen.getByText("Chat")).toBeTruthy();
  });

  it("con muchos módulos enseña los primeros ocho y abre el resto con un botón", () => {
    const cuadros = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, label: `Módulo ${i}` }));
    render(<AccesosDePersona puesto="Coordinador" cuadros={cuadros} accesos={[]} puedeCambiar={false} onCambiar={vi.fn()} />);
    expect(screen.getByText("Módulo 7")).toBeTruthy();
    expect(screen.queryByText("Módulo 8")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver los 12" }));
    expect(screen.getByText("Módulo 11")).toBeTruthy();
  });

  it("mientras carga el puesto no dice que no ve nada", () => {
    render(<AccesosDePersona puesto="Técnico" cuadros={null} accesos={[]} puedeCambiar={false} onCambiar={vi.fn()} />);
    expect(screen.queryByText(/no abre ningún módulo/i)).toBeNull();
  });

  it("dirección general prende un acceso encima del puesto", () => {
    const onCambiar = vi.fn();
    render(<AccesosDePersona puesto="Técnico" cuadros={[]} accesos={["precios.ver"]} puedeCambiar onCambiar={onCambiar} />);
    expect(screen.getByText("Encima de lo que da su puesto")).toBeTruthy();
    const precios = screen.getByRole("switch", { name: /^Ver precios/ }) as HTMLInputElement;
    expect(precios.checked).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: /Ver todas las cotizaciones/ }));
    expect(onCambiar).toHaveBeenCalledWith(["precios.ver", "cotizaciones.ver_todas"]);
    fireEvent.click(precios);
    expect(onCambiar).toHaveBeenLastCalledWith([]);
  });

  it("quien no es dirección general solo lee los accesos que tiene", () => {
    render(<AccesosDePersona puesto="Técnico" cuadros={[]} accesos={["ventas.vender"]} puedeCambiar={false} onCambiar={vi.fn()} />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("También vende (entra a Ventas)")).toBeTruthy();
    expect(screen.queryByText("Ver precios")).toBeNull();
  });

  it("sin accesos propios y sin poder cambiarlos lo dice en una línea", () => {
    render(<AccesosDePersona puesto="Técnico" cuadros={[]} accesos={[]} puedeCambiar={false} onCambiar={vi.fn()} />);
    expect(screen.getByText(/Solo los de su puesto/)).toBeTruthy();
  });

  it("mientras guarda, los interruptores no se pueden tocar dos veces", () => {
    render(<AccesosDePersona puesto="Técnico" cuadros={[]} accesos={[]} puedeCambiar guardando onCambiar={vi.fn()} />);
    for (const s of screen.getAllByRole("switch")) expect((s as HTMLInputElement).disabled).toBe(true);
  });
});
