import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/nomina-pago-api";
import * as recibosApi from "@/lib/recibos-nomina";
import PagoSemanal from "./PagoSemanal";

vi.mock("@/lib/nomina-pago-api", async () => {
  const real = await vi.importActual<typeof api>("@/lib/nomina-pago-api");
  return { ...real, semanaPago: vi.fn(), detallePago: vi.fn(), ajustarPago: vi.fn(), registrarPago: vi.fn() };
});

vi.mock("@/lib/recibos-nomina", async () => {
  const real = await vi.importActual<typeof recibosApi>("@/lib/recibos-nomina");
  return { ...real, recibosDeSemana: vi.fn(), emitirRecibo: vi.fn() };
});
vi.mock("@/components/Toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

import { toast } from "@/components/Toast";

const m = vi.mocked(api);
const r = vi.mocked(recibosApi);
const saldo = { sugerido: 2640, ajustes: 150, final: 2790, pagado: 1500, saldo: 1290 };
const semana = (extra: Partial<api.SemanaPago> = {}): api.SemanaPago => ({
  semana: { inicio: "2026-11-16", fin: "2026-11-22", estado: "BORRADOR" },
  montosOcultos: false,
  puedeAjustar: true,
  puedeRegistrar: true,
  filas: [{ userId: 5, nombre: "Efraín", puesto: null, area: "Instalación", extraPendienteMin: 45, saldo, estado: "parcial" }],
  totales: { ...saldo, porPagar: 1, completas: 0, parciales: 1 },
  ...extra,
});
const detalle = (extra: Partial<api.DetallePagoSemanal> = {}): api.DetallePagoSemanal => ({
  semana: "2026-11-16",
  fin: "2026-11-22",
  userId: 5,
  nombre: "Efraín",
  estadoSemana: "BORRADOR",
  puedeAjustar: true,
  puedeRegistrar: true,
  saldo,
  estado: "parcial",
  extraPendienteMin: 45,
  comoSeCalculo: [{ clave: "sueldo", titulo: "Sueldo de la semana", monto: 2640, detalle: "Semana completa" }],
  movimientos: [{ id: "a1", tipo: "ajuste", monto: 150, motivo: "Cubrió guardia", autorNombre: "Paulina", at: "2026-11-23T16:00:00Z" }],
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.semanaPago.mockResolvedValue(semana());
  m.detallePago.mockResolvedValue(detalle());
  m.registrarPago.mockResolvedValue({ ok: true, id: 1, pagoId: null, aviso: null });
  m.ajustarPago.mockResolvedValue({ ok: true });
  // Por omisión quien mira no tiene los recibos de la semana (403): la columna «Recibo» no aparece.
  r.recibosDeSemana.mockRejectedValue(new Error("403"));
});

const abrir = async (u: ReturnType<typeof userEvent.setup>) => {
  render(<PagoSemanal token="t" semana="2026-11-16" />);
  await u.click(await screen.findByRole("button", { name: "Ver el cálculo de Efraín" }));
  const panel = await screen.findByRole("dialog");
  await within(panel).findByText("Saldo por pagar");
  return panel;
};

describe("PagoSemanal", () => {
  it("explica el cálculo con sus ajustes y la extra sin autorizar", async () => {
    const panel = await abrir(userEvent.setup());
    expect(within(panel).getByText("Sueldo de la semana")).toBeInTheDocument();
    expect(within(panel).getByText(/Cubrió guardia\. Lo puso Paulina, lunes 23/)).toBeInTheDocument();
    expect(within(panel).getByText(/Quedan 45 min extra sin autorizar/)).toBeInTheDocument();
  });

  it("registra con el saldo propuesto y no manda más de lo que falta", async () => {
    const u = userEvent.setup();
    const panel = await abrir(u);
    await u.click(within(panel).getByRole("button", { name: "Registrar pago" }));
    const monto = within(panel).getByLabelText(/^Monto/);
    expect(monto).toHaveValue("1290.00");
    fireEvent.change(monto, { target: { value: "1,290.01" } });
    await u.click(within(panel).getByRole("button", { name: /^Registrar \$/ }));
    expect(await within(panel).findByText(/Solo faltan \$1,290\.00/)).toBeInTheDocument();
    expect(m.registrarPago).not.toHaveBeenCalled();
    fireEvent.change(monto, { target: { value: "1,290.00" } });
    await u.dblClick(within(panel).getByRole("button", { name: "Registrar $1,290.00" }));
    await waitFor(() => expect(m.registrarPago).toHaveBeenCalledTimes(1));
    expect(m.registrarPago.mock.calls[0][1]).toMatchObject({ semana: "2026-11-16", userId: 5, monto: 1290, forma: "transferencia" });
  });

  it("si el pago falla, conserva lo escrito y vuelve a leer el saldo", async () => {
    const u = userEvent.setup();
    const panel = await abrir(u);
    await u.click(within(panel).getByRole("button", { name: "Registrar pago" }));
    m.registrarPago.mockRejectedValueOnce(new Error("Solo faltan $500.00 por pagar"));
    await u.click(within(panel).getByRole("button", { name: "Registrar $1,290.00" }));
    expect(await within(panel).findByText(/Solo faltan \$500\.00/)).toBeInTheDocument();
    expect(within(panel).getByLabelText(/^Monto/)).toHaveValue("1290.00");
    expect(m.detallePago).toHaveBeenCalledTimes(2);
  });

  it("el ajuste pide monto y motivo", async () => {
    const u = userEvent.setup();
    const panel = await abrir(u);
    await u.click(within(panel).getByRole("button", { name: "Ajustar" }));
    await u.click(within(panel).getByRole("button", { name: "Guardar ajuste" }));
    expect(await within(panel).findByText(/Escribe cuánto/)).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText(/Cuánto sumar/), { target: { value: "-120" } });
    fireEvent.change(within(panel).getByLabelText("Motivo"), { target: { value: "Herramienta perdida" } });
    await u.click(within(panel).getByRole("button", { name: "Guardar ajuste" }));
    await waitFor(() => expect(m.ajustarPago).toHaveBeenCalledWith("t", { semana: "2026-11-16", userId: 5, monto: -120, motivo: "Herramienta perdida" }));
  });

  it("sin permiso solo se ve el cálculo; con montos ocultos no hay cifras", async () => {
    m.semanaPago.mockResolvedValue(semana({ puedeRegistrar: false, puedeAjustar: false }));
    m.detallePago.mockResolvedValue(detalle({ puedeRegistrar: false, puedeAjustar: false }));
    const panel = await abrir(userEvent.setup());
    expect(within(panel).queryByRole("button", { name: "Registrar pago" })).toBeNull();
    expect(within(panel).queryByRole("button", { name: "Ajustar" })).toBeNull();
  });

  it("montos ocultos y error de carga no se confunden con vacío", async () => {
    m.semanaPago.mockResolvedValueOnce(semana({ montosOcultos: true, totales: null, filas: [] }));
    const { unmount } = render(<PagoSemanal token="t" semana="2026-11-16" />);
    expect(await screen.findByText("Montos ocultos")).toBeInTheDocument();
    // La API le niega los recibos a quien no ve montos: no se piden.
    expect(r.recibosDeSemana).not.toHaveBeenCalled();
    unmount();
    m.semanaPago.mockRejectedValueOnce(new Error("HTTP 500"));
    render(<PagoSemanal token="t" semana="2026-11-16" />);
    expect(await screen.findByText("No se pudieron cargar los pagos")).toBeInTheDocument();
  });

  it("leerMonto acepta formatos de pesos y rechaza lo demás", () => {
    expect(api.leerMonto("$1,234.50")).toBe(1234.5);
    expect(api.leerMonto("−120")).toBe(-120);
    for (const t of ["", "abc", "1.234", "1e5"]) expect(api.leerMonto(t)).toBeNull();
  });
});

