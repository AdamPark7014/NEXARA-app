import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchComprobacion: vi.fn(),
  subirTicketComprobacion: vi.fn(),
  corregirTicket: vi.fn(),
  quitarTicket: vi.fn(),
  juntarTickets: vi.fn(),
  separarTicket: vi.fn(),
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
    Object.values(api).forEach((f) => f.mockReset());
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

  it("con tickets de más no se pinta como terminado", async () => {
    api.fetchComprobacion.mockResolvedValue({
      viaticoId: 5, puedeSubir: true, iaDisponible: true,
      avance: avance({ comprobado: 1500, falta: 0, excedente: 500, completo: true, porcentaje: 100, mensaje: "Tus tickets suman $1,500.00 de $1,000.00." }),
      tickets: [],
    });
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect((await screen.findByText(/Tus tickets suman/)).getAttribute("data-completo")).toBeNull();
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

  const ticket = (o: Record<string, unknown>) => ({
    id: 1, tipo: "COMIDA", monto: 250.5, fechaHora: "2026-12-11T20:00:00Z", estacionComercio: "La Fonda",
    fotoUrl: "/uploads/viatico-tickets/a", estado: "PENDIENTE", dudas: [], ...o,
  });
  const con = (tickets: unknown[], o: Record<string, unknown> = {}) => ({ viaticoId: 5, puedeSubir: true, iaDisponible: true, avance: avance(), tickets, ...o });

  it("el voucher y la nota salen como un gasto con dos papeles, y se pueden separar", async () => {
    api.fetchComprobacion.mockResolvedValue(
      con([ticket({}), ticket({ id: 2, estado: "RESPALDO", respaldoDeId: 1, estacionComercio: "Operadora SA", puedeSeparar: true })]),
    );
    api.separarTicket.mockResolvedValue(con([ticket({}), ticket({ id: 2 })]));
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findAllByText("$250.50")).toHaveLength(1);
    expect(screen.getByText(/Otro papel del mismo gasto \(Operadora SA\): no se suma/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Es otro gasto" }));
    await waitFor(() => expect(api.separarTicket).toHaveBeenCalledWith("t", 2));
    expect(await screen.findAllByText("$250.50")).toHaveLength(2);
  });

  it("pregunta si dos tickets del mismo importe son el mismo gasto; solo quien revisa dice que son dos", async () => {
    const dos = [ticket({}), ticket({ id: 2, mismoGastoQue: 1, puedeJuntar: true })];
    api.fetchComprobacion.mockResolvedValue(con(dos));
    api.juntarTickets.mockResolvedValue(con([ticket({}), ticket({ id: 2, estado: "RESPALDO", respaldoDeId: 1 })]));
    const { unmount } = render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByText(/¿Es el mismo gasto\?/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Son dos gastos" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Es el mismo gasto" }));
    await waitFor(() => expect(api.juntarTickets).toHaveBeenCalledWith("t", 2, 1));
    expect(await screen.findAllByText("$250.50")).toHaveLength(1);
    unmount();
    api.fetchComprobacion.mockResolvedValue(con(dos, { puedeRevisar: true, puedeSubir: false }));
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByRole("button", { name: "Son dos gastos" })).toBeTruthy();
  });

  it("corrige el importe y quita un ticket que nadie ha revisado; lo revisado no se toca", async () => {
    api.fetchComprobacion.mockResolvedValue(
      con([ticket({ puedeCorregir: true, puedeQuitar: true }), ticket({ id: 2, monto: 80, estado: "APROBADO", puedeCorregir: false, puedeQuitar: false })]),
    );
    api.corregirTicket.mockResolvedValue(con([ticket({ monto: 205.5, puedeCorregir: true, puedeQuitar: true })]));
    api.quitarTicket.mockResolvedValue(con([]));
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    fireEvent.click(await screen.findByRole("button", { name: "Corregir importe" }));
    fireEvent.change(screen.getByLabelText("Importe correcto de La Fonda"), { target: { value: "205.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.corregirTicket).toHaveBeenCalledWith("t", 1, 205.5));
    fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));
    expect(api.quitarTicket).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(api.quitarTicket).toHaveBeenCalledWith("t", 1));
  });

  it("si alguien lo revisó mientras tanto, dice por qué y vuelve a cargar", async () => {
    api.fetchComprobacion.mockResolvedValue(con([ticket({ puedeCorregir: true })]));
    api.corregirTicket.mockRejectedValue(new Error("Este ticket ya lo revisó administración y no se puede cambiar."));
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    fireEvent.click(await screen.findByRole("button", { name: "Corregir importe" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/ya lo revisó administración/)).toBeTruthy();
    expect(api.fetchComprobacion).toHaveBeenCalledTimes(2);
  });
});
