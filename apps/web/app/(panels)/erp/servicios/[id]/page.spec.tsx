import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FichaClienteServicio from "./page";

/** Corregir una sucursal (24-12-2026): la API ya lo permitía y ninguna pantalla lo ofrecía. */

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "9" }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/servicios/9",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 7, nombre: "Luis Joel Aguilar" }, token: "jwt" }) }));

const api = vi.hoisted(() => ({ cliente: vi.fn(), tickets: vi.fn(), viaticos: vi.fn(), personas: vi.fn(), editarSucursal: vi.fn(), crearSucursal: vi.fn() }));
vi.mock("@/lib/servicios-api", async (original) => ({ ...(await original<typeof import("@/lib/servicios-api")>()), serviciosApi: api }));

const sucursal = {
  id: 31,
  clave: "CEN",
  nombre: "Centro",
  direccion: "Reforma 1",
  ciudad: "Puebla",
  estado: null,
  contactoNombre: null,
  contactoTelefono: null,
  activa: true,
  acceso: { correo: null, activo: false, ultimoAcceso: null },
  abiertos: 0,
  tickets: 2,
};

beforeEach(() => {
  window.history.replaceState(null, "", "/erp/servicios/9");
  vi.clearAllMocks();
  api.cliente.mockResolvedValue({
    id: 9,
    nombre: "Task US",
    prefijo: "TUS",
    ultimoFolio: 2,
    encargado: null,
    razonSocial: null,
    rfc: null,
    contactoNombre: null,
    contactoCorreo: null,
    contactoTelefono: null,
    archivadoEn: null,
    acceso: { correo: null, activo: false, ultimoAcceso: null },
    administraAccesos: false,
    tickets: { CERRADO: 2 },
    viaticos: { cuantos: 0, solicitado: 0, aprobado: 0 },
    sucursales: [sucursal],
  });
  api.tickets.mockResolvedValue([]);
  api.personas.mockResolvedValue([]);
  api.editarSucursal.mockResolvedValue({ ok: true });
});

const abrir = async () => {
  render(<FichaClienteServicio />);
  await userEvent.click(await screen.findByRole("tab", { name: /Sucursales/ }));
  await userEvent.click(await screen.findByRole("button", { name: "Corregir" }));
};

describe("Sección de la ficha", () => {
  it("queda en la dirección: al volver o recargar se abre la misma", async () => {
    const { unmount } = render(<FichaClienteServicio />);
    await userEvent.click(await screen.findByRole("tab", { name: /Sucursales/ }));
    expect(window.location.search).toBe("?ver=sucursales");
    unmount();
    render(<FichaClienteServicio />);
    expect(await screen.findByRole("tab", { name: /Sucursales/ })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("tab", { name: /Tickets/ }));
    expect(window.location.search).toBe("");
  });

  it("una sección que no existe abre Tickets", async () => {
    window.history.replaceState(null, "", "/erp/servicios/9?ver=otra");
    render(<FichaClienteServicio />);
    expect(await screen.findByRole("tab", { name: /Tickets/ })).toHaveAttribute("aria-selected", "true");
  });
});

