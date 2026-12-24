import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/ausencias-api";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 3, token: "tok", email: "rh@equipo.test" } }) }));
vi.mock("@/lib/horarios-api", async () => ({ ...(await vi.importActual<object>("@/lib/horarios-api")), hoyMx: () => "2026-12-24" }));
vi.mock("@/lib/ausencias-api", async () => {
  const real = await vi.importActual<typeof api>("@/lib/ausencias-api");
  return { ...real, calendarioAusencias: vi.fn(), misAusencias: vi.fn(), asignarAusencias: vi.fn(), decidirAusencia: vi.fn(), solicitarAusencia: vi.fn(), quitarAusencias: vi.fn() };
});

import AusenciasPage from "./page";

const m = vi.mocked(api);
const persona = (id: number, nombre: string, puedeAsignar = true): api.PersonaAusencias => ({ id, nombre, puesto: null, avatarUrl: null, diasLaborables: [1, 2, 3, 4, 5], puedeAsignar });
const pedida: api.Ausencia = {
  id: 9, userId: 1, tipo: "PERSONAL", etiqueta: "Permiso con goce", estado: "PENDING", desde: "2026-12-28", hasta: "2026-12-28", dias: 0,
  horaDesde: "16:00", horaHasta: "18:00", motivo: "Cita médica", motivoRechazo: null, decidio: null, puedeDecidir: true,
};
const calendario = (extra: Partial<api.CalendarioAusencias> = {}): api.CalendarioAusencias => ({
  desde: "2026-12-01", hasta: "2026-12-31", hoy: "2026-12-24", administra: true, festivos: [{ fecha: "2026-12-25", nombre: "Navidad" }],
  personas: [persona(1, "Raúl"), persona(2, "Tomás"), persona(3, "Marta", false)], ausencias: [], pendientes: 0, ...extra,
});

describe("Vacaciones y permisos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.calendarioAusencias.mockResolvedValue(calendario());
    m.misAusencias.mockResolvedValue({ hoy: "2026-12-24", vacacionesDelAnio: 0, proximas: [], anteriores: [] });
  });

  it("da días distintos a varias personas de una sola vez", async () => {
    m.asignarAusencias.mockResolvedValue({ creadas: [1, 2], omitidos: [] });
    render(<AusenciasPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Raúl, lunes 28: trabaja" }));
    fireEvent.click(screen.getByRole("button", { name: "Raúl, martes 29: trabaja" }));
    fireEvent.click(screen.getByRole("button", { name: "Tomás, jueves 31: trabaja" }));
    fireEvent.click(screen.getByRole("button", { name: "Dar días" }));
    fireEvent.click(await screen.findByRole("button", { name: "Dar 3 días" }));
    await waitFor(() =>
      expect(m.asignarAusencias).toHaveBeenCalledWith("tok", {
        tipo: "VACATION",
        asignaciones: [
          { userId: 1, fechas: ["2026-12-28", "2026-12-29"] },
          { userId: 2, fechas: ["2026-12-31"] },
        ],
        motivo: undefined,
      }),
    );
  });

  it("nadie se da días a sí mismo desde el calendario", async () => {
    render(<AusenciasPage />);
    await screen.findByRole("button", { name: "Raúl, lunes 28: trabaja" });
    expect(screen.queryByRole("button", { name: /^Marta, lunes 28/ })).toBeNull();
  });

  it("dice qué días no se dieron y por qué", async () => {
    m.asignarAusencias.mockResolvedValue({ creadas: [], omitidos: [{ userId: 1, nombre: "Raúl", fecha: "2026-12-28", motivo: "Ya tiene vacaciones" }] });
    render(<AusenciasPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Raúl, lunes 28: trabaja" }));
    fireEvent.click(screen.getByRole("button", { name: "Dar días" }));
    fireEvent.click(await screen.findByRole("button", { name: "Dar el día" }));
    expect(await screen.findByText("28 dic: Ya tiene vacaciones")).toBeInTheDocument();
  });

  it("autoriza con un toque y rechaza solo con motivo", async () => {
    m.calendarioAusencias.mockResolvedValue(calendario({ ausencias: [pedida], pendientes: 1 }));
    render(<AusenciasPage />);
    const seccion = await screen.findByRole("region", { name: "Por autorizar" });
    expect(within(seccion).getByText(/Lunes 28 dic, de 16:00 a 18:00/)).toBeInTheDocument();
    fireEvent.click(within(seccion).getByRole("button", { name: "Rechazar" }));
    expect(within(seccion).getByRole("button", { name: "Rechazar" })).toBeDisabled();
    fireEvent.change(within(seccion).getByLabelText("Por qué no"), { target: { value: "Hay entrega" } });
    fireEvent.click(within(seccion).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(m.decidirAusencia).toHaveBeenCalledWith("tok", 9, false, "Hay entrega"));
  });

  it("quien no tiene equipo se queda en lo suyo y puede pedir", async () => {
    m.calendarioAusencias.mockRejectedValue(new Error('{"statusCode":403,"message":"Aquí solo entra quien tiene equipo a su cargo."}'));
    m.solicitarAusencia.mockResolvedValue({ id: 1 });
    render(<AusenciasPage />);
    expect(await screen.findByText("No tienes días pedidos")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Qué ver" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pedir días para mí" }));
    fireEvent.click(screen.getByRole("button", { name: "Salir antes o unas horas" }));
    fireEvent.click(screen.getByRole("button", { name: "lunes 28" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Cita médica" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    await waitFor(() =>
      expect(m.solicitarAusencia).toHaveBeenCalledWith("tok", {
        tipo: "PERSONAL", desde: "2026-12-28", hasta: "2026-12-28", horaDesde: "16:00", horaHasta: "18:00", motivo: "Cita médica",
      }),
    );
  });
});
