import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/recibos-nomina";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 5, token: "tok" } }) }));
vi.mock("@/lib/recibos-nomina", async () => {
  const real = await vi.importActual<typeof api>("@/lib/recibos-nomina");
  return { ...real, misRecibos: vi.fn() };
});

import MisRecibosNominaPage from "./page";

const m = vi.mocked(api);

const recibo = (id: number, extra: Partial<api.ReciboNomina> = {}): api.ReciboNomina => ({
  id,
  folio: `RN-2026-${String(id).padStart(5, "0")}`,
  estado: "FIRMADO",
  userId: 5,
  nombre: "Efraín Pérez",
  puesto: null,
  semana: "2026-12-07",
  fin: "2026-12-13",
  total: 2790,
  totalLetra: "(dos mil setecientos noventa pesos 00/100 M.N.)",
  moneda: "MXN",
  pagos: [],
  emitidoAt: `2026-12-${String(10 + id).padStart(2, "0")}T15:00:00Z`,
  emitidoPor: "Christian",
  firmadoAt: "2026-12-14T16:00:00Z",
  firmaEmpleadoUrl: null,
  anuladoAt: null,
  motivoAnulacion: null,
  huella: "ABCD1234",
  correos: [],
  puedeFirmar: false,
  puedeAnular: false,
  puedeReenviar: false,
  ...extra,
});

beforeEach(() => {
  m.misRecibos.mockResolvedValue({ items: [], pendientes: 0 });
});
afterEach(() => vi.clearAllMocks());

describe("Mis recibos de nómina", () => {
  it("mientras carga dice que está cargando", () => {
    m.misRecibos.mockReturnValue(new Promise(() => undefined));
    render(<MisRecibosNominaPage />);
    expect(screen.getByRole("heading", { name: "Mis recibos de nómina" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Cargando tus recibos" })).toBeInTheDocument();
  });

  it("sin recibos explica cuándo aparecerán", async () => {
    render(<MisRecibosNominaPage />);
    expect(await screen.findByText("Todavía no tienes recibos")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /RN-/ })).toBeNull();
  });

  it("los que esperan firma van arriba, resaltados y con su cuenta; cada uno abre su detalle", async () => {
    m.misRecibos.mockResolvedValue({
      items: [
        recibo(1, { estado: "FIRMADO" }),
        recibo(3, { estado: "PENDIENTE_FIRMA", puedeFirmar: true, firmadoAt: null, semana: "2026-12-14", fin: "2026-12-20" }),
        recibo(2, { estado: "ANULADO", anuladoAt: "2026-12-12T10:00:00Z", firmadoAt: null }),
      ],
      pendientes: 1,
    });
    render(<MisRecibosNominaPage />);
    const porFirmar = await screen.findByRole("region", { name: "Recibos por firmar" });
    const fila = within(porFirmar).getByRole("link", { name: /RN-2026-00003/ });
    expect(fila).toHaveAttribute("href", "/erp/recibos-nomina/3");
    expect(fila).toHaveAttribute("data-estado", "PENDIENTE_FIRMA");
    expect(within(porFirmar).getByText("Falta tu firma")).toBeInTheDocument();
    expect(within(porFirmar).getByText("Semana del 14 al 20 de diciembre de 2026")).toBeInTheDocument();
    expect(within(porFirmar).getByText("$2,790.00")).toBeInTheDocument();
    expect(within(porFirmar).getByText("1")).toBeInTheDocument();

    const anteriores = screen.getByRole("region", { name: "Recibos firmados y anulados" });
    const enlaces = within(anteriores).getAllByRole("link");
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual(["/erp/recibos-nomina/1", "/erp/recibos-nomina/2"]);
    expect(within(anteriores).getByText("Firmado")).toBeInTheDocument();
    expect(within(anteriores).getByText("Anulado")).toBeInTheDocument();
    expect(within(anteriores).queryByText("Falta tu firma")).toBeNull();
  });

  it("sin nada por firmar la lista se llama «Tus recibos»", async () => {
    m.misRecibos.mockResolvedValue({ items: [recibo(1)], pendientes: 0 });
    render(<MisRecibosNominaPage />);
    expect(await screen.findByRole("heading", { name: "Tus recibos" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Recibos por firmar" })).toBeNull();
  });

  it("si falla la carga lo dice y deja reintentar", async () => {
    m.misRecibos.mockRejectedValueOnce(new Error("HTTP 500"));
    render(<MisRecibosNominaPage />);
    expect(await screen.findByText("No se pudieron cargar tus recibos")).toBeInTheDocument();
    m.misRecibos.mockResolvedValueOnce({ items: [recibo(1)], pendientes: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("link", { name: /RN-2026-00001/ })).toBeInTheDocument();
    expect(screen.queryByText("No se pudieron cargar tus recibos")).toBeNull();
  });
});
