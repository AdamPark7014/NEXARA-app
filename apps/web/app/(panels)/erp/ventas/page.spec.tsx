import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ token: "tok-sesion" }) }));
const ir = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: ir }) }));
vi.mock("@/components/Toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const api = vi.hoisted(() => ({
  resumenVentas: vi.fn(),
  listarProspectosVenta: vi.fn(),
  crearProspectoVenta: vi.fn(),
  tomarProspecto: vi.fn(),
  cambiarProspecto: vi.fn(),
  convertirProspecto: vi.fn(),
  mandarProspectoVenta: vi.fn(),
  verEmbudo: vi.fn(),
  cambiarOportunidad: vi.fn(),
}));
vi.mock("@/lib/ventas-api", async (original) => ({ ...(await original<typeof import("@/lib/ventas-api")>()), ...api }));

import VentasPage from "./page";

const ANA = {
  id: 5,
  nombre: "Ana Ruiz",
  empresa: "Bodegas del Sur",
  correo: "ana@bodegas.mx",
  telefono: "2221234567",
  origen: "recomendacion",
  estado: "NEW",
  mensaje: "Quiere 12 cámaras para la bodega norte. Urge antes de enero.",
  creado: "2026-12-15T18:00:00.000Z",
  movido: "2026-12-15T18:00:00.000Z",
  tomadoPor: { id: 40, nombre: "Vale Soto" },
  mio: true,
  yaEsCliente: [],
};
const SUELTO = { ...ANA, id: 6, nombre: "Raúl Méndez", empresa: "Ferretería El Clavo", origen: "contacto-page", tomadoPor: null, mio: false };
const CLIENTE = { ...ANA, id: 7, nombre: "Iván Lara", empresa: "IPADE", yaEsCliente: [{ vertiente: "proyecto", id: 1, nombre: "IPADE", por: "correo" }] };

const columna = (etapa: string, etiqueta: string, oportunidades: unknown[] = [], total = 0, esperado = 0) => ({ etapa, etiqueta, cuantas: oportunidades.length, total, esperado, oportunidades });
const CCTV = { id: 70, titulo: "CCTV bodega norte", valor: 200000, probabilidad: 50, cierre: "2027-01-20T12:00:00.000Z", movida: "2026-12-15T18:00:00.000Z", quien: "Ana Ruiz · Bodegas del Sur", correo: null, telefono: null, lleva: { id: 40, nombre: "Vale Soto" }, mia: true };
const EMBUDO = {
  veEquipo: false,
  abierto: { cuantas: 1, total: 200000, esperado: 100000 },
  columnas: [
    columna("DISCOVERY", "Primer contacto"),
    columna("QUALIFICATION", "Levantamiento"),
    columna("PROPOSAL", "Cotización enviada", [CCTV], 200000, 100000),
    columna("NEGOTIATION", "Negociación"),
    columna("CLOSING", "Por cerrar"),
  ],
};

beforeEach(() => {
  api.resumenVentas.mockResolvedValue({ prospectosMios: 1, prospectosSinDueno: 3, oportunidades: 1, valorAbierto: 200000, veEquipo: false });
  api.listarProspectosVenta.mockImplementation((_t: string, f: { vista: string }) =>
    Promise.resolve({ veEquipo: false, puedes: { proyecto: true, servicio: true }, filas: f.vista === "sin_dueno" ? [SUELTO] : [ANA] }),
  );
  api.verEmbudo.mockResolvedValue(EMBUDO);
  api.crearProspectoVenta.mockResolvedValue({ id: 9 });
  api.tomarProspecto.mockResolvedValue({ id: 6 });
  api.cambiarProspecto.mockResolvedValue({ id: 5, estado: "LOST" });
  api.convertirProspecto.mockResolvedValue({ id: 71 });
  api.cambiarOportunidad.mockResolvedValue({ id: 70, etapa: "NEGOTIATION" });
  api.mandarProspectoVenta.mockResolvedValue({ destino: "proyecto", id: 88, folio: null, ruta: "/erp/proyectos/88" });
});
afterEach(() => vi.clearAllMocks());

