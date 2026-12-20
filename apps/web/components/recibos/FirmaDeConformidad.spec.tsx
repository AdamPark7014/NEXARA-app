import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/recibos-nomina";
import FirmaDeConformidad from "./FirmaDeConformidad";
import { instalarPointerEvent } from "./test-puntero";

instalarPointerEvent();

vi.mock("@/lib/recibos-nomina", async () => {
  const real = await vi.importActual<typeof api>("@/lib/recibos-nomina");
  return { ...real, firmarRecibo: vi.fn() };
});
const m = vi.mocked(api);

const recibo = (extra: Partial<api.ReciboNomina> = {}): api.ReciboNomina => ({
  id: 4,
  folio: "RN-2026-00004",
  estado: "PENDIENTE_FIRMA",
  userId: 5,
  nombre: "Efraín Pérez",
  puesto: null,
  semana: "2026-12-14",
  fin: "2026-12-20",
  total: 2790,
  totalLetra: "(dos mil setecientos noventa pesos 00/100 M.N.)",
  moneda: "MXN",
  pagos: [],
  emitidoAt: "2026-12-20T15:00:00Z",
  emitidoPor: "Christian",
  firmadoAt: null,
  firmaEmpleadoUrl: null,
  anuladoAt: null,
  motivoAnulacion: null,
  huella: "ABCD1234",
  correos: [],
  puedeFirmar: true,
  puedeAnular: false,
  puedeReenviar: false,
  ...extra,
});

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb: BlobCallback) => cb(new Blob([new Uint8Array(900)], { type: "image/png" })));
  m.firmarRecibo.mockResolvedValue(recibo({ estado: "FIRMADO", puedeFirmar: false, firmadoAt: "2026-12-20T16:00:00Z" }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const montar = () => {
  const onFirmado = vi.fn();
  const onConflicto = vi.fn();
  render(<FirmaDeConformidad recibo={recibo()} empresa="NEXARA Sistemas" token="tok" onFirmado={onFirmado} onConflicto={onConflicto} />);
  return { onFirmado, onConflicto };
};

const trazar = () => {
  const canvas = screen.getByRole("img", { name: /Recuadro para firmar/ });
  fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: "touch", clientX: 10, clientY: 40 });
  for (let x = 60; x <= 500; x += 60) fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: "touch", clientX: x, clientY: 40 + (x % 90) });
  fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: "touch", clientX: 500, clientY: 50 });
};
const casilla = () => screen.getByLabelText("Recibí el pago y estoy de acuerdo");
const boton = () => screen.getByRole("button", { name: "Firmar de conformidad" });

describe("FirmaDeConformidad", () => {
  it("enseña el texto que se firma, con el nombre, el importe con letra, el periodo y la empresa", () => {
    montar();
    expect(
      screen.getByText(
        /Yo, Efraín Pérez, recibí de NEXARA Sistemas la cantidad de \$2,790\.00 \(dos mil setecientos noventa pesos 00\/100 M\.N\.\) por concepto de mi pago de nómina del periodo 14 al 20 de diciembre de 2026/,
      ),
    ).toBeInTheDocument();
  });

  it("muestra el texto que manda el API tal cual, sin armarlo", () => {
    const conformidad = "Texto exacto del PDF: yo, Efraín Pérez, recibí de NEXARA Sistemas S.A. la cantidad de $2,790.00.";
    render(<FirmaDeConformidad recibo={recibo({ conformidad, empresa: "NEXARA Sistemas S.A." })} empresa="Otra" token="tok" onFirmado={vi.fn()} onConflicto={vi.fn()} />);
    expect(screen.getByText(conformidad)).toBeInTheDocument();
    expect(screen.queryByText(/por concepto de mi pago/)).toBeNull();
  });

  it("sin la casilla no se manda nada y se dice por qué", async () => {
    montar();
    trazar();
    fireEvent.click(boton());
    expect(await screen.findByText(/Marca «Recibí el pago y estoy de acuerdo»/)).toBeInTheDocument();
    expect(m.firmarRecibo).not.toHaveBeenCalled();
  });

  it("sin trazo tampoco", async () => {
    montar();
    fireEvent.click(casilla());
    fireEvent.click(boton());
    expect(await screen.findByText(/Traza tu firma en el recuadro/)).toBeInTheDocument();
    expect(m.firmarRecibo).not.toHaveBeenCalled();
  });

  it("con casilla y trazo manda el PNG una sola vez aunque se toque dos veces", async () => {
    const { onFirmado } = montar();
    fireEvent.click(casilla());
    trazar();
    fireEvent.click(boton());
    fireEvent.click(boton());
    await waitFor(() => expect(onFirmado).toHaveBeenCalledTimes(1));
    expect(m.firmarRecibo).toHaveBeenCalledTimes(1);
    const [token, id, png] = m.firmarRecibo.mock.calls[0]!;
    expect(token).toBe("tok");
    expect(id).toBe(4);
    expect((png as Blob).type).toBe("image/png");
    expect(onFirmado.mock.calls[0]![0]).toMatchObject({ estado: "FIRMADO" });
  });

  it("un PNG demasiado chico se avisa antes de mandarlo", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb: BlobCallback) => cb(new Blob([new Uint8Array(100)], { type: "image/png" })));
    montar();
    fireEvent.click(casilla());
    trazar();
    fireEvent.click(boton());
    expect(await screen.findByText(/muy corta/)).toBeInTheDocument();
    expect(m.firmarRecibo).not.toHaveBeenCalled();
  });

  it("si el recibo ya se firmó en otra pestaña (409) lo dice con las palabras del servidor y vuelve a leerlo", async () => {
    m.firmarRecibo.mockRejectedValueOnce(new api.ErrorDeRecibos("Este recibo ya está firmado", 409));
    const { onFirmado, onConflicto } = montar();
    fireEvent.click(casilla());
    trazar();
    fireEvent.click(boton());
    expect(await screen.findByText(/Este recibo ya está firmado/)).toBeInTheDocument();
    expect(onConflicto).toHaveBeenCalledTimes(1);
    expect(onFirmado).not.toHaveBeenCalled();
  });

  it("si el servidor rechaza la firma (400) muestra su mensaje y deja intentar de nuevo sin perder el trazo", async () => {
    m.firmarRecibo.mockRejectedValueOnce(new api.ErrorDeRecibos("La firma está vacía", 400));
    const { onFirmado, onConflicto } = montar();
    fireEvent.click(casilla());
    trazar();
    fireEvent.click(boton());
    expect(await screen.findByText(/La firma está vacía/)).toBeInTheDocument();
    expect(onConflicto).not.toHaveBeenCalled();
    expect(boton()).toBeEnabled();
    fireEvent.click(boton());
    await waitFor(() => expect(onFirmado).toHaveBeenCalledTimes(1));
    expect(m.firmarRecibo).toHaveBeenCalledTimes(2);
  });
});
