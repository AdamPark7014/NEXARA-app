import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PorRecibirPanel from "./PorRecibirPanel";
import { cuerpoDeRecepcion, loQueFaltara, problemaAlRecibir, type OrdenPorRecibir } from "@/lib/por-recibir-api";

const erpFetch = vi.hoisted(() => vi.fn());
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { token: "t" } }) }));
vi.mock("@/lib/erp-api", async (original) => ({ ...(await original<object>()), erpFetch }));

const partida = { sku: null, recibido: 0, enCatalogo: true };
const orden: OrdenPorRecibir = {
  id: 5,
  folio: "PO-000005",
  proveedor: "Syscom",
  esperada: "2026-12-20",
  atrasada: true,
  enParte: false,
  partidas: [
    { ...partida, id: 1, descripcion: "Cámara domo", unidad: "pz", pedido: 10, falta: 10 },
    { ...partida, id: 2, descripcion: "Cable", unidad: null, pedido: 2.5, falta: 0.3, enCatalogo: false },
  ],
};

describe("por recibir en Almacén", () => {
  beforeEach(() => erpFetch.mockReset());

  it("revisa cantidades y dice lo que quedará faltando", () => {
    expect(problemaAlRecibir(orden, { 1: "", 2: "0" })).toMatch(/al menos una/);
    expect(problemaAlRecibir(orden, { 1: "-1" })).toBe("Revisa la cantidad de «Cámara domo»");
    expect(problemaAlRecibir(orden, { 1: "1", 2: "0,4" })).toMatch(/De «Cable» solo faltan 0.3/);
    expect(problemaAlRecibir(orden, { 1: "10", 2: "0.3" })).toBeNull();
    expect(loQueFaltara(orden, { 1: "6", 2: "" })).toBe("Quedan por llegar: 4 × Cámara domo, 0.3 × Cable.");
    expect(cuerpoDeRecepcion(orden, { 1: "6", 2: "" }, null, " ")).toEqual({ partidas: [{ id: 1, cantidad: 6 }] });
  });

  it("confirma antes de registrar y manda solo lo que llegó", async () => {
    erpFetch.mockResolvedValue({ id: 7, folio: "GR-000007", orden: "PO-000005", completa: false });
    const onCambio = vi.fn();
    render(<PorRecibirPanel token="t" datos={{ puedeRecibir: true, ordenes: [orden], almacenes: [{ id: 3, nombre: "Central" }] }} onCambio={onCambio} />);
    fireEvent.click(screen.getByRole("button", { name: "Recibir" }));
    expect(screen.getByText(/no suma existencias/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Cuánto llegó de Cable"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar lo que llegó" }));
    expect(erpFetch).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    expect(erpFetch).toHaveBeenCalledTimes(1);
    expect(erpFetch.mock.calls[0][0]).toBe("stock/por-recibir/5");
    expect(JSON.parse(erpFetch.mock.calls[0][2].body)).toEqual({ partidas: [{ id: 1, cantidad: 10 }], almacenId: 3 });
  });

  it("lo recibido hace poco se ve y se puede corregir, aunque no venga nada en camino", () => {
    const recibida = { id: 9, folio: "GR-000009", orden: "PO-000005", proveedor: "Syscom", dia: "2026-12-24", quien: "Iván", articulos: [{ descripcion: "Cámara domo", cantidad: 4 }] };
    render(<PorRecibirPanel token="t" datos={{ puedeRecibir: true, ordenes: [], almacenes: [], recibidas: [recibida] }} onCambio={vi.fn()} />);
    expect(screen.getByText("4 × Cámara domo")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Corregir GR-000009" })).toBeTruthy();
    expect(erpFetch).not.toHaveBeenCalled();
  });

  it("el renglón abre su detalle; su botón, no", () => {
    render(<PorRecibirPanel token="t" datos={{ puedeRecibir: true, ordenes: [orden], almacenes: [{ id: 3, nombre: "Central" }] }} onCambio={vi.fn()} />);
    fireEvent.click(screen.getByText("PO-000005"));
    expect(screen.getByRole("dialog", { name: "PO-000005" })).toBeTruthy();
    expect(screen.getByText("Faltan 10 de 10 pz")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Recibir" }));
    expect(screen.queryByRole("dialog", { name: "PO-000005" })).toBeNull();
  });
});
