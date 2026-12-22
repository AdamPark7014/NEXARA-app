import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ViaticosGastosPage from "./page";
import { ErrorConCodigo, fetchBandeja, juntarTickets, revisarTicket } from "@/lib/gestion-viaticos-api";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/erp/gestion-viaticos",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ token: "tok", user: { id: 7, nombre: "Liz", permissions: [] } }),
}));

vi.mock("@/lib/gestion-viaticos-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/gestion-viaticos-api")>()),
  juntarTickets: vi.fn(),
  fetchBandeja: vi.fn().mockResolvedValue({ items: [] }),
  fetchPorFacturar: vi.fn().mockResolvedValue({ items: [], puedeFacturarTickets: false }),
  revisarTicket: vi.fn(),
  facturarTicket: vi.fn(),
}));

const fetchPanelGastos = vi.fn();
const decidirViatico = vi.fn();
const pagarViatico = vi.fn();
vi.mock("@/lib/gastos-panel-api", async (orig) => {
  const real = await orig<typeof import("@/lib/gastos-panel-api")>();
  return {
    ...real,
    fetchPanelGastos: () => fetchPanelGastos(),
    decidirViatico: (...a: unknown[]) => decidirViatico(...a),
    pagarViatico: (...a: unknown[]) => pagarViatico(...a),
    fetchOpcionesDestino: vi.fn().mockResolvedValue({ destinos: [], proyectos: [], personas: [] }),
    fetchServiciosOpciones: vi.fn().mockResolvedValue([]),
    fetchRubros: vi.fn().mockResolvedValue([]),
  };
});

const fila = (over: Record<string, unknown>) => ({
  id: 1,
  persona: { id: 3, nombre: "Erick" },
  destino: "PROYECTO",
  destinoNombre: "ANFORA",
  rubro: "Comidas",
  motivo: "Comidas de la semana",
  monto: 900,
  comprobado: null,
  etapa: "POR_APROBAR",
  origen: "SOLICITUD",
  foraneo: false,
  fecha: "2026-12-13T18:00:00Z",
  ticketUrl: null,
  comprobantePagoUrl: null,
  ...over,
});