const reciboDe = (extra: Partial<recibosApi.ReciboNomina> = {}): recibosApi.ReciboNomina => ({
  id: 31,
  folio: "RN-2026-00031",
  estado: "PENDIENTE_FIRMA",
  userId: 7,
  nombre: "Laura Méndez",
  puesto: null,
  semana: "2026-11-16",
  fin: "2026-11-22",
  total: 3000,
  totalLetra: "(tres mil pesos 00/100 M.N.)",
  moneda: "MXN",
  pagos: [],
  emitidoAt: "2026-11-23T15:00:00Z",
  emitidoPor: "Christian",
  firmadoAt: null,
  firmaEmpleadoUrl: null,
  anuladoAt: null,
  motivoAnulacion: null,
  huella: "ABCD1234",
  correos: [],
  puedeFirmar: false,
  puedeAnular: true,
  puedeReenviar: true,
  ...extra,
});
const pagadaCompleta = { sugerido: 3000, ajustes: 0, final: 3000, pagado: 3000, saldo: 0 };
const tresPersonas = () =>
  semana({
    filas: [
      { userId: 5, nombre: "Efraín", puesto: null, area: "Instalación", extraPendienteMin: 0, saldo, estado: "parcial" },
      { userId: 6, nombre: "Paulina", puesto: null, area: "Oficina", extraPendienteMin: 0, saldo: pagadaCompleta, estado: "pagado" },
      { userId: 7, nombre: "Laura", puesto: null, area: "Oficina", extraPendienteMin: 0, saldo: pagadaCompleta, estado: "pagado" },
    ],
    totales: { ...saldo, porPagar: 1, completas: 2, parciales: 1 },
  });

