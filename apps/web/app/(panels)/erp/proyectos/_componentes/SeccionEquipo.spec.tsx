import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProyectoDetalle } from "@/lib/proyectos-api";

const api = vi.hoisted(() => ({
  agregarMiembro: vi.fn(async () => ({})),
  actualizarMiembro: vi.fn(async () => ({})),
  quitarMiembro: vi.fn(async () => ({})),
  ocupacionDePersona: vi.fn(async (): Promise<unknown> => ({ userId: 4, ocupado: false, puedesTraerla: true, proyectos: [] })),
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

/**
 * Punto 3.10 (Adam, 13-12-2026): «cuando te aparezca a quién puedes agregar en un proyecto, te aparezca que están en
 * otro proyecto y que si los pasas a ese proyecto se van a quitar del otro proyecto… solo lo pueden hacer los project
 * managers de los proyectos.»
 */
describe("SeccionEquipo · la persona ya está en otro proyecto", () => {
  beforeEach(() => vi.clearAllMocks());

  const EN_OTRO = {
    proyectoId: 4, titulo: "CCTV Plaza Norte", cliente: "Plaza Norte", estado: "ACTIVE", finPlaneado: null,
    actividadesAbiertas: 3, enEquipo: true, esResponsable: false, diasDeAtrasoSiSale: 5,
  };
  const elegirAna = async (respuesta: unknown) => {
    api.ocupacionDePersona.mockResolvedValue(respuesta);
    const r = montar();
    fireEvent.change(screen.getByLabelText("Persona"), { target: { value: "4" } });
    await waitFor(() => expect(api.ocupacionDePersona).toHaveBeenCalledWith("jwt", 7, 4));
    return r;
  };
  const sumar = () => {
    fireEvent.change(screen.getByLabelText("Qué hará en el proyecto"), { target: { value: "Coloca las cámaras" } });
    fireEvent.click(screen.getByRole("button", { name: "Sumar" }));
  };

  it("al elegirla dice en qué proyecto está y cuánto se atrasa aquel si sale", async () => {
    await elegirAna({ userId: 4, ocupado: true, puedesTraerla: true, proyectos: [EN_OTRO] });
    expect(await screen.findByText("Ana López está en «CCTV Plaza Norte» (Plaza Norte), con 3 actividades abiertas. Si sale, ese proyecto se atrasa 5 días.")).toBeTruthy();
  });

  it("quien lleva el proyecto la trae y sale del otro: viaja `moverDe`", async () => {
    await elegirAna({ userId: 4, ocupado: true, puedesTraerla: true, proyectos: [EN_OTRO] });
    const casilla = (await screen.findByLabelText("Pasarla a este proyecto: sale de «CCTV Plaza Norte»")) as HTMLInputElement;
    expect(casilla.checked).toBe(true);
    sumar();
    await waitFor(() =>
      expect(api.agregarMiembro).toHaveBeenCalledWith("jwt", 7, { userId: 4, role: "INGENIERO", notas: "Coloca las cámaras", moverDe: [4] }),
    );
  });

  it("si quita la palomita, queda en los dos proyectos", async () => {
    await elegirAna({ userId: 4, ocupado: true, puedesTraerla: true, proyectos: [EN_OTRO] });
    fireEvent.click(await screen.findByLabelText("Pasarla a este proyecto: sale de «CCTV Plaza Norte»"));
    sumar();
    await waitFor(() => expect(api.agregarMiembro).toHaveBeenCalledWith("jwt", 7, { userId: 4, role: "INGENIERO", notas: "Coloca las cámaras" }));
  });

  it("quien no lleva el proyecto no puede traerla: se le dice y no se manda `moverDe`", async () => {
    await elegirAna({ userId: 4, ocupado: true, puedesTraerla: false, proyectos: [EN_OTRO] });
    expect(await screen.findByText("Solo quien lleva este proyecto puede traerla de otro. Si la sumas, queda en los dos.")).toBeTruthy();
    expect(screen.queryByLabelText(/Pasarla a este proyecto/)).toBeNull();
    sumar();
    await waitFor(() => expect(api.agregarMiembro).toHaveBeenCalledWith("jwt", 7, { userId: 4, role: "INGENIERO", notas: "Coloca las cámaras" }));
  });

  it("si lleva el otro proyecto no se ofrece sacarla de allá", async () => {
    await elegirAna({ userId: 4, ocupado: true, puedesTraerla: true, proyectos: [{ ...EN_OTRO, esResponsable: true, diasDeAtrasoSiSale: null }] });
    expect(await screen.findByText("Ana López está en «CCTV Plaza Norte» (Plaza Norte), con 3 actividades abiertas. Lleva ese proyecto: se queda en los dos.")).toBeTruthy();
    expect(screen.queryByLabelText(/Pasarla a este proyecto/)).toBeNull();
  });

  // Adam, 16-12-2026: «que detecte cuando quieras poner a alguien en otro que ya está… planeado en esa misma fecha».
  it("si aquel proyecto cae en las mismas fechas lo dice primero, con sus fechas", async () => {
    await elegirAna({
      userId: 4, ocupado: true, puedesTraerla: true, cruces: 1,
      proyectos: [{ ...EN_OTRO, inicioPlaneado: "2027-01-15T00:00:00.000Z", finPlaneado: "2027-02-10T00:00:00.000Z", seCruza: true }],
    });
    expect(
      await screen.findByText(
        "Ana López está en «CCTV Plaza Norte» (Plaza Norte) del 15 ene al 10 feb: se cruza con las fechas de este, con 3 actividades abiertas allá. Si sale, ese proyecto se atrasa 5 días.",
      ),
    ).toBeTruthy();
  });

  it("de un proyecto en otras fechas no la saca: queda en los dos sin tocar nada", async () => {
    await elegirAna({
      userId: 4, ocupado: true, puedesTraerla: true, cruces: 0,
      proyectos: [{ ...EN_OTRO, inicioPlaneado: "2026-11-01T00:00:00.000Z", finPlaneado: "2026-12-01T00:00:00.000Z", seCruza: false }],
    });
    expect(await screen.findByText("Ana López está en «CCTV Plaza Norte» (Plaza Norte) en otras fechas (del 1 nov al 1 dic): no se cruza con este, puede estar en los dos.")).toBeTruthy();
    const casilla = (await screen.findByLabelText("Pasarla a este proyecto: sale de «CCTV Plaza Norte»")) as HTMLInputElement;
    expect(casilla.checked).toBe(false);
    sumar();
    await waitFor(() => expect(api.agregarMiembro).toHaveBeenCalledWith("jwt", 7, { userId: 4, role: "INGENIERO", notas: "Coloca las cámaras" }));
  });

  it("si está libre no aparece ningún aviso, y si la consulta falla igual se puede sumar", async () => {
    await elegirAna({ userId: 4, ocupado: false, puedesTraerla: true, proyectos: [] });
    expect(screen.queryByText(/está en «/)).toBeNull();

    vi.clearAllMocks();
    document.body.innerHTML = "";
    api.ocupacionDePersona.mockRejectedValue(new Error("sin red"));
    montar();
    fireEvent.change(screen.getByLabelText("Persona"), { target: { value: "4" } });
    await waitFor(() => expect(api.ocupacionDePersona).toHaveBeenCalled());
    sumar();
    await waitFor(() => expect(api.agregarMiembro).toHaveBeenCalledWith("jwt", 7, { userId: 4, role: "INGENIERO", notas: "Coloca las cámaras" }));
  });
});