describe("Viáticos y gastos operativos", () => {
  beforeEach(() => {
    fetchPanelGastos.mockReset();
    decidirViatico.mockReset();
    pagarViatico.mockReset();
    fetchPanelGastos.mockResolvedValue({
      resumen: { porAprobar: 1, porPagar: 1, porComprobar: 0, montoPorPagar: 450 },
      porDestino: [
        { destino: "PROYECTO", monto: 900, abiertos: 1 },
        { destino: "SERVICIO", monto: 0, abiertos: 0 },
        { destino: "OPERATIVO", monto: 450, abiertos: 1 },
      ],
      filas: [
        fila({ puedeDecidir: { aprobar: true, rechazar: true }, espera: "Project manager" }),
        fila({ id: 2, persona: { id: 4, nombre: "Ana" }, destino: "OPERATIVO", destinoNombre: "Operativo", etapa: "POR_PAGAR", monto: 450 }),
        fila({ id: 3, persona: { id: 5, nombre: "Beto" }, etapa: "CERRADO" }),
      ],
    });
  });

  it("enseña lo pendiente con su destino y deja aprobar", async () => {
    render(<ViaticosGastosPage />);
    expect(await screen.findByText("Erick")).toBeTruthy();
    expect(screen.getByText("ANFORA")).toBeTruthy();
    expect(screen.getByText("Ana")).toBeTruthy();
    // Lo cerrado no estorba en «Pendientes».
    expect(screen.queryByText("Beto")).toBeNull();
    decidirViatico.mockResolvedValue({});
    await userEvent.click(screen.getByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(decidirViatico).toHaveBeenCalledWith(1, "approve"));
  });

  it("a quien no le toca firmar no ve los botones y se le dice a quién espera (21-12-2026)", async () => {
    fetchPanelGastos.mockResolvedValue({
      resumen: { porAprobar: 2, porPagar: 0, porComprobar: 0, montoPorPagar: 0 },
      porDestino: [{ destino: "PROYECTO", monto: 900, abiertos: 2 }],
      filas: [
        fila({ puedeDecidir: { aprobar: false, rechazar: false }, espera: "Project manager" }),
        fila({ id: 8, puedeDecidir: { aprobar: false, rechazar: true }, espera: "Project manager" }),
      ],
    });
    render(<ViaticosGastosPage />);
    expect(await screen.findAllByText("Falta la firma de Project manager")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Rechazar" })).toHaveLength(1);
  });

  it("con una API anterior, quien lo asignó tampoco lo aprueba (18-12-2026)", async () => {
    fetchPanelGastos.mockResolvedValue({
      resumen: { porAprobar: 1, porPagar: 0, porComprobar: 0, montoPorPagar: 0 },
      porDestino: [{ destino: "PROYECTO", monto: 470, abiertos: 1 }],
      filas: [fila({ id: 9, origen: "ASIGNACION", asignadoPorId: 7, monto: 470 })],
    });
    render(<ViaticosGastosPage />);
    expect(await screen.findByText("Lo autorizan project manager y dirección")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
  });

  it("separa por destino: en Operativo no sale el viático del proyecto", async () => {
    render(<ViaticosGastosPage />);
    await screen.findByText("Erick");
    await userEvent.click(screen.getByRole("tab", { name: /Operativo/ }));
    expect(screen.queryByText("Erick")).toBeNull();
    expect(screen.getByText("Ana")).toBeTruthy();
  });

  it("pagar pide el comprobante del envío", async () => {
    render(<ViaticosGastosPage />);
    const renglon = (await screen.findByText("Ana")).closest("li")!;
    expect(within(renglon).getByRole("button", { name: "Pagar y subir comprobante" })).toBeTruthy();
    const input = renglon.querySelector('input[type="file"]') as HTMLInputElement;
    pagarViatico.mockResolvedValue({});
    const archivo = new File(["x"], "spei.pdf", { type: "application/pdf" });
    await userEvent.upload(input, archivo);
    await waitFor(() => expect(pagarViatico).toHaveBeenCalledWith(2, archivo));
  });
});

describe("tickets por revisar", () => {
  const abrir = async () => {
    fetchPanelGastos.mockResolvedValue({ resumen: { porAprobar: 0, porPagar: 0, porComprobar: 0, montoPorPagar: 0 }, porDestino: [], filas: [] });
    vi.mocked(revisarTicket).mockReset();
    vi.mocked(fetchBandeja).mockResolvedValue({
      items: [{ clave: "ticket_pend:31", urgencia: "comprobacion", titulo: "Ticket por revisar", resumen: "Ana · $250.50", accion: "", href: "",
        entidadId: 31, fotoUrl: "/uploads/viatico-tickets/a", archivos: ["/uploads/viatico-tickets/a", "/uploads/viatico-tickets/b"], puedeRevisar: true }],
    } as never);
    render(<ViaticosGastosPage />);
    await userEvent.click(screen.getByRole("button", { name: "Tickets" }));
    await screen.findByText("Ana · $250.50");
  };

  it("rechazar pide el motivo, que la API exige", async () => {
    await abrir();
    vi.mocked(revisarTicket).mockResolvedValue({});
    await userEvent.click(screen.getByRole("button", { name: "Rechazar" }));
    const dialogo = await screen.findByRole("dialog");
    await userEvent.type(within(dialogo).getByRole("textbox"), "Está repetido");
    await userEvent.click(within(dialogo).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(revisarTicket).toHaveBeenCalledWith("tok", 31, { accion: "rechazar", motivo: "Está repetido" }));
  });

  it("si cuesta lo mismo que otro ya aprobado, pregunta antes de aprobar", async () => {
    await abrir();
    vi.mocked(revisarTicket).mockRejectedValueOnce(new ErrorConCodigo("Ya aprobaste otro ticket por $250.50 en este viático.", "POSIBLE_MISMO_GASTO", 400));
    await userEvent.click(screen.getByRole("button", { name: "Aprobar" }));
    expect(await screen.findByText(/Ya aprobaste otro ticket/)).toBeTruthy();
    vi.mocked(juntarTickets).mockResolvedValue({} as never);
    await userEvent.click(screen.getByRole("button", { name: "Es el mismo gasto" }));
    await waitFor(() => expect(juntarTickets).toHaveBeenCalledWith("tok", 31));
  });

  it("los papeles del ticket se ven aquí mismo", async () => {
    await abrir();
    await userEvent.click(screen.getByRole("button", { name: "Ver los 2 papeles" }));
    expect(await screen.findByText("Papel 1 de 2 del mismo gasto")).toBeTruthy();
  });
});

/**
 * Adam, 18-12-2026: «Cuidas estas cosas… aquí se corta». A 960 px el motivo del viático («Combustible Puebla →
 * Amozoc, servicio en Planta…») se cortaba en un renglón, y las etapas sin cifra quedaban altas con el texto pegado
 * arriba. El motivo baja hasta dos renglones y cada etapa centra su texto.
 */
describe("viáticos a 960 px sin texto cortado", () => {
  it("el motivo baja hasta dos renglones y las etapas centran su texto", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const hoja = readFileSync(join(__dirname, "gestion-viaticos.module.css"), "utf8");
    const motivo = /^\.motivo \{([^}]*)\}/m.exec(hoja)?.[1] ?? "";
    expect(motivo).not.toMatch(/white-space:\s*nowrap/);
    expect(motivo).toMatch(/-webkit-line-clamp:\s*2/);
    const etapas = /^\.etapas \{([^}]*)\}/m.exec(hoja)?.[1] ?? "";
    expect(etapas).toMatch(/align-items:\s*(center|flex-start|start)/);
  });
});
