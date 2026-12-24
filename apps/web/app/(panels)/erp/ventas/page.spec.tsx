import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sesion = vi.hoisted(() => ({ token: "tok-sesion", user: undefined as undefined | { roleKey: string } }));
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion }));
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
  listarSeguimientos: vi.fn(),
  programarSeguimiento: vi.fn(),
  seguimientoHecho: vi.fn(),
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
    columna("CLOSING", "Por cerrar", [{ ...CCTV, id: 72, titulo: "Renovación CCTV", quien: "IPADE", valor: 520000 }], 520000, 468000),
  ],
  nuevos: {
    cuantos: 2,
    prospectos: [
      { id: 5, quien: "Ana Ruiz · Bodegas del Sur", mensaje: "Quiere 12 cámaras para la bodega norte.", estado: "NEW", correo: null, telefono: "2221234567", creado: "2026-12-15T18:00:00.000Z", lleva: { id: 40, nombre: "Vale Soto" }, mio: true, seguimiento: null },
      { id: 6, quien: "Raúl Méndez · Ferretería El Clavo", mensaje: null, estado: "NEW", correo: null, telefono: null, creado: "2026-12-15T18:00:00.000Z", lleva: null, mio: false, seguimiento: null },
    ],
  },
  ganadas: { cuantas: 1, total: 240000, oportunidades: [{ ...CCTV, id: 80, titulo: "Gabinete y enlaces", quien: "Bodega Cuautitlán", valor: 240000 }] },
};
const PENDIENTE = { id: 300, tipo: "llamada", cuando: "2026-12-14T18:00:00.000Z", nota: "Pidió precio de cableado", quien: "Laura Méndez · Colegio del Valle", de: null, telefono: "222 123 4567", correo: null, prospectoId: 5, oportunidadId: null, lleva: { id: 40, nombre: "Vale Soto" }, mio: true };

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
beforeEach(() => {
  api.listarSeguimientos.mockResolvedValue({ filas: [PENDIENTE] });
  api.programarSeguimiento.mockResolvedValue({ id: 301 });
  api.seguimientoHecho.mockResolvedValue({ id: 300, siguiente: 301 });
});
afterEach(() => {
  vi.clearAllMocks();
  sesion.user = undefined;
  window.history.replaceState(null, "", "/");
});

/** La lista de prospectos (la página abre en el embudo). */
const abrirLista = () => {
  window.history.replaceState(null, "", "/erp/ventas?vista=prospectos");
  render(<VentasPage />);
};

const fila = (texto: string) => screen.getByText(texto).closest("li") as HTMLElement;

