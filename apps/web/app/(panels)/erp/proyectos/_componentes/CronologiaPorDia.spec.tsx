import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import CronologiaPorDia from "./CronologiaPorDia";

const david = { id: 1, nombre: "David Morales" };

describe("CronologiaPorDia", () => {
  it("enseña un renglón por día con lo cerrado, quién y el estado, y el avance real arriba", () => {
    render(
      <CronologiaPorDia
        hoy="2026-12-16"
        actividades={[
          { id: 1, titulo: "Cámaras 1 a 5", fechaInicio: "2026-12-16T16:00:00.000Z", estatus: "Finalizada", responsable: david },
          { id: 2, titulo: "Cámaras 6 a 10", fechaInicio: "2026-12-16T18:00:00.000Z", estatus: "En proceso", responsable: david },
          { id: 3, titulo: "NVR y entrega", fechaInicio: "2026-12-17T16:00:00.000Z" },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Cronología por día" })).toBeTruthy();
    expect(screen.getByText("Avance real: 1 de 3 actividades · 33 %")).toBeTruthy();
    const filas = screen.getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    expect(within(filas[0]).getByText("Día 1")).toBeTruthy();
    expect(within(filas[0]).getByText("Hoy · mié 16")).toBeTruthy();
    expect(within(filas[0]).getByText("1 de 2")).toBeTruthy();
    expect(within(filas[0]).getByText("En curso")).toBeTruthy();
    expect(within(filas[0]).getByTitle("David Morales")).toBeTruthy();
    expect(within(filas[1]).getByText("Programado")).toBeTruthy();
  });

  it("sin actividades con fecha invita a programarlas", () => {
    const irA = vi.fn();
    render(<CronologiaPorDia hoy="2026-12-16" actividades={[]} irA={irA} />);
    fireEvent.click(screen.getByRole("button", { name: "Programar actividades" }));
    expect(irA).toHaveBeenCalledWith("actividades");
  });

  it("con muchos días enseña los que siguen y deja ver todos", () => {
    const dias = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-28"];
    render(
      <CronologiaPorDia
        hoy="2026-12-16"
        proyecto="Colegio"
        actividades={dias.map((f, i) => ({ id: i + 1, titulo: `Colegio — Cableado · día ${i + 1}`, fechaInicio: `${f}T16:00:00.000Z` }))}
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByText("Cableado · día 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver los 8 días" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    expect(screen.getByRole("button", { name: "Ver menos" })).toBeTruthy();
  });
});
