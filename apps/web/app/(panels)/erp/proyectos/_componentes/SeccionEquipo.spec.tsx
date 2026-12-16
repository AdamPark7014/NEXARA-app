import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProyectoDetalle } from "@/lib/proyectos-api";

const api = vi.hoisted(() => ({
  agregarMiembro: vi.fn(async () => ({})),
  actualizarMiembro: vi.fn(async () => ({})),
  quitarMiembro: vi.fn(async () => ({})),
}));
vi.mock("@/lib/proyectos-api", async (original) => ({ ...(await original<object>()), ...api }));

import SeccionEquipo from "./SeccionEquipo";
import { pestanaDePendiente } from "./CompletarFicha";

/**
 * Punto 3.9 (Adam, 13-12-2026): «cada uno tiene que tener un rol asignado dentro del proyecto, qué van a hacer
 * cada quien desde un inicio y a qué se va a dedicar cada persona».
 */
const persona = (id: number, nombre: string) => ({ id, nombre, puesto: "Instalador", email: null });
const proyecto = {
  id: 7,
  responsableId: 1,
  responsable: persona(1, "David Soto"),
  members: [
    { id: 11, userId: 1, role: "RESPONSABLE", notas: null, user: persona(1, "David Soto") },
    { id: 12, userId: 2, role: "INSTALADOR", notas: "Tira el cableado de planta alta", user: persona(2, "Pedro Ruiz") },
    { id: 13, userId: 3, role: "INSTALADOR", notas: null, user: persona(3, "Juan Pérez") },
  ],
} as unknown as ProyectoDetalle;

function montar() {
  const mutar = vi.fn(async (fn: () => Promise<unknown>) => {
    await fn();
    return true;
  });
  render(
    <SeccionEquipo
      proyecto={proyecto}
      token="jwt"
      hoy="2026-12-16"
      ocupado={false}
      personas={[{ id: 4, nombre: "Ana López" }] as never}
      mutar={mutar as never}
      confirmar={() => undefined}
    />,
  );
  return { mutar };
}

describe("SeccionEquipo · qué hará cada quien", () => {
  beforeEach(() => vi.clearAllMocks());

  it("enseña lo que hará cada persona y avisa de quien aún no lo tiene", () => {
    montar();
    expect(screen.getByText("Tira el cableado de planta alta")).toBeTruthy();
    const juan = screen.getByText("Juan Pérez").closest("li") as HTMLElement;
    expect(within(juan).getByText("Falta decir qué hará")).toBeTruthy();
    // El responsable no lleva ese aviso.
    const david = screen.getAllByText("David Soto")[0].closest("li") as HTMLElement;
    expect(within(david).queryByText("Falta decir qué hará")).toBeNull();
    expect(screen.queryByText(/^Notas/)).toBeNull();
  });

  it("deja escribir lo que hará alguien que ya está en el equipo", async () => {
    montar();
    const campo = screen.getByLabelText("Qué hará Juan Pérez en el proyecto");
    fireEvent.change(campo, { target: { value: "  Coloca y configura las cámaras  " } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar lo que hará Juan Pérez" }));
    await waitFor(() => expect(api.actualizarMiembro).toHaveBeenCalledWith("jwt", 7, 3, { notas: "Coloca y configura las cámaras" }));
  });

  it("no suma a nadie sin decir qué hará", async () => {
    const { mutar } = montar();
    fireEvent.change(screen.getByLabelText("Persona"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Sumar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Di qué hará en el proyecto");
    expect(mutar).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Qué hará en el proyecto"), { target: { value: "Apoya en la instalación" } });
    fireEvent.click(screen.getByRole("button", { name: "Sumar" }));
    await waitFor(() => expect(api.agregarMiembro).toHaveBeenCalledWith("jwt", 7, { userId: 4, role: "INGENIERO", notas: "Apoya en la instalación" }));
  });

  it("el pendiente «Equipo con su papel» manda a la pestaña Equipo", () => {
    expect(pestanaDePendiente("equipo_con_papel")).toBe("equipo");
    expect(pestanaDePendiente("cronograma")).toBe("cronograma");
    expect(pestanaDePendiente("actividad")).toBe("actividades");
  });
});