describe("Ventas", () => {
  it("la lista abre en mis prospectos, con las cuentas en los filtros", async () => {
    abrirLista();
    expect(await screen.findByText("Ana Ruiz · Bodegas del Sur")).toBeTruthy();
    expect(api.listarProspectosVenta).toHaveBeenCalledWith("tok-sesion", { vista: "mios", estado: "abiertos", buscar: "" });
    expect((await screen.findByRole("tab", { name: /Prospectos/ })).textContent).toContain("1");
    expect(screen.getByRole("button", { name: /^Míos/ }).textContent).toContain("1");
    expect(screen.getByRole("button", { name: /^Sin dueño/ }).textContent).toContain("3");
    expect(within(fila("Ana Ruiz · Bodegas del Sur")).getByText("Nuevo")).toBeTruthy();
    expect(within(fila("Ana Ruiz · Bodegas del Sur")).getByText(/Recomendación/)).toBeTruthy();
  });

  it("«Sin dueño» enseña los que llegaron del sitio y deja tomarlos", async () => {
    abrirLista();
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(screen.getByRole("button", { name: /^Sin dueño/ }));
    expect(await screen.findByText("Raúl Méndez · Ferretería El Clavo")).toBeTruthy();
    fireEvent.click(within(fila("Raúl Méndez · Ferretería El Clavo")).getByRole("button", { name: "Tomar" }));
    await waitFor(() => expect(api.tomarProspecto).toHaveBeenCalledWith("tok-sesion", 6));
  });

  it("«Equipo» solo aparece para quien ve al equipo", async () => {
    abrirLista();
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    expect(screen.queryByRole("button", { name: /^Equipo/ })).toBeNull();
  });

  it("«Equipo» aparece para coordinación", async () => {
    api.resumenVentas.mockResolvedValue({ prospectosMios: 1, prospectosSinDueno: 3, oportunidades: 1, valorAbierto: 200000, veEquipo: true });
    abrirLista();
    expect(await screen.findByRole("button", { name: /^Equipo/ })).toBeTruthy();
  });

  it("alta de prospecto: pide a quién y cómo encontrarlo, y queda a nombre de quien lo trae", async () => {
    abrirLista();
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
    abrirLista();
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(screen.getByRole("button", { name: "Nuevo prospecto" }));
    fireEvent.change(await screen.findByLabelText(/Nombre/), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText(/Correo/), { target: { value: "ana@bodegas.mx" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar prospecto" }));
    expect((await screen.findByRole("alert")).textContent).toContain("lo lleva Vale Soto");
    expect(screen.getByRole("button", { name: "Guardar prospecto" })).toBeTruthy();
  });

  it("convertir en oportunidad propone el título, guarda el monto y te lleva al embudo", async () => {
    abrirLista();
    await screen.findByText("Ana Ruiz · Bodegas del Sur");
    fireEvent.click(within(fila("Ana Ruiz · Bodegas del Sur")).getByRole("button", { name: "Convertir en oportunidad" }));
    const titulo = (await screen.findByLabelText(/De qué es/)) as HTMLInputElement;
    expect(titulo.value).toBe("Quiere 12 cámaras para la bodega norte");
    fireEvent.change(screen.getByLabelText(/Monto estimado/), { target: { value: "185000" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear oportunidad" }));
    await waitFor(() => expect(api.convertirProspecto).toHaveBeenCalledWith("tok-sesion", 5, { titulo: "Quiere 12 cámaras para la bodega norte", valor: 185000, cierre: "" }));
    expect(await screen.findByText("CCTV bodega norte")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Embudo" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("perder un prospecto pide el motivo", async () => {
    abrirLista();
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
    abrirLista();
    fireEvent.click(await screen.findByRole("button", { name: "Mandar a proyecto de IPADE" }));
    fireEvent.change(await screen.findByLabelText(/Nombre del proyecto/), { target: { value: "CCTV aulas" } });
    fireEvent.click(screen.getByRole("button", { name: "Abrir proyecto" }));
    await waitFor(() => expect(api.mandarProspectoVenta).toHaveBeenCalledWith("tok-sesion", 7, { destino: "proyecto", clienteId: 1, titulo: "CCTV aulas" }));
    await waitFor(() => expect(ir).toHaveBeenCalledWith("/erp/proyectos/88"));
  });

  it("abre en el embudo: de los prospectos nuevos a lo ganado del mes, con cuánto suma cada etapa", async () => {
    render(<VentasPage />);
    expect(await screen.findByText("CCTV bodega norte")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Embudo de ventas");
    expect(api.verEmbudo).toHaveBeenCalledWith("tok-sesion", { vista: "mios" });
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-label")).filter(Boolean)).toEqual(["Nuevo", "Levantamiento", "Cotizado", "Negociación", "Ganado"]);
    const cotizado = screen.getByRole("region", { name: "Cotizado" });
    expect(within(cotizado).getAllByText(/\$200/).length).toBeGreaterThan(0);
    // «Por cerrar» vive en Negociación, con su etiqueta: nada del embudo se pierde de vista.
    expect(within(screen.getByRole("region", { name: "Negociación" })).getByText("Renovación CCTV")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Ganado" })).getByText("Gabinete y enlaces")).toBeTruthy();
  });

  it("la oportunidad se mueve desde su «···»", async () => {
    render(<VentasPage />);
    fireEvent.change(await screen.findByLabelText("Mover CCTV bodega norte a"), { target: { value: "NEGOTIATION" } });
    await waitFor(() => expect(api.cambiarOportunidad).toHaveBeenCalledWith("tok-sesion", 70, { etapa: "NEGOTIATION" }));
  });

  it("o arrastrándola; soltarla en su misma columna no hace nada", async () => {
    render(<VentasPage />);
    const tarjeta = (await screen.findByText("CCTV bodega norte")).closest("li")!;
    const dataTransfer = { setData: vi.fn(), effectAllowed: "" };
    fireEvent.dragStart(tarjeta, { dataTransfer });
    fireEvent.drop(screen.getByRole("region", { name: "Cotizado" }), { dataTransfer });
    expect(api.cambiarOportunidad).not.toHaveBeenCalled();
    fireEvent.dragStart(tarjeta, { dataTransfer });
    fireEvent.drop(screen.getByRole("region", { name: "Levantamiento" }), { dataTransfer });
    await waitFor(() => expect(api.cambiarOportunidad).toHaveBeenCalledWith("tok-sesion", 70, { etapa: "QUALIFICATION" }));
  });

  it("al ganarla se ofrece abrir su proyecto a quien puede abrirlo", async () => {
    sesion.user = { roleKey: "coord_ventas" };
    render(<VentasPage />);
    fireEvent.change(await screen.findByLabelText("Mover CCTV bodega norte a"), { target: { value: "WON" } });
    expect((await screen.findByText(/Ganaste «CCTV bodega norte»/)).textContent).toContain("Ana Ruiz");
  });

  it("un prospecto sin dueño se toma en su tarjeta; el propio pasa a oportunidad en la etapa que toca", async () => {
    render(<VentasPage />);
    const nuevo = await screen.findByRole("region", { name: "Nuevo" });
    fireEvent.click(within(nuevo).getByRole("button", { name: "Tomar prospecto" }));
    await waitFor(() => expect(api.tomarProspecto).toHaveBeenCalledWith("tok-sesion", 6));
    fireEvent.change(await screen.findByLabelText(/Pasar a oportunidad a Ana Ruiz/), { target: { value: "QUALIFICATION" } });
    fireEvent.click(await screen.findByRole("button", { name: "Crear oportunidad" }));
    await waitFor(() => expect(api.cambiarOportunidad).toHaveBeenCalledWith("tok-sesion", 71, { etapa: "QUALIFICATION" }));
    expect(api.convertirProspecto).toHaveBeenCalledTimes(1);
  });

  it("hoy te toca: llama, escribe y anota qué dijo con el siguiente paso", async () => {
    render(<VentasPage />);
    const hoy = await screen.findByRole("region", { name: "Hoy te toca dar seguimiento" });
    expect(within(hoy).getByRole("link", { name: /Llamar/ }).getAttribute("href")).toBe("tel:2221234567");
    expect(within(hoy).getByRole("link", { name: /WhatsApp/ }).getAttribute("href")).toBe("https://wa.me/522221234567");
    fireEvent.click(within(hoy).getByRole("button", { name: "Hecho: Colegio del Valle" }));
    fireEvent.click(await screen.findByRole("button", { name: "Pidió cotización" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.seguimientoHecho).toHaveBeenCalledTimes(1));
    expect(api.seguimientoHecho.mock.calls[0]).toMatchObject(["tok-sesion", 300, { resultado: "Pidió cotización", siguiente: { tipo: "llamada" } }]);
  });

  it("si lo de hoy no carga, el embudo se ve igual", async () => {
    api.listarSeguimientos.mockRejectedValue(new Error("no"));
    render(<VentasPage />);
    expect(await screen.findByText("CCTV bodega norte")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("agendar desde la tarjeta", async () => {
    render(<VentasPage />);
    const cotizado = await screen.findByRole("region", { name: "Cotizado" });
    fireEvent.click(within(cotizado).getByRole("button", { name: "Agendar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Visita" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Agendar" }).at(-1)!);
    await waitFor(() => expect(api.programarSeguimiento.mock.calls[0]![1]).toMatchObject({ tipo: "visita", oportunidadId: 70 }));
  });

  it("perder una oportunidad pide el motivo antes de moverla", async () => {
    render(<VentasPage />);
    fireEvent.change(await screen.findByLabelText("Mover CCTV bodega norte a"), { target: { value: "LOST" } });
    expect(api.cambiarOportunidad).not.toHaveBeenCalled();
    fireEvent.change(await screen.findByLabelText(/Por qué se perdió/), { target: { value: "Precio" } });
    fireEvent.click(screen.getByRole("button", { name: "Marcar como perdida" }));
    await waitFor(() => expect(api.cambiarOportunidad).toHaveBeenCalledWith("tok-sesion", 70, { etapa: "LOST", motivo: "Precio" }));
  });

  it("si no carga, avisa y deja reintentar", async () => {
    api.listarProspectosVenta.mockRejectedValueOnce(new Error("Sin conexión"));
    abrirLista();
    expect((await screen.findByRole("alert")).textContent).toContain("Sin conexión");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Ana Ruiz · Bodegas del Sur")).toBeTruthy();
  });

  it("sin prospectos invita a dar de alta el primero", async () => {
    api.listarProspectosVenta.mockResolvedValue({ veEquipo: false, puedes: { proyecto: true, servicio: true }, filas: [] });
    abrirLista();
    expect(await screen.findByText("Sin prospectos")).toBeTruthy();
  });
});
