import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HoyDelEquipo from "./HoyDelEquipo";
import type { RenglonActividad } from "@/lib/actividades-lista";
import type { TeamBoardUser } from "@/lib/team-board-api";

const persona = (id: number, nombre: string, o: Partial<TeamBoardUser> = {}) =>
  ({ id, nombre, email: `${id}@x.mx`, avatarUrl: `/fotos/${id}.jpg`, puesto: null, status: "activo", currentActivity: null, clockInAt: null, workedMinutes: null, activityStartedAt: null, activityElapsedMinutes: null, openActivities: [], ...o }) as TeamBoardUser;
const r = (id: number, o: Partial<RenglonActividad>): RenglonActividad => ({
  id, titulo: `A${id}`, linea: "", estado: "Pendiente", tono: "neutral", personas: [{ id: 1, nombre: "Iván" }], href: "", peso: 3, ...o,
});

/** Maqueta «Actividades de hoy» aprobada (16-12-2026); Adam 17-12: «ya no tiene su pizarra bonita con fotos de todos». */
describe("Hoy del equipo: cifras, de qué son y el equipo con sus fotos", () => {
  const USERS = [
    persona(1, "Iván Camargo", { kpis: { asignadas: 4, cerradas: 3 } as never, enEsperaAprobacion: 2 }),
    persona(2, "Israel Ramos", { kpis: { asignadas: 3, cerradas: 1 } as never }),
  ];
  const RENGLONES = [
    r(1, { deQueEs: "PROYECTO", estado: "En curso", tono: "ok" }),
    r(2, { deQueEs: "TRASLADO", estado: "Atrasada", tono: "bad" }),
    r(3, { deQueEs: "TAREA" }),
  ];

  it("dice cuántas hay, cuántas esperan revisión, cuántas van en curso y cuántas tarde", () => {
    render(<HoyDelEquipo users={USERS} renglones={RENGLONES} ver="todas" onVer={vi.fn()} persona={null} onPersona={vi.fn()} />);
    const cifras = screen.getByRole("group", { name: "Actividades de hoy en cifras" });
    expect(within(cifras).getByText("actividades hoy").previousSibling).toHaveTextContent("3");
    expect(within(cifras).getByRole("link", { name: /2\s*por revisar/ })).toHaveAttribute("href", "/erp/pizarra?vista=revision");
    expect(within(cifras).getByText("en curso").previousSibling).toHaveTextContent("1");
    expect(within(cifras).getByText("van tarde").previousSibling).toHaveTextContent("1");
  });

  it("«por revisar» dice lo mismo que la pestaña cuando la bandeja ya cargó", () => {
    render(<HoyDelEquipo users={USERS} renglones={RENGLONES} ver="todas" onVer={vi.fn()} persona={null} onPersona={vi.fn()} porRevisar={1} />);
    const cifras = screen.getByRole("group", { name: "Actividades de hoy en cifras" });
    expect(within(cifras).getByRole("link", { name: /1\s*por revisar/ })).toBeInTheDocument();
  });

  it("«en curso» lleva a «Qué hace cada quien» solo si le dan la dirección (dirección, Luis y Tere)", () => {
    const { rerender } = render(<HoyDelEquipo users={USERS} renglones={RENGLONES} ver="todas" onVer={vi.fn()} persona={null} onPersona={vi.fn()} />);
    const cifras = () => screen.getByRole("group", { name: "Actividades de hoy en cifras" });
    expect(within(cifras()).queryByRole("link", { name: /en curso/ })).toBeNull();
    rerender(<HoyDelEquipo users={USERS} renglones={RENGLONES} ver="todas" onVer={vi.fn()} persona={null} onPersona={vi.fn()} enCursoHref="/erp/actividades/ahora" />);
    expect(within(cifras()).getByRole("link", { name: /1\s*en curso/ })).toHaveAttribute("href", "/erp/actividades/ahora");
  });

  it("tocar un tipo filtra la lista; tocarlo otra vez la deja como estaba", () => {
    const onVer = vi.fn();
    const { rerender } = render(<HoyDelEquipo users={USERS} renglones={RENGLONES} ver="todas" onVer={onVer} persona={null} onPersona={vi.fn()} />);
    const traslado = screen.getByRole("button", { name: /1\s*Traslado/ });
    fireEvent.click(traslado);
    expect(onVer).toHaveBeenLastCalledWith("TRASLADO");
    rerender(<HoyDelEquipo users={USERS} renglones={RENGLONES} ver="TRASLADO" onVer={onVer} persona={null} onPersona={vi.fn()} />);
    expect(screen.getByRole("button", { name: /1\s*Traslado/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /1\s*Traslado/ }));
    expect(onVer).toHaveBeenLastCalledWith("todas");
  });

  it("cada persona con su foto y cuánto lleva; tocarla deja solo lo suyo", () => {
    const onPersona = vi.fn();
    render(<HoyDelEquipo users={USERS} renglones={RENGLONES} ver="todas" onVer={vi.fn()} persona={null} onPersona={onPersona} />);
    const equipo = screen.getByRole("list", { name: "Equipo hoy" });
    const ivan = within(equipo).getByRole("button", { name: /Iván/ });
    expect(ivan).toHaveTextContent("3 de 4");
    expect(ivan.querySelector("img")).toHaveAttribute("src", expect.stringContaining("/fotos/1.jpg"));
    fireEvent.click(ivan);
    expect(onPersona).toHaveBeenCalledWith(1);
  });
});