describe("PagoSemanal · recibos de nómina", () => {
  it("sin permiso para los recibos no hay columna ni botones de recibo", async () => {
    render(<PagoSemanal token="t" semana="2026-11-16" />);
    await screen.findByRole("button", { name: "Ver el cálculo de Efraín" });
    expect(screen.queryByRole("columnheader", { name: "Recibo" })).toBeNull();
    expect(screen.queryByText("Emitir recibo")).toBeNull();
  });

  it("muestra el recibo de cada persona, su liga y «Emitir recibo» solo a quien ya cobró todo y no tiene uno vigente", async () => {
    m.semanaPago.mockResolvedValue(tresPersonas());
    r.recibosDeSemana.mockResolvedValue({ items: [reciboDe()], puedeEmitir: true });
    render(<PagoSemanal token="t" semana="2026-11-16" />);
    expect(await screen.findByRole("columnheader", { name: "Recibo" })).toBeInTheDocument();
    const filas = screen.getAllByRole("row");
    const de = (nombre: string) => filas.find((f) => within(f).queryByText(nombre))!;

    // Efraín debe todavía: sin recibo y sin botón.
    expect(within(de("Efraín")).getByText("Sin recibo")).toBeInTheDocument();
    expect(within(de("Efraín")).queryByRole("button", { name: /Emitir recibo/ })).toBeNull();
    // Paulina pagó todo y no tiene recibo: se le puede emitir.
    expect(within(de("Paulina")).getByText("Sin recibo")).toBeInTheDocument();
    expect(within(de("Paulina")).getByRole("button", { name: "Emitir recibo de Paulina" })).toBeInTheDocument();
    // Laura ya tiene uno por firmar: estado y liga, sin emitir otro.
    expect(within(de("Laura")).getByText("Por firmar")).toBeInTheDocument();
    expect(within(de("Laura")).getByRole("link", { name: "Ver recibo RN-2026-00031 de Laura" })).toHaveAttribute("href", "/erp/recibos-nomina/31");
    expect(within(de("Laura")).queryByRole("button", { name: /Emitir recibo/ })).toBeNull();
  });

  it("quien no puede emitir no ve el botón aunque la semana esté pagada", async () => {
    m.semanaPago.mockResolvedValue(tresPersonas());
    r.recibosDeSemana.mockResolvedValue({ items: [], puedeEmitir: false });
    render(<PagoSemanal token="t" semana="2026-11-16" />);
    await screen.findByRole("columnheader", { name: "Recibo" });
    expect(screen.queryByRole("button", { name: /Emitir recibo/ })).toBeNull();
  });

  it("emitir pide confirmación, manda el recibo a firma, avisa con liga y vuelve a leer la semana", async () => {
    m.semanaPago.mockResolvedValue(tresPersonas());
    r.recibosDeSemana.mockResolvedValue({ items: [], puedeEmitir: true });
    r.emitirRecibo.mockResolvedValue(reciboDe({ id: 44, folio: "RN-2026-00044", userId: 6, nombre: "Paulina" }));
    const u = userEvent.setup();
    render(<PagoSemanal token="t" semana="2026-11-16" />);
    await u.click(await screen.findByRole("button", { name: "Emitir recibo de Paulina" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(r.emitirRecibo).not.toHaveBeenCalled();
    const lecturas = r.recibosDeSemana.mock.calls.length;
    await u.click(within(dialogo).getByRole("button", { name: "Emitir recibo" }));
    await waitFor(() => expect(r.emitirRecibo).toHaveBeenCalledWith("t", { semana: "2026-11-16", userId: 6 }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Recibo enviado para firma", action: expect.objectContaining({ label: "Ver recibo" }) }),
      ),
    );
    await waitFor(() => expect(r.recibosDeSemana.mock.calls.length).toBeGreaterThan(lecturas));
  });

  it("un 409 al emitir (ya hay uno o falta saldo) se dice con el mensaje del servidor", async () => {
    m.semanaPago.mockResolvedValue(tresPersonas());
    r.recibosDeSemana.mockResolvedValue({ items: [], puedeEmitir: true });
    r.emitirRecibo.mockRejectedValue(new recibosApi.ErrorDeRecibos("La semana todavía tiene saldo por pagar", 409));
    const u = userEvent.setup();
    render(<PagoSemanal token="t" semana="2026-11-16" />);
    await u.click(await screen.findByRole("button", { name: "Emitir recibo de Paulina" }));
    await u.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Emitir recibo" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La semana todavía tiene saldo por pagar"));
  });

  it("al registrar el pago que completa la semana avisa «Recibo enviado para firma» con liga al recibo", async () => {
    m.registrarPago.mockResolvedValue({ ok: true, id: 1, pagoId: 3, aviso: null, reciboId: 52 });
    const u = userEvent.setup();
    const panel = await abrir(u);
    await u.click(within(panel).getByRole("button", { name: "Registrar pago" }));
    await u.click(within(panel).getByRole("button", { name: "Registrar $1,290.00" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Recibo enviado para firma",
          message: expect.stringContaining("Efraín"),
          action: expect.objectContaining({ label: "Ver recibo" }),
        }),
      ),
    );
  });

  it("un pago que no completa la semana solo dice «Pago registrado.»", async () => {
    m.registrarPago.mockResolvedValue({ ok: true, id: 1, pagoId: null, aviso: null, reciboId: null });
    const u = userEvent.setup();
    const panel = await abrir(u);
    await u.click(within(panel).getByRole("button", { name: "Registrar pago" }));
    await u.click(within(panel).getByRole("button", { name: "Registrar $1,290.00" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Pago registrado."));
  });

  it("el campo del comprobante se llama «Adjuntar comprobante (PDF o imagen)» y acepta PDF e imágenes", async () => {
    const u = userEvent.setup();
    const panel = await abrir(u);
    await u.click(within(panel).getByRole("button", { name: "Registrar pago" }));
    const campo = within(panel).getByLabelText("Adjuntar comprobante (PDF o imagen)") as HTMLInputElement;
    expect(campo.type).toBe("file");
    expect(campo.accept).toContain("application/pdf");
    expect(campo.accept).toContain("image/png");
  });
});
