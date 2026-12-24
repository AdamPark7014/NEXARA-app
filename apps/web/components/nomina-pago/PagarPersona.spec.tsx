import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FilaPeriodo, PersonaPeriodo } from "@/lib/pago-periodo-api";

const { persona, pagar } = vi.hoisted(() => ({ persona: vi.fn(), pagar: vi.fn() }));
vi.mock("@/lib/pago-periodo-api", async (orig) => ({ ...(await orig<typeof import("@/lib/pago-periodo-api")>()), personaPeriodo: persona, pagarPeriodo: pagar }));
import PagarPersona from "./PagarPersona";

const RANGO = { desde: "2026-12-01", hasta: "2026-12-15" };
const FILA = { userId: 5, nombre: "Bruno Lara" } as FilaPeriodo;
const cuenta = (x: Partial<PersonaPeriodo> = {}): PersonaPeriodo => ({
  ...RANGO, userId: 5, nombre: "Bruno Lara", puesto: null, titulo: "", renglones: [{ concepto: "Sueldo del periodo", detalle: null, importe: 7000 }], total: 7000,
  asistencia: null, sugeridos: [{ fecha: "2026-12-03", concepto: "Falta injustificada · JUEVES 03/12", monto: 500 }], dias: [], avisos: [], pagado: null, historial: [], ...x,
});
const abrir = (otras = vi.fn()) => render(<PagarPersona token="t" persona={FILA} rango={RANGO} onCerrar={vi.fn()} onCambio={vi.fn()} onOtrasFechas={otras} />);

describe("PagarPersona", () => {
  beforeEach(() => {
    persona.mockReset().mockResolvedValue(cuenta());
    pagar.mockReset().mockResolvedValue({ ok: true, id: 1, reciboId: 2, aviso: null });
  });

  it("descuenta lo marcado y paga ese total en efectivo", async () => {
    abrir();
    fireEvent.click(await screen.findByLabelText(/Falta injustificada/));
    fireEvent.click(screen.getByText("Efectivo"));
    fireEvent.click(screen.getByRole("button", { name: "Pagar $6,500.00" }));
    await waitFor(() => expect(pagar).toHaveBeenCalledWith("t", expect.objectContaining({ userId: 5, total: 6500, forma: "efectivo", descontar: ["2026-12-03"], ajuste: null }), null));
  });

  it("sin comprobante no manda una transferencia", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Pagar $7,000.00" }));
    expect(await screen.findByText(/Adjunta el comprobante/)).toBeInTheDocument();
    expect(pagar).not.toHaveBeenCalled();
  });

  it("lo ya pagado no se vuelve a pagar; ofrece los días que faltan", async () => {
    persona.mockResolvedValue(cuenta({ pagado: { tipo: "semana", id: 1, desde: "2026-11-30", hasta: "2026-12-06", texto: "Pagado del 30 de noviembre al 6 de diciembre de 2026" } }));
    const otras = vi.fn();
    abrir(otras);
    fireEvent.click(await screen.findByRole("button", { name: /Pagar lo que falta/ }));
    expect(otras).toHaveBeenCalledWith({ desde: "2026-12-07", hasta: "2026-12-15" });
    expect(screen.queryByText("Cómo se paga")).toBeNull();
  });
});
