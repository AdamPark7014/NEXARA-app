import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EquipoSupervision, PersonaEquipo } from "@/lib/supervision-api";
import TuGente, { sobraLaLista } from "./TuGente";

const persona = (id: number, nombre: string) => ({ id, nombre, puesto: null, avatarUrl: null }) as PersonaEquipo;
const pintar = (equipo: PersonaEquipo[]) =>
  render(<TuGente datos={{ equipo, otros: [], yaTienen: [] } as unknown as EquipoSupervision} filas={[]} fecha="2026-12-28" yo={7} onPlanear={vi.fn()} />);

describe("Tu gente", () => {
  it("con gente a cargo dice a cuántos les falta algo", () => {
    pintar([persona(7, "Hugo"), persona(8, "Ana")]);
    expect(screen.getByRole("heading", { name: /^Tu gente el/ })).toBeInTheDocument();
    expect(screen.getByText("2 de 2 sin nada para ese día")).toBeInTheDocument();
  });

  it("sin gente a cargo habla de lo suyo y no se cuenta a sí mismo", () => {
    pintar([persona(7, "Hugo")]);
    expect(screen.getByRole("heading", { name: /^Lo que ya tienes el/ })).toBeInTheDocument();
    expect(screen.queryByText(/1 de 1/)).toBeNull();
    expect(screen.getByRole("button", { name: "Planear a Hugo" })).toBeInTheDocument();
  });

  it("sin gente ni pendientes ese día la lista sobra", () => {
    const solo = { equipo: [persona(7, "Hugo")], otros: [], yaTienen: [] } as unknown as EquipoSupervision;
    expect(sobraLaLista(solo, [], 7)).toBe(true);
    expect(sobraLaLista(solo, [{ personaId: 7 }], 7)).toBe(false);
    expect(sobraLaLista({ ...solo, equipo: [persona(7, "Hugo"), persona(8, "Ana")] } as unknown as EquipoSupervision, [], 7)).toBe(false);
  });
});
