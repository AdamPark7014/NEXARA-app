import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccesoDocumento, DocumentoFicha } from "@/lib/documentos-api";
import FichaDocumento from "./FichaDocumento";

vi.mock("@/components/correcciones/Corregir", () => ({ default: () => <button type="button">Corregir</button> }));

const quien = vi.hoisted(() => ({ rol: "coord_operaciones" }));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 1, roleKey: quien.rol }, token: "t" }) }));

const NADA: AccesoDocumento = { editar: false, emitir: false, eliminar: false, corregir: false };
const doc = (acceso: Partial<AccesoDocumento>, mas: Partial<DocumentoFicha> = {}): DocumentoFicha => ({
  id: 5,
  folio: "DOC-2026-0005",
  tipo: "CARTA",
  titulo: "Carta de entrega de obra",
  destinatario: "IPADE",
  atencion: null,
  cuerpo: "## Alcance\n- 24 cámaras",
  estado: "BORRADOR",
  destino: "PROYECTO",
  updatedAt: "2026-12-24T18:00:00.000Z",
  emitidoAt: null,
  proyecto: { id: 2, title: "Centro de monitoreo" },
  clienteFinal: null,
  servicioClienteId: null,
  servicioTicketId: null,
  servicio: null,
  createdById: 7,
  autor: { id: 7, nombre: "Ana López", avatarUrl: null, puesto: "Coordinación" },
  acceso: { ...NADA, ...acceso },
  ...mas,
});
const botones = () => screen.getAllByRole("button").map((b) => b.textContent?.trim() || b.getAttribute("aria-label"));

afterEach(() => {
  vi.unstubAllGlobals();
  quien.rol = "coord_operaciones";
});

describe("FichaDocumento", () => {
  it("lleva al proyecto solo a quien puede abrir proyectos", () => {
    const { unmount } = render(<FichaDocumento token="t" d={doc({})} onCambio={vi.fn()} />);
    expect(screen.getByRole("link", { name: /Centro de monitoreo/ })).toHaveAttribute("href", "/erp/proyectos/2");
    unmount();
    quien.rol = "enc_soporte";
    render(<FichaDocumento token="t" d={doc({})} onCambio={vi.fn()} />);
    expect(screen.queryByRole("link", { name: /Centro de monitoreo/ })).toBeNull();
    expect(screen.getByText(/Centro de monitoreo/)).toBeInTheDocument();
  });

  it("el borrador propio se edita y se emite una sola vez, aunque se toque dos", async () => {
    const f = vi.fn(async () => Response.json({ id: 5 }));
    vi.stubGlobal("fetch", f);
    const onCambio = vi.fn();
    render(<FichaDocumento token="t" d={doc({ editar: true, emitir: true, eliminar: true })} onCambio={onCambio} />);
    expect(screen.getByRole("link", { name: "Editar" }).getAttribute("href")).toBe("/erp/documentos/5");
    expect(screen.getByRole("heading", { name: "Alcance" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Emitir" }));
    const confirmar = screen.getByRole("alertdialog").querySelector("button:last-of-type")!;
    fireEvent.click(confirmar);
    fireEvent.click(confirmar);
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith("emitido"));
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("el de otra persona solo se lee, se baja o se copia, y dice por qué", () => {
    render(<FichaDocumento token="t" d={doc({})} onCambio={vi.fn()} />);
    expect(botones()).toEqual(["PDF"]);
    expect(screen.getByRole("link", { name: "Hacer otro igual" }).getAttribute("href")).toBe("/erp/documentos/nuevo?desde=5");
    expect(screen.getByText(/Es un borrador de Ana López/)).toBeTruthy();
  });

  it("emitido ya no se edita; quien lo emitió puede corregirlo", () => {
    render(<FichaDocumento token="t" d={doc({ corregir: true }, { estado: "EMITIDO", emitidoAt: "2026-12-24T18:00:00.000Z" })} onCambio={vi.fn()} />);
    expect(botones()).toEqual(["PDF", "Corregir"]);
    expect(screen.getByText(/Lo emitió Ana López el 24 de diciembre de 2026/)).toBeTruthy();
  });
});
