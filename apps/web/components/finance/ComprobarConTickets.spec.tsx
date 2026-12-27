import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchComprobacion: vi.fn(),
  subirTicketComprobacion: vi.fn(),
  corregirTicket: vi.fn(),
  quitarTicket: vi.fn(),
  juntarTickets: vi.fn(),
  separarTicket: vi.fn(),
  revisarTicket: vi.fn(),
  registrarFotoDeAntes: vi.fn(),
  leerFotoDeAntes: vi.fn(),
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
    await waitFor(() => expect(screen.getAllByText("$250.50")).toHaveLength(2));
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
    await waitFor(() => expect(screen.getAllByText("$250.50")).toHaveLength(1));
    unmount();
    api.fetchComprobacion.mockResolvedValue(con(dos, { puedeRevisar: true, puedeSubir: false }));
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByRole("button", { name: "Son dos gastos" })).toBeTruthy();
  });

  it("el que ya está en otro viático dice con cuál se repite y quien revisa lo contesta (22-12-2026)", async () => {
    const aviso = "Este ticket ya está en otro viático (número T-20450): el de Ana, «Comida», por $250.50, subido el 11 dic.";
    const repetido = ticket({ folioTicket: "T-20450", yaEstaEn: aviso, dudas: [aviso] });
    // Quien lo subió ve con cuál, sin poder darlo por bueno.
    api.fetchComprobacion.mockResolvedValue(con([repetido]));
    const { unmount } = render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByText(/el de Ana/)).toBeTruthy();
    expect(screen.getByText(/Núm\. T-20450/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Es otro gasto" })).toBeNull();
    unmount();

    api.fetchComprobacion.mockResolvedValue(con([{ ...repetido, puedeAprobar: true, puedeCorregir: true }], { puedeRevisar: true }));
    api.juntarTickets.mockResolvedValue(con([ticket({ estado: "RECHAZADO" })], { puedeRevisar: true }));
    api.revisarTicket.mockRejectedValueOnce(new ErrorConCodigo(aviso, "POSIBLE_MISMO_GASTO", 400)).mockResolvedValue({});
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver foto" }));
    const ventana = within(await screen.findByRole("dialog"));
    fireEvent.click(ventana.getByRole("button", { name: "Aprobar" }));
    // Con la foto a la vista: es otro gasto, o es el mismo.
    fireEvent.click(await ventana.findByRole("button", { name: "Es otro gasto: aprobar" }));
    await waitFor(() => expect(api.revisarTicket).toHaveBeenLastCalledWith("t", 1, { accion: "aprobar", distinto: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Es el mismo: rechazar" }));
    await waitFor(() => expect(api.juntarTickets).toHaveBeenCalledWith("t", 1));
    expect(await screen.findByText("Rechazado")).toBeTruthy();
  });

  it("quien revisa aprueba o rechaza cada ticket con su foto a la vista; quien gastó no ve esos botones", async () => {
    const pendiente = ticket({ puedeAprobar: true });
    api.fetchComprobacion.mockResolvedValueOnce(con([ticket({})]));
    const { unmount } = render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByRole("button", { name: "Ver foto" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aprobar/ })).toBeNull();
    unmount();

    const onRevisado = vi.fn();
    api.fetchComprobacion.mockResolvedValueOnce(con([pendiente], { puedeRevisar: true })).mockResolvedValue(con([ticket({ estado: "APROBADO" })], { puedeRevisar: true }));
    api.revisarTicket.mockResolvedValue({});
    render(<ComprobarConTickets token="t" viaticoId={5} onRevisado={onRevisado} />);
    expect(await screen.findByRole("button", { name: "Ver foto" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aprobar La Fonda de $250.50" }));
    await waitFor(() => expect(api.revisarTicket).toHaveBeenCalledWith("t", 1, { accion: "aprobar" }));
    expect(await screen.findByText("Aprobado")).toBeTruthy();
    expect(onRevisado).toHaveBeenCalledTimes(1);
  });

  it("dice cuánto va aprobado, en revisión y cuánto falta", async () => {
    const desglose = "Comprobado $0.00 de $1,000.00 · En revisión $589.00 · Falta $411.00";
    api.fetchComprobacion.mockResolvedValue({ viaticoId: 5, puedeSubir: false, iaDisponible: true, avance: avance({ desglose }), tickets: [] });
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    expect(await screen.findByText(desglose)).toBeTruthy();
  });

  it("la foto suelta de un viático de antes se aprueba con su total; quien gastó solo la ve", async () => {
    const base = { viaticoId: 5, puedeSubir: false, iaDisponible: true, avance: avance({ tickets: 0, comprobado: 0 }), tickets: [], fotoDeAntes: "/uploads/viatics/a.jpg" };
    const onRevisado = vi.fn();
    api.fetchComprobacion.mockResolvedValue({ ...base, puedeRegistrarFoto: true });
    api.leerFotoDeAntes.mockResolvedValue({ importe: null, mensaje: "No se alcanza a leer el total. Escríbelo tú." });
    api.registrarFotoDeAntes.mockResolvedValue({ ...base, fotoDeAntes: null });
    const { unmount } = render(<ComprobarConTickets token="t" viaticoId={5} onRevisado={onRevisado} />);
    fireEvent.click(await screen.findByRole("button", { name: "Revisar la foto" }));
    const ventana = within(await screen.findByRole("dialog"));
    expect(ventana.getByRole("img", { name: "Foto del gasto" })).toBeTruthy();
    const aprobar = ventana.getByRole("button", { name: "Aprobar" }) as HTMLButtonElement;
    expect(await ventana.findByText("No se alcanza a leer el total. Escríbelo tú.")).toBeTruthy();
    expect(aprobar.disabled).toBe(true);
    fireEvent.change(ventana.getByLabelText("Total del ticket"), { target: { value: "800.50" } });
    fireEvent.click(aprobar);
    await waitFor(() => expect(api.registrarFotoDeAntes).toHaveBeenCalledWith("t", 5, { accion: "aprobar", monto: 800.5 }));
    await waitFor(() => expect(onRevisado).toHaveBeenCalled());
    unmount();
    api.fetchComprobacion.mockResolvedValue({ ...base, puedeRegistrarFoto: false });
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver la foto" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
  });

  it("en la ventana de la foto también se aprueba o se rechaza con motivo", async () => {
    const t = { id: 7, tipo: "COMIDA", monto: 250, fechaHora: "2026-12-11T20:00:00Z", estacionComercio: "La Fonda", fotoUrl: "/uploads/viatico-tickets/a", estado: "PENDIENTE", dudas: [], puedeAprobar: true };
    api.fetchComprobacion.mockResolvedValue({ viaticoId: 5, puedeSubir: false, puedeRevisar: true, iaDisponible: true, avance: avance(), tickets: [t] });
    api.revisarTicket.mockResolvedValue({});
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver foto" }));
    const ventana = within(await screen.findByRole("dialog"));
    fireEvent.click(ventana.getByRole("button", { name: "Rechazar" }));
    expect((ventana.getByRole("button", { name: "Rechazar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(ventana.getByLabelText("Motivo del rechazo"), { target: { value: "No se lee" } });
    fireEvent.click(ventana.getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(api.revisarTicket).toHaveBeenCalledWith("t", 7, { accion: "rechazar", motivo: "No se lee" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("viendo la foto se corrige el importe y se aprueba; sin cambiarlo, solo se aprueba", async () => {
    const t = ticket({ puedeAprobar: true, puedeCorregir: true, dudas: ["La IA leyó otro total."] });
    api.fetchComprobacion.mockResolvedValue(con([t], { puedeRevisar: true }));
    api.revisarTicket.mockResolvedValue({});
    api.corregirTicket.mockResolvedValue({});
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    const abrir = async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Ver foto" }));
      return within(await screen.findByRole("dialog"));
    };
    let ventana = await abrir();
    expect((ventana.getByLabelText("Total del ticket") as HTMLInputElement).value).toBe("250.5");
    expect(ventana.getByText("La IA leyó otro total.")).toBeTruthy();
    fireEvent.click(ventana.getByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(api.revisarTicket).toHaveBeenCalledTimes(1));
    expect(api.corregirTicket).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    ventana = await abrir();
    fireEvent.change(ventana.getByLabelText("Total del ticket"), { target: { value: "260" } });
    expect(ventana.getByText(/Estaba registrado con \$250\.50/)).toBeTruthy();
    fireEvent.click(ventana.getByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(api.revisarTicket).toHaveBeenCalledTimes(2));
    expect(api.corregirTicket).toHaveBeenCalledWith("t", 1, 260);
    expect(api.corregirTicket.mock.invocationCallOrder[0]).toBeLessThan(api.revisarTicket.mock.invocationCallOrder[1]);
  });

  it("rechazar pide el motivo; si la API se niega, lo dice y enseña cómo quedó", async () => {
    api.fetchComprobacion.mockResolvedValue(con([ticket({ puedeAprobar: true })], { puedeRevisar: true }));
    api.revisarTicket.mockRejectedValueOnce(new ErrorConCodigo("Ya aprobaste otro ticket por $250.50 en este viático.", "POSIBLE_MISMO_GASTO", 400)).mockResolvedValue({});
    render(<ComprobarConTickets token="t" viaticoId={5} />);
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar La Fonda de $250.50" }));
    expect(await screen.findByText(/Ya aprobaste otro ticket/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Rechazar La Fonda de $250.50" }));
    fireEvent.change(await screen.findByRole("textbox", { name: /Motivo/ }), { target: { value: "No se lee" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Rechazar" }).at(-1)!);
    await waitFor(() => expect(api.revisarTicket).toHaveBeenLastCalledWith("t", 1, { accion: "rechazar", motivo: "No se lee" }));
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