describe("Buscar una sucursal", () => {
  it("con muchas, se encuentra por número o por nombre sin acentos", async () => {
    const ficha = await api.cliente();
    const otras = Array.from({ length: 6 }, (_, i) => ({ ...sucursal, id: 40 + i, clave: `80${i}`, nombre: `Tienda ${i}` }));
    api.cliente.mockResolvedValue({ ...ficha, sucursales: [...otras, { ...sucursal, id: 60, clave: "4100", nombre: "Estación Sur" }] });
    render(<FichaClienteServicio />);
    await userEvent.click(await screen.findByRole("tab", { name: /Sucursales/ }));
    const buscador = await screen.findByLabelText("Buscar sucursal");
    await userEvent.type(buscador, "estacion");
    expect(screen.getAllByRole("button", { name: "Corregir" })).toHaveLength(1);
    await userEvent.clear(buscador);
    await userEvent.type(buscador, "803");
    expect(screen.getByText(/Tienda 3/)).toBeInTheDocument();
    expect(screen.queryByText(/Estación/)).toBeNull();
    await userEvent.type(buscador, "x");
    await userEvent.click(screen.getByRole("button", { name: "Ver todas" }));
    expect(screen.getAllByRole("button", { name: "Corregir" })).toHaveLength(7);
  });

  it("con cientos pinta 40 y las demás salen con «Ver más», pero el buscador las encuentra todas", async () => {
    const ficha = await api.cliente();
    api.cliente.mockResolvedValue({
      ...ficha,
      sucursales: Array.from({ length: 90 }, (_, i) => ({ ...sucursal, id: 100 + i, clave: String(1000 + i), nombre: `Tienda ${i}` })),
    });
    render(<FichaClienteServicio />);
    await userEvent.click(await screen.findByRole("tab", { name: /Sucursales/ }));
    const buscador = await screen.findByLabelText("Buscar sucursal");
    expect(screen.getAllByRole("button", { name: "Corregir" })).toHaveLength(40);
    await userEvent.click(screen.getByRole("button", { name: "Ver más (50)" }));
    expect(screen.getAllByRole("button", { name: "Corregir" })).toHaveLength(80);
    await userEvent.type(buscador, "1089");
    expect(screen.getByText(/Tienda 89/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver más/ })).toBeNull();
    await userEvent.clear(buscador);
    expect(screen.getAllByRole("button", { name: "Corregir" })).toHaveLength(40);
  });

  it("con pocas no estorba", async () => {
    render(<FichaClienteServicio />);
    await userEvent.click(await screen.findByRole("tab", { name: /Sucursales/ }));
    expect(screen.queryByLabelText("Buscar sucursal")).toBeNull();
  });
});

describe("Desde la sucursal", () => {
  it("se llama, se ve cómo llegar y se levanta su ticket con ella elegida", async () => {
    const f = await api.cliente();
    api.cliente.mockResolvedValue({ ...f, sucursales: [{ ...sucursal, direccion: "Calle 5", contactoTelefono: "222 555 0100" }] });
    render(<FichaClienteServicio />);
    await userEvent.click(await screen.findByRole("tab", { name: /Sucursales/ }));
    expect(screen.getByTitle("Llamar")).toHaveAttribute("href", "tel:2225550100");
    expect(screen.getByTitle("Cómo llegar").getAttribute("href")).toContain("query=Calle%205");
    await userEvent.click(screen.getByRole("button", { name: `Ticket para ${sucursal.nombre}` }));
    expect(await screen.findByRole("dialog", { name: "Nuevo ticket" })).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(`${sucursal.clave} · ${sucursal.nombre}`))).toBeInTheDocument();
  });

  it("sin calle ni teléfono no ofrece mapa ni llamada; inactiva no levanta tickets", async () => {
    const f = await api.cliente();
    api.cliente.mockResolvedValue({ ...f, sucursales: [{ ...sucursal, direccion: null, contactoTelefono: null, activa: false }] });
    render(<FichaClienteServicio />);
    await userEvent.click(await screen.findByRole("tab", { name: /Sucursales/ }));
    expect(screen.queryByTitle("Llamar")).toBeNull();
    expect(screen.queryByTitle("Cómo llegar")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ticket para/ })).toBeNull();
  });
});

describe("Corregir una sucursal", () => {
  it("abre con sus datos y guarda lo cambiado", async () => {
    await abrir();
    const nombre = screen.getByLabelText(/^Nombre/);
    expect(nombre).toHaveValue("Centro");
    await userEvent.clear(nombre);
    await userEvent.type(nombre, "Centro Histórico");
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.editarSucursal).toHaveBeenCalledWith("jwt", 31, expect.objectContaining({ nombre: "Centro Histórico", clave: "CEN", activa: true })));
    expect(api.crearSucursal).not.toHaveBeenCalled();
    expect(await screen.findByText("Sucursal Centro Histórico guardada.")).toBeInTheDocument();
  });

  it("al quitarle el servicio avisa qué pasa, y un error no cierra lo escrito", async () => {
    api.editarSucursal.mockRejectedValue(new Error("La clave CEN ya es de Norte."));
    await abrir();
    await userEvent.click(screen.getByRole("checkbox", { name: "Con servicio" }));
    expect(screen.getByText(/su acceso al portal se cierra/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/ya es de Norte|No se pudo guardar/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue("Centro");
    expect(api.editarSucursal).toHaveBeenCalledWith("jwt", 31, expect.objectContaining({ activa: false }));
  });
});
