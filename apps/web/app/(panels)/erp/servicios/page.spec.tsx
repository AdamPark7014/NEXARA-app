import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Panel, ResumenTickets, TicketDetalle, TicketFila } from "@/lib/servicios-api";

import ServiciosPage from "./page";

/** Tickets con su ficha al lado (maqueta del 24-12-2026). Sin `matchMedia` (jsdom) hay panel, como en la computadora. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/servicios",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 7, nombre: "Luis Joel Aguilar" }, token: "jwt" }) }));

const api = vi.hoisted(() => ({
  panel: vi.fn(),
  resumenTickets: vi.fn(),
  tickets: vi.fn(),
  ticket: vi.fn(),
  personas: vi.fn(),
  asignar: vi.fn(),
  accion: vi.fn(),
  resolver: vi.fn(),
  entrada: vi.fn(),
  cliente: vi.fn(),
  crearTicket: vi.fn(),
}));
vi.mock("@/lib/servicios-api", async (original) => ({ ...(await original<typeof import("@/lib/servicios-api")>()), serviciosApi: api }));

const H = 3_600_000;
const en = (h: number) => new Date(Date.now() + h * H).toISOString();
const base: TicketFila = {
  id: 1,
  folio: "TUS-0231",
  titulo: "Cámara 7 sin imagen",
  categoria: "CCTV",
  prioridad: "ALTA",
  estado: "ASIGNADO",
  origen: "INTERNO",
  cliente: { id: 4, nombre: "Tienda Uno" },
  sucursal: { id: 2, nombre: "Centro de monitoreo", clave: null, ciudad: null },
  atiende: { id: 3, nombre: "Iván Camargo" },
  fotos: 2,
  creado: en(-20),
  resueltoEn: null,
  limite: en(3),
  vencido: false,
  venceHoy: true,
};
const WIFI: TicketFila = { ...base, id: 2, folio: "TUS-0234", titulo: "WiFi lento", estado: "ABIERTO", atiende: null, limite: en(40), venceHoy: false };

const detalle = (f: TicketFila, x: Partial<TicketDetalle> = {}): TicketDetalle => ({
  ...f,
  cliente: { ...f.cliente, prefijo: "TUS" },
  sucursal: f.sucursal ? { ...f.sucursal, direccion: null } : null,
  descripcion: null,
  levantadoPor: "Vigilancia",
  asignadoEn: null,
  cerradoEn: null,
  resolucion: null,
  calificacion: null,
  comentarioCliente: null,
  canceladoMotivo: null,
  minutosEnSitio: 0,
  visitas: [],
  evidencias: [],
  eventos: [],
  viaticos: [],
  puedeGestionar: true,
  puedeCerrar: true,
  miVisitaAbierta: null,
  ...x,
});
const VISITAS: Partial<TicketDetalle> = {
  visitas: [
    { id: 8, persona: "Rubén Ayala", entrada: en(-10), salida: en(-9), minutos: 60, nota: "Se reinició el NVR", gpsEntrada: { estado: "en_sitio", distanciaM: 20 }, gpsSalida: null, salidaSola: true },
    { id: 9, persona: "Iván Camargo", entrada: en(-0.5), salida: null, minutos: 0, nota: null, gpsEntrada: { estado: "lejos", distanciaM: 900 }, gpsSalida: null },
  ],
  evidencias: [
    { id: 1, momento: "ANTES", url: "/uploads/a.jpg", nota: null, creado: en(-10), visitaId: 8 },
    { id: 2, momento: "DESPUES", url: "/uploads/b.jpg", nota: null, creado: en(-9), visitaId: 8 },
  ],
};
const RESUMEN: ResumenTickets = { abiertos: 2, vencenHoy: 1, vencidos: 0, sinAsignar: 1, enSitio: 0, porCerrar: 1, cierreMedioMin: 1680, resueltos: 5, diasCierreMedio: 90 };
const PANEL: Panel = {
  nivel: "gestion",
  administraAccesos: true,
  archivados: 0,
  clientes: [{ id: 4, nombre: "Tienda Uno", prefijo: "TUS", encargado: null, sucursales: 1, tickets: 9, abiertos: 2, urgentes: 1, conAcceso: true }],
  misTickets: [],
};
const DETALLES: Record<number, TicketDetalle> = { 1: detalle(base, { ...VISITAS, estado: "EN_SITIO" }), 2: detalle(WIFI) };

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/erp/servicios?vista=abiertos");
  api.panel.mockResolvedValue(PANEL);
  api.resumenTickets.mockResolvedValue(RESUMEN);
  api.tickets.mockImplementation((_t: string, q: { vista: string }) =>
    Promise.resolve(q.vista === "terminados" ? [{ ...base, id: 5, folio: "TUS-0200", titulo: "Impresora atascada", estado: "RESUELTO", resueltoEn: en(-2) }] : [WIFI, base]),
  );
  api.ticket.mockImplementation((_t: string, id: number) =>
    Promise.resolve(DETALLES[id] ?? detalle({ ...base, id, titulo: "Impresora atascada", estado: "RESUELTO" }, { resolucion: "Se cambió el rodillo.", resueltoEn: en(-2) })),
  );
  api.personas.mockResolvedValue([
    { id: 3, nombre: "Iván Camargo", rol: "ing_campo", atiende: true },
    { id: 6, nombre: "Contadora", rol: "contadora", atiende: false },
  ]);
  api.asignar.mockResolvedValue({ ok: true });
  api.accion.mockResolvedValue({ ok: true });
});
afterEach(() => vi.clearAllMocks());

const panel = () => screen.findByRole("complementary", { name: "El ticket elegido" });
const lista = () => screen.findByRole("list", { name: "Tickets" });

describe("Servicios y tickets", () => {
  it("enseña primero lo que vence antes, con su ficha: visitas, horas, ubicación y fotos", async () => {
    render(<ServiciosPage />);
    const filas = within(await lista()).getAllByRole("link");
    expect(filas[0]).toHaveTextContent(/TUS-0231/);
    expect(filas[0]).toHaveTextContent("Vence en 3 h");
    expect(filas[1]).toHaveTextContent("Sin asignar");
    const p = await panel();
    await within(p).findByText(/Visita 2 · /);
    expect(within(p).getByText("a 900 m del sitio")).toBeInTheDocument();
    expect(within(p).getByText("sin salida")).toBeInTheDocument();
    expect(within(p).getByText("se cerró sola")).toBeInTheDocument();
    expect(within(p).getByAltText("Foto de antes del TUS-0231")).toHaveAttribute("src", expect.stringContaining("/uploads/a.jpg"));
    expect(within(p).getByText("Falta la foto de antes")).toBeInTheDocument();
    expect(within(p).getByText(/se cierra sola con la salida de su jornada/)).toBeInTheDocument();
    expect(screen.getByText("1 d 4 h")).toBeInTheDocument();
  });

  it("asigna uno sin atender y solo ofrece a quien puede abrirlo", async () => {
    render(<ServiciosPage />);
    await userEvent.click(within(await lista()).getByText("WiFi lento"));
    const p = await panel();
    const quien = await within(p).findByLabelText("¿Quién lo atiende?");
    await within(p).findByRole("option", { name: "Iván Camargo" });
    expect(within(p).queryByRole("option", { name: "Contadora" })).toBeNull();
    expect(within(p).getByRole("button", { name: "Asignar" })).toBeDisabled();
    await userEvent.selectOptions(quien, "3");
    await userEvent.click(within(p).getByRole("button", { name: "Asignar" }));
    await waitFor(() => expect(api.asignar).toHaveBeenCalledWith("jwt", 2, 3));
    // Se vuelven a pedir la lista y las cifras.
    await waitFor(() => expect(api.resumenTickets).toHaveBeenCalledTimes(2));
  });

  it("si la API rechaza una acción, lo dice en palabras y deja todo como estaba", async () => {
    api.asignar.mockRejectedValueOnce(Object.assign(new Error('{"message":"Esa persona no está activa."}'), { status: 400 }));
    render(<ServiciosPage />);
    await userEvent.click(within(await lista()).getByText("WiFi lento"));
    const p = await panel();
    await within(p).findByRole("option", { name: "Iván Camargo" });
    await userEvent.selectOptions(within(p).getByLabelText("¿Quién lo atiende?"), "3");
    await userEvent.click(within(p).getByRole("button", { name: "Asignar" }));
    expect(await within(p).findByRole("alert")).toHaveTextContent("Esa persona no está activa.");
    expect(within(p).getByRole("alert")).not.toHaveTextContent("{");
  });

  it("los cerrados: lo que espera visto bueno se cierra desde ahí", async () => {
    render(<ServiciosPage />);
    await lista();
    await userEvent.click(screen.getByRole("button", { name: "Cerrados" }));
    const p = await panel();
    expect(await within(p).findByText("Se cambió el rodillo.")).toBeInTheDocument();
    await userEvent.click(within(p).getByRole("button", { name: "Cerrar ticket" }));
    await waitFor(() => expect(api.accion).toHaveBeenCalledWith("jwt", 5, "cerrar"));
  });

  it("quien lo atendió no se da su propio visto bueno", async () => {
    api.ticket.mockImplementation((_t: string, id: number) => Promise.resolve(detalle({ ...base, id, estado: "RESUELTO" }, { puedeCerrar: false })));
    render(<ServiciosPage />);
    await lista();
    await userEvent.click(screen.getByRole("button", { name: "Cerrados" }));
    const p = await panel();
    expect(await within(p).findByRole("button", { name: "Cerrar ticket" })).toBeDisabled();
    expect(within(p).getByText(/el visto bueno lo da otra persona/)).toBeInTheDocument();
  });

  it("una cifra filtra la lista y volver a tocarla la suelta", async () => {
    render(<ServiciosPage />);
    await lista();
    const cifra = screen.getByRole("button", { name: "Ver los 1 sin asignar" });
    await userEvent.click(cifra);
    expect(within(await lista()).getAllByRole("link")).toHaveLength(1);
    await userEvent.click(cifra);
    expect(within(await lista()).getAllByRole("link")).toHaveLength(2);
  });

  it("levanta un ticket: con un solo cliente ya va elegido", async () => {
    api.cliente.mockResolvedValue({ id: 4, nombre: "Tienda Uno", prefijo: "TUS", ultimoFolio: 240, sucursales: [{ id: 2, nombre: "Centro", clave: "214", activa: true }, ...Array.from({ length: 11 }, (_, i) => ({ id: 20 + i, nombre: `Tienda ${i}`, clave: String(900 + i), activa: true }))] });
    api.crearTicket.mockResolvedValue({ id: 9, folio: "TUS-0241" });
    render(<ServiciosPage />);
    await lista();
    await userEvent.click(screen.getByRole("button", { name: "Nuevo ticket" }));
    const cajon = await screen.findByRole("dialog");
    expect(await within(cajon).findByText(/folio TUS-0241/)).toBeInTheDocument();
    // Con el botón apagado se dice por qué.
    expect(within(cajon).getByText("Escribe qué pasa.")).toBeInTheDocument();
    await userEvent.type(within(cajon).getByLabelText(/Qué pasa/), "No enciende la terminal");
    expect(within(cajon).queryByText("Escribe qué pasa.")).toBeNull();
    // Un cliente con cientos de tiendas: se busca por su número o su nombre.
    await userEvent.click(within(cajon).getByLabelText(/^Sucursal/));
    await userEvent.type(await screen.findByRole("combobox", { name: "Buscar en la lista" }), "214");
    await userEvent.click(await screen.findByRole("option", { name: /214 · Centro/ }));
    await userEvent.click(within(cajon).getByRole("button", { name: "Levantar ticket" }));
    await waitFor(() => expect(api.crearTicket).toHaveBeenCalledWith("jwt", expect.objectContaining({ clienteId: 4, sucursalId: 2, titulo: "No enciende la terminal", atiendeId: undefined })));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("el técnico ve los suyos y registra su entrada; no reasigna ni levanta", async () => {
    api.panel.mockResolvedValue({ ...PANEL, nivel: "tecnico", clientes: [], misTickets: [base] });
    api.tickets.mockResolvedValue([{ ...base, atiende: { id: 7, nombre: "Luis Joel Aguilar" } }]);
    api.ticket.mockResolvedValue(detalle({ ...base, atiende: { id: 7, nombre: "Luis Joel Aguilar" } }, { puedeGestionar: false }));
    api.entrada.mockResolvedValue({ ok: true });
    render(<ServiciosPage />);
    expect(await screen.findByRole("heading", { level: 1, name: "Mis tickets" })).toBeInTheDocument();
    const p = await panel();
    await userEvent.click(await within(p).findByRole("button", { name: /registrar entrada/ }));
    await waitFor(() => expect(api.entrada).toHaveBeenCalledWith("jwt", 1, {}));
    expect(within(p).queryByRole("button", { name: "Reasignar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nuevo ticket" })).toBeNull();
    expect(api.tickets).toHaveBeenCalledWith("jwt", { vista: "abiertos", mios: "1" });
  });

  it("sin clientes de servicio no enseña cifras en cero: pide darlos de alta", async () => {
    api.panel.mockResolvedValue({ ...PANEL, clientes: [] });
    api.tickets.mockResolvedValue([]);
    render(<ServiciosPage />);
    expect(await screen.findByText("Todavía no hay clientes de servicio")).toBeInTheDocument();
    expect(screen.queryByText("tickets abiertos")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Nuevo cliente/ }).length).toBeGreaterThan(0);
  });

  it("si no carga, avisa y deja reintentar", async () => {
    api.panel.mockRejectedValueOnce(new Error("sin red"));
    render(<ServiciosPage />);
    const aviso = await screen.findByRole("alert");
    await userEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));
    expect(await lista()).toBeInTheDocument();
  });
});
