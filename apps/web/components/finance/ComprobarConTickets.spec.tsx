import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchComprobacion: vi.fn(),
  subirTicketComprobacion: vi.fn(),
}));
vi.mock("@/lib/gestion-viaticos-api", async (orig) => ({ ...(await orig<object>()), ...api }));
vi.mock("@/components/Toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import ComprobarConTickets from "./ComprobarConTickets";
import { ErrorConCodigo } from "@/lib/gestion-viaticos-api";

const avance = (o: Record<string, unknown> = {}) => ({
  entregado: 1000, comprobado: 589, aprobado: 0, enRevision: 1, falta: 411, excedente: 0, tickets: 1,
  completo: false, porcentaje: 59, mensaje: "Llevas $589.00 de $1,000.00. Te faltan $411.00 por comprobar.", ...o,
});

describe("ComprobarConTickets", () => {
  beforeEach(() => {
    api.fetchComprobacion.mockReset();
    api.subirTicketComprobacion.mockReset();
  });

  it("dice cuánto falta y enseña el ticket con su duda", async () => {
    api.fetchComprobacion.mockResolvedValue({
      viaticoId: 5, puedeSubir: true, iaDisponible: true, avance: avance(),
      tickets: [{ id: 1, tipo: "COMIDA", monto: 589, fechaHora: "2026-12-11T20:00:00Z", estacionComercio: "La Casa de Toño",
        fotoUrl: "/uploads/viatico-tickets/a", estado: "PENDIENTE", dudas: ["Parece repetido: ya hay un ticket igual en este viático."] }],
    });
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByText(/Te faltan \$411\.00 por comprobar/)).toBeTruthy();
    expect(screen.getByText("La Casa de Toño")).toBeTruthy();
    expect(screen.getByText(/Por revisar: Parece repetido/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Subir otro ticket/ })).toBeTruthy();
  });

  it("al completar da las gracias", async () => {
    api.fetchComprobacion.mockResolvedValue({
      viaticoId: 5, puedeSubir: true, iaDisponible: true,
      avance: avance({ comprobado: 1000, falta: 0, completo: true, porcentaje: 100, mensaje: "Ya comprobaste todos tus gastos, gracias." }),
      tickets: [],
    });
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByText("Ya comprobaste todos tus gastos, gracias.")).toBeTruthy();
  });

  it("si la IA no leyó el total, lo pide y reintenta con la misma foto", async () => {
    api.fetchComprobacion.mockResolvedValue({ viaticoId: 5, puedeSubir: true, iaDisponible: true, avance: avance({ tickets: 0, comprobado: 0 }), tickets: [] });
    api.subirTicketComprobacion
      .mockRejectedValueOnce(new ErrorConCodigo("No pude leer el total del ticket. Escríbelo tú.", "TICKET_SIN_TOTAL", 400))
      .mockResolvedValueOnce({ id: 2, monto: 120, dudas: [], avance: avance() });
    const { container } = render(<ComprobarConTickets token="t" viaticoId={5} />);
    await screen.findByRole("button", { name: /Subir/ });
    const foto = new File(["x"], "t.jpg", { type: "image/jpeg" });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [foto] } });
    expect(await screen.findByText(/No pude leer el total/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Total del ticket"), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.subirTicketComprobacion).toHaveBeenLastCalledWith("t", 5, foto, 120));
  });

  it("sin permiso no aparece", async () => {
    api.fetchComprobacion.mockRejectedValue(new Error("Solo quien gastó y administración ven la comprobación de este viático."));
    const { container } = render(<ComprobarConTickets token="t" viaticoId={5} />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});