const fila = (texto: string) => screen.getByText(texto).closest("li") as HTMLElement;

describe("Ventas", () => {
  it("abre en mis prospectos, con las cuentas en las pestañas", async () => {
    render(<VentasPage />);
    expect(await screen.findByText("Ana Ruiz · Bodegas del Sur")).toBeTruthy();
    expect(api.listarProspectosVenta).toHaveBeenCalledWith("tok-sesion", { vista: "mios", estado: "abiertos", buscar: "" });
    expect((await screen.findByRole("tab", { name: /Prospectos/ })).textContent).toContain("1");
    expect(screen.getByRole("tab", { name: /Embudo/ }).textContent).toContain("1");
    expect(within(fila("Ana Ruiz · Bodegas del Sur")).getByText("Nuevo")).toBeTruthy();
    expect(within(fila("Ana Ruiz · Bodegas del Sur")).getByText(/Recomendación/)).toBeTruthy();
  });

  it("«Sin dueño» enseña los que llegaron del sitio y deja tomarlos", async () => {
    render(<VentasPage />);
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(screen.getByRole("button", { name: /Sin dueño/ }));
    expect(await screen.findByText("Raúl Méndez · Ferretería El Clavo")).toBeTruthy();
    fireEvent.click(within(fila("Raúl Méndez · Ferretería El Clavo")).getByRole("button", { name: "Tomar" }));
    await waitFor(() => expect(api.tomarProspecto).toHaveBeenCalledWith("tok-sesion", 6));
  });

  it("«Equipo» solo aparece para quien ve al equipo", async () => {
    render(<VentasPage />);
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    expect(screen.queryByRole("button", { name: "Equipo" })).toBeNull();
  });

  it("«Equipo» aparece para coordinación", async () => {
    api.resumenVentas.mockResolvedValue({ prospectosMios: 1, prospectosSinDueno: 3, oportunidades: 1, valorAbierto: 200000, veEquipo: true });
    render(<VentasPage />);
    expect(await screen.findByRole("button", { name: "Equipo" })).toBeTruthy();
  });

  it("alta de prospecto: pide a quién y cómo encontrarlo, y queda a nombre de quien lo trae", async () => {
    render(<VentasPage />);
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(screen.getByRole("button", { name: "Nuevo prospecto" }));
    const guardar = (await screen.findByRole("button", { name: "Guardar prospecto" })) as HTMLButtonElement;
    expect(guardar.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: "Luz Mora" } });
    fireEvent.change(screen.getByLabelText(/Teléfono/), { target: { value: "5511223344" } });
    fireEvent.change(screen.getByLabelText(/De dónde llegó/), { target: { value: "visita" } });
    expect(guardar.disabled).toBe(false);
    fireEvent.click(guardar);
    await waitFor(() =>
      expect(api.crearProspectoVenta).toHaveBeenCalledWith("tok-sesion", { nombre: "Luz Mora", empresa: "", telefono: "5511223344", correo: "", origen: "visita", notas: "" }),
    );
  });

  it("si ese prospecto ya lo lleva alguien, lo dice y no cierra el formulario", async () => {
    api.crearProspectoVenta.mockRejectedValue(new Error("Ese prospecto ya existe: lo lleva Vale Soto."));
    render(<VentasPage />);
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(screen.getByRole("button", { name: "Nuevo prospecto" }));
    fireEvent.change(await screen.findByLabelText(/Nombre/), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText(/Correo/), { target: { value: "ana@bodegas.mx" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar prospecto" }));
    expect((await screen.findByRole("alert")).textContent).toContain("lo lleva Vale Soto");
    expect(screen.getByRole("button", { name: "Guardar prospecto" })).toBeTruthy();
  });

  it("convertir en oportunidad propone el título, guarda el monto y te lleva al embudo", async () => {
    render(<VentasPage />);
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(within(fila("Ana Ruiz · Bodegas del Sur")).getByRole("button", { name: "Convertir en oportunidad" }));
    const titulo = (await screen.findByLabelText(/De qué es/)) as HTMLInputElement;
    expect(titulo.value).toBe("Quiere 12 cámaras para la bodega norte");
    fireEvent.change(screen.getByLabelText(/Monto estimado/), { target: { value: "185000" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear oportunidad" }));
    await waitFor(() => expect(api.convertirProspecto).toHaveBeenCalledWith("tok-sesion", 5, { titulo: "Quiere 12 cámaras para la bodega norte", valor: 185000, cierre: "" }));
    expect(await screen.findByText("CCTV bodega norte")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Embudo/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("perder un prospecto pide el motivo", async () => {
    render(<VentasPage />);
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(within(fila("Ana Ruiz · Bodegas del Sur")).getByRole("button", { name: "Se perdió" }));
    const confirmar = (await screen.findByRole("button", { name: "Marcar como perdido" })) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Por qué se perdió/), { target: { value: "Ya compró con otro" } });
    fireEvent.click(confirmar);
    await waitFor(() => expect(api.cambiarProspecto).toHaveBeenCalledWith("tok-sesion", 5, { accion: "perder", motivo: "Ya compró con otro" }));
  });

  it("a quien ya es cliente lo manda directo a su proyecto", async () => {
    api.listarProspectosVenta.mockResolvedValue({ veEquipo: false, puedes: { proyecto: true, servicio: true }, filas: [CLIENTE] });
    render(<VentasPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Mandar a proyecto de IPADE" }));
    fireEvent.change(await screen.findByLabelText(/Nombre del proyecto/), { target: { value: "CCTV aulas" } });
    fireEvent.click(screen.getByRole("button", { name: "Abrir proyecto" }));
    await waitFor(() => expect(api.mandarProspectoVenta).toHaveBeenCalledWith("tok-sesion", 7, { destino: "proyecto", clienteId: 1, titulo: "CCTV aulas" }));
    await waitFor(() => expect(ir).toHaveBeenCalledWith("/erp/proyectos/88"));
  });

  it("el embudo enseña cada etapa con cuánto suma y deja mover la oportunidad", async () => {
    render(<VentasPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /Embudo/ }));
    expect(await screen.findByText("CCTV bodega norte")).toBeTruthy();
    expect(api.verEmbudo).toHaveBeenCalledWith("tok-sesion", { vista: "mios" });
    const etapa = screen.getByRole("region", { name: "Cotización enviada" });
    expect(within(etapa).getAllByText(/\$200,000/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Esperado/).textContent).toContain("$100,000");
    fireEvent.change(within(etapa).getByLabelText("Mover CCTV bodega norte a"), { target: { value: "NEGOTIATION" } });
    await waitFor(() => expect(api.cambiarOportunidad).toHaveBeenCalledWith("tok-sesion", 70, { etapa: "NEGOTIATION" }));
  });

  it("perder una oportunidad pide el motivo antes de moverla", async () => {
    render(<VentasPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /Embudo/ }));
    await screen.findByText("CCTV bodega norte");
    fireEvent.change(screen.getByLabelText("Mover CCTV bodega norte a"), { target: { value: "LOST" } });
    expect(api.cambiarOportunidad).not.toHaveBeenCalled();
    fireEvent.change(await screen.findByLabelText(/Por qué se perdió/), { target: { value: "Precio" } });
    fireEvent.click(screen.getByRole("button", { name: "Marcar como perdida" }));
    await waitFor(() => expect(api.cambiarOportunidad).toHaveBeenCalledWith("tok-sesion", 70, { etapa: "LOST", motivo: "Precio" }));
  });

  it("si no carga, avisa y deja reintentar", async () => {
    api.listarProspectosVenta.mockRejectedValueOnce(new Error("Sin conexión"));
    render(<VentasPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Sin conexión");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Ana Ruiz · Bodegas del Sur")).toBeTruthy();
  });

  it("sin prospectos invita a dar de alta el primero", async () => {
    api.listarProspectosVenta.mockResolvedValue({ veEquipo: false, puedes: { proyecto: true, servicio: true }, filas: [] });
    render(<VentasPage />);
    expect(await screen.findByText("Sin prospectos")).toBeTruthy();
  });
});
