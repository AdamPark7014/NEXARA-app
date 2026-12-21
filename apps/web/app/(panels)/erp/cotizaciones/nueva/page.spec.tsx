import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let consulta = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(consulta) }));
vi.mock("../_editor/EditorCotizacion", () => ({
  default: (p: { activityId: number }) => <div>editor de la actividad {p.activityId}</div>,
}));
vi.mock("./EmpezarDesdeActividad", () => ({ default: () => <div>elige la actividad</div> }));

import NuevaCotizacionPage from "./page";

describe("Nueva cotización: «Cotizar» abre el editor sin recargar (David, 21-12-2026)", () => {
  beforeEach(() => {
    consulta = "";
  });

  it("sin actividad pide elegirla y, al cambiar la dirección, abre el editor", () => {
    const { rerender } = render(<NuevaCotizacionPage />);
    expect(screen.getByText("elige la actividad")).toBeTruthy();
    consulta = "activityId=42";
    rerender(<NuevaCotizacionPage />);
    expect(screen.getByText("editor de la actividad 42")).toBeTruthy();
  });
});
