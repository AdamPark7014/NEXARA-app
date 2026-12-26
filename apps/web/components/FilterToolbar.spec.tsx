import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FilterToolbar from "./FilterToolbar";

describe("La barra de filtros", () => {
  it("elige con el selector de Nexara, no con la lista del navegador, y puede volver a todos", () => {
    const alElegir = vi.fn();
    const { container } = render(
      <FilterToolbar selects={[{ label: "Riesgo", value: "alto", onChange: alElegir, options: [{ value: "alto", label: "Alto" }, { value: "bajo", label: "Bajo" }] }]} />,
    );
    expect(container.querySelector("select")).toBeNull();

    const riesgo = screen.getByRole("combobox", { name: "Riesgo" });
    expect(riesgo).toHaveTextContent("Alto");
    fireEvent.click(riesgo);
    fireEvent.click(screen.getByRole("option", { name: "Todos · Riesgo" }));
    expect(alElegir).toHaveBeenCalledWith("");
  });

  it("las fechas llevan el calendario de Nexara", () => {
    const { container } = render(<FilterToolbar dates={[{ label: "Desde", value: "2026-12-26", onChange: vi.fn() }]} />);
    expect(container.querySelector('input[type="date"]')).toBeNull();
    expect(screen.getByLabelText("Desde")).toBeInTheDocument();
  });
});
